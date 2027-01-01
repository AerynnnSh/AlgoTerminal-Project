import { randomUUID } from "node:crypto";
import { isIP } from "node:net";
import {
  claimSync,
  connection,
  connectLimit,
  disconnect,
  pauseConnect,
  saveSnapshot,
  setAverage,
  syncFailed,
  type Database,
  type Scope,
} from "../../db/exchange.ts";
import { decimal } from "../tracker.ts";
import { secureTransport, type Issue } from "../exchange.ts";
import { BitgetError, fetchSpot, type Transport } from "./bitget.ts";
import {
  seal,
  unlock,
  type BitgetCredentials,
  type KeyRing,
} from "./exchangeVault.ts";
import { trackerAccess } from "./trackerAccess.ts";

type Services = {
  db: Database;
  sessionUser: () => Promise<string | null | undefined>;
  keys: () => KeyRing | null;
  development: boolean;
  vercel: boolean;
  transport?: Transport;
};
const json = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
  });
export const failure = (error: Issue, status: number, retryAt?: number) =>
  json({ error, retryAt }, status);
function exact(obj: Record<string, unknown>, keys: string) {
  return Object.keys(obj).sort().join(" ") === keys;
}
function credentials(body: Record<string, unknown>): BitgetCredentials | null {
  const { apiKey, secret, passphrase, confirmed } = body;
  const valid = (s: unknown): s is string =>
    typeof s === "string" && /^[\x21-\x7e]{1,256}$/.test(s);
  if (
    !exact(body, "action apiKey confirmed passphrase secret") ||
    confirmed !== true ||
    !valid(apiKey) ||
    !valid(secret) ||
    !valid(passphrase)
  )
    return null;
  return { apiKey, secret, passphrase };
}
async function readBody(req: Request): Promise<Record<string, unknown> | null> {
  const reader = req.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 4096) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    const input = Buffer.concat(chunks);
    try {
      const parsed = JSON.parse(input.toString("utf8"));
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? parsed
        : null;
    } finally {
      input.fill(0);
    }
  } catch {
    return null;
  } finally {
    for (const chunk of chunks) chunk.fill(0);
  }
}
function clientIp(req: Request, vercel: boolean) {
  // Trust Vercel's own edge header only on Vercel. Never take an arbitrary forwarded IP.
  const ip = vercel
    ? req.headers.get("x-vercel-forwarded-for")?.split(",")[0].trim()
    : null;
  return ip && isIP(ip) ? ip : "shared";
}

async function refresh(services: Services, scope: Scope, ring: KeyRing) {
  const { db } = services;
  const claim = await claimSync(db, scope, Date.now());
  if (!claim) {
    const current = await connection(db, scope.userId);
    return current?.id === scope.id
      ? failure("cooldown", 429, current.retryAt)
      : failure("conflict", 409);
  }
  let stage: "key" | "provider" | "save" = "key";
  try {
    const fields = unlock(claim, scope, ring);
    stage = "provider";
    const snapshot = await fetchSpot(fields, services.transport);
    stage = "save";
    const sealed =
      claim.keyVersion === ring.version ? claim : seal(fields, scope, ring);
    if (!(await saveSnapshot(db, scope, sealed, snapshot, claim.retryAt)))
      return failure("conflict", 409);
  } catch (error) {
    if (stage === "save") throw error;
    const code = error instanceof BitgetError ? error.code : stage;
    const retryAt = Math.max(
      claim.retryAt,
      Date.now() + (error instanceof BitgetError ? error.wait : 0),
    );
    await syncFailed(db, scope, claim.retryAt, code, retryAt);
  }
}

export async function handleExchange(request: Request, services: Services) {
  try {
    const access = await trackerAccess(request, services.sessionUser);
    if (access.status !== 200) return failure("session", access.status);
    const { userId } = access;
    const { db } = services;
    const ring = services.keys();
    const state = async () =>
      json({ enabled: !!ring, connection: await connection(db, userId) });
    if (request.method === "GET") return await state();
    if (
      request.method !== "POST" ||
      !secureTransport(request.url, services.development) ||
      !secureTransport(request.headers.get("origin")!, services.development)
    )
      return failure("insecure", 403);
    const body = await readBody(request);
    if (!body) return failure("input", 400);
    if (body.action === "connect") {
      if (!ring) return failure("disabled", 503);
      const limited = await connectLimit(
        db,
        userId,
        clientIp(request, services.vercel),
      );
      if (limited) return failure("attempts", 429, limited);
      const fields = credentials(body);
      if (!fields) return failure("input", 400);
      if (await connection(db, userId)) return failure("conflict", 409);
      const scope = { userId, id: randomUUID() };
      try {
        const snapshot = await fetchSpot(fields, services.transport);
        if (
          !(await saveSnapshot(db, scope, seal(fields, scope, ring), snapshot))
        )
          return failure("conflict", 409);
      } catch (error) {
        if (!(error instanceof BitgetError)) throw error;
        if (error.code === "limited") {
          const retryAt = Date.now() + error.wait;
          return failure(
            error.code,
            429,
            await pauseConnect(db, userId, retryAt),
          );
        }
        return failure(error.code, error.code === "provider" ? 502 : 422);
      }
    } else {
      const { action, id } = body;
      if (
        typeof id !== "string" ||
        !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)
      )
        return failure("input", 400);
      const scope = { userId, id };
      if (action === "disconnect" && exact(body, "action id")) {
        if (!(await disconnect(db, scope))) return failure("conflict", 409);
      } else if (action === "sync" && exact(body, "action id")) {
        if (!ring) return failure("disabled", 503);
        const error = await refresh(services, scope, ring);
        if (error) return error;
      } else if (
        action === "basis" &&
        exact(body, "action amount averageUsd coin id")
      ) {
        const { coin, amount, averageUsd } = body;
        if (
          typeof coin !== "string" ||
          !/^[A-Z0-9][A-Z0-9._-]{0,31}$/.test(coin) ||
          typeof amount !== "string" ||
          !/^\d{1,30}(?:\.\d{1,24})?$/.test(amount) ||
          (averageUsd !== null &&
            (typeof averageUsd !== "string" ||
              decimal(averageUsd) !== averageUsd))
        )
          return failure("input", 400);
        if (!(await setAverage(db, scope, coin, amount, averageUsd)))
          return failure("conflict", 409);
      } else return failure("input", 400);
    }
    return await state();
  } catch {
    return failure("unavailable", 503);
  }
}
