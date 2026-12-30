// Binance public market data: tanpa API key, tanpa kuota bulanan.
//
// Ini lapisan HARGA saja. Binance tidak punya peringkat market cap, deskripsi
// koin, atau statistik pasar global, jadi metadata tetap diambil dari
// aggregator (lihat lib/api.ts). Pembagian ini yang membuat konsumsi kuota
// aggregator turun drastis: harga tidak perlu di-poll sama sekali.
//
// File ini sengaja bebas dari fetch supaya aman diimpor client.

export const BINANCE_REST = "https://data-api.binance.vision";
export const BINANCE_WS = "wss://data-stream.binance.vision";

/**
 * Binance membatasi 1024 stream per koneksi. Kita potong jauh di bawah itu
 * karena nama stream dirangkai di URL; 150 stream sudah ~3 KB.
 */
export const STREAMS_PER_CONNECTION = 150;

/**
 * Sebagian koin diperdagangkan dalam kelipatan (PEPE -> 1000PEPEUSDT).
 * Harga stream harus dibagi lagi supaya cocok dengan harga per koin.
 */
const MULTIPLIERS: [string, number][] = [
  ["1000000", 1_000_000],
  ["1000", 1_000],
  ["1M", 1_000_000],
];

export interface StreamPlan {
  /** Simbol yang dipakai aplikasi, mis. "PEPE" */
  symbol: string;
  /** Base asset Binance, mis. "1000PEPE" */
  base: string;
  /** Pembagi harga karena kontrak memakai kelipatan */
  divisor: number;
}

/** Cari pasangan USDT yang benar-benar ada untuk sebuah simbol. */
export function planStream(
  symbol: string,
  tradable: Set<string>,
): StreamPlan | null {
  const upper = symbol.toUpperCase();
  if (tradable.has(upper)) return { symbol: upper, base: upper, divisor: 1 };

  for (const [prefix, divisor] of MULTIPLIERS) {
    const base = `${prefix}${upper}`;
    if (tradable.has(base)) return { symbol: upper, base, divisor };
  }
  return null;
}

/** "BTC" -> "btcusdt@miniTicker" */
export function streamName(base: string): string {
  return `${base.toLowerCase()}usdt@miniTicker`;
}

/** "1000PEPEUSDT" -> "1000PEPE" */
export function baseAssetOf(pair: string): string | null {
  const upper = pair.toUpperCase();
  return upper.endsWith("USDT") ? upper.slice(0, -4) : null;
}

/**
 * Interval klines yang masuk akal untuk sebuah rentang chart.
 * Batas `limit` Binance adalah 1000 candle.
 */
export function klinePlan(days: number | "max"): {
  interval: string;
  limit: number;
} {
  if (days === 1) return { interval: "5m", limit: 288 };
  if (typeof days === "number" && days <= 7) return { interval: "1h", limit: 168 };
  if (typeof days === "number" && days <= 30)
    return { interval: "4h", limit: 180 };
  if (typeof days === "number" && days <= 90)
    return { interval: "4h", limit: 540 };
  if (typeof days === "number" && days <= 365)
    return { interval: "1d", limit: 365 };
  return { interval: "1w", limit: 1000 };
}
