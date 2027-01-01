import type { Asset } from "./markets.ts";

export const exchangeMessages = {
  invalid:
    "Bitget rejected the credentials or signature. Check all three fields.",
  clock:
    "Bitget rejected the timestamp. Check the server clock before retrying.",
  access:
    "Bitget denied access. Check read permissions, account type and the IP allowlist.",
  unsafe:
    "Bitget reported write access or an unsupported permission. Use a dedicated read-only key.",
  limited: "Bitget rate limit reached. Wait before retrying.",
  provider:
    "Bitget could not return a valid balance snapshot. Try again later.",
  history: "Balances updated, but trade history was incomplete or unavailable.",
  incomplete:
    "Some cost histories could not be reconciled. Review the positions below.",
  key: "The server cannot unlock this connection. Contact the operator or disconnect and reconnect.",
  disabled:
    "Bitget connections are disabled until the server encryption key is configured.",
  insecure: "A secure HTTPS connection or localhost development is required.",
  attempts: "Too many connection attempts. Wait before trying again.",
  cooldown: "Sync is cooling down.",
  session: "Account changed or signed out. Reload this page.",
  input: "Check your inputs and confirm the read-only restrictions.",
  conflict: "Connection or balance changed. Reload before making changes.",
  unavailable:
    "Bitget sync storage is unavailable. Retry or check the database setup.",
};
export type Issue = keyof typeof exchangeMessages;
export type Holding = {
  coin: string;
  amount: string;
  costUsdt: string | null;
  averageUsd: string | null;
};
export type Connection = {
  id: string;
  label: string;
  permissions: string[];
  connectedAt: number;
  syncedAt: number;
  retryAt: number;
  lastError: Issue | null;
  syncFailed: boolean;
  holdings: Holding[];
};
export type ExchangeState = { enabled: boolean; connection: Connection | null };
export function secureTransport(url: string, development: boolean) {
  const { protocol, hostname } = new URL(url);
  return (
    protocol === "https:" ||
    (development &&
      protocol === "http:" &&
      ["127.0.0.1", "localhost", "[::1]"].includes(hostname))
  );
}
type Quote = Pick<Asset, "id" | "symbol" | "price">;
export function exchangeValue(holdings: Holding[], quotes: Quote[]) {
  const price = (coin: string) => {
    const matches = quotes.filter((q) => q.symbol.toUpperCase() === coin);
    const n = matches[0]?.price;
    return matches.length === 1 && n && n > 0 && Number.isFinite(n) ? n : null;
  };
  const tether = quotes.some(
    (q) => q.id === "tether" && q.symbol.toUpperCase() === "USDT",
  )
    ? price("USDT")
    : null;
  const rows = holdings.map((h) => {
    const current = price(h.coin);
    const value = current === null ? null : Number(h.amount) * current;
    const cost =
      h.averageUsd !== null
        ? Number(h.averageUsd) * Number(h.amount)
        : h.costUsdt !== null && tether !== null
          ? Number(h.costUsdt) * tether
          : null;
    return {
      ...h,
      current,
      value,
      cost,
      pnl: cost !== null && value !== null ? value - cost : null,
    };
  });
  const priced = rows.filter((row) => row.value !== null);
  return {
    rows,
    missing: rows.length - priced.length,
    total: priced.length ? priced.reduce((s, r) => s + r.value!, 0) : null,
  };
}
