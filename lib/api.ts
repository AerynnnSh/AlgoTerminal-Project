// Satu-satunya tempat yang boleh memanggil penyedia data pasar.
//
// Arsitektur dua lapis:
//
//   1. KATALOG (file ini) — CoinGecko, dengan CoinPaprika sebagai cadangan.
//      Isinya: peringkat, market cap, deskripsi, statistik global, pencarian.
//      TTL sengaja panjang (5-10 menit) karena harga tidak lagi bergantung
//      pada data ini. Kuota gratis jadi sangat longgar.
//
//   2. HARGA (lib/useBinanceTicks.ts) — Binance WebSocket publik, langsung
//      dari browser, sub-detik, tanpa kuota. Lihat lib/binance.ts.
//
// Pengaman rate limit aggregator:
//  - Memory cache dengan TTL per endpoint.
//  - Request coalescing: permintaan identik yang bersamaan digabung.
//  - Stale-while-error: kalau upstream gagal, data lama tetap disajikan.
//  - Cooldown global: setelah 429, CoinGecko dihindari beberapa saat.
//  - Failover: CoinPaprika dipakai saat CoinGecko tidak bisa dihubungi.
//  - Optional API key lewat COINGECKO_API_KEY.

import { CURRENCIES, type CurrencyCode } from "@/lib/currency";
import { BINANCE_REST, klinePlan, planStream } from "@/lib/binance";
import { getTradableAssets } from "@/lib/binance-server";

const CG_BASE = "https://api.coingecko.com/api/v3";
const CP_BASE = "https://api.coinpaprika.com/v1";
const DEFAULT_CURRENCY: CurrencyCode = "usd";
const API_KEY = process.env.COINGECKO_API_KEY;

const COOLDOWN_MS = 90_000;

/**
 * `CATALOG_PROVIDER=coinpaprika` melewati CoinGecko sepenuhnya.
 * Dipakai saat kuota CoinGecko habis, atau untuk menguji jalur cadangan.
 */
const FORCE_CP = process.env.CATALOG_PROVIDER === "coinpaprika";

// Katalog boleh lambat: harga sudah ditangani WebSocket.
const MARKETS_TTL = 300_000;
const GLOBAL_TTL = 600_000;
const DETAIL_TTL = 180_000;
const CHART_TTL = 300_000;
const SEARCH_TTL = 600_000;

export class RateLimitError extends Error {
  constructor(message = "CoinGecko rate limit tercapai") {
    super(message);
    this.name = "RateLimitError";
  }
}

// --- Memory cache ---
interface CacheEntry {
  value: unknown;
  expires: number;
}

const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<unknown>>();
let cooldownUntil = 0;

function inCooldown(): boolean {
  return Date.now() < cooldownUntil;
}

/**
 * Jalankan loader dengan cache + dedupe. Kalau loader mengembalikan null
 * tetapi ada data lama, data lama yang dipakai (stale-while-error).
 */
async function cached<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T | null>,
): Promise<T | null> {
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.expires > now) return hit.value as T;

  const running = inflight.get(key);
  if (running) return running as Promise<T | null>;

  const task = loader()
    .then((value) => {
      if (value != null) {
        cache.set(key, { value, expires: Date.now() + ttlMs });
      }
      return value;
    })
    .catch(() => null)
    .finally(() => {
      inflight.delete(key);
    });

  inflight.set(key, task);
  const result = (await task) as T | null;

  if (result == null && hit) return hit.value as T;
  return result;
}

// --- Fetch helper ---
async function cgFetch(path: string, revalidate = 300): Promise<Response> {
  if (FORCE_CP) throw new Error("CoinGecko dilewati (CATALOG_PROVIDER)");
  if (inCooldown()) throw new RateLimitError("Masih dalam cooldown");

  const headers: Record<string, string> = { accept: "application/json" };
  if (API_KEY) headers["x-cg-demo-api-key"] = API_KEY;

  const res = await fetch(`${CG_BASE}${path}`, {
    next: { revalidate },
    headers,
  });

  if (res.status === 429) {
    cooldownUntil = Date.now() + COOLDOWN_MS;
    throw new RateLimitError();
  }
  if (!res.ok) throw new Error(`CoinGecko ${path} -> HTTP ${res.status}`);
  return res;
}

