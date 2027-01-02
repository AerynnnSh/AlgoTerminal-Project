import "server-only";
import { redisCommand } from "./server/redis";
import { FeedCache, type Feed } from "./cache";
import { rankSectors, withLeaders } from "./sectors";
import { ranges } from "./markets";
import {
  categories,
  detail,
  fx,
  globalMarket,
  markets,
  series,
  trends,
  validId,
} from "./normalize";

// Separate route bundles in the same Node process can share one cache.
const runtime = globalThis as typeof globalThis & {
  algoMarketCache?: FeedCache;
};
export const cache = (runtime.algoMarketCache ??= new FeedCache(
  redisCommand(),
));
const base = "https://api.coingecko.com/api/v3";
const fxUrl = "https://open.er-api.com/v6/latest/USD";

function get<T>(
  path: string,
  seconds: number,
  parse: (raw: unknown) => T | null,
) {
  return cache.read(
    path,
    seconds,
    () =>
      fetch(path === fxUrl ? path : base + path, {
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
        headers: { accept: "application/json" },
      }),
    parse,
    path === fxUrl ? "fx" : "gecko",
  );
}
const marketPath =
  "/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=100&page=1&sparkline=true&price_change_percentage=1h,24h,7d";

export function marketSnapshot() {
  return get(marketPath, 120, markets);
}

export function dashboard(feed: string, ids: string | null) {
  switch (feed) {
    case "global":
      return get("/global", 120, globalMarket);
    case "trending":
      return get("/search/trending", 900, trends);
    case "fx":
      return get(fxUrl, 900, fx);
    case "market": {
      if (ids === null) return marketSnapshot();
      if (ids.split(",").length > 100 || !ids.split(",").every(validId)) return;
      return get(
        marketPath +
          (ids ? "&ids=" + [...new Set(ids.split(","))].sort().join(",") : ""),
        120,
        markets,
      );
    }
  }
}
export function coin(id: string) {
  return get(
    "/coins/" +
      id +
      "?localization=false&tickers=false&community_data=false&developer_data=false&sparkline=false",
    300,
    (raw) => {
      const data = detail(raw);
      return data?.id === id ? data : null;
    },
  );
}

export function chart(id: string, days: number, mode: string) {
  if (!ranges.some((d) => d === days) || (mode !== "area" && mode !== "candle"))
    return;
  const candle = mode === "candle";
  // 7/30/90 day price responses have hourly samples. The 7 and 30 day
  // OHLC endpoints both return four-hour candles. Never derive OHLC from prices.
  const window = days === 7 || days === 30 ? (candle ? 30 : 90) : days;
  return get(
    "/coins/" +
      id +
      "/" +
      (candle ? "ohlc" : "market_chart") +
      "?vs_currency=usd&days=" +
      window,
    300,
    (raw) => series(raw, candle),
  ).then((feed) => {
    if (!feed.data || days === window) return feed;
    const cutoff = feed.data.at(-1)!.time - days * 86_400_000;
    const data = feed.data.filter((point) => point.time > cutoff);
    if (data.length < 2)
      return { ...feed, data: null, error: "No data" as const };
    return { ...feed, data };
  });
}

export async function similar(id: string) {
  const info = await coin(id);
  const names = info.data?.categories;
  if (!names?.length)
    return { ...info, data: null, error: info.error ?? "No data" } as const;
  const index = await get("/coins/categories/list", 86400, categories);
  const candidates =
    id === "bitcoin"
      ? names.filter((name) =>
          /proof of work|sha-256|store of value/i.test(name),
        )
      : names.filter(
          (name) => !/portfolio|ecosystem|holdings|index|top \d+/i.test(name),
        );
  const category = candidates
    .map((name) => index.data?.find((item) => item.name === name))
    .find(Boolean);
  if (!category)
    return { ...index, data: null, error: index.error ?? "No data" } as const;
  const peers = await get(
    "/coins/markets?vs_currency=usd&category=" +
      category.id +
      "&order=market_cap_desc&per_page=10&page=1&sparkline=false",
    900,
    markets,
  );
  const rows = peers.data?.filter((a) => a.id !== id).slice(0, 4);
  return {
    ...peers,
    retryAt: peers.retryAt ?? info.retryAt ?? index.retryAt,
    error:
      peers.error ??
      info.error ??
      index.error ??
      (rows?.length ? null : ("No data" as const)),
    data: rows?.length ? { category: category.name, rows } : null,
  };
}

// A restricted scan or a venue-by-venue timeout report is an availability
// result. Keep data null and preserve the error and retry deadline. Other
// gateway failures and rate limits keep their normal HTTP status.
export function sampleReply(feed: Feed<unknown>) {
  const venueTimeout = feed.error === "Timeout" && !!feed.venueStatus?.length;
  if ((feed.error === "Restricted" || venueTimeout) && feed.data === null)
    return Response.json(feed, { headers: { "Cache-Control": "no-store" } });
  return reply(feed);
}

export function reply(feed?: Feed<unknown>) {
  if (!feed)
    return Response.json({ error: "Invalid request" }, { status: 400 });
  const status =
    feed.data != null ? 200 : feed.error === "Rate limited" ? 429 : 502;
  return Response.json(feed, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function sectorRotation() {
  const feed = await get("/coins/categories", 900, rankSectors);
  if (!feed.data) return { ...feed, data: null };
  const ids = [...new Set(feed.data.flatMap((row) => row.ids))].sort();
  // One public batch for all leaders. Never promote stale/missing quotes to fresh chips.
  const quotes =
    ids.length && !feed.error
      ? await get(
          "/coins/markets?vs_currency=usd&per_page=50&sparkline=false&ids=" +
            ids.join(","),
          900,
          markets,
        )
      : null;
  return {
    ...feed,
    data: withLeaders(feed.data, quotes?.error ? [] : (quotes?.data ?? [])),
  };
}
