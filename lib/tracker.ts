import { validId } from "./normalize.ts";
import type { Asset } from "./markets.ts";

export type Holding = { coinId: string; amount: string; average: string };
export type AlertRule = {
  coinId: string;
  condition: "above" | "below";
  target: string;
  enabled: boolean;
  triggered: number | null;
};
export type Book = { holdings: Holding[]; alerts: AlertRule[] };
export const emptyBook: Book = { holdings: [], alerts: [] };
export type Quote = Pick<Asset, "id" | "price">;
export type Action =
  | { action: "add" | "edit" | "remove"; holding: Holding }
  | { action: "create" | "delete" | "toggle"; alert: AlertRule }
  | { action: "merge"; guest: Book }
  | { action: "evaluate" };

function shape(x: unknown, keys: string): x is Record<string, unknown> {
  return (
    !!x &&
    typeof x === "object" &&
    !Array.isArray(x) &&
    Object.keys(x).sort().join(" ") === keys
  );
}
// Preserve exact decimal strings in storage and use a canonical key for targets.
export function decimal(input: unknown) {
  if (typeof input !== "string" || !/^\d{1,15}(?:\.\d{1,14})?$/.test(input))
    return null;
  const [int, fraction = ""] = input.split(".");
  const tail = fraction.replace(/0+$/, "");
  const value = String(Number(int)) + (tail ? "." + tail : "");
  return Number(value) > 0 &&
    value.replace(".", "").replace(/^0+/, "").length <= 15
    ? value
    : null;
}
function coin(x: unknown): x is string {
  return typeof x === "string" && validId(x);
}
function holding(x: unknown): x is Holding {
  return (
    shape(x, "amount average coinId") &&
    coin(x.coinId) &&
    !!decimal(x.amount) &&
    decimal(x.amount) === x.amount &&
    !!decimal(x.average) &&
    decimal(x.average) === x.average
  );
}
function alert(x: unknown): x is AlertRule {
  return (
    shape(x, "coinId condition enabled target triggered") &&
    typeof x.enabled === "boolean" &&
    coin(x.coinId) &&
    (x.condition === "above" || x.condition === "below") &&
    !!decimal(x.target) &&
    decimal(x.target) === x.target &&
    (x.triggered === null ||
      (typeof x.triggered === "number" &&
        Number.isSafeInteger(x.triggered) &&
        x.triggered > 0 &&
        x.triggered <= Date.now() + 60000))
  );
}
export function validBook(x: unknown): x is Book {
  return (
    shape(x, "alerts holdings") &&
    Array.isArray(x.alerts) &&
    x.alerts.every(alert) &&
    Array.isArray(x.holdings) &&
    x.holdings.every(holding)
  );
}
export function validAction(x: unknown): x is Action {
  if (shape(x, "action")) return x.action === "evaluate";
  if (shape(x, "action guest"))
    return (
      x.action === "merge" &&
      validBook(x.guest) &&
      x.guest.alerts.length + x.guest.holdings.length <= 1000
    );
  if (shape(x, "action holding"))
    return (
      typeof x.action === "string" &&
      ["add", "edit", "remove"].includes(x.action) &&
      holding(x.holding)
    );
  return (
    shape(x, "action alert") &&
    alert(x.alert) &&
    (x.action === "delete" ||
      ((x.action === "create" || x.action === "toggle") &&
        x.alert.triggered === null))
  );
}
export const ruleId = (a: AlertRule) =>
  [a.coinId, a.condition, a.target].join(":");
export function mergeBooks(account: Book, guest: Book): Book {
  const holdings = new Map(
    [...guest.holdings, ...account.holdings].map((h) => [h.coinId, h]),
  );
  const alerts = new Map(
    [...guest.alerts, ...account.alerts].map((a) => [ruleId(a), a]),
  );
  return { holdings: [...holdings.values()], alerts: [...alerts.values()] };
}
export function price(quotes: Quote[], id: string) {
  const n = quotes.find((q) => q.id === id)?.price;
  return n && n > 0 && Number.isFinite(n) ? n : null;
}
export function evaluate(
  alerts: AlertRule[],
  quotes: Quote[],
  updatedAt: number,
) {
  return alerts.map((a) => {
    const p = price(quotes, a.coinId);
    if (
      !a.enabled ||
      a.triggered ||
      !p ||
      !(a.condition === "above" ? p >= Number(a.target) : p <= Number(a.target))
    )
      return a;
    return { ...a, triggered: updatedAt };
  });
}
export function applyAction(
  previous: Book,
  cmd: Action,
  quotes: Quote[],
  updatedAt: number,
): Book {
  const { holdings, alerts } = previous;
  if (cmd.action === "evaluate")
    return { holdings, alerts: evaluate(alerts, quotes, updatedAt) };
  if (cmd.action === "merge") return mergeBooks(previous, cmd.guest);
  if ("holding" in cmd) {
    const h = cmd.holding,
      exists = holdings.some((row) => row.coinId === h.coinId);
    if (cmd.action === "add" && exists)
      throw Error("Holding already exists. Edit it instead.");
    if (cmd.action !== "add" && !exists)
      throw Error("Holding changed. Reload to try again.");
    if (cmd.action === "add" && !quotes.some((q) => q.id === h.coinId))
      throw Error("Choose a current top 100 asset.");
    return {
      alerts,
      holdings:
        cmd.action === "add"
          ? [...holdings, h]
          : cmd.action === "edit"
            ? holdings.map((row) => (row.coinId === h.coinId ? h : row))
            : holdings.filter((row) => row.coinId !== h.coinId),
    };
  }
  const item = cmd.alert;
  const rest = alerts.filter((row) => ruleId(row) !== ruleId(item));
  if (cmd.action === "toggle")
    return {
      holdings,
      alerts: alerts.map((row) =>
        ruleId(row) === ruleId(item) && !row.triggered
          ? { ...row, enabled: !item.enabled }
          : row,
      ),
    };
  if (cmd.action === "delete") return { holdings, alerts: rest };
  if (!quotes.some((q) => q.id === item.coinId))
    throw Error("Choose a current top 100 asset.");
  if (rest.length !== alerts.length) throw Error("This alert already exists.");
  return { holdings, alerts: [...alerts, item] };
}

export function portfolio(holdings: Holding[], quotes: Quote[]) {
  const rows = holdings.map((h) => {
    const current = price(quotes, h.coinId),
      cost = Number(h.amount) * Number(h.average);
    const value = current === null ? null : current * Number(h.amount);
    const pnl = value === null ? null : value - cost;
    return {
      ...h,
      current,
      cost,
      value,
      pnl,
      change: pnl === null ? null : (pnl / cost) * 100,
    };
  });
  const priced = rows.filter((row) => row.value !== null);
  const cost = rows.reduce((s, r) => s + r.cost, 0);
  const value = priced.reduce((s, r) => s + r.value!, 0);
  const basis = priced.reduce((s, r) => s + r.cost, 0);
  const ranking = [...priced].sort((a, b) => b.change! - a.change!);
  return {
    cost,
    value: basis ? value : null,
    pnl: basis ? value - basis : null,
    change: basis ? ((value - basis) / basis) * 100 : null,
    missing: rows.length - priced.length,
    best: ranking.length > 1 ? ranking[0] : null,
    worst: ranking.length > 1 ? ranking.at(-1) : null,
    rows: rows.map((r) => ({
      ...r,
      allocation: r.value === null ? null : (r.value / value) * 100,
    })),
  };
}
