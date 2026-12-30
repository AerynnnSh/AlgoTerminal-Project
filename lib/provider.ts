import "server-only";
import { FeedCache, type Feed } from "./cache";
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
const cache = (runtime.algoMarketCache ??= new FeedCache());
const base = "https://api.coingecko.com/api/v3";
const fxUrl = "https://open.er-api.com/v6/latest/USD";

function get<T>(
  path: string,
  seconds: number,
  parse: (raw: unknown) => T | null,
  refresh = false,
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
    refresh,
  );
}
const marketPath =
  "/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=100&page=1&sparkline=true&price_change_percentage=1h,24h,7d";

export function dashboard(feed: string, refresh: boolean, ids: string | null) {
  switch (feed) {
    case "global":
      return get("/global", 120, globalMarket, refresh);
    case "trending":
      return get("/search/trending", 900, trends, refresh);
    case "fx":
      return get(fxUrl, 900, fx, refresh);
    case "market": {
      if (
        ids !== null &&
        (ids.split(",").length > 100 || !ids.split(",").every(validId))
      )
        return;
      return get(
        marketPath + (ids ? "&ids=" + ids : ""),
        120,
        markets,
        refresh,
      );
    }
  }
}
export function coin(id: string, refresh: boolean) {
  return get(
    "/coins/" +
      id +
      "?localization=false&tickers=false&community_data=false&developer_data=false&sparkline=false",
    300,
    (raw) => {
      const data = detail(raw);
      return data?.id === id ? data : null;
    },
    refresh,
  );
}

export function chart(
  id: string,
  days: number,
  mode: string,
  refresh: boolean,
) {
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
    refresh,
  ).then((feed) => {
    if (!feed.data || days === window) return feed;
    const cutoff = feed.data.at(-1)!.time - days * 86_400_000;
    const data = feed.data.filter((point) => point.time > cutoff);
    if (data.length < 2)
      return { ...feed, data: null, error: "No data" as const };
    return { ...feed, data };
  });
}

export async function similar(id: string, refresh: boolean) {
  const info = await coin(id, false);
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
    refresh,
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
