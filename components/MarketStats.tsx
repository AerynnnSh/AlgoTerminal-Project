"use client";

import { useEffect, useState } from "react";
import { TrendingUp, TrendingDown } from "lucide-react";
import type { CoinData } from "@/types/coin";
import { getTopMovers, type MoverItem } from "@/lib/movers";
import { formatPrice, formatCompact, estimateFromUsd, type CurrencyCode } from "@/lib/currency";

interface MarketStatsProps {
  coins: CoinData[];
  global: GlobalSnapshot | null;
  currency: CurrencyCode;
}

export interface GlobalSnapshot {
  total_market_cap?: Record<string, number>;
  total_volume?: Record<string, number>;
  market_cap_percentage?: Record<string, number>;
  market_cap_change_percentage_24h_usd?: number;
  active_cryptocurrencies?: number;
}

// Global stats dari /global selalu USD; dikonversi dengan rate estimasi.
const showMoney = (usd: number | undefined, currency: CurrencyCode) =>
  usd == null
    ? "—"
    : formatCompact(estimateFromUsd(usd, currency), currency);

export default function MarketStats({
  coins,
  global,
  currency,
}: MarketStatsProps) {
  // Mounted guard: format currency bisa berbeda antara server & client.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const gainers = getTopMovers(coins, "gainers");
  const losers = getTopMovers(coins, "losers");

  const capUsd = global?.total_market_cap?.usd;
  const volUsd = global?.total_volume?.usd;
  const capChange = global?.market_cap_change_percentage_24h_usd;
  const btcDominance = global?.market_cap_percentage?.btc;
  const ethDominance = global?.market_cap_percentage?.eth;

  const symbol = currency.toUpperCase();

  return (
    <section className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
      {/* --- Global snapshot --- */}
      <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
        <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground mb-4">
          {"/// GLOBAL_MARKET"}
        </div>

        <dl className="space-y-3 text-sm font-mono">
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-muted-foreground text-xs">Total Cap</dt>
            <dd className="font-bold text-foreground tabular-nums">
              {showMoney(capUsd, currency)}
              {capChange != null && (
                <span
                  className={`ml-2 text-xs ${
                    capChange >= 0 ? "text-emerald-500" : "text-rose-500"
                  }`}
                >
                  {capChange >= 0 ? "+" : ""}
                  {capChange.toFixed(2)}%
                </span>
              )}
            </dd>
          </div>

          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-muted-foreground text-xs">Volume 24h</dt>
            <dd className="font-bold text-foreground tabular-nums">
              {showMoney(volUsd, currency)}
            </dd>
          </div>

          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-muted-foreground text-xs">BTC / ETH Dom.</dt>
            <dd className="font-bold text-foreground tabular-nums">
              {btcDominance != null ? `${btcDominance.toFixed(1)}%` : "—"}
              <span className="text-muted-foreground mx-1">/</span>
              {ethDominance != null ? `${ethDominance.toFixed(1)}%` : "—"}
            </dd>
          </div>
        </dl>

        {/* Dominance bar */}
        {btcDominance != null && (
          <div className="mt-4 h-1.5 rounded-full bg-muted overflow-hidden flex">
            <div
              className="bg-primary"
              style={{ width: `${btcDominance}%` }}
              title={`BTC ${btcDominance.toFixed(1)}%`}
            />
            {ethDominance != null && (
              <div
                className="bg-purple-500"
                style={{ width: `${ethDominance}%` }}
                title={`ETH ${ethDominance.toFixed(1)}%`}
              />
            )}
          </div>
        )}
      </div>

      {/* --- Top gainers --- */}
      <MoverList
        title="TOP GAINERS (24H)"
        icon={<TrendingUp size={14} className="text-emerald-500" />}
        items={gainers}
        currency={currency}
        mounted={mounted}
        symbol={symbol}
      />

      {/* --- Top losers --- */}
      <MoverList
        title="TOP LOSERS (24H)"
        icon={<TrendingDown size={14} className="text-rose-500" />}
        items={losers}
        currency={currency}
        mounted={mounted}
        symbol={symbol}
      />
    </section>
  );
}

function MoverList({
  title,
  icon,
  items,
  currency,
  mounted,
  symbol,
}: {
  title: string;
  icon: React.ReactNode;
  items: MoverItem[];
  currency: CurrencyCode;
  mounted: boolean;
  symbol: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
      <div className="flex items-center gap-2 text-[10px] font-mono uppercase tracking-widest text-muted-foreground mb-4">
        {icon}
        {title}
        <span className="ml-auto opacity-60">{symbol}</span>
      </div>

      <ul className="space-y-2">
        {items.length === 0 && (
          <li className="text-xs font-mono text-muted-foreground py-3">
            Menunggu data pasar...
          </li>
        )}
        {items.map((item) => (
          <li
            key={item.id}
            className="flex items-center gap-3 text-sm font-mono"
          >
            <img
              src={item.image}
              alt={item.name}
              className="w-5 h-5 rounded-full shrink-0"
            />
            <span className="font-bold text-foreground uppercase w-14 truncate">
              {item.symbol}
            </span>
            <span className="text-muted-foreground tabular-nums text-xs">
              {mounted ? formatPrice(item.price, currency) : "—"}
            </span>
            <span
              className={`ml-auto text-xs font-bold tabular-nums ${
                item.change >= 0 ? "text-emerald-500" : "text-rose-500"
              }`}
            >
              {item.change >= 0 ? "+" : ""}
              {item.change.toFixed(2)}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
