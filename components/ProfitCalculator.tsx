"use client";

import { useState, useEffect } from "react";
import { Calculator, ArrowRight } from "lucide-react";
import { formatPrice, CURRENCIES, type CurrencyCode } from "@/lib/currency";

interface ProfitCalculatorProps {
  currentPrice: number;
  symbol: string;
  currency?: CurrencyCode;
}

// Simulator skenario: berapa untung kalau harga bergerak ke target.
export default function ProfitCalculator({
  currentPrice,
  symbol,
  currency = "usd",
}: ProfitCalculatorProps) {
  const [investment, setInvestment] = useState<string>("100"); // Default invest 100 (mata uang aktif)
  const [buyPrice, setBuyPrice] = useState<string>(currentPrice.toString());
  const [sellPrice, setSellPrice] = useState<string>(
    (currentPrice * 1.1).toString(),
  ); // Default target +10%

  const [profit, setProfit] = useState<number>(0);
  const [percentage, setPercentage] = useState<number>(0);

  const config = CURRENCIES[currency];

  // Reset harga beli/jual saat koin atau currency berganti
  useEffect(() => {
    setBuyPrice(currentPrice.toString());
    setSellPrice((currentPrice * 1.1).toString());
  }, [currentPrice, currency]);

  // Logic Hitung
  useEffect(() => {
    const investVal = parseFloat(investment) || 0;
    const buyVal = parseFloat(buyPrice) || 0;
    const sellVal = parseFloat(sellPrice) || 0;

    if (buyVal === 0) return;

    const amountOfCoins = investVal / buyVal;
    const futureValue = amountOfCoins * sellVal;
    setProfit(futureValue - investVal);
    setPercentage(((sellVal - buyVal) / buyVal) * 100);
  }, [investment, buyPrice, sellPrice]);

  const inputClass =
    "w-full bg-background border border-border rounded p-2 focus:outline-none focus:border-primary transition-colors font-mono tabular-nums";

  return (
    <div className="p-6 rounded-xl border border-border bg-card shadow-sm h-full">
      <div className="flex items-center justify-between gap-2 mb-6 text-primary">
        <div className="flex items-center gap-2">
          <Calculator size={20} />
          <h3 className="font-mono font-bold tracking-wider uppercase">
            {"/// SCENARIO_SIMULATOR"}
          </h3>
        </div>
        <span className="text-[10px] font-mono px-2 py-1 rounded border border-primary/30 text-primary">
          {config.label}
        </span>
      </div>

      <div className="space-y-4 font-mono text-sm">
        {/* Input: Investment */}
        <div>
          <label className="block text-muted-foreground text-xs uppercase mb-1">
            Investment ({config.label})
          </label>
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">
              {config.symbol}
            </span>
            <input
              type="number"
              value={investment}
              onChange={(e) => setInvestment(e.target.value)}
              className={`${inputClass} pl-9`}
            />
          </div>
        </div>

        {/* Grid: Buy & Sell Price */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-muted-foreground text-xs uppercase mb-1">
              Buy Price ({config.label})
            </label>
            <input
              type="number"
              value={buyPrice}
              onChange={(e) => setBuyPrice(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-muted-foreground text-xs uppercase mb-1">
              Sell Target ({config.label})
            </label>
            <input
              type="number"
              value={sellPrice}
              onChange={(e) => setSellPrice(e.target.value)}
              className={inputClass}
            />
          </div>
        </div>

        {/* Quick targets */}
        <div className="flex flex-wrap items-center gap-2 text-[10px]">
          <ArrowRight size={12} className="text-muted-foreground" />
          {[5, 10, 25, 50].map((pct) => (
            <button
              key={pct}
              onClick={() =>
                setSellPrice(
                  String(parseFloat(buyPrice || "0") * (1 + pct / 100)),
                )
              }
              className="px-2 py-1 rounded border border-border text-muted-foreground hover:border-primary hover:text-primary transition-colors"
            >
              +{pct}%
            </button>
          ))}
          <button
            onClick={() => setSellPrice(buyPrice)}
            className="px-2 py-1 rounded border border-border text-muted-foreground hover:border-rose-500 hover:text-rose-500 transition-colors"
          >
            Breakeven
          </button>
        </div>
      </div>

      {/* Result Box */}
      <div className="mt-6 p-4 rounded bg-muted/30 border border-border border-dashed">
        <div className="flex justify-between items-center mb-2">
          <span className="text-xs text-muted-foreground uppercase font-mono">
            Est. Profit/Loss · {symbol.toUpperCase()}
          </span>
          <span
            className={`text-xs font-bold px-2 py-1 rounded tabular-nums ${
              percentage >= 0
                ? "text-emerald-500 bg-emerald-500/10"
                : "text-rose-500 bg-rose-500/10"
            }`}
          >
            {percentage >= 0 ? "+" : ""}
            {percentage.toFixed(2)}%
          </span>
        </div>

        <div
          className={`text-2xl font-bold font-mono tracking-tight tabular-nums ${
            profit >= 0 ? "text-emerald-500" : "text-rose-500"
          }`}
        >
          {profit >= 0 ? "+" : "-"}
          {formatPrice(Math.abs(profit), currency)}
        </div>

        <div className="mt-2 text-xs text-muted-foreground flex items-center gap-1">
          <span>Target:</span>
          <span className="text-foreground font-bold tabular-nums">
            {formatPrice(parseFloat(sellPrice || "0"), currency)}
          </span>
        </div>
      </div>
    </div>
  );
}
