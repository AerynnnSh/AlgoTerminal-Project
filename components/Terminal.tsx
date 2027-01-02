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
import { destinations, isActive, repositoryUrl } from "@/lib/navigation";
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
import { Status, Change, Waiting, timeLabel } from "./MarketUI";
import { AccountControl } from "./AccountControl";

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
  const track = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const rail = track.current;
    const current = rail?.querySelector<HTMLAnchorElement>("[aria-current]");
    if (!rail || !current) return;
    function edges() {
      if (!rail) return;
      const end = rail.scrollWidth - rail.clientWidth;
      rail.toggleAttribute("data-scroll", end > 0);
      rail.style.setProperty(
        "--fade-left",
        rail.scrollLeft > 1 ? "22px" : "0px",
      );
      rail.style.setProperty(
        "--fade-right",
        rail.scrollLeft < end - 1 ? "22px" : "0px",
      );
    }
    function align() {
      if (!rail || !current) return;
      const center = current.offsetLeft + current.offsetWidth / 2;
      rail.style.setProperty("--tab-left", current.offsetLeft + "px");
      rail.style.setProperty("--tab-width", current.offsetWidth + "px");
      if (rail.scrollWidth > rail.clientWidth)
        rail.scrollLeft = center - rail.clientWidth / 2;
      edges();
    }
    align();
    rail.addEventListener("scroll", edges, { passive: true });
    const resize = new ResizeObserver(align);
    resize.observe(rail);
    for (const tab of rail.querySelectorAll("a")) resize.observe(tab);
    return () => {
      resize.disconnect();
      rail.removeEventListener("scroll", edges);
    };
  }, [path]);
  return (
    <nav ref={track} aria-label="Markets" className="tabs market-tabs">
      {destinations.map(([href, label]) => {
        const Icon = icons[href];
        return (
          <Link
            key={href}
            href={href}
            prefetch={false}
            onClick={clearDraft}
            aria-current={isActive(path, href) ? "page" : undefined}
          >
            <Icon size={18} />
            {label}
            {href === "/favorites" &&
              (favorites.ready ? (
                <span className="favorite-count"> {favorites.ids.length}</span>
              ) : (
                !favorites.failed && (
                  <span className="skeleton count-skeleton" aria-hidden />
                )
              ))}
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
                <strong className="quote-value" key={format(stats.cap, true)}>
                  {format(stats.cap, true)}
                </strong>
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
  const [refreshAt, setRefreshAt] = useState<number | null>(null);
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
  useEffect(() => {
    if (!refreshAt || market.busy) return;
    const timer = setTimeout(() => setRefreshAt(null), 3200);
    return () => clearTimeout(timer);
  }, [refreshAt, market.busy]);
  function refreshMarket() {
    setRefreshAt(Date.now());
    setRefresh((n) => n + 1);
  }
  function priceFeedback(requested: number) {
    if (market.busy) return "Checking market prices…";
    if (market.error)
      return (
        market.error +
        (market.retryAt ? " · Retry at " + timeLabel(market.retryAt) : "")
      );
    if (!market.updatedAt) return "Prices unavailable";
    const label =
      market.updatedAt >= requested
        ? "Prices updated "
        : market.expiresAt > requested
          ? "Prices still fresh · Updated "
          : "Last snapshot ";
    return label + timeLabel(market.updatedAt);
  }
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
                aria-busy={market.busy}
                data-feedback={refreshAt !== null}
                onClick={refreshMarket}
              >
                <RefreshCw key={refresh} size={17} />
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
              <AccountControl account={favorites} />
            </div>
          </div>
        </header>
        <div className="wrap navigation">
          <MarketTabs />
        </div>
      </div>
      {refreshAt !== null && (
        <div className="refresh-note" role="status" key={refresh}>
          {priceFeedback(refreshAt)}
        </div>
      )}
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
        <div className="footer-brand">
          <Link className="brand" href="/" onClick={clearDraft}>
            AlgoTerminal
          </Link>
          <p>Crypto markets and portfolio tracking.</p>
          <a
            className="repo-icon"
            aria-label="GitHub repository"
            href={repositoryUrl}
          >
            <Github size={21} aria-hidden />
          </a>
        </div>
        <div className="footer-links">
          <strong>Product</strong>
          {destinations.map(([href, label]) => (
            <Link key={href} href={href} prefetch={false} onClick={clearDraft}>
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
          <Link href="/news" prefetch={false}>
            RSS publishers
          </Link>
          <a href="https://www.forexfactory.com/calendar">ForexFactory</a>
          <a href="https://drpc.org/docs/ethereum-api">dRPC</a>
          <a href="https://defillama.com/">DefiLlama</a>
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
