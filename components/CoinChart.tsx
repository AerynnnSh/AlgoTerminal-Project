"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  Legend,
} from "recharts";
import { format } from "date-fns";
import type { ChartData, OhlcPoint } from "@/lib/api";
import {
  sma,
  ema,
  rsi,
  macd,
  bollingerBands,
  summarizeSignals,
  type Series,
} from "@/lib/indicators";
import { formatPrice, formatCompact, type CurrencyCode } from "@/lib/currency";
import {
  TIMEFRAMES,
  labelForDays,
  serializeIndicators,
  type Days,
  type ChartView,
  type IndicatorState,
  type PanelState,
} from "@/lib/timeframe";

const UP = "#10b981";
const DOWN = "#f43f5e";

interface ChartRow {
  t: number;
  close: number;
  open?: number;
  high?: number;
  low?: number;
  range?: [number, number];
  volume?: number;
  sma20?: number | null;
  sma50?: number | null;
  ema50?: number | null;
  bbUpper?: number | null;
  bbLower?: number | null;
  rsi?: number | null;
  macd?: number | null;
  macdSignal?: number | null;
  macdHist?: number | null;
}

interface CoinChartProps {
  coinId: string;
  currency?: CurrencyCode;
  initialHistory: ChartData | null;
  initialOhlc: OhlcPoint[] | null;
  initialDays?: Days;
  initialView?: ChartView;
  initialIndicators?: IndicatorState;
  initialPanels?: PanelState;
}

const DEFAULT_INDICATORS: IndicatorState = {
  sma20: false,
  sma50: false,
  ema50: false,
  bb: false,
};

const DEFAULT_PANELS: PanelState = { volume: false, rsi: false, macd: false };

/** Pasangkan volume ke tiap row memakai timestamp terdekat. */
function matchVolume(
  rows: { t: number }[],
  volumes: [number, number][],
): number[] {
  if (!volumes.length) return rows.map(() => 0);
  const out: number[] = [];
  let j = 0;
  for (const row of rows) {
    while (
      j + 1 < volumes.length &&
      Math.abs(volumes[j + 1][0] - row.t) <= Math.abs(volumes[j][0] - row.t)
    ) {
      j++;
    }
    out.push(volumes[j]?.[1] ?? 0);
  }
  return out;
}

function lastValue(series: Series | undefined): number | null {
  if (!series) return null;
  for (let i = series.length - 1; i >= 0; i--) {
    if (series[i] != null) return series[i] as number;
  }
  return null;
}

function tickFormat(days: Days): (t: number) => string {
  if (days === 1) return (t) => format(new Date(t), "HH:mm");
  if (typeof days === "number" && days <= 90)
    return (t) => format(new Date(t), "dd MMM");
  return (t) => format(new Date(t), "MMM yy");
}

