"use client";
import { CoinLink } from "./CoinLink";

import { fundingView } from "@/lib/views";
import { updateQuery, useControlParams } from "@/lib/query";
import {
  filterFunding,
  signal,
  severity,
  type FundingRow,
  type Venue,
} from "@/lib/derivatives";
import { missing } from "@/lib/markets";
import { useFeed, type Resource } from "@/lib/useFeed";
import { useTerminal } from "./Terminal";
import { Status, Icon, Change, timeLabel } from "./MarketUI";
import { FeedNotice } from "./FeedNotice";

type Snapshot = {
  rows: FundingRow[];
  venues: Venue[];
  priceTime: number;
  pricesCached: boolean;
};
function rateLabel(n: number) {
  return (n > 0 ? "+" : "") + n.toFixed(4) + "%";
}
function ContractRow({ row: r, cached }: { row: FundingRow; cached: boolean }) {
  const { format } = useTerminal();
  const badge = severity(r.funding);
  const sources = [...new Set(Object.values(r.source).filter(Boolean))];
  const mixed = sources.length > 1;
  return (
    <li className="contract">
      <CoinLink
        area="funding"
        className="identity"
        coin={r.id}
        prefetch={false}
      >
        <Icon asset={r} />
        <span>
          <b>{r.name}</b>
          <small>{r.symbol}</small>
        </span>
      </CoinLink>
      <div className="contract-price">
        <b>{format(r.price)}</b>
        <Change value={r.day} />
      </div>
      <div className="contract-rate">
        <small className="metric-title">Funding / 8h</small>
        {r.funding === null ? (
          missing
        ) : (
          <b className={r.funding > 0 ? "loss" : r.funding < 0 ? "gain" : ""}>
            {rateLabel(r.funding)}
          </b>
        )}
        {badge && <small className="risk">{badge}</small>}
        {r.rate !== null && r.hours !== 8 && (
          <small>
            {rateLabel(r.rate)} / {r.hours}h
          </small>
        )}
        {mixed && r.source.funding && <small>{r.source.funding}</small>}
      </div>
      <div className="contract-oi">
        <small className="metric-title">Open interest</small>
        {format(r.oi, true)}
        {mixed && r.source.oi && <small>{r.source.oi}</small>}
      </div>
      <div className="contract-move">
        <small className="metric-title">OI 24h</small>
        <Change value={r.change} />
      </div>
      <div className="accounts">
        <small className="metric-title">Long / short</small>
        {r.ratio !== null && r.long !== null ? (
          <>
            <b>{r.ratio.toFixed(2)}</b> <small>{r.long.toFixed(1)}% long</small>
            <div className="measure">
              <i style={{ width: r.long + "%" }} />
            </div>
          </>
        ) : (
          missing
        )}
        {mixed && r.source.ratio && <small>{r.source.ratio}</small>}
      </div>
      <div className="signal">
        {sources.length ? signal(r) : missing}
        <small>
          {mixed ? "Multiple venues" : (sources[0] ?? "No contract data")}
          {r.fetchedAt &&
            " · " +
              (cached || r.stale ? "Cached " : "") +
              timeLabel(r.fetchedAt)}
        </small>
      </div>
    </li>
  );
}
function VenueNotice({ feed }: { feed: Resource<Snapshot> }) {
  return (
    <div className="venue-notice">
      {feed.venueStatus?.length ? (
        <ul>
          {feed.venueStatus.map(({ venue, status }) => (
            <li key={venue}>
              {venue} · {status}
            </li>
          ))}
        </ul>
      ) : (
        <p>
          {feed.error === "Offline"
            ? "Funding request offline"
            : "Market snapshot unavailable"}
        </p>
      )}
      <p>
        {feed.updatedAt
          ? "Last successful update " + timeLabel(feed.updatedAt)
          : "No successful update yet"}
      </p>
    </div>
  );
}

