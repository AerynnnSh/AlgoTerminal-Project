"use client";
import { useState } from "react";
import {
  money,
  scenario,
  targetStep,
  snapTarget,
  inputNumber,
  compactNumber,
  type Currency,
} from "@/lib/markets";
import { Change } from "./MarketUI";
import { useTerminal } from "./Terminal";

function Amount({
  value,
  currency,
  label,
  onChange,
}: {
  value: number;
  currency: Currency;
  label: string;
  onChange: (n: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label>
      {label} ({currency})
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={
          draft ?? (Number.isFinite(value) ? inputNumber(value, currency) : "")
        }
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const raw = e.target.value.replaceAll(",", "");
          if (!/^\d*\.?\d*$/.test(raw)) return;
          setDraft(raw);
          onChange(
            raw === "" || !Number.isFinite(Number(raw)) ? NaN : Number(raw),
          );
        }}
        onBlur={() => setDraft(null)}
      />
    </label>
  );
}

export default function ProfitCalculator({
  price,
  symbol,
}: {
  price: number;
  symbol: string;
}) {
  const { currency, multiplier } = useTerminal();
  // Preserve the position's USD equivalent when changing display currency.
  const [investment, setInvestment] = useState(1000);
  const [targetUsd, setTarget] = useState<number | null>(null);
  const entry = price * multiplier;
  const step = targetStep(entry);
  const target = Number(
    (
      (targetUsd ?? snapTarget(price * 1.1, targetStep(price))) * multiplier
    ).toPrecision(14),
  );
  const result = scenario(investment * multiplier, entry, target);
  const max = Math.ceil(Math.max(entry * 3, target || 0) / step) * step;
  const slide = (n: number) =>
    setTarget(snapTarget(Math.min(max, n), step) / multiplier);
  return (
    <section className="panel block-panel simulator">
      <h2>Scenario simulator</h2>
      <p>
        Entry at {money(entry, currency)} per {symbol}
      </p>
      <Amount
        key={"investment" + currency}
        label="Investment"
        currency={currency}
        value={investment * multiplier}
        onChange={(n) => setInvestment(n / multiplier)}
      />
      <Amount
        key={"target" + currency}
        label="Target price"
        currency={currency}
        value={target}
        onChange={(n) => setTarget(n / multiplier)}
      />
      <input
        type="range"
        aria-label="Target price slider"
        aria-valuetext={money(target, currency)}
        min={0}
        max={max}
        step={snapTarget(target, step) === target ? step : "any"}
        value={target || 0}
        onKeyDown={(e) => {
          const direction = (
            {
              ArrowLeft: -1,
              ArrowDown: -1,
              ArrowRight: 1,
              ArrowUp: 1,
            } as Record<string, number>
          )[e.key];
          if (direction) {
            e.preventDefault();
            slide((target || 0) + direction * step);
          }
        }}
        onChange={(e) => slide(e.target.valueAsNumber)}
      />
      <div aria-live="polite">
        {result ? (
          <dl className="facts">
            <div>
              <dt>{symbol} amount</dt>
              <dd>
                {result.amount >= 1000
                  ? compactNumber(result.amount)
                  : result.amount.toLocaleString("en-US", {
                      maximumSignificantDigits: 8,
                    })}
              </dd>
            </div>
            <div>
              <dt>Position value</dt>
              <dd>{money(result.value, currency, result.value >= 1e6)}</dd>
            </div>
            <div>
              <dt>Profit / loss</dt>
              <dd className={result.profit >= 0 ? "gain" : "loss"}>
                {result.profit > 0 ? "+" : ""}
                {money(
                  result.profit,
                  currency,
                  Math.abs(result.profit) >= 1e6,
                )}{" "}
                <Change value={result.change} />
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
