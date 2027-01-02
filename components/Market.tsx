"use client";
import Link from "next/link";
import { useRef } from "react";

import { marketView } from "@/lib/views";
import { updateQuery, useControlParams } from "@/lib/query";
import { CoinLink } from "./CoinLink";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Star,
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
  const quotes = new Map(
    market.data?.filter((row) => row.price != null).map((row) => [row.id, row]),
  );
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
          Trending <small>24h change</small>
        </h2>
        {trend.data && (
          <>
            <Status feed={trend} source="CoinGecko trends" />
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
            const match = quotes.get(a.id);
            const quote = match ?? a;
            return (
              <CoinLink
                area="trending"
                className="trend"
                key={a.id}
                coin={a.id}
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
                  <b className="number">
                    {format(quote.price)}
                    {!match && <sup aria-label="From trending snapshot">*</sup>}
                  </b>
                  <span title="24h change">
                    <Change value={quote.day} />
                  </span>
                </div>
              </CoinLink>
            );
          })}
        </div>
      ) : (
        <Waiting feed={trend} label="Trending assets" />
      )}
      {trend.data?.some((a) => !quotes.has(a.id)) && (
        <small className="quote-source">
          * Price and change from the trending snapshot.
        </small>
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
        (span ? 21 - ((v - min) * 18) / span : 12).toFixed(1),
    )
    .join("");
  return (
    <svg
      className={values.at(-1)! >= values[0] ? "gain" : "loss"}
      viewBox="0 0 108 24"
      width="108"
      height="24"
      aria-label="7-day price history"
      role="img"
    >
      <path
        d={path}
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth="1.3"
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
  const { sort, asc, requested } = marketView(useControlParams());
  const filtered = selectAssets(rows, search, sort, asc);
  const { items, pages, page, start } = paginate(filtered, requested);
  function order(key: Sort) {
    const ascending = key === sort ? !asc : key === "rank";
    updateQuery({
      sort: key === "rank" ? null : key,
      dir: ascending === (key === "rank") ? null : ascending ? "asc" : "desc",
      page: null,
    });
  }
  function go(n: number) {
    updateQuery({ page: n === 1 ? null : String(n) });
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
          {columns[key]}{" "}
          <Arrow size={16} strokeWidth={sort === key ? 2.5 : 2} />
        </button>
      </th>
    );
  }
  if (!filtered.length)
    return (
      <div className={saved ? "waiting empty-favorites" : "waiting"}>
        {search.trim() ? (
          <>
            <strong>No matching assets</strong>
            <button className="text-action" onClick={() => setSearch("")}>
              Clear search
            </button>
          </>
        ) : saved && !favorites.ids.length ? (
          <>
            <Star aria-hidden size={30} />
            <strong>No favorites yet</strong>Use the star next to an asset to
            save it here.
            <Link href="/" className="browse">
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
            {heading("price")}
            {heading("hour")}
            {heading("day")}
            {heading("week")}
            <th className="spark">Last 7 days</th>
            {heading("cap")}
            <th className="volume">Volume 24h</th>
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
                <CoinLink
                  area="table"
                  className="identity"
                  coin={a.id}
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
                </CoinLink>
              </td>
              <td className="price number">
                <span className="quote-value" key={format(a.price)}>
                  {format(a.price)}
                </span>
              </td>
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
              <td className="spark">
                <Spark values={a.spark} />
              </td>
              <td className="cap number">{format(a.cap, true)}</td>
              <td className="volume number">{format(a.volume, true)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="pagination">
        <span>
          {filtered.length === 1
            ? "1 asset"
            : `${start + 1} to ${start + items.length} of ${filtered.length} assets`}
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
                aria-label={"Page " + n}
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
      {saved && (
        <div className="saved-title">
          <h1>Favorites</h1>
          {favorites.ready ? (
            <p>
              {favorites.user
                ? "Synced with your account"
                : "Saved in this browser"}{" "}
              · {favorites.ids.length}{" "}
              {favorites.ids.length === 1 ? "asset" : "assets"}
            </p>
          ) : (
            !favorites.failed && (
              <span
                className="skeleton list-skeleton"
                aria-label="Checking favorites"
                role="status"
              />
            )
          )}
        </div>
      )}
      {!saved && !search && <Trending />}
      <section id="assets" className="panel">
        <div className="table-bar">
          <h2>{saved ? "Saved assets" : "Market prices"}</h2>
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