async function cpFetch(path: string, revalidate = 300): Promise<Response> {
  const res = await fetch(`${CP_BASE}${path}`, {
    next: { revalidate },
    headers: { accept: "application/json" },
  });
  if (!res.ok) throw new Error(`CoinPaprika ${path} -> HTTP ${res.status}`);
  return res;
}

async function bnFetch(path: string, revalidate = 300): Promise<Response> {
  const res = await fetch(`${BINANCE_REST}${path}`, {
    next: { revalidate },
    headers: { accept: "application/json" },
  });
  if (!res.ok) throw new Error(`Binance ${path} -> HTTP ${res.status}`);
  return res;
}

// --- Tipe data ---

export interface CoinMarket {
  id: string;
  symbol: string;
  name: string;
  image: string;
  current_price: number;
  market_cap: number;
  market_cap_rank: number;
  total_volume: number;
  high_24h: number;
  low_24h: number;
  price_change_percentage_24h: number;
  sparkline_in_7d?: { price: number[] };
}

export interface CoinDetail {
  id: string;
  symbol: string;
  name: string;
  image: { large: string; small?: string; thumb?: string };
  market_cap_rank: number | null;
  description: { en?: string };
  market_data: {
    current_price?: Record<string, number>;
    price_change_percentage_24h?: number;
    market_cap?: Record<string, number>;
    total_volume?: Record<string, number>;
    circulating_supply?: number;
  };
}

export interface ChartData {
  prices: [number, number][];
  market_caps: [number, number][];
  total_volumes: [number, number][];
}

/** [timestamp, open, high, low, close] */
export type OhlcPoint = [number, number, number, number, number];

export interface GlobalData {
  total_market_cap: Record<string, number>;
  total_volume: Record<string, number>;
  market_cap_percentage: Record<string, number>;
  market_cap_change_percentage_24h_usd?: number;
  markets: number;
  active_cryptocurrencies: number;
}

export interface SearchCoinItem {
  id: string;
  name: string;
  symbol: string;
  market_cap_rank: number | null;
  thumb: string;
}

// --- CoinPaprika (cadangan) ---

interface CpQuote {
  price?: number;
  volume_24h?: number;
  market_cap?: number;
  percent_change_1h?: number;
  percent_change_24h?: number;
  percent_change_7d?: number;
}

interface CpTicker {
  id: string;
  name: string;
  symbol: string;
  rank: number;
  circulating_supply?: number;
  quotes?: Record<string, CpQuote>;
}

interface CpCoin {
  id: string;
  name: string;
  symbol: string;
  rank: number;
  description?: string;
  logo?: string;
}

interface CpGlobal {
  market_cap_usd?: number;
  volume_24h_usd?: number;
  bitcoin_dominance_percentage?: number;
  cryptocurrencies_number?: number;
  market_cap_change_24h?: number;
}

function cpLogo(id: string): string {
  return `https://static.coinpaprika.com/coin/${id}/logo.png`;
}

/**
 * Peta id -> simbol, diisi setiap kali daftar koin berhasil diambil dari
 * provider mana pun. Dipakai untuk menerjemahkan id CoinGecko menjadi simbol
 * saat CoinGecko sedang tidak bisa dihubungi.
 */
const symbolById = new Map<string, string>();

/**
 * Simbol -> id CoinGecko. Id CoinGecko dipakai sebagai identitas kanonik:
 * watchlist dan tautan menyimpan id, jadi kalau saat failover id tiba-tiba
 * berubah menjadi slug CoinPaprika ("btc-bitcoin"), bintang watchlist akan
 * hilang. Peta ini diisi setiap kali CoinGecko berhasil dihubungi.
 */
const cgIdBySymbol = new Map<string, string>();

function rememberSymbols(coins: { id: string; symbol: string }[]) {
  for (const coin of coins) {
    if (coin?.id && coin?.symbol) {
      symbolById.set(coin.id, String(coin.symbol).toUpperCase());
    }
  }
}

