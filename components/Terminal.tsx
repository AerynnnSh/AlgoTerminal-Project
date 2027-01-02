"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import { notifyQuery } from "@/lib/query";
import {
  Suspense,
  useLayoutEffect,
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  CalendarDays,
  Waves,
  ChartColumn,
  ChartNoAxesCombined,
  LayoutDashboard,
  Layers,
  Star,
  Wallet,
  Bell,
  Github,
  Moon,
  Newspaper,
  RefreshCw,
  Search,
  Sun,
  X,
} from "lucide-react";
import { useTerminalSearch } from "@/lib/useTerminalSearch";
import { destinations, isActive } from "@/lib/navigation";
import { useFeed, type Resource } from "@/lib/useFeed";
import { useTracker } from "@/lib/useTracker";
import { useFavorites } from "@/lib/useFavorites";
import {
  money,
  convert,
  percent,
  type Asset,
  type Value,
  type Currency,
} from "@/lib/markets";
import type { globalMarket, fx } from "@/lib/normalize";
import { Status, Change, Waiting } from "./MarketUI";

interface State {
  market: Resource<Asset[]>;
  tracker: ReturnType<typeof useTracker>;
  favorites: ReturnType<typeof useFavorites>;
  search: string;
  setSearch: (s: string) => void;
  clearDraft: () => void;
  currency: Currency;
  multiplier: number;
  format: (usd: Value, compact?: boolean) => string;
  refresh: number;
}
const Context = createContext<State | null>(null);
export function useTerminal() {
  const value = useContext(Context);
  if (!value) throw new Error("Missing terminal provider");
  return value;
}

const icons = {
  "/": Layers,
  "/favorites": Star,
  "/portfolio": Wallet,
  "/alerts": Bell,
  "/funding": ChartNoAxesCombined,
  "/heatmap": LayoutDashboard,
  "/news": Newspaper,
  "/calendar": CalendarDays,
  "/whales": Waves,
  "/ibit": ChartColumn,
};

// Next Link also changes the query on same-path navigation without popstate.
function QuerySync() {
  const params = useSearchParams();
  useLayoutEffect(notifyQuery, [params]);
  return null;
}