export function Funding() {
  const { refresh, search, setSearch } = useTerminal();
  const feed = useFeed<Snapshot>("/api/funding", refresh);
  const { sort, extreme } = fundingView(useControlParams());
  const setExtreme = (on: boolean) => updateQuery({ extreme: on ? "1" : null });
  const all = feed.data?.rows ?? [];
  const rows = filterFunding(all, search, sort, extreme);
  const count = all.filter((r) => severity(r.funding) === "EXTREME").length;
  return (
    <div className="analytics">
      <div className="analysis-title">
        <h1>Funding and open interest</h1>
        <p>USDT perpetuals for the 40 largest assets by market cap.</p>
        {feed.data && (
          <>
            {" "}
            <Status feed={feed} source={feed.data.venues.join(" + ")} />
            {feed.error && <VenueNotice feed={feed} />}{" "}
          </>
        )}
      </div>
      <details className="panel guide">
        <summary>How to read the signals</summary>
        <p>
          Funding usually settles every 8 hours. +0.01% is near neutral.
          Absolute rates of 0.05% are elevated and 0.10% are extreme. Shorter
          intervals are scaled linearly to 8h for comparison. The native rate is
          shown underneath.
        </p>
        <p>
          High positive funding with rising open interest (OI) can indicate
          crowded longs and unwind risk. Deeply negative funding can indicate
          crowded shorts and squeeze risk. Rising OI with rising prices suggests
          new money entering.
        </p>
        <p>
          Signals use a 3% OI threshold. “Shorts covering” labels falling OI
          with falling prices, and “Longs exiting” labels falling OI with rising
          prices. These are rule labels, not evidence of who closed a position.
          Balanced means no rule matched the available data.
        </p>
      </details>
      <section
        id="assets"
        className="panel contracts"
        aria-label="Perpetual contracts"
      >
        <div className="analysis-controls">
          <label>
            Sort by{" "}
            <select
              disabled={!all.length}
              value={sort}
              onChange={(e) =>
                updateQuery({
                  sort: e.target.value === "cap" ? null : e.target.value,
                })
              }
            >
              <option value="cap">Market cap</option>
              <option value="funding">Absolute funding</option>
              <option value="oi">Open interest (USD)</option>
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              disabled={!all.length}
              checked={extreme}
              onChange={(e) => setExtreme(e.target.checked)}
            />{" "}
            Extreme funding only{count > 0 ? " (" + count + ")" : ""}
          </label>
        </div>
        {!feed.data ? (
          <FeedNotice feed={feed} label="Perpetual data" source="Perpetuals">
            <VenueNotice feed={feed} />
          </FeedNotice>
        ) : (
          <>
            <p className="quote-stamp">
              CoinGecko prices ·{" "}
              {feed.data.pricesCached || feed.retained ? "Cached" : "Updated"}{" "}
              {timeLabel(feed.data.priceTime)}
            </p>
            {!rows.length ? (
              <div className="waiting">
                <strong>
                  {extreme && !count
                    ? "No extreme funding"
                    : "No matching assets"}
                </strong>
                {extreme && !count ? (
                  <button
                    className="text-action"
                    onClick={() => setExtreme(false)}
                  >
                    Show all rates
                  </button>
                ) : (
                  <button className="text-action" onClick={() => setSearch("")}>
                    Clear search
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="contract contract-head" aria-hidden>
                  <span>Asset</span>
                  <span>Price &amp; 24h</span>
                  <span>Funding / 8h</span>
                  <span>Open interest</span>
                  <span>OI 24h</span>
                  <span>Long / short</span>
                  <span>Signal</span>
                </div>
                <ul>
                  {rows.map((r) => (
                    <ContractRow
                      key={r.id}
                      row={r}
                      cached={feed.retained || feed.busy}
                    />
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </section>
      <p className="analysis-note">
        Positive funding means longs pay shorts. Negative funding reverses the
        payment. OI covers the displayed venue’s USDT perpetual. OI 24h compares
        base units. Long / short counts accounts, not position sizes. History
        and account ratios cover up to the first 25 assets. A dash means
        unavailable.
      </p>
    </div>
  );
}