/** Seperti rememberSymbols, tapi juga mencatat id kanonik dari CoinGecko. */
function rememberCg(coins: { id: string; symbol: string }[]) {
  for (const coin of coins) {
    if (!coin?.id || !coin?.symbol) continue;
    const symbol = String(coin.symbol).toUpperCase();
    symbolById.set(coin.id, symbol);
    if (!cgIdBySymbol.has(symbol)) cgIdBySymbol.set(symbol, coin.id);
  }
}

interface CpIndex {
  at: number;
  byId: Map<string, CpTicker>;
  bySlug: Map<string, CpTicker>;
  bySymbol: Map<string, CpTicker>;
}

let cpIndex: CpIndex | null = null;
let cpIndexPending: Promise<CpIndex | null> | null = null;

/**
 * Indeks seluruh pasar CoinPaprika (2.000 aset teratas), dipakai untuk
 * mencocokkan id CoinGecko ("bitcoin") ke id CoinPaprika ("btc-bitcoin").
 * Hanya dipanggil saat CoinGecko bermasalah, dan hasilnya dipakai 5 menit.
 */
async function getCpIndex(): Promise<CpIndex | null> {
  if (cpIndex && Date.now() - cpIndex.at < 300_000) return cpIndex;
  if (cpIndexPending) return cpIndexPending;

  const task = (async (): Promise<CpIndex | null> => {
    try {
      const res = await cpFetch("/tickers?limit=2000", 300);
      const list = (await res.json()) as CpTicker[];
      if (!Array.isArray(list)) return null;

      const byId = new Map<string, CpTicker>();
      const bySlug = new Map<string, CpTicker>();
      const bySymbol = new Map<string, CpTicker>();

      for (const ticker of list) {
        const id = String(ticker.id ?? "").toLowerCase();
        if (id && !byId.has(id)) byId.set(id, ticker);

        const slug = id.split("-").slice(1).join("-");
        if (slug && !bySlug.has(slug)) bySlug.set(slug, ticker);

        const symbol = String(ticker.symbol ?? "").toUpperCase();
        if (symbol && !bySymbol.has(symbol)) bySymbol.set(symbol, ticker);

        if (ticker.id && symbol) symbolById.set(ticker.id, symbol);
      }

      cpIndex = { at: Date.now(), byId, bySlug, bySymbol };
      return cpIndex;
    } catch {
      return null;
    } finally {
      cpIndexPending = null;
    }
  })();

  cpIndexPending = task;
  return task;
}

/** Terjemahkan id apa pun (CoinGecko atau CoinPaprika) ke id CoinPaprika. */
async function resolveCpId(id: string): Promise<string | null> {
  const lower = id.toLowerCase();
  const index = await getCpIndex();

  if (index) {
    // Sudah berupa id CoinPaprika? (btc-bitcoin)
    if (index.byId.has(lower)) return lower;

    // Id CoinGecko: slug CoinPaprika = bagian setelah tanda hubung pertama.
    const bySlug = index.bySlug.get(lower);
    if (bySlug) return bySlug.id;

    const symbol = symbolById.get(lower);
    if (symbol) {
      const bySymbol = index.bySymbol.get(symbol);
      if (bySymbol) return bySymbol.id;
    }
  }

  // Di luar 2.000 aset teratas: cek langsung, id CoinPaprika selalu valid.
  if (lower.includes("-")) {
    try {
      await cpFetch(`/coins/${encodeURIComponent(lower)}`, DETAIL_TTL / 1000);
      return lower;
    } catch {
      return null;
    }
  }

  return null;
}

