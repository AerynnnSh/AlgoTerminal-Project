// Server-side helper untuk Binance. Dipisah dari lib/binance.ts supaya
// modul yang diimpor client tetap bebas dari fetch.

import { BINANCE_REST, baseAssetOf } from "@/lib/binance";

const TTL_MS = 3_600_000;

let cached: { at: number; assets: Set<string> } | null = null;
let pending: Promise<Set<string>> | null = null;

/**
 * Base asset USDT yang benar-benar diperdagangkan.
 *
 * Dipakai untuk menyaring stream: satu nama stream yang tidak ada bisa
 * memutus seluruh koneksi combined stream, jadi kita validasi dulu.
 * `ticker/price` (159 KB) dipilih daripada `exchangeInfo` (17 MB).
 */
export async function getTradableAssets(): Promise<Set<string>> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.assets;
  if (pending) return pending;

  const task = (async (): Promise<Set<string>> => {
    try {
      const res = await fetch(`${BINANCE_REST}/api/v3/ticker/price`, {
        next: { revalidate: 3600 },
        headers: { accept: "application/json" },
      });
      if (!res.ok) throw new Error(`Binance ticker/price -> ${res.status}`);

      const rows = (await res.json()) as { symbol?: string }[];
      const assets = new Set<string>();
      for (const row of rows) {
        const base = baseAssetOf(String(row?.symbol ?? ""));
        if (base) assets.add(base);
      }

      if (assets.size === 0) throw new Error("daftar simbol kosong");
      cached = { at: Date.now(), assets };
      return assets;
    } catch {
      return cached?.assets ?? new Set<string>();
    } finally {
      pending = null;
    }
  })();

  pending = task;
  return task;
}