export default function CoinChart({
  coinId,
  currency = "usd",
  initialHistory,
  initialOhlc,
  initialDays = 7,
  initialView = "area",
  initialIndicators = DEFAULT_INDICATORS,
  initialPanels = DEFAULT_PANELS,
}: CoinChartProps) {
  const [days, setDays] = useState<Days>(initialDays);
  const [chartType, setChartType] = useState<"area" | "candle">(initialView);
  const [indicators, setIndicators] = useState<IndicatorState>(
    initialIndicators,
  );
  const [panels, setPanels] = useState<PanelState>(initialPanels);

  const [data, setData] = useState<{
    prices: [number, number][];
    volumes: [number, number][];
    ohlc: OhlcPoint[];
  }>({
    prices: initialHistory?.prices ?? [],
    volumes: initialHistory?.total_volumes ?? [],
    ohlc: initialOhlc ?? [],
  });

  const loadedDays = useRef<Days>(initialDays);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sinkronkan pilihan timeframe/tampilan ke URL supaya bisa di-bookmark
  // dan tetap terbawa saat currency diganti (currency memicu remount).
  const router = useRouter();
  const pathname = usePathname();
  const firstRender = useRef(true);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const params = new URLSearchParams();
    params.set("cur", currency);
    params.set("tf", String(days));
    if (chartType === "candle") params.set("view", "candle");
    const ind = serializeIndicators(indicators, panels);
    if (ind) params.set("ind", ind);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }, [days, chartType, indicators, panels, currency, pathname, router]);

  // Recharts butuh container terukur; render setelah mount agar tanpa warning SSR.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // Ganti timeframe -> ambil dari proxy internal (bukan CoinGecko langsung).
  useEffect(() => {
    if (days === loadedDays.current) return;

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    fetch(`/api/coin/${coinId}/chart?days=${days}&currency=${currency}`, {
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error("chart fetch failed");
        return res.json();
      })
      .then((json) => {
        if (!json.prices?.length && !json.ohlc?.length) {
          throw new Error("empty chart");
        }
        setData({
          prices: json.prices ?? [],
          volumes: json.totalVolumes ?? [],
          ohlc: json.ohlc ?? [],
        });
        loadedDays.current = days;
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        // Kembalikan pill ke range yang datanya masih tampil, jangan biarkan
        // label "30D" aktif padahal chart masih 7D.
        setDays(loadedDays.current);
        setError(
          `${labelForDays(days)} gagal dimuat (rate limit CoinGecko). Menampilkan ${labelForDays(
            loadedDays.current,
          )}.`,
        );
      })
      .finally(() => setLoading(false));

    return () => controller.abort();
  }, [days, coinId, currency]);

  const usingCandles = chartType === "candle" && data.ohlc.length > 0;

  // --- Baris data aktif (area atau candlestick) ---
  const rows = useMemo<ChartRow[]>(() => {
    if (usingCandles) {
      const base: ChartRow[] = data.ohlc.map(([t, o, h, l, c]) => ({
        t,
        open: o,
        high: h,
        low: l,
        close: c,
        range: [l, h],
      }));
      const vols = matchVolume(base, data.volumes);
      return base.map((row, i) => ({ ...row, volume: vols[i] }));
    }

    const base: ChartRow[] = data.prices.map(([t, p]) => ({ t, close: p }));
    const vols = matchVolume(base, data.volumes);
    return base.map((row, i) => ({ ...row, volume: vols[i] }));
  }, [usingCandles, data.ohlc, data.prices, data.volumes]);

  // --- Indikator ---
  const enriched = useMemo<ChartRow[]>(() => {
    const closes = rows.map((r) => r.close);
    const s20 = sma(closes, 20);
    const s50 = sma(closes, 50);
    const e50 = ema(closes, 50);
    const bb = bollingerBands(closes, 20, 2);
    const r = rsi(closes, 14);
    const m = macd(closes);

    return rows.map((row, i) => ({
      ...row,
      sma20: s20[i],
      sma50: s50[i],
      ema50: e50[i],
      bbUpper: bb.upper[i],
      bbLower: bb.lower[i],
      rsi: r[i],
      macd: m.macd[i],
      macdSignal: m.signal[i],
      macdHist: m.histogram[i],
    }));
  }, [rows]);

  // --- Ringkasan sinyal ---
  const signal = useMemo(() => {
    const closes = rows.map((r) => r.close);
    const price = closes[closes.length - 1] ?? 0;
    const s20 = sma(closes, 20);
    const s50 = sma(closes, 50);
    const bb = bollingerBands(closes, 20, 2);
    const r = rsi(closes, 14);

    return summarizeSignals({
      price,
      sma20: lastValue(s20),
      sma50: lastValue(s50),
      rsi14: lastValue(r),
      bbUpper: lastValue(bb.upper),
      bbLower: lastValue(bb.lower),
    });
  }, [rows]);

  const xTick = tickFormat(days);
  const empty = enriched.length === 0;

  return (
    <div className="h-full w-full flex flex-col">
      {/* --- HEADER: timeframe + tipe chart --- */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3 px-1">
        <div className="text-xs font-mono text-muted-foreground flex items-center gap-2">
          <span>{"/// TECHNICAL_ANALYSIS"}</span>
          <span className="opacity-60">· {currency.toUpperCase()}</span>
          {loading && (
            <span className="w-3 h-3 border border-primary border-t-transparent rounded-full animate-spin" />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Timeframe */}
          <div className="flex items-center rounded-lg border border-border bg-background p-0.5">
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf.label}
                onClick={() => setDays(tf.days)}
                className={`px-2 py-1 rounded text-[10px] font-mono transition-all ${
                  days === tf.days
                    ? "bg-primary/15 text-primary font-bold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>

          {/* Tipe chart */}
          <div className="flex items-center rounded-lg border border-border bg-background p-0.5">
            <button
              onClick={() => setChartType("area")}
              className={`px-2 py-1 rounded text-[10px] font-mono transition-all ${
                chartType === "area"
                  ? "bg-primary/15 text-primary font-bold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              AREA
            </button>
            <button
              onClick={() => setChartType("candle")}
              disabled={data.ohlc.length === 0}
              className={`px-2 py-1 rounded text-[10px] font-mono transition-all disabled:opacity-40 ${
                chartType === "candle"
                  ? "bg-primary/15 text-primary font-bold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
              title={
                data.ohlc.length === 0
                  ? "OHLC tidak tersedia untuk range ini"
                  : "Candlestick chart"
              }
            >
              CANDLE
            </button>
          </div>
        </div>
      </div>

      {/* --- INDICATOR TOGGLES --- */}
      <div className="flex flex-wrap items-center gap-1.5 mb-3 px-1">
        <Toggle
          active={indicators.sma20}
          color="yellow"
          onClick={() =>
            setIndicators((p) => ({ ...p, sma20: !p.sma20 }))
          }
        >
          SMA 20
        </Toggle>
        <Toggle
          active={indicators.sma50}
          color="sky"
          onClick={() =>
            setIndicators((p) => ({ ...p, sma50: !p.sma50 }))
          }
        >
          SMA 50
        </Toggle>
        <Toggle
          active={indicators.ema50}
          color="purple"
          onClick={() =>
            setIndicators((p) => ({ ...p, ema50: !p.ema50 }))
          }
        >
          EMA 50
        </Toggle>
        <Toggle
          active={indicators.bb}
          color="zinc"
          onClick={() => setIndicators((p) => ({ ...p, bb: !p.bb }))}
        >
          BOLLINGER
        </Toggle>

        <span className="w-px h-4 bg-border mx-1" />

        <Toggle
          active={panels.volume}
          color="emerald"
          onClick={() => setPanels((p) => ({ ...p, volume: !p.volume }))}
        >
          VOLUME
        </Toggle>
        <Toggle
          active={panels.rsi}
          color="orange"
          onClick={() => setPanels((p) => ({ ...p, rsi: !p.rsi }))}
        >
          RSI
        </Toggle>
        <Toggle
          active={panels.macd}
          color="blue"
          onClick={() => setPanels((p) => ({ ...p, macd: !p.macd }))}
        >
          MACD
        </Toggle>
      </div>

      {error && (
        <div className="mb-2 px-3 py-2 rounded border border-rose-500/30 bg-rose-500/10 text-rose-500 text-xs font-mono">
          {error}
        </div>
      )}

      {/* --- MAIN CHART --- */}
      <div className="relative h-[320px] w-full md:h-[380px]">
        {!mounted || empty ? (
          <div className="h-full w-full rounded-lg bg-muted/20 animate-pulse" />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={enriched}
              margin={{ top: 8, right: 4, left: 0, bottom: 0 }}
            >
              <defs>
                <linearGradient id="colorPrice" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={UP} stopOpacity={0.3} />
                  <stop offset="95%" stopColor={UP} stopOpacity={0} />
                </linearGradient>
              </defs>

              <CartesianGrid
                strokeDasharray="3 3"
                stroke="var(--border)"
                vertical={false}
                opacity={0.4}
              />
              <XAxis
                dataKey="t"
                tickFormatter={xTick}
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 10, fill: "gray" }}
                minTickGap={40}
              />
              <YAxis
                domain={["auto", "auto"]}
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 10, fill: "gray" }}
                tickFormatter={(v: number) => formatCompact(v, currency)}
                width={72}
              />
              <Tooltip
                content={
                  <ChartTooltip currency={currency} candle={usingCandles} />
                }
              />
              <Legend
                verticalAlign="top"
                align="right"
                height={28}
                iconType="circle"
                wrapperStyle={{ fontSize: 10 }}
              />

              {usingCandles ? (
                <Bar
                  dataKey="range"
                  name="OHLC"
                  isAnimationActive={false}
                  shape={(props: unknown) => (
                    <CandleShape {...(props as CandleShapeProps)} />
                  )}
                />
              ) : (
                <Area
                  type="monotone"
                  dataKey="close"
                  stroke={UP}
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#colorPrice)"
                  name="Price"
                  activeDot={{ r: 4 }}
                  isAnimationActive={false}
                />
              )}

              {indicators.sma20 && (
                <Line
                  type="monotone"
                  dataKey="sma20"
                  stroke="#eab308"
                  strokeWidth={1.5}
                  dot={false}
                  name="SMA 20"
                  isAnimationActive={false}
                />
              )}
              {indicators.sma50 && (
                <Line
                  type="monotone"
                  dataKey="sma50"
                  stroke="#0ea5e9"
                  strokeWidth={1.5}
                  dot={false}
                  name="SMA 50"
                  isAnimationActive={false}
                />
              )}
              {indicators.ema50 && (
                <Line
                  type="monotone"
                  dataKey="ema50"
                  stroke="#a855f7"
                  strokeWidth={1.5}
                  dot={false}
                  name="EMA 50"
                  isAnimationActive={false}
                />
              )}
              {indicators.bb && (
                <>
                  <Line
                    type="monotone"
                    dataKey="bbUpper"
                    stroke="#71717a"
                    strokeDasharray="4 4"
                    strokeWidth={1}
                    dot={false}
                    name="BB Upper"
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="bbLower"
                    stroke="#71717a"
                    strokeDasharray="4 4"
                    strokeWidth={1}
                    dot={false}
                    name="BB Lower"
                    isAnimationActive={false}
                  />
                </>
              )}
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* --- VOLUME PANEL --- */}
      {panels.volume && mounted && !empty && (
        <PanelShell label="VOLUME">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={enriched}>
              <XAxis dataKey="t" hide />
              <YAxis hide domain={[0, "dataMax"]} />
              <Tooltip
                content={
                  <ChartTooltip
                    currency={currency}
                    candle={usingCandles}
                    minimal
                  />
                }
              />
              <Bar dataKey="volume" isAnimationActive={false}>
                {enriched.map((row, i) => {
                  const prev = enriched[i - 1]?.close ?? row.close;
                  const up = row.open != null ? row.close >= row.open : row.close >= prev;
                  return (
                    <Cell
                      key={row.t}
                      fill={up ? UP : DOWN}
                      fillOpacity={0.45}
                    />
                  );
                })}
              </Bar>
            </ComposedChart>
          </ResponsiveContainer>
        </PanelShell>
      )}

      {/* --- RSI PANEL --- */}
      {panels.rsi && mounted && !empty && (
        <PanelShell label="RSI 14">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={enriched}>
              <XAxis dataKey="t" hide />
              <YAxis
                domain={[0, 100]}
                ticks={[30, 70]}
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 9, fill: "gray" }}
                width={28}
              />
              <ReferenceLine y={70} stroke={DOWN} strokeDasharray="3 3" strokeOpacity={0.4} />
              <ReferenceLine y={30} stroke={UP} strokeDasharray="3 3" strokeOpacity={0.4} />
              <Line
                type="monotone"
                dataKey="rsi"
                stroke="#f97316"
                strokeWidth={1.5}
                dot={false}
                isAnimationActive={false}
                name="RSI 14"
              />
              <Tooltip
                content={
                  <ChartTooltip currency={currency} candle={usingCandles} minimal />
                }
              />
            </ComposedChart>
          </ResponsiveContainer>
        </PanelShell>
      )}

      {/* --- MACD PANEL --- */}
      {panels.macd && mounted && !empty && (
        <PanelShell label="MACD 12/26/9">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={enriched}>
              <XAxis dataKey="t" hide />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 9, fill: "gray" }}
                width={52}
                tickFormatter={(v: number) =>
                  Math.abs(v) >= 1000
                    ? `${(v / 1000).toFixed(1)}k`
                    : v.toFixed(1)
                }
              />
              <ReferenceLine y={0} stroke="var(--border)" />
              <Bar dataKey="macdHist" isAnimationActive={false} name="Histogram">
                {enriched.map((row) => (
                  <Cell
                    key={row.t}
                    fill={(row.macdHist ?? 0) >= 0 ? UP : DOWN}
                    fillOpacity={0.5}
                  />
                ))}
              </Bar>
              <Line
                type="monotone"
                dataKey="macd"
                stroke="#3b82f6"
                strokeWidth={1.5}
                dot={false}
                isAnimationActive={false}
                name="MACD"
              />
              <Line
                type="monotone"
                dataKey="macdSignal"
                stroke="#f59e0b"
                strokeWidth={1.5}
                dot={false}
                isAnimationActive={false}
                name="Signal"
              />
              <Tooltip
                content={
                  <ChartTooltip currency={currency} candle={usingCandles} minimal />
                }
              />
            </ComposedChart>
          </ResponsiveContainer>
        </PanelShell>
      )}

      {/* --- SIGNAL SUMMARY --- */}
      {!empty && (
        <div className="mt-3 flex flex-wrap items-center gap-2 px-1">
          <Badge tone={signal.trend === "bullish" ? "up" : signal.trend === "bearish" ? "down" : "muted"}>
            TREND: {signal.trend.toUpperCase()}
          </Badge>
          <Badge
            tone={
              signal.momentum === "overbought"
                ? "warn"
                : signal.momentum === "oversold"
                  ? "up"
                  : "muted"
            }
          >
            MOMENTUM: {signal.momentum.toUpperCase()}
          </Badge>
          <Badge tone={signal.volatility === "high" ? "warn" : "muted"}>
            VOLATILITY: {signal.volatility.toUpperCase()}
          </Badge>
          <span className="text-[10px] font-mono text-muted-foreground/80 truncate">
            {signal.notes[0]}
          </span>
        </div>
      )}
    </div>
  );
}

// --- Sub-komponen ---

function PanelShell({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="relative mt-2 h-[90px] w-full border-t border-border/60 pt-2">
      <span className="absolute top-2 left-1 z-10 text-[9px] font-mono text-muted-foreground tracking-widest">
        {label}
      </span>
      <div className="h-full w-full">{children}</div>
    </div>
  );
}

const TONES: Record<string, string> = {
  yellow: "bg-yellow-500/10 text-yellow-500 border-yellow-500",
  sky: "bg-sky-500/10 text-sky-500 border-sky-500",
  purple: "bg-purple-500/10 text-purple-500 border-purple-500",
  zinc: "bg-zinc-500/10 text-zinc-400 border-zinc-500",
  emerald: "bg-emerald-500/10 text-emerald-500 border-emerald-500",
  orange: "bg-orange-500/10 text-orange-500 border-orange-500",
  blue: "bg-blue-500/10 text-blue-500 border-blue-500",
};

function Toggle({
  active,
  color,
  onClick,
  children,
}: {
  active: boolean;
  color: keyof typeof TONES;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`px-2 py-1 rounded border text-[10px] font-mono transition-all ${
        active
          ? TONES[color]
          : "bg-background border-border text-muted-foreground hover:border-foreground"
      }`}
    >
      {children}
    </button>
  );
}

function Badge({
  tone,
  children,
}: {
  tone: "up" | "down" | "warn" | "muted";
  children: React.ReactNode;
}) {
  const styles: Record<string, string> = {
    up: "text-emerald-500 border-emerald-500/40 bg-emerald-500/10",
    down: "text-rose-500 border-rose-500/40 bg-rose-500/10",
    warn: "text-amber-500 border-amber-500/40 bg-amber-500/10",
    muted: "text-muted-foreground border-border bg-muted/30",
  };
  return (
    <span
      className={`px-2 py-0.5 rounded border text-[9px] font-mono tracking-wider ${styles[tone]}`}
    >
      {children}
    </span>
  );
}

interface CandleShapeProps {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  payload?: ChartRow;
}

function CandleShape({
  x = 0,
  y = 0,
  width = 0,
  height = 0,
  payload,
}: CandleShapeProps) {
  if (!payload) return null;
  const { open, close, high, low } = payload;
  if (
    open == null ||
    close == null ||
    high == null ||
    low == null ||
    !Number.isFinite(open) ||
    !Number.isFinite(close) ||
    !Number.isFinite(high) ||
    !Number.isFinite(low)
  ) {
    return null;
  }

  const span = high - low;
  const scale = span > 0 ? height / span : 0;
  const up = close >= open;
  const color = up ? UP : DOWN;

  const bodyTop = y + (high - Math.max(open, close)) * scale;
  const bodyHeight = Math.max(Math.abs(close - open) * scale, 1);
  const cx = x + width / 2;
  const bodyWidth = Math.max(width * 0.62, 1);

  return (
    <g>
      <line x1={cx} x2={cx} y1={y} y2={y + height} stroke={color} strokeWidth={1} />
      <rect
        x={cx - bodyWidth / 2}
        y={bodyTop}
        width={bodyWidth}
        height={bodyHeight}
        fill={color}
        stroke={color}
      />
    </g>
  );
}

interface ChartTooltipItem {
  payload?: ChartRow;
  name?: string;
  value?: number | [number, number];
}

interface ChartTooltipProps {
  active?: boolean;
  payload?: ChartTooltipItem[];
  label?: number;
  currency: CurrencyCode;
  candle: boolean;
  minimal?: boolean;
}

function ChartTooltip({
  active,
  payload,
  label,
  currency,
  candle,
  minimal,
}: ChartTooltipProps) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  const box =
    "rounded-lg border border-border bg-card px-3 py-2 text-xs font-mono shadow-lg";
  const heading = label ? format(new Date(label), "dd MMM yyyy, HH:mm") : "";

  if (minimal) {
    const value = payload[0]?.value;
    return (
      <div className={box}>
        <div className="text-muted-foreground mb-1">{heading}</div>
        <div className="text-foreground">
          {typeof value === "number"
            ? formatCompact(value, currency)
            : String(value ?? "")}
        </div>
      </div>
    );
  }

  return (
    <div className={box}>
      <div className="text-muted-foreground mb-1">{heading}</div>
      {candle ? (
        <div className="space-y-0.5 tabular-nums">
          <Row label="O" value={row.open} currency={currency} />
          <Row label="H" value={row.high} currency={currency} />
          <Row label="L" value={row.low} currency={currency} />
          <Row label="C" value={row.close} currency={currency} />
        </div>
      ) : (
        <div className="text-foreground font-bold tabular-nums">
          {formatPrice(row.close, currency)}
        </div>
      )}

      {payload.length > 1 && (
        <div className="mt-1 pt-1 border-t border-border/60 space-y-0.5">
          {payload.slice(1).map((item, i) => (
            <div
              key={`${item.name}-${i}`}
              className="flex items-center justify-between gap-3 text-[10px]"
            >
              <span className="text-muted-foreground">{item.name}</span>
              <span className="text-foreground tabular-nums">
                {typeof item.value === "number"
                  ? formatPrice(item.value, currency)
                  : "—"}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Row({
  label,
  value,
  currency,
}: {
  label: string;
  value?: number;
  currency: CurrencyCode;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-foreground">
        {value == null ? "—" : formatPrice(value, currency)}
      </span>
    </div>
  );
}