function cpTickerToMarket(
  ticker: CpTicker,
  currency: CurrencyCode,
): CoinMarket {
  const rate = CURRENCIES[currency].usdRate;
  const quote = ticker.quotes?.USD ?? {};

  const price = Number(quote.price ?? 0) * rate;
  const change = Number(quote.percent_change_24h ?? 0);
  // high/low 24 jam tidak tersedia di /tickers; turunkan dari perubahan 24 jam
  // supaya kolomnya tidak nol.
  const previous = change > -100 ? price / (1 + change / 100) : price;

  const symbol = String(ticker.symbol ?? "");
  // Pakai id CoinGecko kalau sudah dikenal (lihat cgIdBySymbol), supaya
  // watchlist dan tautan tidak berubah saat penyedia data berganti.
  const canonicalId = cgIdBySymbol.get(symbol.toUpperCase()) ?? ticker.id;

  return {
    id: canonicalId,
    symbol: symbol.toLowerCase(),
    name: ticker.name,
    image: cpLogo(ticker.id),
    current_price: price,
    market_cap: Number(quote.market_cap ?? 0) * rate,
    market_cap_rank: Number(ticker.rank ?? 0),
    total_volume: Number(quote.volume_24h ?? 0) * rate,
    high_24h: Math.max(price, previous),
    low_24h: Math.min(price, previous),
    price_change_percentage_24h: change,
  };
}

function cpDetail(coin: CpCoin, ticker: CpTicker): CoinDetail {
  const quote = ticker.quotes?.USD ?? {};
  const priceUsd = Number(quote.price ?? 0);

  // CoinPaprika free hanya memberi USD. Mata uang lain diestimasi dengan
  // kurs statis; nilai ini akan dikoreksi lagi oleh WebSocket di browser.
  const current_price: Record<string, number> = {};
  const market_cap: Record<string, number> = {};
  const total_volume: Record<string, number> = {};

  for (const code of Object.keys(CURRENCIES) as CurrencyCode[]) {
    const rate = CURRENCIES[code].usdRate;
    current_price[code] = priceUsd * rate;
    market_cap[code] = Number(quote.market_cap ?? 0) * rate;
    total_volume[code] = Number(quote.volume_24h ?? 0) * rate;
  }

  const rank = Number(ticker.rank ?? coin.rank ?? 0);
  const symbol = String(coin.symbol ?? "");

  return {
    id: cgIdBySymbol.get(symbol.toUpperCase()) ?? coin.id,
    symbol: symbol.toLowerCase(),
    name: coin.name,
    image: { large: coin.logo || cpLogo(coin.id) },
    market_cap_rank: rank > 0 ? rank : null,
    description: { en: coin.description ?? "" },
    market_data: {
      current_price,
      price_change_percentage_24h: Number(quote.percent_change_24h ?? 0),
      market_cap,
      total_volume,
      circulating_supply: Number(ticker.circulating_supply ?? 0),
    },
  };
}

async function loadCpMarkets(
  currency: CurrencyCode,
  limit: number,
): Promise<CoinMarket[] | null> {
  try {
    const res = await cpFetch(`/tickers?limit=${Math.min(limit, 2000)}`, 300);
    const list = (await res.json()) as CpTicker[];
    if (!Array.isArray(list) || list.length === 0) return null;

    const mapped = list.map((ticker) => cpTickerToMarket(ticker, currency));
    rememberSymbols(mapped);
    return mapped;
  } catch {
    return null;
  }
}

async function loadCpDetail(id: string): Promise<CoinDetail | null> {
  const cpId = await resolveCpId(id);
  if (!cpId) return null;

  try {
    const [coinRes, tickerRes] = await Promise.all([
      cpFetch(`/coins/${encodeURIComponent(cpId)}`, 600),
      cpFetch(`/tickers/${encodeURIComponent(cpId)}`, 180),
    ]);

    const coin = (await coinRes.json()) as CpCoin;
    const ticker = (await tickerRes.json()) as CpTicker;
    if (!coin?.id) return null;

    rememberSymbols([{ id: coin.id, symbol: coin.symbol }]);
    return cpDetail(coin, ticker);
  } catch {
    return null;
  }
}

// --- Binance klines (cadangan chart) ---

interface CandleBundle {
  ohlc: OhlcPoint[];
  volumes: [number, number][];
}

/** Cari simbol Binance untuk sebuah id koin, lewat peta yang sudah dipelajari. */
async function symbolForId(id: string): Promise<string | null> {
  const known =
    symbolById.get(id) ?? symbolById.get(id.toLowerCase());
  if (known) return known;

  const index = await getCpIndex();
  if (!index) return null;

  const lower = id.toLowerCase();
  const hit =
    index.byId.get(lower) ??
    index.bySlug.get(lower) ??
    index.bySymbol.get(lower.toUpperCase());
  const symbol = String(hit?.symbol ?? "").toUpperCase();
  return symbol || null;
}

