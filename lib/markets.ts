export type Value = number | null;
export type Currency = "USD" | "IDR";
export const ranges = [1, 7, 30, 90, 365] as const;

export interface Asset {
  id: string;
  name: string;
  symbol: string;
  image: string | null;
  rank: Value;
  price: Value;
  hour: Value;
  day: Value;
  week: Value;
  cap: Value;
  volume: Value;
  high: Value;
  low: Value;
  ath: Value;
  atl: Value;
  athChange: Value;
  atlChange: Value;
  circulating: Value;
  supply: Value;
  max: Value;
  spark: number[];
}
export interface Point {
  time: number;
  close: number;
  open?: number;
  high?: number;
  low?: number;
}
export type Sort = "rank" | "price" | "hour" | "day" | "week" | "cap";

export function selectAssets(
  rows: Asset[],
  search: string,
  key: Sort,
  ascending: boolean,
) {
  const query = search.trim().toLowerCase();
  return rows
    .filter((a) =>
      [a.name, a.symbol].some((s) => s.toLowerCase().includes(query)),
    )
    .sort((a, b) => {
      const x = a[key],
        y = b[key];
      if (x === null || y === null)
        return Number(x === null) - Number(y === null);
      return ascending ? x - y : y - x;
    });
}

export function paginate<T>(rows: T[], requested: number) {
  const pages = Math.max(1, Math.ceil(rows.length / 20));
  const page = Math.max(1, Math.min(requested, pages));
  const start = (page - 1) * 20;
  return { page, pages, start, items: rows.slice(start, start + 20) };
}

export function convert(usd: Value, currency: Currency, rate: Value): Value {
  if (usd == null || !Number.isFinite(usd)) return null;
  if (currency === "USD") return usd;
  return rate != null && Number.isFinite(rate) && rate > 0 ? usd * rate : null;
}

export const missing = "—";
export function money(value: Value, currency: Currency, compact = false) {
  if (value == null || !Number.isFinite(value)) return missing;
  const absolute = Math.abs(value);
  if (absolute > 0 && absolute < 0.000001) {
    return (currency === "IDR" ? "Rp " : "$") + value.toExponential(3);
  }
  const short = compact && absolute >= 1000;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    notation: short ? "compact" : "standard",
    minimumFractionDigits:
      short || (currency === "IDR" && absolute >= 100) ? 0 : 2,
    maximumFractionDigits: short
      ? 2
      : absolute > 0 && absolute < 1
        ? Math.max(4, 3 - Math.floor(Math.log10(absolute)))
        : currency === "IDR" && absolute >= 100
          ? 0
          : 2,
  })
    .format(value)
    .replace("IDR", "Rp");
}

export function percent(value: Value, signed = true) {
  if (value == null || !Number.isFinite(value)) return missing;
  return (signed && value > 0 ? "+" : "") + value.toFixed(2) + "%";
}

export function scenario(usd: number, price: Value, target: number) {
  if (!price || price <= 0 || usd <= 0 || target < 0) return null;
  const amount = usd / price;
  const value = amount * target;
  const profit = value - usd;
  const change = (profit / usd) * 100;
  if (![amount, value, profit, change].every(Number.isFinite)) return null;
  return { amount, value, profit, change };
}
