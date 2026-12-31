import type { Asset, Point } from "./markets";

function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
}
function list(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}
function text(v: unknown) {
  return typeof v === "string" ? v.trim() : "";
}
function num(v: unknown) {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}
function positive(v: unknown) {
  const n = num(v);
  return n != null && n > 0 ? n : null;
}
function usd(v: unknown) {
  return num(obj(v).usd);
}
function url(v: unknown) {
  try {
    const link = new URL(text(v));
    return link.protocol === "https:" && !link.username && !link.password
      ? link.href
      : null;
  } catch {
    return null;
  }
}

export function validId(id: string) {
  return /^[a-z0-9][a-z0-9_-]{0,124}$/.test(id);
}

function identity(v: unknown) {
  const a = obj(v);
  const id = text(a.id),
    name = text(a.name),
    symbol = text(a.symbol).toUpperCase();
  if (!validId(id) || !name || !symbol) return null;
  return {
    id,
    name,
    symbol,
    rank: positive(a.market_cap_rank),
    image: url(obj(a.image).small ?? a.small ?? a.image),
  };
}
function asset(v: unknown): Asset | null {
  const a = obj(v),
    base = identity(a);
  if (!base) return null;
  const spark = list(obj(a.sparkline_in_7d).price);
  return {
    ...base,
    price: positive(a.current_price),
    cap: num(a.market_cap),
    volume: num(a.total_volume),
    high: num(a.high_24h),
    low: num(a.low_24h),
    ath: num(a.ath),
    atl: num(a.atl),
    athChange: num(a.ath_change_percentage),
    atlChange: num(a.atl_change_percentage),
    circulating: num(a.circulating_supply),
    supply: num(a.total_supply),
    max: num(a.max_supply),
    hour: num(a.price_change_percentage_1h_in_currency),
    day:
      num(a.price_change_percentage_24h_in_currency) ??
      num(a.price_change_percentage_24h),
    week: num(a.price_change_percentage_7d_in_currency),
    spark: spark.every((p) => positive(p) != null) ? (spark as number[]) : [],
  };
}
export function markets(v: unknown) {
  const unique = new Map<string, Asset>();
  for (const item of list(v)) {
    const row = asset(item);
    if (row && !unique.has(row.id)) unique.set(row.id, row);
  }
  const rows = [...unique.values()];
  return rows.some((a) => a.price != null || a.cap != null) ? rows : null;
}
export function trends(v: unknown) {
  const rows = list(obj(v).coins)
    .slice(0, 10)
    .flatMap((entry, i) => {
      const coin = obj(obj(entry).item),
        base = identity(coin),
        data = obj(coin.data);
      return base
        ? [
            {
              ...base,
              position: i + 1,
              price: positive(data.price),
              day: usd(data.price_change_percentage_24h),
            },
          ]
        : [];
    });
  return rows.length ? rows : null;
}
export function globalMarket(v: unknown) {
  const data = obj(obj(v).data),
    dominance = obj(data.market_cap_percentage);
  const stats = {
    cap: usd(data.total_market_cap),
    volume: usd(data.total_volume),
    btc: num(dominance.btc),
    eth: num(dominance.eth),
    change: num(data.market_cap_change_percentage_24h_usd),
  };
  return Object.values(stats).some((n) => n != null) ? stats : null;
}
export function fx(v: unknown) {
  const a = obj(v);
  const time = positive(a.time_last_update_unix);
  const rate = positive(obj(a.rates).IDR);
  return a.result === "success" && a.base_code === "USD" && rate && time
    ? { rate, time: time * 1000 }
    : null;
}
export function detail(v: unknown) {
  const a = obj(v),
    base = identity(a),
    m = obj(a.market_data),
    links = obj(a.links);
  if (!base || !Object.keys(m).length) return null;
  const official = [
    { label: "Website", href: url(list(links.homepage)[0]) },
    { label: "Explorer", href: url(list(links.blockchain_site)[0]) },
    { label: "GitHub", href: url(list(obj(links.repos_url).github)[0]) },
    { label: "Whitepaper", href: url(links.whitepaper) },
  ];
  return {
    ...base,
    price: positive(usd(m.current_price)),
    cap: usd(m.market_cap),
    day: num(m.price_change_percentage_24h),
    volume: usd(m.total_volume),
    high: usd(m.high_24h),
    low: usd(m.low_24h),
    ath: usd(m.ath),
    atl: usd(m.atl),
    athChange: usd(m.ath_change_percentage),
    atlChange: usd(m.atl_change_percentage),
    circulating: num(m.circulating_supply),
    supply: num(m.total_supply),
    max: num(m.max_supply),
    categories: list(a.categories).map(text).filter(Boolean),
    description: text(obj(a.description).en)
      .replace(/<[^>]*>/g, "")
      .replaceAll("&amp;", "&"),
    links: official.flatMap((l) =>
      l.href ? [{ label: l.label, href: l.href }] : [],
    ),
  };
}

export function series(v: unknown, candle: boolean) {
  const rows: Point[] = [];
  for (const raw of list(candle ? v : obj(v).prices)) {
    const a = list(raw),
      time = positive(a[0]),
      close = positive(a[candle ? 4 : 1]);
    if (
      !time ||
      !close ||
      time > 8640000000000000 ||
      time <= (rows.at(-1)?.time ?? 0)
    )
      continue;
    if (!candle) {
      rows.push({ time, close });
      continue;
    }
    const open = positive(a[1]),
      high = positive(a[2]),
      low = positive(a[3]);
    if (
      open &&
      high &&
      low &&
      low <= Math.min(open, close) &&
      high >= Math.max(open, close)
    )
      rows.push({ time, open, high, low, close });
  }
  return rows.length >= 2 ? rows : null;
}

export function categories(v: unknown) {
  const items = list(v).flatMap((entry) => {
    const a = obj(entry),
      id = text(a.category_id),
      name = text(a.name);
    return name && validId(id) ? [{ id, name }] : [];
  });
  return items.length ? items : null;
}
