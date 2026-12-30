"use client";
import Link from "next/link";
import dynamic from "next/dynamic";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { compactNumber, missing, type Asset, type Value } from "@/lib/markets";
import { useEffect } from "react";
import type { detail } from "@/lib/normalize";
import { useFeed } from "@/lib/useFeed";
import { useTerminal } from "./Terminal";
import { Favorite, Change, Icon, Status, Waiting } from "./MarketUI";
import ProfitCalculator from "./ProfitCalculator";

const CoinChart = dynamic(() => import("./CoinChart"), {
  loading: () => <div className="waiting">Loading chart…</div>,
});
type Info = NonNullable<ReturnType<typeof detail>>;
function Similar({ info }: { info: Info }) {
  const { market, format, refresh } = useTerminal();
  const peers = useFeed<{ category: string; rows: Asset[] }>(
    info.categories.length ? "/api/coin/" + info.id + "?similar" : null,
    refresh,
  );
  const rows =
    peers.data?.rows ??
    market.data?.filter((a) => a.id !== info.id).slice(0, 4);
  return (
    <section className="panel block-panel similar">
      <h2>Similar assets</h2>
      {info.categories.length > 0 && peers.busy && !rows?.length ? (
        <div className="waiting">Finding shared categories…</div>
      ) : (
        <>
          <p>
            {peers.data
              ? "CoinGecko category · " + peers.data.category
              : "Category comparison unavailable. Showing other top assets by market cap."}
          </p>
          {info.categories.length > 0 && peers.error && <Status feed={peers} />}
          {rows?.length ? (
            <>
              {rows.map((a) => (
                <Link key={a.id} href={"/coin/" + a.id} className="identity">
                  <Icon asset={a} />
                  <span>
                    <b>{a.name}</b>
                    <small>{a.symbol}</small>
                  </span>
                  <span className="peer-price">
                    {format(a.price)}
                    <Change value={a.day} />
                  </span>
                </Link>
              ))}
              {!peers.data ? (
                <Status feed={market} label="Market quotes" />
              ) : (
                !peers.error && <Status feed={peers} label="Category quotes" />
              )}
            </>
          ) : (
            <Waiting feed={market} label="Other top assets" />
          )}
        </>
      )}
    </section>
  );
}

function Stats({ a }: { a: Info }) {
  const { format } = useTerminal();
  const units = (n: Value) =>
    n == null ? missing : compactNumber(n) + " " + a.symbol;
  return (
    <section className="panel block-panel">
      <h2>Market statistics</h2>
      <dl className="facts stats">
        <div>
          <dt>Market cap</dt>
          <dd>{format(a.cap, true)}</dd>
        </div>
        <div>
          <dt>24h volume</dt>
          <dd>{format(a.volume, true)}</dd>
        </div>
        <div>
          <dt>24h high</dt>
          <dd>{format(a.high)}</dd>
        </div>
        <div>
          <dt>24h low</dt>
          <dd>{format(a.low)}</dd>
        </div>
        <div>
          <dt>All-time high</dt>
          <dd>{format(a.ath)}</dd>
        </div>
        <div>
          <dt>All-time low</dt>
          <dd>{format(a.atl)}</dd>
        </div>
        <div>
          <dt>From ATH</dt>
          <dd>
            <Change value={a.athChange} />
          </dd>
        </div>
        <div>
          <dt>From ATL</dt>
          <dd>
            <Change value={a.atlChange} />
          </dd>
        </div>
        <div>
          <dt>Circulating supply</dt>
          <dd>{units(a.circulating)}</dd>
        </div>
        <div>
          <dt>Total supply</dt>
          <dd>{units(a.supply)}</dd>
        </div>
        {a.max != null && (
          <div>
            <dt>Max supply</dt>
            <dd>{units(a.max)}</dd>
          </div>
        )}
      </dl>
    </section>
  );
}

export function Detail({ id }: { id: string }) {
  const { format, refresh, setSearch, favorites, market } = useTerminal();
  const feed = useFeed<Info>("/api/coin/" + id, refresh);
  const summary = market.data?.find((row) => row.id === id);
  // Use the table snapshot for all quote fields together, never mix its
  // timestamp with the metadata or use a failed snapshot over a fresh detail.
  const useMarket =
    summary?.price != null && (!feed.data || !market.error || !!feed.error);
  const a: Info | null = useMarket
    ? { categories: [], description: "", links: [], ...feed.data, ...summary }
    : feed.data;
  const quote = useMarket ? market : feed;
  useEffect(() => {
    if (a?.name) document.title = a.name + " (" + a.symbol + ") · AlgoTerminal";
  }, [a?.name, a?.symbol]);
  return (
    <>
      <nav className="crumbs" aria-label="Markets">
        <Link href="/" onClick={() => setSearch("")}>
          <ArrowLeft size={16} />
          All assets
        </Link>
        <Link href="/favorites" onClick={() => setSearch("")}>
          Favorites ({favorites.ids.length})
        </Link>
      </nav>
      {a ? (
        <>
          <div className="detail-title">
            <div>
              <div className="asset-title">
                <Icon asset={a} />
                <h1>{a.name}</h1>
                <span>{a.symbol}</span>
                {a.rank != null && <span>#{a.rank}</span>}
                <Favorite {...a} />
              </div>
              <div className="headline">
                <strong>{format(a.price)}</strong>
                <span>
                  <Change value={a.day} /> 24h
                </span>
              </div>
            </div>
            <Status
              feed={quote}
              label={useMarket ? "Market quotes" : "Detail quotes"}
            />
          </div>
          {!feed.data && (
            <div className="notice">
              Showing the market snapshot.{" "}
              {feed.busy ? (
                "Loading full details…"
              ) : (
                <>
                  Full details unavailable. <Status feed={feed} />
                </>
              )}
            </div>
          )}
          <div className="details">
            <CoinChart id={id} />
            {a.price ? (
              <ProfitCalculator price={a.price} symbol={a.symbol} />
            ) : (
              <section className="panel block-panel">
                <h2>Scenario simulator</h2>Entry price unavailable.
                {!feed.retryAt && (
                  <button className="text-action" onClick={feed.retry}>
                    Retry
                  </button>
                )}
              </section>
            )}
            <Stats a={a} />
            {feed.data && <Similar info={a} />}
            {feed.data && (
              <section className="panel block-panel about">
                <h2>About {a.name}</h2>
                {useMarket && <Status feed={feed} label="Metadata" />}
                <p>{a.description || "No description available."}</p>
                {a.categories.length > 0 && (
                  <details>
                    <summary>Categories ({a.categories.length})</summary>
                    {a.categories.join(" · ")}
                  </details>
                )}
                <div>
                  {a.links.map((link) => (
                    <a
                      href={link.href}
                      key={link.label}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {link.label}
                      <ExternalLink size={14} />
                    </a>
                  ))}
                </div>
              </section>
            )}
          </div>
        </>
      ) : (
        <>
          <Waiting feed={feed} label="Asset details" />
          {!feed.busy && <CoinChart id={id} />}
        </>
      )}
    </>
  );
}
