"use client";

// Harga tick-by-tick langsung dari Binance WebSocket publik.
//
// Kenapa dari browser, bukan lewat server:
//  - WebSocket tidak terkena CORS
//  - tidak butuh proses long-running (aman untuk serverless)
//  - tidak menambah beban server sama sekali
//
// Semua pesan dikumpulkan dulu lalu di-flush sekali per detik. Tanpa itu,
// 100 koin x 1 pesan/detik = 100 render per detik.

import { useEffect, useState } from "react";
import {
  BINANCE_WS,
  STREAMS_PER_CONNECTION,
  baseAssetOf,
  planStream,
  streamName,
  type StreamPlan,
} from "@/lib/binance";

export interface BinanceTick {
  priceUsd: number;
  openUsd: number;
  highUsd: number;
  lowUsd: number;
  quoteVolume: number;
  at: number;
}

export type BinanceTicks = Record<string, BinanceTick>;
export type BinanceStatus = "idle" | "connecting" | "live" | "offline";

const FLUSH_MS = 1000;
const MAX_ATTEMPTS = 6;
/** Koneksi yang bertahan lebih lama dari ini dianggap sehat, bukan diblokir. */
const HEALTHY_MS = 120_000;

let tradablePromise: Promise<Set<string>> | null = null;

function loadTradable(): Promise<Set<string>> {
  if (!tradablePromise) {
    tradablePromise = fetch("/api/binance/symbols")
      .then((res) => (res.ok ? res.json() : { assets: [] }))
      .then(
        (json: { assets?: string[] }) =>
          new Set((json.assets ?? []).map((a) => a.toUpperCase())),
      )
      .catch(() => {
        tradablePromise = null;
        return new Set<string>();
      });
  }
  return tradablePromise;
}

export function useBinanceTicks(symbols: string[]) {
  // Dependensi effect berupa string, bukan array: array baru tiap render akan
  // memicu reconnect terus-menerus.
  const joined = Array.from(
    new Set(symbols.map((s) => s.toUpperCase()).filter(Boolean)),
  )
    .sort()
    .join(",");

  const [ticks, setTicks] = useState<BinanceTicks>({});
  const [status, setStatus] = useState<BinanceStatus>("idle");

  useEffect(() => {
    if (!joined) {
      setStatus("idle");
      return;
    }

    let closed = false;
    const buffer: BinanceTicks = {};
    const sockets: WebSocket[] = [];
    const timers: ReturnType<typeof setTimeout>[] = [];

    const flush = setInterval(() => {
      const keys = Object.keys(buffer);
      if (keys.length === 0) return;

      const next: BinanceTicks = {};
      for (const key of keys) {
        next[key] = buffer[key];
        delete buffer[key];
      }
      setTicks((prev) => ({ ...prev, ...next }));
    }, FLUSH_MS);

    const connect = async () => {
      const tradable = await loadTradable();
      if (closed) return;

      const plans = joined
        .split(",")
        .map((symbol) => planStream(symbol, tradable))
        .filter((plan): plan is StreamPlan => plan !== null);

      if (plans.length === 0) {
        setStatus("offline");
        return;
      }

      const byBase = new Map(plans.map((plan) => [plan.base, plan]));
      setStatus("connecting");

      const open = (chunk: StreamPlan[], attempt: number) => {
        if (closed) return;

        const streams = chunk.map((plan) => streamName(plan.base)).join("/");
        let socket: WebSocket;
        try {
          socket = new WebSocket(`${BINANCE_WS}/stream?streams=${streams}`);
        } catch {
          setStatus("offline");
          return;
        }

        sockets.push(socket);
        let openedAt = 0;

        socket.onopen = () => {
          openedAt = Date.now();
          if (!closed) setStatus("live");
        };

        socket.onmessage = (event: MessageEvent<string>) => {
          try {
            const parsed = JSON.parse(event.data) as { data?: unknown };
            const data = (parsed.data ?? parsed) as Record<string, unknown>;
            if (data?.e !== "24hrMiniTicker") return;

            const base = baseAssetOf(String(data.s ?? ""));
            const plan = base ? byBase.get(base) : undefined;
            if (!plan) return;

            const price = Number(data.c);
            if (!Number.isFinite(price) || price <= 0) return;

            buffer[plan.symbol] = {
              priceUsd: price / plan.divisor,
              openUsd: (Number(data.o) || price) / plan.divisor,
              highUsd: (Number(data.h) || price) / plan.divisor,
              lowUsd: (Number(data.l) || price) / plan.divisor,
              quoteVolume: Number(data.q) || 0,
              at: Date.now(),
            };
          } catch {
            // payload rusak: abaikan, tick berikutnya menyusul
          }
        };

        socket.onclose = () => {
          if (closed) return;

          // Binance memutus koneksi tiap 24 jam. Kalau koneksi hanya sebentar
          // berarti kemungkinan diblokir (region/firewall) -> backoff lalu
          // menyerah, jangan menunggu selamanya.
          const healthy = openedAt > 0 && Date.now() - openedAt > HEALTHY_MS;
          const nextAttempt = healthy ? 0 : attempt + 1;

          if (nextAttempt > MAX_ATTEMPTS) {
            setStatus("offline");
            return;
          }

          const delay = Math.min(500 * 2 ** nextAttempt, 30_000);
          timers.push(setTimeout(() => open(chunk, nextAttempt), delay));
        };

        socket.onerror = () => {
          // onclose selalu menyusul dan menangani percobaan ulang.
        };
      };

      for (let i = 0; i < plans.length; i += STREAMS_PER_CONNECTION) {
        open(plans.slice(i, i + STREAMS_PER_CONNECTION), 0);
      }
    };

    void connect();

    return () => {
      closed = true;
      clearInterval(flush);
      timers.forEach((timer) => clearTimeout(timer));
      sockets.forEach((socket) => {
        try {
          socket.close();
        } catch {
          // sudah tertutup
        }
      });
    };
  }, [joined]);

  return { ticks, status };
}
