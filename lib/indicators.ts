// Kumpulan indikator teknikal yang dihitung di client.
// Semua fungsi menerima array harga dan mengembalikan array dengan panjang sama;
// nilai pada indeks yang belum cukup data diisi null supaya chart tidak menggambar garis bohong.

export type Series = Array<number | null>;

// Use the median interval, so an unfinished last candle cannot change the label.
export function intervalLabel(points: { time: number }[]) {
  const gaps = points
    .slice(1)
    .map((p, i) => p.time - points[i].time)
    .sort((a, b) => a - b);
  if (!gaps.length) return "unknown interval";
  const minutes = Math.max(
    1,
    Math.round(gaps[Math.floor(gaps.length / 2)] / 60000),
  );
  return minutes % 1440 === 0
    ? minutes / 1440 + "d"
    : minutes % 60 === 0
      ? minutes / 60 + "h"
      : minutes + "m";
}

function assertFinite(values: number[]): void {
  if (!Array.isArray(values))
    throw new TypeError("expected an array of numbers");
}

export function sma(values: number[], period: number): Series {
  assertFinite(values);
  const out: Series = new Array(values.length).fill(null);
  if (period <= 0) return out;

  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function ema(values: number[], period: number): Series {
  assertFinite(values);
  const out: Series = new Array(values.length).fill(null);
  if (period <= 0 || values.length < period) return out;

  const k = 2 / (period + 1);
  // Seed EMA memakai SMA dari periode pertama (praktik standar).
  let prev = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = prev;

  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

/** RSI-14 dengan smoothing Wilder. */
export function rsi(values: number[], period = 14): Series {
  assertFinite(values);
  const out: Series = new Array(values.length).fill(null);
  if (values.length <= period) return out;

  let gainSum = 0;
  let lossSum = 0;

  for (let i = 1; i <= period; i++) {
    const diff = values[i] - values[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum -= diff;
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;

  const calc = () =>
    avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  out[period] = calc();

  for (let i = period + 1; i < values.length; i++) {
    const diff = values[i] - values[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;

    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = calc();
  }
  return out;
}

export interface MacdResult {
  macd: Series;
  signal: Series;
  histogram: Series;
}

export function macd(
  values: number[],
  fast = 12,
  slow = 26,
  signalPeriod = 9,
): MacdResult {
  assertFinite(values);
  const fastEma = ema(values, fast);
  const slowEma = ema(values, slow);

  const macdLine: Series = values.map((_, i) =>
    fastEma[i] != null && slowEma[i] != null
      ? (fastEma[i] as number) - (slowEma[i] as number)
      : null,
  );

  const valid = macdLine.filter((v): v is number => v != null);
  const signalValid = ema(valid, signalPeriod);

  // Petakan kembali hasil signal ke indeks asal.
  const signal: Series = new Array(values.length).fill(null);
  let cursor = 0;
  for (let i = 0; i < macdLine.length; i++) {
    if (macdLine[i] == null) continue;
    signal[i] = signalValid[cursor] ?? null;
    cursor++;
  }

  const histogram: Series = values.map((_, i) =>
    macdLine[i] != null && signal[i] != null
      ? (macdLine[i] as number) - (signal[i] as number)
      : null,
  );

  return { macd: macdLine, signal, histogram };
}

export interface BollingerResult {
  upper: Series;
  middle: Series;
  lower: Series;
}

export function bollingerBands(
  values: number[],
  period = 20,
  multiplier = 2,
): BollingerResult {
  assertFinite(values);
  const middle = sma(values, period);
  const upper: Series = new Array(values.length).fill(null);
  const lower: Series = new Array(values.length).fill(null);

  for (let i = period - 1; i < values.length; i++) {
    const slice = values.slice(i - period + 1, i + 1);
    const mean = middle[i] as number;
    const variance =
      slice.reduce((acc, v) => acc + (v - mean) ** 2, 0) / period;
    const sd = Math.sqrt(variance);
    upper[i] = mean + multiplier * sd;
    lower[i] = mean - multiplier * sd;
  }

  return { upper, middle, lower };
}

/** Stochastic Oscillator %K dan %D. */
export function stochastic(
  highs: number[],
  lows: number[],
  closes: number[],
  kPeriod = 14,
  dPeriod = 3,
): { k: Series; d: Series } {
  assertFinite(closes);
  const k: Series = new Array(closes.length).fill(null);

  for (let i = kPeriod - 1; i < closes.length; i++) {
    const windowHigh = Math.max(...highs.slice(i - kPeriod + 1, i + 1));
    const windowLow = Math.min(...lows.slice(i - kPeriod + 1, i + 1));
    if (windowHigh === windowLow) {
      k[i] = 50;
      continue;
    }
    k[i] = ((closes[i] - windowLow) / (windowHigh - windowLow)) * 100;
  }

  const validK = k.filter((v): v is number => v != null);
  const dValid = sma(validK, dPeriod);

  const d: Series = new Array(closes.length).fill(null);
  let cursor = 0;
  for (let i = 0; i < k.length; i++) {
    if (k[i] == null) continue;
    d[i] = dValid[cursor] ?? null;
    cursor++;
  }

  return { k, d };
}

/** Ringkasan sinyal untuk panel "TA Verdict". */
export interface SignalSummary {
  trend: "bullish" | "bearish" | "neutral";
  momentum: "overbought" | "oversold" | "neutral";
  volatility: "high" | "normal" | "low";
  notes: string[];
}

export function summarizeSignals(input: {
  price: number;
  sma20: number | null;
  sma50: number | null;
  rsi14: number | null;
  bbUpper: number | null;
  bbLower: number | null;
}): SignalSummary {
  const notes: string[] = [];
  let trend: SignalSummary["trend"] = "neutral";
  let momentum: SignalSummary["momentum"] = "neutral";

  if (input.sma20 != null && input.sma50 != null) {
    if (input.price > input.sma20 && input.sma20 > input.sma50) {
      trend = "bullish";
      notes.push("Harga di atas SMA-20 & SMA-50 (golden alignment)");
    } else if (input.price < input.sma20 && input.sma20 < input.sma50) {
      trend = "bearish";
      notes.push("Harga di bawah SMA-20 & SMA-50 (death alignment)");
    } else {
      notes.push("MA saling bersilangan: tren belum jelas");
    }
  }

  if (input.rsi14 != null) {
    if (input.rsi14 >= 70) {
      momentum = "overbought";
      notes.push(`RSI ${input.rsi14.toFixed(1)} overbought`);
    } else if (input.rsi14 <= 30) {
      momentum = "oversold";
      notes.push(`RSI ${input.rsi14.toFixed(1)} oversold`);
    } else {
      notes.push(`RSI ${input.rsi14.toFixed(1)} netral`);
    }
  }

  let volatility: SignalSummary["volatility"] = "normal";
  if (input.bbUpper != null && input.bbLower != null && input.sma20) {
    const width = (input.bbUpper - input.bbLower) / input.sma20;
    if (width > 0.18) {
      volatility = "high";
      notes.push("Bollinger Bands melebar: volatilitas tinggi");
    } else if (width < 0.06) {
      volatility = "low";
      notes.push("Bollinger Bands menyempit: potensi breakout");
    }
  }

  return { trend, momentum, volatility, notes };
}