async function binanceCandles(
  id: string,
  days: number | "max",
  currency: CurrencyCode,
): Promise<CandleBundle | null> {
  const symbol = await symbolForId(id);
  if (!symbol) return null;

  const tradable = await getTradableAssets();
  const plan = planStream(symbol, tradable);
  if (!plan) return null;

  const { interval, limit } = klinePlan(days);
  const rate = CURRENCIES[currency].usdRate;

  try {
    const res = await bnFetch(
      `/api/v3/klines?symbol=${plan.base}USDT&interval=${interval}&limit=${limit}`,
      300,
    );
    const rows = (await res.json()) as unknown[][];
    if (!Array.isArray(rows) || rows.length === 0) return null;

    const ohlc: OhlcPoint[] = [];
    const volumes: [number, number][] = [];

    for (const row of rows) {
      const time = Number(row[0]);
      const open = Number(row[1]);
      const high = Number(row[2]);
      const low = Number(row[3]);
      const close = Number(row[4]);
      const quoteVolume = Number(row[7]);

      if (![time, open, high, low, close].every(Number.isFinite)) continue;

      const divisor = plan.divisor;
      ohlc.push([
        time,
        open / divisor * rate,
        high / divisor * rate,
        low / divisor * rate,
        close / divisor * rate,
      ]);

      if (Number.isFinite(quoteVolume)) {
        volumes.push([time, (quoteVolume / divisor) * rate]);
      }
    }

    if (ohlc.length === 0) return null;
    return { ohlc, volumes };
  } catch {
    return null;
  }
}

// --- Endpoint publik ---

/**
 * Top coins untuk dashboard. CoinGecko lebih dulu (punya market cap rank dan
 * sparkline), CoinPaprika dipakai kalau CoinGecko tidak bisa dihubungi.
 */
export async function getTopCoins(
  currency: CurrencyCode = DEFAULT_CURRENCY,
  perPage = 100,
  page = 1,
): Promise<CoinMarket[] | null> {
  const key = `markets:${currency}:${perPage}:${page}`;

  return cached<CoinMarket[]>(key, MARKETS_TTL, async () => {
    try {
      const res = await cgFetch(
        `/coins/markets?vs_currency=${currency}&order=market_cap_desc&per_page=${perPage}&page=${page}&sparkline=true&price_change_percentage=1h,24h,7d`,
        300,
      );
      const json = (await res.json()) as CoinMarket[];
      if (Array.isArray(json) && json.length > 0) {
        rememberCg(json);
        return json;
      }
    } catch {
      // CoinGecko tidak bisa dihubungi: lanjut ke cadangan.
    }

    return loadCpMarkets(currency, perPage * Math.max(page, 1));
  });
}

/** Detail koin. CoinGecko mengembalikan semua mata uang sekaligus. */
export async function getCoinDetail(id: string): Promise<CoinDetail | null> {
  return cached<CoinDetail>(`detail:${id}`, DETAIL_TTL, async () => {
    try {
      const res = await cgFetch(
        `/coins/${encodeURIComponent(id)}?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=true`,
        180,
      );
      const json = (await res.json()) as CoinDetail;
      if (json?.id) {
        rememberCg([json]);
        return json;
      }
    } catch {
      // lanjut ke cadangan
    }

    return loadCpDetail(id);
  });
}

function bundleToChart(bundle: CandleBundle): ChartData {
  return {
    prices: bundle.ohlc.map(([time, , , , close]) => [time, close]),
    market_caps: [],
    total_volumes: bundle.volumes,
  };
}

/** History harga untuk chart area. */
export async function getCoinHistory(
  id: string,
  days: number | "max" = 7,
  currency: CurrencyCode = DEFAULT_CURRENCY,
): Promise<ChartData | null> {
  const key = `history:${id}:${days}:${currency}`;

  return cached<ChartData>(key, CHART_TTL, async () => {
    try {
      const res = await cgFetch(
        `/coins/${encodeURIComponent(id)}/market_chart?vs_currency=${currency}&days=${days}`,
        300,
      );
      const json = (await res.json()) as ChartData;
      if (Array.isArray(json?.prices) && json.prices.length > 0) return json;
    } catch {
      // lanjut ke cadangan
    }

    const bundle = await binanceCandles(id, days, currency);
    return bundle ? bundleToChart(bundle) : null;
  });
}

