import { flowStreak, net15, walkBack, type IbitSnapshot } from "../ibit.ts";
import type { FeedCache } from "../cache.ts";

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
function number(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
// Farside flow figures are USD millions. BTC and price fields are unscaled.
function usd(value: unknown) {
  const n = number(value);
  return n === null ? null : Math.round(n * 1e6);
}
function dated(rows: unknown) {
  const byDate = new Map<string, Record<string, unknown>>();
  if (Array.isArray(rows))
    for (const entry of rows) {
      const row = record(entry);
      const date = row.date;
      if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date))
        continue;
      const day = new Date(date);
      if (
        !Number.isFinite(day.getTime()) ||
        day.toISOString().slice(0, 10) !== date ||
        [0, 6].includes(day.getUTCDay())
      )
        continue;
      byDate.set(date, row);
    }
  return byDate;
}

function flow(
  date: string,
  row: Record<string, unknown>,
  tracker: Record<string, unknown> | undefined,
) {
  const dollars = usd(row.IBIT ?? record(row.perFund).IBIT);
  const raw = record(tracker?.rawBtc ?? row.rawBtc);
  const status = raw.ibitStatus;
  const reported = number(raw.ibit);
  if (
    reported !== null &&
    (status == null || status === "reported" || status === "estimated")
  ) {
    return {
      date,
      usd: dollars,
      btc: reported,
      estimated: status === "estimated",
    };
  }
  // Respect explicit gaps. Only derive missing BTC when same-day USD and
  // price are available, never from a current quote or an adjacent day.
  const price = number(row.btcPrice);
  const btc =
    status == null && dollars !== null && price !== null && price > 0
      ? dollars / price
      : null;
  return { date, usd: dollars, btc, estimated: btc !== null };
}

export function parseIbit(raw: unknown): IbitSnapshot | null {
  const feed = record(raw);
  const history = dated(feed.flows);
  const tracker = dated(feed.ibit_tracker_coinglass);
  const dates = [...history.keys()].sort();
  const latest = dates.at(-1);
  if (!latest) return null;
  const last = history.get(latest)!;
  const aligned = feed.latest_date === latest;
  const rows = dates.map((date) =>
    flow(date, history.get(date)!, tracker.get(date)),
  );
  if (!rows.slice(-30).some((row) => row.usd !== null || row.btc !== null))
    return null;
  const anchor =
    number(last.ibitHoldingsBtc) ??
    (aligned ? number(feed.ibit_holdings) : null);
  const holdings = anchor !== null && anchor >= 0 ? anchor : null;
  const days = walkBack(rows.slice(-30), holdings);
  const snapshot =
    (aligned ? number(feed.btc_price) : null) ?? number(last.btcPrice);
  const price = snapshot !== null && snapshot > 0 ? snapshot : null;
  const total = number(feed.total_etf_btc);
  // Two independently rounded whole-BTC balances can differ by up to 1 BTC.
  const excessBtc =
    aligned &&
    total !== null &&
    total >= 0 &&
    holdings !== null &&
    holdings - total > 1
      ? holdings - total
      : null;
  // A missing ticker can disappear from the last row while reports arrive.
  const symbols = new Set(["IBIT"]);
  for (const day of days)
    for (const symbol of Object.keys(record(history.get(day.date)?.perFund)))
      if (/^[A-Z][A-Z0-9.-]{0,11}$/.test(symbol)) symbols.add(symbol);
  const latestBtc = record(tracker.get(latest)?.rawBtc ?? last.rawBtc);
  const funds = [...symbols].map((symbol) => {
    const amount =
      symbol === "IBIT" ? days.at(-1)!.usd : usd(record(last.perFund)[symbol]);
    // Numeric zero alone cannot establish whether a fund reported. Only IBIT
    // carries an independent report flag and a corresponding BTC amount.
    const confirmedZero =
      symbol === "IBIT" &&
      latestBtc.ibitStatus === "reported" &&
      latestBtc.ibit === 0;
    return { symbol, usd: amount === 0 && !confirmedZero ? null : amount };
  });
  funds.sort(
    (a, b) =>
      Math.abs(b.usd ?? 0) - Math.abs(a.usd ?? 0) ||
      Number(a.usd === null) - Number(b.usd === null),
  );
  const generated =
    typeof feed.generated_at === "string" ? Date.parse(feed.generated_at) : NaN;
  return {
    days,
    funds,
    price,
    combined: usd(last.totalNetFlow),
    generatedAt: Number.isFinite(generated) ? generated : null,
    inconsistent: excessBtc !== null,
    excessBtc,
    aum: holdings !== null && price !== null ? holdings * price : null,
    streak: flowStreak(rows),
    net: net15(days),
  };
}

export function ibitFeed(cache: FeedCache, request: typeof fetch = fetch) {
  return cache.read(
    "ibit:v2",
    3600,
    () =>
      request("https://btcfundflows.com/data/etf-flows.json", {
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
        headers: { accept: "application/json" },
      }),
    parseIbit,
    "btcfundflows",
  );
}
