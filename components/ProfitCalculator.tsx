"use client";
import { useState } from "react";
import { money, scenario } from "@/lib/markets";
import { Change } from "./MarketUI";

export default function ProfitCalculator({
  price,
  symbol,
}: {
  price: number;
  symbol: string;
}) {
  const [investment, setInvestment] = useState("1000");
  const [customTarget, setTarget] = useState<string | null>(null);
  const target = customTarget ?? String(Number((price * 1.1).toPrecision(8)));
  const result =
    target !== "" ? scenario(Number(investment), price, Number(target)) : null;
  const max = Math.max(price * 3, Number(target) || 0);
  return (
    <section className="panel block-panel simulator">
      <h2>Scenario simulator</h2>
      <p>
        Entry at {money(price, "USD")} per {symbol}
      </p>
      <label>
        Investment (USD)
        <input
          type="number"
          inputMode="decimal"
          step="any"
          min={0}
          value={investment}
          onChange={(e) => setInvestment(e.target.value)}
        />
      </label>
      <label>
        Target price (USD)
        <input
          type="number"
          inputMode="decimal"
          step="any"
          min={0}
          value={target}
          onChange={(e) => setTarget(e.target.value)}
        />
      </label>
      <input
        type="range"
        aria-label="Target price slider"
        min={0}
        max={max}
        step="any"
        value={Math.max(0, Number(target) || 0)}
        onChange={(e) =>
          setTarget(String(Number(Number(e.target.value).toPrecision(8))))
        }
      />
      <div aria-live="polite">
        {result ? (
          <dl className="facts">
            <div>
              <dt>{symbol} amount</dt>
              <dd>
                {result.amount.toLocaleString("en-US", {
                  maximumSignificantDigits: 8,
                })}
              </dd>
            </div>
            <div>
              <dt>Position value</dt>
              <dd>{money(result.value, "USD")}</dd>
            </div>
            <div>
              <dt>Profit / loss</dt>
              <dd className={result.profit >= 0 ? "gain" : "loss"}>
                {result.profit > 0 ? "+" : ""}
                {money(result.profit, "USD")} <Change value={result.change} />
              </dd>
            </div>
          </dl>
        ) : (
          <p>Enter a positive investment and a nonnegative target price.</p>
        )}
      </div>
      <small>
        Hypothetical result before fees and taxes. Not financial advice.
      </small>
    </section>
  );
}