/** OHLC untuk candlestick. */
export async function getCoinOhlc(
  id: string,
  days: number | "max" = 7,
  currency: CurrencyCode = DEFAULT_CURRENCY,
): Promise<OhlcPoint[] | null> {
  const key = `ohlc:${id}:${days}:${currency}`;

  const data = await cached<OhlcPoint[]>(key, CHART_TTL, async () => {
    try {
      const res = await cgFetch(
        `/coins/${encodeURIComponent(id)}/ohlc?vs_currency=${currency}&days=${days}`,
        300,
      );
      const json = (await res.json()) as OhlcPoint[];
      if (Array.isArray(json) && json.length > 0) return json;
    } catch {
      // lanjut ke cadangan
    }

    const bundle = await binanceCandles(id, days, currency);
    return bundle?.ohlc ?? null;
  });

  return Array.isArray(data) ? data : null;
}

/** Statistik global pasar (CoinGecko selalu USD, CoinPaprika juga). */
export async function getGlobal(): Promise<GlobalData | null> {
  return cached<GlobalData>("global", GLOBAL_TTL, async () => {
    try {
      const res = await cgFetch(`/global`, 600);
      const json = (await res.json()) as { data?: GlobalData };
      if (json?.data) return json.data;
    } catch {
      // lanjut ke cadangan
    }

    try {
      const res = await cpFetch(`/global`, 600);
      const json = (await res.json()) as CpGlobal;
      if (!json) return null;

      return {
        total_market_cap: { usd: Number(json.market_cap_usd ?? 0) },
        total_volume: { usd: Number(json.volume_24h_usd ?? 0) },
        market_cap_percentage: {
          btc: Number(json.bitcoin_dominance_percentage ?? 0),
        },
        market_cap_change_percentage_24h_usd: Number(
          json.market_cap_change_24h ?? 0,
        ),
        active_cryptocurrencies: Number(json.cryptocurrencies_number ?? 0),
        markets: 0,
      };
    } catch {
      return null;
    }
  });
}

/** Pencarian koin lintas seluruh pasar. */
export async function searchCoins(query: string): Promise<SearchCoinItem[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const key = `search:${trimmed.toLowerCase()}`;

  const data = await cached<{ coins: SearchCoinItem[] }>(
    key,
    SEARCH_TTL,
    async () => {
      try {
        const res = await cgFetch(
          `/search?query=${encodeURIComponent(trimmed)}`,
          600,
        );
        const json = (await res.json()) as { coins?: SearchCoinItem[] };
        if (json?.coins?.length) {
          rememberCg(json.coins);
          return { coins: json.coins };
        }
      } catch {
        // lanjut ke cadangan
      }

      try {
        const res = await cpFetch(`/search/?q=${encodeURIComponent(trimmed)}`, 600);
        const json = (await res.json()) as { currencies?: CpTicker[] };
        const coins: SearchCoinItem[] = (json.currencies ?? [])
          .slice(0, 10)
          .map((item) => ({
            id:
              cgIdBySymbol.get(String(item.symbol ?? "").toUpperCase()) ??
              item.id,
            name: item.name,
            symbol: item.symbol,
            market_cap_rank: item.rank > 0 ? item.rank : null,
            thumb: cpLogo(item.id),
          }));
        return coins.length > 0 ? { coins } : null;
      } catch {
        return null;
      }
    },
  );

  return data?.coins?.slice(0, 10) ?? [];
}

/** Status rate limit terakhir, berguna untuk indikator UI. */
export function getUpstreamStatus(): {
  coolingDown: boolean;
  retryInMs: number;
} {
  const remaining = cooldownUntil - Date.now();
  return { coolingDown: remaining > 0, retryInMs: Math.max(remaining, 0) };
}
