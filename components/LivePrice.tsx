"use client";

import { useEffect, useRef, useState } from "react";
import type { CoinData } from "@/types/coin";
import { formatPrice, type CurrencyCode } from "@/lib/currency";
import { useBinanceTicks } from "@/lib/useBinanceTicks";

interface LivePriceProps {
  coinId: string;
  symbol: string;
  fallbackPrice: number;
  currency: CurrencyCode;
}

/**
 * Harga di header detail koin.
 *
 * Sumber utama Binance WebSocket (per detik). Kalau WebSocket tidak terjangkau
 * (mis. diblokir di suatu region), nilai SSE /api/stream dipakai sebagai
 * cadangan, lalu harga SSR sebagai cadangan terakhir.
 */
export default function LivePrice({
  coinId,
  symbol,
  fallbackPrice,
  currency,
}: LivePriceProps) {
  const { ticks, status } = useBinanceTicks([symbol]);
  const tick = ticks[symbol.toUpperCase()];

  const [wsPrice, setWsPrice] = useState<number | null>(null);
  const [ssePrice, setSsePrice] = useState<number | null>(null);
  const [direction, setDirection] = useState<"up" | "down" | null>(null);

  // Rasio currency aktif terhadap USDT, dikalibrasi sekali dari harga SSR.
  // Harga SSR sudah dalam currency yang dipilih, harga Binance dalam USDT.
  const rate = useRef<number | null>(null);
  const previous = useRef(fallbackPrice);

  useEffect(() => {
    if (!tick) return;

    if (rate.current == null) {
      rate.current = tick.priceUsd > 0 ? fallbackPrice / tick.priceUsd : 1;
    }
    setWsPrice(tick.priceUsd * rate.current);
  }, [tick, fallbackPrice]);

  // Cadangan: stream katalog dari server.
  useEffect(() => {
    const source = new EventSource(`/api/stream?currency=${currency}`);

    source.addEventListener("tick", (event: MessageEvent) => {
      try {
        const payload = JSON.parse(event.data) as { coins?: CoinData[] };
        const upper = symbol.toUpperCase();
        // Id bisa berbeda antar penyedia data (failover), jadi simbol dipakai
        // sebagai cadangan pencocokan.
        const match =
          payload.coins?.find((coin) => coin.id === coinId) ??
          payload.coins?.find((coin) => coin.symbol.toUpperCase() === upper);
        if (!match) return;

        const next = Number(match.current_price ?? 0);
        if (next > 0) setSsePrice(next);
      } catch {
        // payload rusak: abaikan
      }
    });

    return () => source.close();
  }, [coinId, symbol, currency]);

  const value = wsPrice ?? ssePrice ?? fallbackPrice;

  // Kilat warna singkat supaya arah gerak terlihat tanpa berkedip terus.
  useEffect(() => {
    if (value === previous.current) return;

    setDirection(value > previous.current ? "up" : "down");
    previous.current = value;

    const timer = setTimeout(() => setDirection(null), 700);
    return () => clearTimeout(timer);
  }, [value]);

  return (
    <div className="flex items-center justify-start md:justify-end gap-2">
      <span
        className={`text-3xl md:text-5xl font-bold font-mono tracking-tighter tabular-nums transition-colors duration-300 ${
          direction === "up"
            ? "text-emerald-500"
            : direction === "down"
              ? "text-rose-500"
              : "text-foreground"
        }`}
      >
        {formatPrice(value, currency)}
      </span>
      {status === "live" && (
        <span
          className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse mt-6"
          title="Harga live dari Binance WebSocket"
        />
      )}
    </div>
  );
}
