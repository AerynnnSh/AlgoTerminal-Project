import type { Asset, Value } from "./markets.ts";
import type { Feed } from "./cache.ts";

export type Venue = "Binance" | "OKX" | "Bitget";
export type Contract = {
  symbol: string;
  rate: Value; // percentage points per actual funding interval
  hours: Value;
  oi: Value; // OKX reports USD, Binance and Bitget report USDT notional
  change: Value;
  ratio: Value;
};
export type VenueFeed = Feed<Contract[]> & { venue: Venue };
export type FundingRow = Pick<
  Asset,
  "id" | "symbol" | "name" | "image" | "price" | "day" | "rank"
> & {
  rate: Value;
  hours: Value;
  funding: Value;
  oi: Value;
  change: Value;
  ratio: Value;
  long: Value;
  source: { funding: Venue | null; oi: Venue | null; ratio: Venue | null };
  fetchedAt: number | null;
  stale: boolean;
};
export type FundingSort = "cap" | "funding" | "oi";

export function signal({
  funding: f,
  change: o,
  day: p,
}: Pick<FundingRow, "funding" | "change" | "day">) {
  if (o !== null && o >= 3) {
    if (f !== null && f >= 0.05) return "Longs piling in";
    if (f !== null && f <= -0.05) return "Shorts piling in";
    if (p !== null && p > 0) return "New money entering";
  }
  if (o !== null && o <= -3 && p !== null) {
    if (p < 0) return "Shorts covering";
    if (p > 0) return "Longs exiting";
  }
  if (f !== null && f >= 0.1) return "Extreme long funding";
  if (f !== null && f <= -0.1) return "Extreme short funding";
  return "Balanced";
}
export function severity(rate: Value) {
  const magnitude = Math.abs(rate ?? 0);
  return magnitude >= 0.1 ? "EXTREME" : magnitude >= 0.05 ? "ELEVATED" : null;
}
export function filterFunding(
  rows: FundingRow[],
  search: string,
  sort: FundingSort,
  extreme: boolean,
) {
  const q = search.trim().toLowerCase();
  const filtered = rows.filter(
    (row) =>
      (!extreme || severity(row.funding) === "EXTREME") &&
      [row.name, row.symbol].some((s) => s.toLowerCase().includes(q)),
  );
  if (sort === "cap") return filtered;
  const score = (row: FundingRow) =>
    sort === "oi"
      ? (row.oi ?? -1)
      : row.funding === null
        ? -1
        : Math.abs(row.funding);
  return filtered.sort((a, b) => score(b) - score(a));
}

// Only the highest-ranked exact symbol can own a contract. Never strip wrapped
// prefixes or guess exchange multipliers. Keep unmatched assets in the table.
export function universe(assets: Asset[]) {
  const seen = new Set<string>();
  return assets
    .slice(0, 40)
    .map(({ id, name, symbol, image, price, day, rank }, index) => {
      const mapped =
        /^[A-Z0-9]{1,25}$/.test(symbol) &&
        !seen.has(symbol) &&
        symbol !== "USDT";
      seen.add(symbol);
      return {
        asset: { id, name, symbol, image, price, day, rank },
        mapped,
        enrich: index < 25,
      };
    });
}
export function combine(
  assets: Asset[],
  feeds: VenueFeed[],
  now: number,
): FundingRow[] {
  const usdt = assets.find(
    (a) => a.id === "tether" && a.symbol === "USDT",
  )?.price;
  const stale = (feed: VenueFeed) => !!feed.error || feed.expiresAt <= now;
  const ordered = [...feeds].sort(
    (a, b) => Number(stale(a)) - Number(stale(b)),
  );
  return universe(assets).map(({ asset, mapped, enrich }) => {
    const choices = mapped
      ? ordered.flatMap((feed) => {
          const c = feed.data?.find((x) => x.symbol === asset.symbol);
          return c ? [{ feed, c }] : [];
        })
      : [];
    const funding = choices.find(
      ({ c }) => c.rate !== null && c.hours !== null,
    );
    const oi = choices.find(
      ({ c, feed }) => c.oi !== null && (feed.venue === "OKX" || usdt),
    );
    const ratio = enrich
      ? choices.find(({ c }) => c.ratio !== null)
      : undefined;
    const used = [funding, oi, ratio].flatMap((x) => (x ? [x.feed] : []));
    const rate = funding?.c.rate ?? null,
      hours = funding?.c.hours ?? null;
    const r = ratio?.c.ratio ?? null;
    return {
      ...asset,
      rate,
      hours,
      funding: rate !== null && hours ? (rate * 8) / hours : null,
      oi:
        oi && oi.c.oi !== null
          ? oi.c.oi * (oi.feed.venue === "OKX" ? 1 : usdt!)
          : null,
      change: enrich ? (oi?.c.change ?? null) : null,
      ratio: r,
      long: r === null ? null : (100 * r) / (1 + r),
      source: {
        funding: funding?.feed.venue ?? null,
        oi: oi?.feed.venue ?? null,
        ratio: ratio?.feed.venue ?? null,
      },
      fetchedAt: used.length
        ? Math.min(...used.map((f) => f.updatedAt!))
        : null,
      stale: used.some(stale),
    };
  });
}
