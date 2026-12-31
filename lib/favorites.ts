import { validId } from "./normalize.ts";

export const guestKey = "algoterminal-watchlist";
export const batchSize = 100;
function coin(value: unknown): value is string {
  return typeof value === "string" && validId(value);
}

export function guestIds(raw: string | null): string[] {
  const ids = JSON.parse(raw ?? "null")?.state?.savedIds;
  return Array.isArray(ids) ? [...new Set(ids.filter(coin))] : [];
}

export function additions(guest: string[], saved: string[]) {
  const known = new Set(saved);
  return [...new Set(guest)].filter((id) => coin(id) && !known.has(id));
}

export type Mutation =
  | { action: "add" | "remove"; coinId: string }
  | { action: "merge"; ids: string[] };

export function parseMutation(body: unknown): Mutation | null {
  if (
    !body ||
    typeof body !== "object" ||
    Object.keys(body).length !== 2 ||
    !("action" in body)
  )
    return null;
  const { action } = body;
  if (
    action === "merge" &&
    "ids" in body &&
    Array.isArray(body.ids) &&
    body.ids.length > 0 &&
    body.ids.length <= batchSize &&
    body.ids.every(coin)
  ) {
    return { action, ids: [...new Set(body.ids)] };
  }
  if (
    (action === "add" || action === "remove") &&
    "coinId" in body &&
    coin(body.coinId)
  )
    return { action, coinId: body.coinId };
  return null;
}
