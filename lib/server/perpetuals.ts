import {
  combine,
  universe,
  type Contract,
  type Venue,
  type VenueFeed,
} from "../derivatives.ts";
import type { Asset } from "../markets.ts";
import type { Feed, FeedCache } from "../cache.ts";

const bases = {
  Binance: "https://fapi.binance.com",
  OKX: "https://www.okx.com/api/v5",
  Bitget: "https://api.bitget.com/api/v2/mix/market",
};
type Fields = Record<string, unknown>;
function obj(x: unknown): Fields {
  return x && typeof x === "object" ? (x as Fields) : {};
}
function list(x: unknown): unknown[] {
  return Array.isArray(x) ? x : [];
}
function number(x: unknown) {
  if (typeof x !== "number" && !(typeof x === "string" && x.trim()))
    return null;
  return Number.isFinite(Number(x)) ? Number(x) : null;
}
function positive(x: unknown) {
  const n = number(x);
  return n !== null && n > 0 ? n : null;
}
function notional(amount: unknown, mark: unknown) {
  const n = number(amount),
    p = positive(mark);
  return n !== null && n >= 0 && p ? n * p : null;
}
function percent(x: unknown) {
  const n = number(x);
  return n === null ? null : Number((n * 100).toPrecision(14));
}
function matching(raw: unknown, key: string, id: string) {
  return obj(list(raw).find((item) => obj(item)[key] === id));
}
export function interestChange(raw: unknown) {
  // Compare base units, not mark-to-market notional. Require exact hourly endpoints.
  const points = list(raw)
    .map((item) => ({
      time: positive(Array.isArray(item) ? item[0] : obj(item).timestamp),
      value: number(Array.isArray(item) ? item[2] : obj(item).sumOpenInterest),
    }))
    .filter((p) => p.time && p.value !== null && p.value >= 0)
    .sort((a, b) => b.time! - a.time!);
  const latest = points[0];
  if (!latest || Date.now() - latest.time! > 2 * 3600000) return null;
  const past = points.find((p) => p.time === latest.time! - 86400000);
  return past?.value
    ? percent((latest.value! - past.value) / past.value)
    : null;
}
type Target = { symbol: string; enrich: boolean };
type Read = (path: string) => Promise<unknown>;

async function batches<T>(
  targets: Target[],
  size: number,
  read: (t: Target) => Promise<T>,
  signal: AbortSignal,
) {
  const rows: T[] = [];
  for (let i = 0; i < targets.length; i += size) {
    if (i && !signal.aborted)
      await new Promise((resolve) => setTimeout(resolve, 120));
    rows.push(...(await Promise.all(targets.slice(i, i + size).map(read))));
  }
  return rows;
}

async function binance(targets: Target[], read: Read, signal: AbortSignal) {
  const [marks, intervals] = await Promise.all([
    read("/fapi/v1/premiumIndex"),
    read("/fapi/v1/fundingInfo"),
  ]);
  const supported = targets.filter(
    (t) => matching(marks, "symbol", t.symbol + "USDT").symbol,
  );
  return batches(
    supported,
    4,
    async ({ symbol, enrich }) => {
      const pair = symbol + "USDT",
        mark = matching(marks, "symbol", pair);
      const custom = matching(intervals, "symbol", pair);
      // Binance lists only contracts adjusted from the standard 8h schedule.
      const hours = Array.isArray(intervals)
        ? positive(custom.fundingIntervalHours ?? 8)
        : null;
      const [interest, history, accounts] = await Promise.all([
        read("/fapi/v1/openInterest?symbol=" + pair),
        enrich
          ? read(
              "/futures/data/openInterestHist?symbol=" +
                pair +
                "&period=1h&limit=25",
            )
          : null,
        enrich
          ? read(
              "/futures/data/globalLongShortAccountRatio?symbol=" +
                pair +
                "&period=1h&limit=1",
            )
          : null,
      ]);
      return {
        symbol,
        rate: hours ? percent(mark.lastFundingRate) : null,
        hours,
        oi: notional(obj(interest).openInterest, mark.markPrice),
        change: interestChange(history),
        ratio: positive(obj(list(accounts)[0]).longShortRatio),
      };
    },
    signal,
  );
}

async function bitget(targets: Target[], read: Read) {
  const [rates, tickers] = await Promise.all([
    read("/current-fund-rate?productType=USDT-FUTURES"),
    read("/tickers?productType=USDT-FUTURES"),
  ]);
  return targets.map(({ symbol }) => {
    const rate = matching(rates, "symbol", symbol + "USDT"),
      ticker = matching(tickers, "symbol", symbol + "USDT");
    const hours = positive(rate.fundingRateInterval);
    return {
      symbol,
      hours,
      rate: hours ? percent(rate.fundingRate) : null,
      oi: notional(ticker.holdingAmount, ticker.markPrice),
      change: null,
      ratio: null,
    };
  });
}

