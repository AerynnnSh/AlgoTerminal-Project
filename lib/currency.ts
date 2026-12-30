// Konfigurasi mata uang fiat yang didukung CoinGecko.
// Nilai disimpan di localStorage supaya server proxy dan client
// selalu memakai currency yang sama saat polling / SSE.

export type CurrencyCode = "usd" | "idr" | "eur" | "gbp" | "jpy";

export interface CurrencyConfig {
  code: CurrencyCode;
  symbol: string;
  label: string;
  locale: string;
  /** Harga per unit dalam USD, dipakai untuk estimasi konversi cepat. */
  usdRate: number;
}

export const CURRENCIES: Record<CurrencyCode, CurrencyConfig> = {
  usd: {
    code: "usd",
    symbol: "$",
    label: "USD",
    locale: "en-US",
    usdRate: 1,
  },
  idr: {
    code: "idr",
    symbol: "Rp",
    label: "IDR",
    locale: "id-ID",
    usdRate: 16500,
  },
  eur: {
    code: "eur",
    symbol: "€",
    label: "EUR",
    locale: "de-DE",
    usdRate: 0.92,
  },
  gbp: {
    code: "gbp",
    symbol: "£",
    label: "GBP",
    locale: "en-GB",
    usdRate: 0.78,
  },
  jpy: {
    code: "jpy",
    symbol: "¥",
    label: "JPY",
    locale: "ja-JP",
    usdRate: 153,
  },
};

export const STORAGE_KEY = "algoterminal-currency";

export function isCurrencyCode(value: unknown): value is CurrencyCode {
  return typeof value === "string" && value in CURRENCIES;
}

export function readStoredCurrency(): CurrencyCode {
  if (typeof window === "undefined") return "usd";
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return isCurrencyCode(raw) ? raw : "usd";
  } catch {
    return "usd";
  }
}

export function writeStoredCurrency(code: CurrencyCode): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, code);
  } catch {
    // Storage penuh / diblokir browser: abaikan, UI tetap jalan.
  }
}

/**
 * Format angka harga menjadi string dengan simbol mata uang.
 * Harga kecil (mis. $0.00012) butuh desimal lebih banyak agar tidak nol.
 */
export function formatPrice(
  value: number | null | undefined,
  code: CurrencyCode,
): string {
  const config = CURRENCIES[code];
  const amount = Number.isFinite(value as number) ? (value as number) : 0;

  let maximumFractionDigits = 2;
  if (amount > 0 && amount < 1) maximumFractionDigits = 6;
  if (amount > 0 && amount < 0.01) maximumFractionDigits = 8;

  try {
    return new Intl.NumberFormat(config.locale, {
      style: "currency",
      currency: config.code.toUpperCase(),
      maximumFractionDigits,
    }).format(amount);
  } catch {
    return `${config.symbol}${amount.toLocaleString("en-US", {
      maximumFractionDigits,
    })}`;
  }
}

/** Format nilai besar (market cap / volume) dengan singkatan B, M, T. */
export function formatCompact(
  value: number | null | undefined,
  code: CurrencyCode,
): string {
  const config = CURRENCIES[code];
  const amount = Number.isFinite(value as number) ? (value as number) : 0;

  const units: [number, string][] = [
    [1e12, "T"],
    [1e9, "B"],
    [1e6, "M"],
    [1e3, "K"],
  ];

  for (const [size, suffix] of units) {
    if (amount >= size) {
      return `${config.symbol}${(amount / size).toFixed(2)}${suffix}`;
    }
  }
  return `${config.symbol}${amount.toFixed(2)}`;
}

/** Estimasi konversi global stats (CoinGecko /global hanya USD) ke mata uang aktif. */
export function estimateFromUsd(
  usdValue: number | null | undefined,
  code: CurrencyCode,
): number {
  return (Number.isFinite(usdValue as number) ? (usdValue as number) : 0) *
    CURRENCIES[code].usdRate;
}
