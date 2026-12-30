import { CoinData } from "@/types/coin";

// --- Movers strip: koin naik/turun terbesar 24 jam terakhir ---
export interface MoverItem {
  id: string;
  name: string;
  symbol: string;
  image: string;
  price: number;
  change: number;
}

export function getTopMovers(
  coins: CoinData[],
  direction: "gainers" | "losers",
  limit = 3,
): MoverItem[] {
  return coins
    .filter((c) => typeof c.price_change_percentage_24h === "number")
    .sort((a, b) => {
      const diff =
        (b.price_change_percentage_24h ?? 0) -
        (a.price_change_percentage_24h ?? 0);
      return direction === "gainers" ? diff : -diff;
    })
    .slice(0, limit)
    .map((c) => ({
      id: c.id,
      name: c.name,
      symbol: c.symbol.toUpperCase(),
      image: c.image,
      price: c.current_price ?? 0,
      change: c.price_change_percentage_24h ?? 0,
    }));
}
