"use client";

import { useState } from "react";
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartCandlestick, ChartSpline } from "lucide-react";
import { format as date } from "date-fns";
import { sma, ema, intervalLabel } from "@/lib/indicators";
import { ranges, type Point } from "@/lib/markets";
import { useFeed } from "@/lib/useFeed";
import { Status, Waiting } from "./MarketUI";
import { useTerminal } from "./Terminal";

type Row = Point & { sma: number | null; ema: number | null };
function Candle({
  x = 0,
  y = 0,
  width = 0,
  height = 0,
  payload,
}: {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  payload?: Row;
}) {
  if (!payload) return null;
  const { open, close, low, high } = payload;
  if (open == null || low == null || high == null) return null;
  const scale = high > low ? height / (high - low) : 0;
  const color = close >= open ? "var(--gain)" : "var(--loss)";
  const cx = x + width / 2;
  const w = Math.max(1, width * 0.75);
  return (
    <g>
      <line x1={cx} x2={cx} y1={y} y2={y + height} stroke={color} />
      <rect
        x={cx - w / 2}
        width={w}
        height={Math.max(1, Math.abs(close - open) * scale)}
        y={y + (high - Math.max(open, close)) * scale}
        fill={color}
      />
    </g>
  );
}
function Plot({
  points,
  days,
  candle,
  showSma,
  showEma,
}: {
  points: Point[];
  days: number;
  candle: boolean;
  showSma: boolean;
  showEma: boolean;
}) {
  const { format } = useTerminal();
  const closes = points.map((p) => p.close),
    s = sma(closes, 14),
    e = ema(closes, 50);
  const rows = points.map((p, i) => ({
    ...p,
    range: [p.low, p.high],
    sma: s[i],
    ema: e[i],
  }));
  const tick = days === 1 ? "HH:mm" : days === 365 ? "MMM yy" : "d MMM";
  return (
    <>
      <div className="plot">
        <ResponsiveContainer
          width="100%"
          height="100%"
          minWidth={0}
          initialDimension={{ width: 320, height: 220 }}
        >
          <ComposedChart
            data={rows}
            margin={{ left: 4, right: 4, top: 14, bottom: 0 }}
            accessibilityLayer
          >
            <defs>
              <linearGradient id="under" x1="0" x2="0" y1="0" y2="1">
                <stop stopColor="var(--accent)" stopOpacity=".22" />
                <stop offset="1" stopColor="var(--accent)" stopOpacity=".01" />
              </linearGradient>
            </defs>
            <CartesianGrid
              vertical={false}
              stroke="var(--line)"
              strokeDasharray="3 4"
            />
            <XAxis
              dataKey="time"
              tickFormatter={(t) => date(t, tick)}
              minTickGap={days === 7 ? 72 : 36}
              tickMargin={10}
              tickLine={false}
              axisLine={false}
              tick={{ fill: "var(--muted)", fontSize: 11 }}
            />
            <YAxis
              orientation="right"
              width={88}
              tickFormatter={(n) => format(n, true)}
              domain={["auto", "auto"]}
              tickLine={false}
              axisLine={false}
              tick={{ fill: "var(--muted)", fontSize: 10 }}
            />
            <Tooltip
              isAnimationActive={false}
              cursor={{
                stroke: "var(--muted)",
                strokeDasharray: "3 4",
                fill: "var(--tint)",
              }}
              content={({ active, payload }) => {
                const p = payload?.[0]?.payload as Row | undefined;
                return active && p ? (
                  <div className="tip">
                    {date(p.time, "d MMM yyyy, HH:mm")}
                    {candle && (
                      <>
                        <p>Open {format(p.open ?? null)}</p>
                        <p>High {format(p.high ?? null)}</p>
                        <p>Low {format(p.low ?? null)}</p>
                      </>
                    )}
                    <p>
                      {candle ? "Close" : "Price"} {format(p.close)}
                    </p>
                    {showSma && <p>SMA 14 {format(p.sma)}</p>}
                    {showEma && <p>EMA 50 {format(p.ema)}</p>}
                  </div>
                ) : null;
              }}
            />
            {candle ? (
              <Bar
                dataKey="range"
                shape={<Candle />}
                isAnimationActive={false}
              />
            ) : (
              <Area
                type="linear"
                dataKey="close"
                baseValue="dataMin"
                fill="url(#under)"
                fillOpacity={1}
                stroke="var(--accent)"
                strokeWidth={2}
                isAnimationActive={false}
              />
            )}
            {showSma && rows.length > 14 && (
              <Line
                connectNulls={false}
                dataKey="sma"
                stroke="var(--ink)"
                strokeDasharray="6 3"
                dot={false}
                isAnimationActive={false}
              />
            )}
            {showEma && rows.length > 50 && (
              <Line
                connectNulls={false}
                dataKey="ema"
                stroke="var(--warn)"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      {((showEma && rows.length <= 50) || (showSma && rows.length <= 14)) && (
        <p className="warning">
          Too few closing prices to draw{" "}
          {showSma && rows.length <= 14 ? "SMA 14 " : ""}
          {showEma && rows.length <= 50 ? "EMA 50" : ""} in this range.
        </p>
      )}
    </>
  );
}
export default function CoinChart({ id }: { id: string }) {
  const { refresh } = useTerminal();
  const [days, setDays] = useState(7);
  const [candle, setCandle] = useState(false);
  const [showSma, setSma] = useState(false),
    [showEma, setEma] = useState(false);
  const chart = useFeed<Point[]>(
    "/api/coin/" +
      id +
      "/chart?days=" +
      days +
      "&mode=" +
      (candle ? "candle" : "area"),
    refresh,
    true,
  );
  const shown = new URLSearchParams(chart.dataUrl?.split("?")[1]);
  const shownDays = Number(shown.get("days")) || days;
  const shownCandle = shown.get("mode") === "candle";
  const previous = shownDays !== days || shownCandle !== candle;
  const latest = chart.data?.at(-1);
  return (
    <section className="panel block-panel chart">
      <div className="heading">
        <h2>Price history</h2>
        <div className="segments">
          <button
            aria-label="Area chart"
            aria-pressed={!candle}
            onClick={() => setCandle(false)}
          >
            <ChartSpline size={19} />
          </button>
          <button
            aria-label="OHLC candles"
            aria-pressed={candle}
            onClick={() => setCandle(true)}
          >
            <ChartCandlestick size={19} />
          </button>
        </div>
      </div>
      <div className="chart-controls">
        <div className="ranges">
          {ranges.map((d) => (
            <button
              key={d}
              aria-pressed={days === d}
              onClick={() => setDays(d)}
            >
              {d}D
            </button>
          ))}
        </div>
        <div className="indicators">
          <label>
            <input
              type="checkbox"
              checked={showSma}
              onChange={() => setSma(!showSma)}
            />{" "}
            SMA 14
          </label>
          <label>
            <input
              type="checkbox"
              checked={showEma}
              onChange={() => setEma(!showEma)}
            />{" "}
            EMA 50
          </label>
        </div>
      </div>
      {chart.data ? (
        <>
          <p className={previous ? "warning" : "chart-caption"}>
            {previous && "Still showing "}
            {shownDays}D {shownCandle ? "OHLC" : "area"} · ~
            {intervalLabel(chart.data)} per sample
            {previous &&
              " · Requested " + days + "D " + (candle ? "OHLC" : "area")}
          </p>
          {(showSma || showEma) && (
            <p className="chart-caption">
              Periods count closing samples. Lines start at sample 14 (SMA) or
              50 (EMA).
            </p>
          )}
          <Plot
            points={chart.data}
            days={shownDays}
            candle={shownCandle}
            showSma={showSma}
            showEma={showEma}
          />
          {latest && (
            <p className="chart-caption">
              Last {shownCandle ? "candle" : "sample"} ·{" "}
              {date(latest.time, "d MMM yyyy, HH:mm")}
            </p>
          )}
          <Status feed={chart} label="History fetched" />
        </>
      ) : (
        <Waiting
          feed={chart}
          label={days + "-day " + (candle ? "OHLC candles" : "price history")}
        />
      )}
    </section>
  );
}
