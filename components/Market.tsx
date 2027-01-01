"use client";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Flame,
  Layers,
  Star,
  Wallet,
  Bell,
} from "lucide-react";
import {
  missing,
  paginate,
  selectAssets,
  type Asset,
  type Sort,
} from "@/lib/markets";
import type { trends } from "@/lib/normalize";
import { useFeed } from "@/lib/useFeed";
import { useTerminal } from "./Terminal";
import { Change, Favorite, Icon, Status, Waiting } from "./MarketUI";

function Trending() {
  const { format, refresh, market } = useTerminal();
  const trend = useFeed<NonNullable<ReturnType<typeof trends>>>(
    "/api/market?feed=trending",
    refresh,
  );
  const rail = useRef<HTMLDivElement>(null);
  function move(sign: number) {
    const el = rail.current;
    if (!el) return;
    const end = el.scrollWidth - el.clientWidth;
    if (sign === 1 && el.scrollLeft >= end - 2) el.scrollLeft = 0;
    else if (sign === -1 && el.scrollLeft < 2) el.scrollLeft = end;
    else el.scrollBy(sign * el.clientWidth, 0);
  }
  return (
    <section aria-label="Trending" className="trending">
      <div className="heading">
        <h2>
          <Flame size={21} />
          Trending <small>24h change</small>
        </h2>
        {trend.data && (
          <>
            <Status feed={trend} label="CoinGecko trends" />
            <div className="rail-buttons">
              <button
                className="icon"
                aria-label="Previous trending assets"
                onClick={() => move(-1)}
              >
                <ChevronLeft />
              </button>
              <button
                className="icon"
                aria-label="Next trending assets"
                onClick={() => move(1)}
              >
                <ChevronRight />
              </button>
            </div>
          </>
        )}
      </div>
      {trend.data ? (
        <div className="rail" ref={rail}>
          {trend.data.map((a) => {
            const match = market.data?.find(
              (row) => row.id === a.id && row.price != null,
            );
            const quote = match ?? a;
            return (
              <Link
                className="trend"
                key={a.id}
                href={"/coin/" + a.id}
                prefetch={false}
              >
                <div className="identity">
                  <Icon asset={a} />
                  <span>
                    <b>{a.name}</b>
                    <small>{a.symbol}</small>
                  </span>
                  <em>#{a.position}</em>
                </div>
                <div className="quote">
                  <b className="number">{format(quote.price)}</b>
                  <span title="24h change">
                    <Change value={quote.day} />
                  </span>
                </div>
                {!match && (
                  <small className="quote-source">From trending snapshot</small>
                )}
              </Link>
            );
          })}
        </div>
      ) : (
        <Waiting feed={trend} label="Trending assets" />
      )}
    </section>
  );
}

function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return missing;
  const min = Math.min(...values),
    span = Math.max(...values) - min;
  const path = values
    .map(
      (v, i) =>
        (i ? "L" : "M") +
        ((i * 108) / (values.length - 1)).toFixed(1) +
        "," +
        (span ? 29 - ((v - min) * 26) / span : 16).toFixed(1),
    )
    .join("");
  return (
    <svg
      className={values.at(-1)! >= values[0] ? "gain" : "loss"}
      viewBox="0 0 108 32"
      width="108"
      height="32"
      aria-label="7-day price history"
      role="img"
    >
      <path
        d={path}
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth="1.5"
        fill="none"
      />
    </svg>
  );
}

