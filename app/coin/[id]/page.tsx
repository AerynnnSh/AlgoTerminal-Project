import { getCoinDetail, getCoinHistory, getCoinOhlc } from "@/lib/api";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import CoinChart from "@/components/CoinChart";
import BackButton from "@/components/BackButton";
import ProfitCalculator from "@/components/ProfitCalculator";
import DetailWatchlistButton from "@/components/DetailWatchlistButton";
import DetailCurrencySwitcher from "@/components/DetailCurrencySwitcher";
import LivePrice from "@/components/LivePrice";
import SanitizedHtml from "@/components/SanitizedHtml";
import { isCurrencyCode, type CurrencyCode } from "@/lib/currency";
import { parseDays, parseIndicators, parseView } from "@/lib/timeframe";

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    cur?: string;
    tf?: string;
    view?: string;
    ind?: string;
  }>;
}

export default async function CoinPage({ params, searchParams }: PageProps) {
  const { id } = await params;
  const sp = await searchParams;
  const currency: CurrencyCode = isCurrencyCode(sp.cur) ? sp.cur : "usd";
  const days = parseDays(sp.tf) ?? 7;
  const view = parseView(sp.view);
  const { indicators, panels } = parseIndicators(sp.ind);

  // Fetch Data Parallel
  const [coin, history, ohlc] = await Promise.all([
    getCoinDetail(id),
    getCoinHistory(id, days, currency),
    getCoinOhlc(id, days, currency),
  ]);

  // --- TAMPILAN ERROR / LOADING ---
  if (!coin) {
    return (
      <main className="min-h-screen pt-24 pb-12 px-6 flex flex-col items-center justify-center text-center">
        <div className="text-6xl mb-4 animate-pulse">⏳</div>
        <h1 className="text-2xl font-bold font-mono text-primary mb-2">
          Syncing Data...
        </h1>
        <p className="text-muted-foreground max-w-md">
          Data sedang diambil atau API limit tercapai. Silakan tunggu sebentar
          lalu refresh.
        </p>
        <Link
          href="/"
          className="mt-8 px-6 py-2 bg-card border border-border rounded hover:bg-muted transition-colors flex items-center gap-2 text-foreground"
        >
          <ArrowLeft size={16} /> Dashboard
        </Link>
      </main>
    );
  }

  const market = coin.market_data ?? {};
  const priceValue = Number(market.current_price?.[currency] ?? 0);
  const change24h = Number(market.price_change_percentage_24h ?? 0);

  return (
    <main className="min-h-screen pt-24 pb-12 px-4 md:px-8 font-sans max-w-7xl mx-auto">
      {/* Tombol Back + Currency Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-8">
        <BackButton />
        <DetailCurrencySwitcher current={currency} />
      </div>

      {/* Header Info Koin */}
      <div className="flex flex-col md:flex-row gap-6 items-start md:items-center mb-8 pb-8 border-b border-border">
        {/* Icon Container */}
        <div className="p-4 bg-card rounded-2xl border border-border shadow-sm">
          <img
            src={coin.image.large}
            alt={coin.name}
            className="w-12 h-16 md:w-16 md:h-16"
            width={64}
            height={64}
          />
        </div>

        <div>
          {/* Nama Koin */}
          <h1 className="text-4xl md:text-5xl font-black font-sans text-foreground tracking-tight">
            {coin.name}
          </h1>
          <div className="flex flex-wrap items-center gap-3 mt-2">
            {/* Symbol */}
            <span className="bg-muted text-muted-foreground px-3 py-1 rounded text-sm font-mono uppercase tracking-wide border border-border">
              {coin.symbol}
            </span>
            {/* Rank */}
            <span className="bg-primary/10 text-primary px-3 py-1 rounded text-sm font-mono border border-primary/20">
              Rank #{coin.market_cap_rank ?? "—"}
            </span>
            {/* Star / Watchlist */}
            <DetailWatchlistButton
              coinId={coin.id}
              label={`${coin.name} (${String(coin.symbol).toUpperCase()})`}
            />
          </div>
        </div>

        <div className="md:ml-auto text-left md:text-right">
          <div className="text-xs text-muted-foreground font-mono uppercase tracking-widest mb-1">
            Current Price · {currency.toUpperCase()}
          </div>
          {/* Harga: SSR value + live update dari stream */}
          <LivePrice
            coinId={coin.id}
            symbol={String(coin.symbol).toUpperCase()}
            fallbackPrice={priceValue}
            currency={currency}
          />
          {/* Persentase */}
          <div
            className={`text-lg font-bold mt-1 ${
              change24h >= 0 ? "text-emerald-500" : "text-rose-500"
            }`}
          >
            {change24h.toFixed(2)}% (24h)
          </div>
        </div>
      </div>

      {/* --- CHART AREA --- */}
      <div className="mb-8 w-full min-h-[480px] p-4 rounded-xl border border-border bg-card shadow-sm">
        {history ? (
          <CoinChart
            key={`${coin.id}-${currency}`}
            coinId={coin.id}
            currency={currency}
            initialHistory={history}
            initialOhlc={ohlc}
            initialDays={days}
            initialView={view}
            initialIndicators={indicators}
            initialPanels={panels}
          />
        ) : (
          <div className="h-[400px] w-full flex items-center justify-center text-muted-foreground font-mono">
            Chart Data Unavailable (API Limit)
          </div>
        )}
      </div>

      {/* Grid Statistik */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        <StatCard
          label="Market Cap"
          value={formatMoney(market.market_cap?.[currency], currency)}
        />
        <StatCard
          label="Total Volume (24h)"
          value={formatMoney(market.total_volume?.[currency], currency)}
        />
        <StatCard
          label="Circulating Supply"
          value={`${(market.circulating_supply ?? 0).toLocaleString("en-US")} ${String(
            coin.symbol,
          ).toUpperCase()}`}
          accent
        />
      </div>

      {/* --- GRID LAYOUT: DESKRIPSI + KALKULATOR --- */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-12">
        {/* Kolom Kiri: Deskripsi (Lebar 2/3) */}
        <div className="lg:col-span-2 p-6 md:p-8 rounded-xl border border-border bg-card shadow-sm h-full">
          <h3 className="text-foreground font-mono text-xl mb-6 flex items-center gap-3">
            <span className="w-1 h-6 bg-primary rounded-full shadow-[0_0_10px_var(--primary)]"></span>
            {"/// ASSET PROTOCOL"}
          </h3>
          <CoinDescription raw={coin.description?.en} />
        </div>

        {/* Kolom Kanan: Kalkulator Profit (Lebar 1/3) */}
        <div className="lg:col-span-1 h-full">
          <ProfitCalculator
            currentPrice={priceValue}
            symbol={coin.symbol}
            currency={currency}
          />
        </div>
      </div>
    </main>
  );
}

function StatCard({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div className="p-6 rounded-xl border border-border bg-card hover:border-primary/50 transition-colors shadow-sm">
      <div className="text-muted-foreground text-xs uppercase font-mono mb-2 tracking-widest">
        {label}
      </div>
      <div
        className={`text-2xl font-bold tracking-tight font-mono tabular-nums ${
          accent ? "text-primary" : "text-foreground"
        }`}
      >
        {value}
      </div>
    </div>
  );
}

function formatMoney(value: unknown, currency: CurrencyCode): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
    maximumFractionDigits: num >= 1000 ? 0 : 2,
  }).format(num);
}

// Sanitasi dilakukan di client (DOMParser tidak ada di server),
// jadi HTML mentah dilewatkan sebagai prop ke komponen ini.
function CoinDescription({ raw }: { raw?: string }) {
  return <SanitizedHtml html={raw ?? ""} />;
}