function MarketTabs() {
  const path = usePathname();
  const { clearDraft, favorites } = useTerminal();
  return (
    <nav aria-label="Markets" className="tabs market-tabs">
      {destinations.map(([href, label]) => {
        const Icon = icons[href];
        return (
          <Link
            key={href}
            href={href}
            onClick={clearDraft}
            aria-current={isActive(path, href) ? "page" : undefined}
          >
            <Icon size={18} />
            {label}
            {href === "/favorites" && <span>{favorites.ids.length}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

function SearchInput() {
  const { search, setSearch } = useTerminal();
  const field = useRef<HTMLInputElement>(null);
  const path = usePathname();
  const router = useRouter();
  useEffect(() => {
    function focus(e: KeyboardEvent) {
      if (e.key === "/" && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        field.current?.focus();
      }
    }
    document.addEventListener("keydown", focus);
    return () => document.removeEventListener("keydown", focus);
  }, []);
  return (
    <form
      role="search"
      className="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (
          path.startsWith("/coin/") ||
          path === "/heatmap" ||
          path === "/news" ||
          path === "/calendar" ||
          path === "/whales" ||
          path === "/ibit"
        ) {
          router.push(search ? "/?" + new URLSearchParams({ q: search }) : "/");
          setSearch("");
        } else document.getElementById("assets")?.scrollIntoView();
      }}
    >
      <Search size={18} />
      <input
        ref={field}
        placeholder={
          path.startsWith("/portfolio")
            ? "Search holdings"
            : path === "/alerts"
              ? "Search alerts"
              : path === "/favorites"
                ? "Search favorites"
                : "Search assets"
        }
        aria-label="Search by name or symbol"
        maxLength={80}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setSearch("");
        }}
      />
      {search ? (
        <button
          type="button"
          aria-label="Clear search"
          className="icon"
          onClick={() => {
            setSearch("");
            field.current?.focus();
          }}
        >
          <X size={16} />
        </button>
      ) : (
        <kbd>/</kbd>
      )}
    </form>
  );
}

function Overview() {
  const path = usePathname();
  const { format, refresh } = useTerminal();
  const feed = useFeed<NonNullable<ReturnType<typeof globalMarket>>>(
    "/api/market?feed=global",
    refresh,
  );
  const stats = feed.data;
  if (path !== "/" && path !== "/favorites") return null;
  return (
    <>
      {path === "/" && <h1 className="wrap markets-title">Crypto markets</h1>}
      <section aria-label="Global market statistics" className="wrap overview">
        {stats ? (
          <>
            <div className="market-total">
              <div className="heading">
                <h2>Total market cap</h2>
                <Status feed={feed} />
              </div>
              <div className="market-value">
                <strong>{format(stats.cap, true)}</strong>
                {stats.change != null && (
                  <span className="change-tag">
                    <Change value={stats.change} /> 24h
                  </span>
                )}
              </div>
              <p>
                24h volume <b>{format(stats.volume, true)}</b>
              </p>
            </div>
            <dl className="dominance">
              {(["btc", "eth"] as const).map((key) => {
                const value = stats[key];
                return (
                  <div key={key}>
                    <dt>{key.toUpperCase()} dominance</dt>
                    <dd>
                      {percent(value, false)}
                      {value != null && value >= 0 && value <= 100 && (
                        <span aria-hidden className="ticks">
                          <i style={{ width: value + "%" }} />
                        </span>
                      )}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </>
        ) : (
          <Waiting feed={feed} label="Global market statistics" />
        )}
      </section>
    </>
  );
}

export function Terminal({ children }: { children: React.ReactNode }) {
  const [refresh, setRefresh] = useState(0);
  const { search, setSearch, clearDraft } = useTerminalSearch();
  const [choice, setChoice] = useState<Currency>(() => {
    try {
      if (
        typeof window !== "undefined" &&
        localStorage.getItem("astra-unit") === "IDR"
      )
        return "IDR";
    } catch {
      /* Keep the display usable with storage disabled. */
    }
    return "USD";
  });
  const { resolvedTheme, setTheme } = useTheme();
  const favorites = useFavorites();
  const { configured } = favorites;
  const market = useFeed<Asset[]>("/api/market", refresh);
  const tracker = useTracker(
    favorites.ready ? favorites.accountKey : undefined,
    market,
  );
  const rates = useFeed<NonNullable<ReturnType<typeof fx>>>(
    "/api/market?feed=fx",
    refresh,
  );
  const rate = !rates.error && rates.data ? rates.data.rate : null;
  const currency = rate ? choice : "USD";
  const format = (usd: Value, compact = false) =>
    money(convert(usd, currency, rate), currency, compact);
  function select(code: Currency) {
    setChoice(code);
    try {
      localStorage.setItem("astra-unit", code);
    } catch {}
  }
  const accountLabel =
    configured === null
      ? favorites.failed
        ? "Unavailable"
        : "Loading…"
      : favorites.user
        ? "Sign out"
        : configured
          ? "Sign in"
          : "Guest";
  return (
    <Context.Provider
      value={{
        market,
        favorites,
        tracker,
        search,
        setSearch,
        clearDraft,
        currency,
        multiplier: currency === "IDR" && rate ? rate : 1,
        format,
        refresh,
      }}
    >
      <Suspense fallback={null}>
        <QuerySync />
      </Suspense>
      <a href="#content" className="skip">
        Skip to content
      </a>
      <div className="terminal-head">
        <header>
          <div className="wrap topbar">
            <Link href="/" className="brand" onClick={clearDraft}>
              <svg
                width="36"
                height="36"
                viewBox="0 0 36 36"
                fill="currentColor"
                aria-hidden
              >
                <path d="M1 31 15 5h7L8 31zm12 0 6-11h7l-6 11zm9-16 4-7 10 23h-8z" />
              </svg>
              AlgoTerminal
            </Link>
            <SearchInput />
            <div className="actions">
              <button
                className="icon refresh"
                title="Refresh market data"
                aria-label="Refresh market data"
                disabled={market.busy}
                onClick={() => setRefresh((n) => n + 1)}
              >
                <RefreshCw size={17} />
              </button>
              <div
                className="segments"
                role="group"
                aria-label="Display currency"
              >
                {(["USD", "IDR"] as const).map((code) => (
                  <button
                    key={code}
                    disabled={code === "IDR" && !rate}
                    aria-pressed={currency === code}
                    onClick={() => select(code)}
                  >
                    {code}
                  </button>
                ))}
              </div>
              <button
                className="icon theme"
                aria-label="Toggle light and dark theme"
                onClick={() =>
                  setTheme(resolvedTheme === "dark" ? "light" : "dark")
                }
              >
                <Sun size={20} />
                <Moon size={20} />
              </button>
              <button
                className="account"
                onClick={favorites.account}
                disabled={!configured || favorites.pending}
                title={
                  configured === null
                    ? favorites.failed
                      ? "Account status unavailable"
                      : "Checking account status"
                    : !configured
                      ? "GitHub sign-in is not configured"
                      : favorites.user
                        ? "Sign out of GitHub"
                        : "Sign in with GitHub"
                }
                aria-label={accountLabel + " · GitHub"}
              >
                <Github size={18} />
                <span>{accountLabel}</span>
              </button>
            </div>
          </div>
        </header>
        <div className="wrap navigation">
          <MarketTabs />
        </div>
      </div>
      <div className="wrap">
        {favorites.message && (
          <div className="notice" role="status">
            {favorites.message}{" "}
            {favorites.failed && (
              <button className="text-action" onClick={favorites.retry}>
                Retry
              </button>
            )}
          </div>
        )}
        {tracker.message && (
          <div role="alert" className="notice">
            {tracker.message}
            <button className="text-action" onClick={tracker.retry}>
              Reload list
            </button>
          </div>
        )}
        {rates.error && (
          <div className="notice">
            IDR unavailable. Showing USD.{" "}
            <Status source="ExchangeRate-API" feed={rates} />
          </div>
        )}
        {currency === "IDR" && rates.data && (
          <div className="fx">
            1 USD = {money(rate, "IDR")} ·{" "}
            <a href="https://www.exchangerate-api.com/">ExchangeRate-API</a> ·{" "}
            {new Date(rates.data.time).toLocaleDateString("en-GB")}
          </div>
        )}
      </div>
      <Overview />
      <main id="content" className="wrap">
        {children}
      </main>
      <footer className="wrap">
        <div>
          <Link className="brand" href="/" onClick={clearDraft}>
            AlgoTerminal
          </Link>
          <p>Crypto markets and portfolio tracking.</p>
          <Status feed={market} source="Market data · CoinGecko" />
          {configured === false && (
            <p>Guest mode · GitHub sign-in is not configured</p>
          )}
          <a
            className="repo-icon"
            aria-label="GitHub repository"
            title="GitHub repository"
            href="https://github.com/AerynnnSh/AlgoTerminal-Project"
          >
            <Github size={21} aria-hidden />
          </a>
        </div>
        <div className="footer-links">
          <strong>Product</strong>
          {destinations.map(([href, label]) => (
            <Link key={href} href={href} onClick={clearDraft}>
              {label}
            </Link>
          ))}
        </div>
        <div className="footer-links">
          <strong>Data sources</strong>
          <a href="https://www.coingecko.com/en/api">CoinGecko</a>
          <a href="https://www.exchangerate-api.com/">ExchangeRate-API</a>
          <a href="https://www.binance.com/">Binance</a>
          <a href="https://www.okx.com/">OKX</a>
          <a href="https://www.bitget.com/">Bitget</a>
          <Link href="/news">RSS publishers</Link>
          <a href="https://www.forexfactory.com/calendar">ForexFactory</a>
          <a href="https://eth.blockscout.com/">Blockscout</a>
          <a href="https://mempool.space/">mempool.space</a>
          <a href="https://btcfundflows.com/">btcfundflows</a>
        </div>
        <div className="legal">
          <span>© AerynnnSh</span>
          <span>For informational purposes only. Not financial advice.</span>
        </div>
      </footer>
    </Context.Provider>
  );
}
