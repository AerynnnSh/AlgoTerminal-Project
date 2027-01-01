import type { Holding } from "../exchange.ts";

export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error("Invalid response");
  return value as Record<string, unknown>;
}
function symbol(x: unknown) {
  if (typeof x !== "string" || !/^[a-z0-9][a-z0-9._-]{0,31}$/i.test(x))
    throw Error("Unsupported symbol");
  return x.toUpperCase();
}

// Reconcile ledger quantities before converting to floating point for display.
const digits = 24;
function units(x: unknown) {
  if (typeof x !== "string" || !/^-?\d{1,30}(?:\.\d{1,24})?$/.test(x))
    throw Error("Invalid amount");
  const [whole, frac = ""] = x.split(".");
  return BigInt(whole + frac.padEnd(digits, "0"));
}
function amount(x: bigint) {
  const s = x.toString().padStart(digits + 1, "0");
  return (s.slice(0, -digits) + "." + s.slice(-digits))
    .replace(/0+$/, "")
    .replace(/\.$/, "");
}
function positive(x: unknown) {
  const n = units(x);
  if (n < 0) throw Error("Invalid balance");
  return n;
}
export type Balance = Omit<Holding, "averageUsd">;
export function balances(raw: unknown) {
  if (!Array.isArray(raw)) throw Error("Invalid balances");
  const rows: Balance[] = [];
  const seen = new Set<string>();
  for (const r of raw) {
    const { coin, available, frozen, locked } = object(r);
    const ticker = symbol(coin);
    if (seen.has(ticker)) throw Error("Ambiguous balance");
    seen.add(ticker);
    // limitAvailable is a restriction, not an additional balance.
    const total = positive(available) + positive(frozen) + positive(locked);
    if (total > 0)
      rows.push({ coin: ticker, amount: amount(total), costUsdt: null });
  }
  return rows;
}
type Item = Record<string, unknown>;
function history(
  raw: unknown,
  limit: number,
  id: string,
  start: number,
  end: number,
) {
  if (!Array.isArray(raw) || raw.length >= limit)
    throw Error("Incomplete page");
  const ids = new Set<string>();
  return raw.map((v) => {
    const row = object(v),
      key = row[id],
      time = Number(row.cTime);
    if (
      typeof key !== "string" ||
      !key ||
      ids.has(key) ||
      !Number.isSafeInteger(time) ||
      time < start ||
      time > end
    )
      throw Error("Incomplete history");
    ids.add(key);
    return row;
  });
}

// Intentionally narrow. A complete set of USDT buys must explain every unit
// and every bill from a zero opening balance. Anything else needs a manual basis.
function basis(row: Balance, fills: Item[], bills: Item[]) {
  const coin = row.coin;
  const trades = fills.filter((f) => f.symbol === coin + "USDT");
  const ledger = bills
    .filter((b) => b.coin === coin)
    .sort((x, y) => Number(x.cTime) - Number(y.cTime));
  if (!trades.length || !ledger.length || coin === "USDT") return null;
  let quantity = BigInt(0),
    cost = BigInt(0),
    balance = BigInt(0);
  const outstanding = new Map<string, bigint>();
  for (const fill of trades) {
    if (
      fill.side !== "buy" ||
      typeof fill.orderId !== "string" ||
      !fill.orderId
    )
      return null;
    const fee = object(fill.feeDetail);
    const paid = units(fee.totalFee);
    if (fee.deduction !== "no" || paid > 0) return null;
    const size = positive(fill.size),
      quote = positive(fill.amount);
    if (!size || !quote) return null;
    const net = size + (fee.feeCoin === coin ? paid : BigInt(0));
    if (net <= 0) return null;
    outstanding.set(
      fill.orderId,
      (outstanding.get(fill.orderId) ?? BigInt(0)) + net,
    );
    quantity += net;
    cost += quote;
    if (paid !== BigInt(0)) {
      if (fee.feeCoin === "USDT") cost -= paid;
      else if (fee.feeCoin !== coin) return null;
    }
  }
  for (const bill of ledger) {
    if (
      bill.businessType !== "BUY" ||
      typeof bill.bizOrderId !== "string" ||
      !outstanding.has(bill.bizOrderId)
    )
      return null;
    const fee = units(bill.fees);
    if (fee > 0) return null;
    const credit = positive(bill.size) + fee;
    const remaining = outstanding.get(bill.bizOrderId)! - credit;
    if (credit <= 0 || remaining < 0) return null;
    outstanding.set(bill.bizOrderId, remaining);
    balance += credit;
    if (balance !== positive(bill.balance)) return null;
  }
  if (quantity !== balance || quantity !== units(row.amount)) return null;
  return amount(cost);
}

export function withCosts(
  rows: Balance[],
  rawFills: unknown,
  rawBills: unknown,
  start: number,
  end: number,
) {
  const fills = history(rawFills, 100, "tradeId", start, end).map((f) => ({
    ...f,
    symbol: symbol(f.symbol),
  }));
  const bills = history(rawBills, 500, "billId", start, end).map((b) => ({
    ...b,
    coin: symbol(b.coin),
  }));
  return rows.map((row) => {
    try {
      return { ...row, costUsdt: basis(row, fills, bills) };
    } catch {
      return { ...row, costUsdt: null };
    }
  });
}
