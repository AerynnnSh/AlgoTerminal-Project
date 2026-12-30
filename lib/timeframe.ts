// Definisi timeframe & tampilan chart, dipakai halaman detail (SSR)
// dan komponen chart (client) supaya deep-link tetap konsisten.

export type Days = 1 | 7 | 30 | 90 | 365 | "max";
export type ChartView = "area" | "candle";

export const TIMEFRAMES: { label: string; days: Days }[] = [
  { label: "1D", days: 1 },
  { label: "7D", days: 7 },
  { label: "1M", days: 30 },
  { label: "3M", days: 90 },
  { label: "1Y", days: 365 },
  { label: "MAX", days: "max" },
];

export function parseDays(raw: string | null | undefined): Days | null {
  if (!raw) return null;
  if (raw === "max") return "max";
  const num = Number(raw);
  return num === 1 || num === 7 || num === 30 || num === 90 || num === 365
    ? (num as Days)
    : null;
}

export function labelForDays(days: Days): string {
  return TIMEFRAMES.find((tf) => tf.days === days)?.label ?? `${days}D`;
}

export function parseView(raw: string | null | undefined): ChartView {
  return raw === "candle" ? "candle" : "area";
}

export interface IndicatorState {
  sma20: boolean;
  sma50: boolean;
  ema50: boolean;
  bb: boolean;
}

export interface PanelState {
  volume: boolean;
  rsi: boolean;
  macd: boolean;
}

const INDICATOR_KEYS: (keyof IndicatorState)[] = [
  "sma20",
  "sma50",
  "ema50",
  "bb",
];

const PANEL_KEYS: (keyof PanelState)[] = ["volume", "rsi", "macd"];

/** Parse daftar indikator dari URL, mis. "sma20,bb,rsi,macd". */
export function parseIndicators(
  raw: string | null | undefined,
): { indicators: IndicatorState; panels: PanelState } {
  const requested = new Set((raw ?? "").split(",").map((s) => s.trim()));

  const indicators = INDICATOR_KEYS.reduce(
    (acc, key) => ({ ...acc, [key]: requested.has(key) }),
    {} as IndicatorState,
  );
  const panels = PANEL_KEYS.reduce(
    (acc, key) => ({ ...acc, [key]: requested.has(key) }),
    {} as PanelState,
  );

  return { indicators, panels };
}

/** Susun kembali daftar indikator aktif untuk URL. */
export function serializeIndicators(
  indicators: IndicatorState,
  panels: PanelState,
): string {
  return [
    ...INDICATOR_KEYS.filter((k) => indicators[k]),
    ...PANEL_KEYS.filter((k) => panels[k]),
  ].join(",");
}
