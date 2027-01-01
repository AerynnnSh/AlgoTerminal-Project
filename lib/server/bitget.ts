import { createHmac } from "node:crypto";
import { request } from "node:https";
import type { BitgetCredentials } from "./exchangeVault.ts";
import { balances, object, withCosts, type Balance } from "./bitgetData.ts";

export class BitgetError extends Error {
  readonly code:
    | "clock"
    | "invalid"
    | "access"
    | "limited"
    | "unsafe"
    | "provider";
  readonly wait: number;
  constructor(code: BitgetError["code"], wait = 0) {
    super(code);
    this.code = code;
    this.wait = wait;
  }
}
export type Snapshot = {
  permissions: string[];
  syncedAt: number;
  rows: Balance[];
  lastError: BitgetError["code"] | "history" | "incomplete" | null;
  wait: number;
};
export function signature(secret: string, stamp: number, path: string) {
  return createHmac("sha256", secret)
    .update(String(stamp) + "GET" + path)
    .digest("base64");
}
const readCodes = new Set([
  "coor",
  "cpor",
  "stor",
  "smor",
  "ttor",
  "wtor",
  "taxr",
  "chor",
  "p2pr",
  "pllr",
]);
export function readPermissions(info: unknown): string[] {
  const data = object(info);
  if (typeof data.userId !== "string" || !data.userId)
    throw new BitgetError("provider");
  const list = data.authorities;
  // Missing evidence is never displayed as verified. Unknown codes fail closed.
  if (
    (data.readOnly != null &&
      data.readOnly !== true &&
      data.readOnly !== "true") ||
    [data.canTrade, data.canWithdraw, data.canTransfer].some(
      (flag) => flag != null && flag !== false && flag !== "false",
    ) ||
    data.permissions != null ||
    data.permission != null
  )
    throw new BitgetError("unsafe");
  if (list == null) return [];
  if (
    !Array.isArray(list) ||
    list.some((x) => typeof x !== "string" || !readCodes.has(x))
  )
    throw new BitgetError("unsafe");
  return [...new Set<string>(list)];
}

type Remote = { status: number; body: unknown; retryAfter?: string };
export type Transport = (
  path: string,
  headers: Record<string, string>,
) => Promise<Remote>;

// Bypass framework data caches. No redirects, user-controlled hosts or write methods.
const bitgetGet: Transport = (path, headers) =>
  new Promise((resolve, reject) => {
    const fail = () => reject(new BitgetError("provider"));
    const req = request(
      {
        hostname: "api.bitget.com",
        method: "GET",
        headers,
        path,
        signal: AbortSignal.timeout(5500),
      },
      (res) => {
        let text = "";
        res.setEncoding("utf8");
        res.on("error", fail);
        res.on("data", (chunk) => {
          text += chunk;
          if (text.length > 2000000)
            res.destroy(new Error("Response too large"));
        });
        res.on("end", () => {
          let body: unknown;
          try {
            body = JSON.parse(text);
          } catch {
            /* status code still carries rate limits */
          }
          resolve({
            status: res.statusCode ?? 0,
            body,
            retryAfter: res.headers["retry-after"],
          });
        });
      },
    );
    req.on("error", fail);
    req.end();
  });
function check(reply: Remote) {
  const { status, body, retryAfter } = reply;
  const payload = body && typeof body === "object" ? object(body) : {};
  const code = String(payload.code);
  if (status === 429 || code === "429" || code === "40047") {
    const wait =
      Number(retryAfter) * 1000 || Date.parse(retryAfter ?? "") - Date.now();
    throw new BitgetError(
      "limited",
      Number.isSafeInteger(wait) && wait > 60000 ? wait : 60000,
    );
  }
  if (["40005", "40008", "40078"].includes(code))
    throw new BitgetError("clock");
  if (
    ["40014", "40018", "40025", "40038", "40040", "40301"].includes(code) ||
    status === 403
  )
    throw new BitgetError("access");
  if (
    [
      "40001",
      "40002",
      "40003",
      "40006",
      "40009",
      "40011",
      "40012",
      "40036",
      "40037",
      "40041",
    ].includes(code) ||
    status === 401
  )
    throw new BitgetError("invalid");
  if (status !== 200 || code !== "00000") throw new BitgetError("provider");
  return payload.data;
}
export async function fetchSpot(
  fields: BitgetCredentials,
  transport: Transport = bitgetGet,
): Promise<Snapshot> {
  async function read(path: string) {
    const stamp = Date.now();
    return check(
      await transport(path, {
        "ACCESS-KEY": fields.apiKey,
        "ACCESS-PASSPHRASE": fields.passphrase,
        "ACCESS-TIMESTAMP": String(stamp),
        "ACCESS-SIGN": signature(fields.secret, stamp, path),
        locale: "en-US",
        Accept: "application/json",
      }),
    );
  }
  try {
    const permissions = readPermissions(
      await read("/api/v2/spot/account/info"),
    );
    const rows = balances(
      await read("/api/v2/spot/account/assets?assetType=hold_only"),
    );
    const syncedAt = Date.now();
    const snapshot: Snapshot = {
      permissions,
      rows,
      syncedAt,
      lastError: null,
      wait: 0,
    };
    if (!rows.length) return snapshot;
    const start = syncedAt - 90 * 86400000;
    const range = (limit: number) =>
      new URLSearchParams({
        endTime: String(syncedAt),
        limit: String(limit),
        startTime: String(start),
      }).toString();
    try {
      const fills = await read("/api/v2/spot/trade/fills?" + range(100));
      const bills = await read("/api/v2/spot/account/bills?" + range(500));
      snapshot.rows = withCosts(rows, fills, bills, start, syncedAt);
      if (snapshot.rows.some((row) => row.costUsdt === null))
        snapshot.lastError = "incomplete";
    } catch (error) {
      snapshot.lastError =
        error instanceof BitgetError && error.code !== "provider"
          ? error.code
          : "history";
      if (error instanceof BitgetError) snapshot.wait = error.wait;
    }
    return snapshot;
  } catch (error) {
    throw error instanceof BitgetError ? error : new BitgetError("provider");
  }
}
