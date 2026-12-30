// Snapshot pasar bersama untuk semua koneksi SSE dan API route.
// Tanpa ini, setiap tab browser punya poller sendiri dan CoinGecko
// langsung kena rate limit.

import {
  getGlobal,
  getTopCoins,
  type CoinMarket,
  type GlobalData,
} from "@/lib/api";
import type { CurrencyCode } from "@/lib/currency";

export interface Snapshot {
  coins: CoinMarket[] | null;
  global: GlobalData | null;
  currency: CurrencyCode;
  updatedAt: number;
  stale: boolean;
}

// Harga tick sudah ditangani WebSocket di browser, jadi snapshot katalog
// cukup diperbarui sekali semenit. Ini yang menekan konsumsi kuota aggregator.
const TTL_MS = 60_000;
const snapshots = new Map<CurrencyCode, Snapshot>();
const pending = new Map<CurrencyCode, Promise<Snapshot>>();

export async function getSnapshot(currency: CurrencyCode): Promise<Snapshot> {
  const existing = snapshots.get(currency);
  if (existing && Date.now() - existing.updatedAt < TTL_MS) return existing;

  const running = pending.get(currency);
  if (running) return running;

  const task = (async (): Promise<Snapshot> => {
    const [coins, global] = await Promise.all([
      getTopCoins(currency),
      getGlobal(),
    ]);

    const previous = snapshots.get(currency);

    if (!coins && previous) {
      // Upstream gagal: pertahankan snapshot lama, tandai stale.
      return { ...previous, stale: true };
    }

    const snapshot: Snapshot = {
      coins: coins ?? null,
      global: global ?? previous?.global ?? null,
      currency,
      updatedAt: Date.now(),
      stale: false,
    };

    if (snapshot.coins) snapshots.set(currency, snapshot);
    return snapshot;
  })().finally(() => {
    pending.delete(currency);
  });

  pending.set(currency, task);
  return task;
}

/** Snapshot terakhir yang masih tersimpan, tanpa memicu request. */
export function peekSnapshot(currency: CurrencyCode): Snapshot | null {
  return snapshots.get(currency) ?? null;
}