const columns: Record<Sort, string> = {
  rank: "Rank",
  price: "Price",
  hour: "1h",
  day: "24h",
  week: "7d",
  cap: "Market cap",
};
function AssetTable({ rows, saved }: { rows: Asset[]; saved: boolean }) {
  const { format, search, setSearch, favorites } = useTerminal();
  const [sort, setSort] = useState<Sort>("rank");
  const [asc, setAsc] = useState(true);
  const [requested, setPage] = useState(1);
  const filtered = selectAssets(rows, search, sort, asc);
  const { items, pages, page, start } = paginate(filtered, requested);
  function order(key: Sort) {
    setAsc(key === sort ? !asc : key === "rank");
    setSort(key);
    setPage(1);
  }
  function go(n: number) {
    setPage(n);
    document.getElementById("assets")?.scrollIntoView();
  }
  function heading(key: Sort) {
    const Arrow = sort !== key ? ArrowUpDown : asc ? ArrowUp : ArrowDown;
    return (
      <th
        className={key}
        aria-sort={sort !== key ? "none" : asc ? "ascending" : "descending"}
      >
        <button onClick={() => order(key)}>
          {columns[key]} <Arrow size={13} />
        </button>
      </th>
    );
  }
  if (!filtered.length)
    return (
      <div className="waiting">
        {search.trim() ? (
          <>
            <strong>No matching assets</strong>
            <button className="text-action" onClick={() => setSearch("")}>
              Clear search
            </button>
          </>
        ) : saved && !favorites.ids.length ? (
          <>
            <strong>No favorites yet</strong>Use the star next to an asset to
            save it here.
            <Link href="/" className="text-action">
              Browse all assets
            </Link>
          </>
        ) : (
          "No market quotes available for these assets."
        )}
      </div>
    );
  return (
    <>
      <div className="sort-mobile">
        <label>
          Sort by{" "}
          <select value={sort} onChange={(e) => order(e.target.value as Sort)}>
            {Object.entries(columns).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button
          className="icon"
          aria-label={asc ? "Sort descending" : "Sort ascending"}
          onClick={() => order(sort)}
        >
          {asc ? <ArrowUp size={18} /> : <ArrowDown size={18} />}
        </button>
      </div>
      <table aria-label={saved ? "Favorites" : "All assets"} data-sort={sort}>
        <thead>
          <tr>
            <th className="star-cell">
              <span className="sr-only">Favorite</span>
            </th>
            {heading("rank")}
            <th className="asset">Asset</th>
            <th className="spark">Last 7 days</th>
            {heading("price")}
            {heading("hour")}
            {heading("day")}
            {heading("week")}
            {heading("cap")}
          </tr>
        </thead>
        <tbody>
          {items.map((a) => (
            <tr key={a.id}>
              <td className="star-cell">
                <Favorite {...a} />
              </td>
              <td className="rank">{a.rank ?? missing}</td>
              <td className="asset">
                <Link
                  className="identity"
                  href={"/coin/" + a.id}
                  prefetch={false}
                >
                  <Icon asset={a} />
                  <span>
                    <b>{a.name}</b>{" "}
                    <small>
                      {a.symbol}{" "}
                      <span className="mobile-rank">#{a.rank ?? missing}</span>
                    </small>
                  </span>
                </Link>
              </td>
              <td className="spark">
                <Spark values={a.spark} />
              </td>
              <td className="price number">{format(a.price)}</td>
              <td className="hour">
                <Change value={a.hour} />
              </td>
              <td className="day">
                <Change value={a.day} />
                <span className="mobile-value">
                  {sort === "cap" ? (
                    format(a.cap, true)
                  ) : sort === "hour" || sort === "week" ? (
                    <Change value={a[sort]} />
                  ) : null}
                </span>
              </td>
              <td className="week">
                <Change value={a.week} />
              </td>
              <td className="cap number">{format(a.cap, true)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="pagination">
        <span>
          {filtered.length === 1 ? (
            "1 asset"
          ) : (
            <>
              {start + 1}–{start + items.length} of {filtered.length} assets
            </>
          )}
        </span>
        {pages > 1 && (
          <nav aria-label="Pages">
            <button
              aria-label="Previous page"
              disabled={page === 1}
              onClick={() => go(page - 1)}
            >
              <ChevronLeft />
            </button>
            {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
              <button
                key={n}
                aria-current={n === page ? "page" : undefined}
                onClick={() => go(n)}
              >
                {n}
              </button>
            ))}
            <button
              aria-label="Next page"
              disabled={page === pages}
              onClick={() => go(page + 1)}
            >
              <ChevronRight />
            </button>
          </nav>
        )}
      </div>
    </>
  );
}

export function Market({ saved = false }: { saved?: boolean }) {
  const { market, favorites, refresh, search } = useTerminal();
  const top = market.data ?? [];
  const outside = saved
    ? favorites.ids.filter((id) => !top.some((a) => a.id === id))
    : [];
  const more = useFeed<Asset[]>(
    outside.length && (market.data || !market.busy)
      ? "/api/market?ids=" + outside.slice(0, 100).join(",")
      : null,
    refresh,
  );
  const rows = saved
    ? [
        ...top.filter((a) => favorites.ids.includes(a.id)),
        ...(more.data ?? []).filter((a) => outside.includes(a.id)),
      ]
    : top;
  const absent = outside.filter((id) => !more.data?.some((a) => a.id === id));
  return (
    <>
      {saved ? (
        <div className="saved-title">
          <h1>Favorites</h1>
          <p>
            {favorites.user
              ? "Synced with your account"
              : "Saved in this browser"}{" "}
            · {favorites.ids.length}{" "}
            {favorites.ids.length === 1 ? "asset" : "assets"}
          </p>
        </div>
      ) : (
        <h1 className="sr-only">Crypto markets</h1>
      )}
      {!saved && !search && <Trending />}
      <section id="assets" className="panel">
        <div className="table-bar">
          <MarketTabs />
          {market.data && <Status feed={market} label="Market quotes" />}
        </div>
        {saved && favorites.failed ? (
          <div className="waiting">
            Favorites sync unavailable. Retry above.
          </div>
        ) : !market.data && !rows.length ? (
          <Waiting feed={market} label="Market prices" />
        ) : saved &&
          !rows.length &&
          (favorites.pending || (outside.length > 0 && more.busy)) ? (
          <div className="waiting">Loading favorites…</div>
        ) : (
          <AssetTable rows={rows} saved={saved} key={search} />
        )}
        {outside.length > 0 && (market.data || !market.busy) && (
          <div className="notice">
            Outside the top 100 <Status feed={more} />
            {!more.busy &&
              absent.map((id) => (
                <span key={id}>
                  <Favorite id={id} name={id} />
                  {id} · quote unavailable
                </span>
              ))}
          </div>
        )}
      </section>
      {saved && !search && <Trending />}
    </>
  );
}
export function MarketTabs() {
  const path = usePathname();
  const { setSearch, favorites } = useTerminal();
  return (
    <nav aria-label="Markets" className="tabs market-tabs">
      {(
        [
          ["/", "All assets", Layers],
          ["/favorites", "Favorites", Star],
          ["/portfolio", "Portfolio", Wallet],
          ["/alerts", "Alerts", Bell],
        ] as const
      ).map(([href, label, Icon]) => (
        <Link
          key={href}
          href={href}
          onClick={() => setSearch("")}
          aria-current={
            path === href ||
            (href === "/portfolio" && path.startsWith("/portfolio/"))
              ? "page"
              : undefined
          }
        >
          <Icon size={18} />
          {label}
          {href === "/favorites" && <span>{favorites.ids.length}</span>}
        </Link>
      ))}
    </nav>
  );
}
