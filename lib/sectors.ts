import type { Asset } from "./markets.ts";
import { validId } from "./normalize.ts";
export const sectors = new Map([
  ["artificial-intelligence", "AI"],
  ["ai-agents", "AI Agents"],
  ["decentralized-finance-defi", "DeFi"],
  ["real-world-assets-rwa", "RWA"],
  ["meme-token", "Memes"],
  ["layer-2", "Layer 2"],
  ["layer-1", "Layer 1"],
  ["gaming", "Gaming"],
  ["depin", "DePIN"],
  ["liquid-staking", "Liquid Staking"],
  ["decentralized-exchange", "DEX"],
  ["decentralized-perpetuals", "Perps"],
  ["privacy", "Privacy"],
  ["oracle", "Oracles"],
]);
const numeric = (x: unknown) =>
  typeof x === "number" && Number.isFinite(x) ? x : null;
export function rankSectors(raw: unknown) {
  if (!Array.isArray(raw)) return null;
  const seen = new Set<string>();
  const results = raw.flatMap((item: unknown) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    const id = row.id;
    if (typeof id !== "string" || !sectors.has(id) || seen.has(id)) return [];
    seen.add(id);
    const ids = Array.isArray(row.top_3_coins_id)
      ? row.top_3_coins_id
          .filter(
            (v: unknown): v is string => typeof v === "string" && validId(v),
          )
          .slice(0, 3)
      : [];
    return [
      {
        id,
        name: sectors.get(id)!,
        change: numeric(row.market_cap_change_24h),
        cap: numeric(row.market_cap),
        volume: numeric(row.volume_24h),
        ids,
      },
    ];
  });
  if (raw.length && !results.length) return null;
  return results.sort((a, b) =>
    a.change === null || b.change === null
      ? Number(a.change === null) - Number(b.change === null)
      : b.change - a.change,
  );
}
export type Sector = NonNullable<ReturnType<typeof rankSectors>>[number] & {
  leaders: Pick<Asset, "id" | "name" | "image" | "symbol" | "day">[];
};
export function withLeaders(
  ranking: NonNullable<ReturnType<typeof rankSectors>>,
  quotes: Asset[],
): Sector[] {
  const index = new Map(quotes.map((q) => [q.id, q]));
  return ranking.map((row) => ({
    ...row,
    leaders: row.ids.flatMap((id) => {
      const q = index.get(id);
      return q
        ? [{ id, name: q.name, image: q.image, symbol: q.symbol, day: q.day }]
        : [];
    }),
  }));
}