async function okx(targets: Target[], read: Read, signal: AbortSignal) {
  const all = await read("/public/open-interest?instType=SWAP");
  const supported = targets.filter(
    (t) => matching(all, "instId", t.symbol + "-USDT-SWAP").instId,
  );
  return batches(
    supported,
    4,
    async ({ symbol, enrich }) => {
      const id = symbol + "-USDT-SWAP";
      const query = "?instId=" + id + "&period=1H&limit=";
      const [history, accounts] = enrich
        ? await Promise.all([
            read("/rubik/stat/contracts/open-interest-history" + query + "25"),
            read(
              "/rubik/stat/contracts/long-short-account-ratio-contract" +
                query +
                "1",
            ),
          ])
        : [null, null];
      const first = list(list(accounts)[0]);
      return {
        symbol,
        oi: positive(matching(all, "instId", id).oiUsd),
        change: interestChange(history),
        ratio: positive(first[1]),
        hours: null,
        rate: null,
      };
    },
    signal,
  );
}

async function loadVenue(
  venue: Venue,
  targets: Target[],
  request: typeof fetch,
) {
  const signal = AbortSignal.timeout(5500);
  let limited: Response | undefined;
  let restricted = false;
  const read: Read = async (path) => {
    if (limited || restricted || signal.aborted) return null;
    try {
      const r = await request(bases[venue] + path, {
        signal,
        redirect: "error",
        cache: "no-store",
      });
      if (r.status === 429) {
        limited = r;
        return null;
      }
      if (r.status === 451 || r.status === 403) restricted = true;
      if (!r.ok) return null;
      const json: unknown = await r.json();
      if (venue === "Binance") return json;
      const payload = obj(json);
      if (payload.code === "50011" || payload.code === "429")
        limited = new Response(null, { status: 429 });
      return payload.code === (venue === "OKX" ? "0" : "00000")
        ? payload.data
        : null;
    } catch {
      return null;
    }
  };
  const result =
    venue === "Binance"
      ? await binance(targets, read, signal)
      : venue === "OKX"
        ? await okx(targets, read, signal)
        : await bitget(targets, read);
  if (limited) return limited;

  const useful = result.filter(
    (c) => c.rate !== null || c.oi !== null || c.ratio !== null,
  );
  return useful.length
    ? Response.json(useful)
    : new Response(null, {
        status: signal.aborted ? 504 : restricted ? 451 : 502,
      });
}

export async function perpetuals(
  cache: FeedCache,
  assets: Asset[],
  request = fetch,
) {
  const targets = universe(assets)
    .filter((t) => t.mapped)
    .map(({ asset, enrich }) => ({ symbol: asset.symbol, enrich }));
  // Stable keys prevent small rank changes from causing another wave of requests.
  async function venue(name: Venue): Promise<VenueFeed> {
    const feed = await cache.read(
      "perps-v1:" + name,
      300,
      () => loadVenue(name, targets, request),
      (raw) => (Array.isArray(raw) ? (raw as Contract[]) : null),
      name,
    );
    return { ...feed, venue: name };
  }
  const primary = await venue("Binance");
  const feeds = [primary];
  if (
    primary.error ||
    !primary.data?.some((c) => c.rate !== null) ||
    !primary.data.some((c) => c.oi !== null)
  ) {
    feeds.push(...(await Promise.all([venue("OKX"), venue("Bitget")])));
  }
  const rows = combine(assets, feeds, Date.now());
  const sources = new Set(rows.flatMap((row) => Object.values(row.source)));
  const used = feeds.filter((f) => sources.has(f.venue));
  const relevant = used.length ? used : feeds;
  const error =
    relevant.find((f) => f.error === "Rate limited")?.error ??
    relevant.find((f) => f.error)?.error ??
    null;
  const retries = relevant.flatMap((f) => (f.retryAt ? [f.retryAt] : []));
  return {
    venueStatus: feeds.map(({ venue, error }) => ({
      venue,
      status: error ?? ("Available" as const),
    })),
    data: used.length ? { rows, venues: used.map((f) => f.venue) } : null,
    updatedAt: used.length ? Math.min(...used.map((f) => f.updatedAt!)) : null,
    expiresAt: Math.min(...relevant.map((f) => f.expiresAt)),
    error: used.length ? error : (error ?? "No data"),
    retryAt: retries.length ? Math.min(...retries) : undefined,
  } satisfies Feed<unknown>;
}
