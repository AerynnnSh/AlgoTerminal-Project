"use client";
import { CoinLink } from "./CoinLink";
import { useSearchParams } from "next/navigation";
import { heatPeriod } from "@/lib/views";
import { updateQuery } from "@/lib/query";
import { useTheme } from "next-themes";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { heatColor, limits, squarify, type Period } from "@/lib/heatmap";
import { percent, type Asset } from "@/lib/markets";
import type { Sector } from "@/lib/sectors";
import { useFeed } from "@/lib/useFeed";
import { useTerminal } from "./Terminal";
import { Change, Icon, Status } from "./MarketUI";
import { FeedNotice } from "./FeedNotice";

function Tiles({ assets, period }: { assets: Asset[]; period: Period }) {
  const ref = useRef<HTMLDivElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [tapped, setTapped] = useState<string | null>(null);
  const touch = useRef(false);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const dark = useTheme().resolvedTheme === "dark";
  const { format } = useTerminal();
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ width, height });
    });
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  const tiles = useMemo(
    () => squarify(assets.slice(0, 100), size.width, size.height),
    [assets, size],
  );
  const limit = limits[period];
  const legend = [-limit, 0, limit].map(
    (n) => heatColor(n, period, dark).backgroundColor,
  );
  return (
    <>
      <div
        className="tile-map"
        ref={ref}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse" && !tapped) setPreview(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setPreview(null);
            setTapped(null);
          }
        }}
      >
        {tiles.map(({ asset: a, x, y, width, height }) => {
          const pct = percent(a[period]);
          const font = Math.min(
            44,
            height * 0.26,
            (width - 16) / Math.max(a.symbol.length, pct.length * 0.6),
          );
          const labeled = width >= 64 && height >= 54 && font >= 13;
          const hint =
            a.symbol.toUpperCase() + " · " + pct + " · " + format(a.cap, true);
          return (
            <Fragment key={a.id}>
              <CoinLink
                area="tile"
                coin={a.id}
                prefetch={false}
                onFocus={() => setPreview(a.id)}
                onPointerDown={(event) => {
                  touch.current = event.pointerType === "touch";
                }}
                onBlur={() => {
                  setPreview(null);
                  setTapped(null);
                }}
                onPointerEnter={(event) => {
                  if (event.pointerType === "mouse") setPreview(a.id);
                }}
                onClick={(event) => {
                  // Let keyboard, mouse and modified clicks keep native link behavior.
                  if (
                    !labeled &&
                    event.detail &&
                    !event.metaKey &&
                    !event.ctrlKey &&
                    touch.current &&
                    tapped !== a.id
                  ) {
                    event.preventDefault();
                    setTapped(a.id);
                    setPreview(a.id);
                  }
                }}
                aria-label={
                  a.name +
                  " (" +
                  a.symbol.toUpperCase() +
                  ")" +
                  ", " +
                  format(a.cap, true) +
                  " market cap, " +
                  (period === "day" ? "24 hours" : "7 days") +
                  ", " +
                  (a[period] === null ? "change unavailable" : pct)
                }
                className="tile"
                style={{
                  left: x,
                  top: y,
                  width,
                  height,
                  ...heatColor(a[period], period, dark),
                }}
              >
                {labeled && (
                  <span style={{ fontSize: font }}>
                    {a.symbol}
                    <small>{pct}</small>
                  </span>
                )}
              </CoinLink>
              {preview === a.id && (
                <span
                  className="tile-hint"
                  aria-hidden="true"
                  style={{
                    left: Math.min(
                      Math.max(x + width / 2, 120),
                      size.width - 120,
                    ),
                    top: y < 74 ? y + Math.min(height, 50) + 4 : y - 6,
                    transform:
                      y < 74 ? "translateX(-50%)" : "translate(-50%,-100%)",
                  }}
                >
                  {hint}
                  {!labeled && tapped === a.id && (
                    <small>Tap again for details</small>
                  )}
                </span>
              )}
            </Fragment>
          );
        })}
      </div>
      <div className="map-caption">
        <span>
          {`${tiles.length} assets sized by market cap · Gray indicates flat or missing change.`}
        </span>
        <div className="scale">
          −{limit}%{" "}
          <i
            style={{
              background: "linear-gradient(90deg," + legend.join(",") + ")",
            }}
          />{" "}
          +{limit}%
        </div>
      </div>
    </>
  );
}

function Rotation({ rows }: { rows: Sector[] }) {
  const { format } = useTerminal();
  const ranked = rows.filter((row) => row.change !== null);
  const peak = Math.max(0, ...ranked.map((row) => Math.abs(row.change!)));
  return (
    <>
      {ranked.length >= 2 && (
        <div className="rotation-range">
          {[ranked[0], ranked[ranked.length - 1]].map((row, i) => (
            <div key={row.id}>
              <small>{i ? "Weakest" : "Strongest"}</small>
              <b>{row.name}</b>
              <Change value={row.change} />
            </div>
          ))}
        </div>
      )}
      <div className="sector-row sector-head" aria-hidden>
        <span>Rank</span>
        <span>Sector</span>
        <span>Market cap</span>
        <span>24h change</span>
        <span>24h volume</span>
        <span>Largest coins · 24h price</span>
      </div>
      <ol>
        {rows.map((r, i) => (
          <li className="sector-row" key={r.id}>
            <span className="sector-rank">{i + 1}</span>
            <strong>{r.name}</strong>
            <span className="sector-cap">
              <small>Market cap</small>
              {format(r.cap, true)}
            </span>
            <div className="sector-change">
              <Change value={r.change} />
              {r.change !== null && peak > 0 && (
                <div className="measure" aria-hidden>
                  <i
                    style={{
                      width: (100 * Math.abs(r.change)) / peak + "%",
                      backgroundColor:
                        r.change < 0 ? "var(--loss)" : "var(--gain)",
                    }}
                  />
                </div>
              )}
            </div>
            <span className="sector-volume">
              <small>24h volume</small>
              {format(r.volume, true)}
            </span>
            <div className="leaders-list">
              {r.leaders.map((coin) => (
                <CoinLink
                  area={"sector-" + r.id}
                  key={coin.id}
                  coin={coin.id}
                  prefetch={false}
                >
                  <Icon asset={coin} />
                  <b>{coin.symbol}</b>
                  <Change value={coin.day} />
                </CoinLink>
              ))}
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}
function Sectors() {
  const { refresh } = useTerminal();
  const feed = useFeed<Sector[]>("/api/sectors", refresh);
  return (
    <section className="rotation">
      <div className="heading">
        <h2>Sector rotation</h2>
        {feed.data && <Status feed={feed} source="CoinGecko categories" />}
      </div>
      <p>
        Ranked by 24h change in total category market cap. Supply changes also
        affect this total. Chips show the largest coins by market cap and their
        individual 24h price changes. CoinGecko assigns some assets to multiple
        categories.
      </p>
      <div className="panel">
        {!feed.data ? (
          <FeedNotice
            feed={feed}
            label="Sector rotation"
            source="CoinGecko categories"
          />
        ) : feed.data.length ? (
          <Rotation rows={feed.data} />
        ) : (
          <div className="waiting">No sectors available.</div>
        )}
      </div>
      <p className="analysis-note">
        Bars compare absolute moves with the largest sector move. Coin prices
        can move in the opposite direction to category market cap.
      </p>
    </section>
  );
}
export function Heatmap() {
  const { market } = useTerminal();
  const period = heatPeriod(useSearchParams());
  return (
    <div className="analytics">
      <div className="analysis-title map-title">
        <div>
          <h1>Market heatmap</h1>
          <p>
            Top 100 assets · Tile area shows market cap. Color shows price
            change.
          </p>
        </div>
        <div role="group" aria-label="Price change period" className="segments">
          {(["day", "week"] as const).map((key) => (
            <button
              key={key}
              aria-pressed={period === key}
              onClick={() =>
                updateQuery({ period: key === "week" ? "7d" : null })
              }
            >
              {key === "day" ? "24h" : "7d"} %
            </button>
          ))}
        </div>
      </div>
      <section className="panel heat-panel" aria-label="Market cap treemap">
        {!market.data ? (
          <FeedNotice feed={market} label="Heatmap" source="CoinGecko" />
        ) : market.data.some((a) => a.cap !== null && a.cap > 0) ? (
          <>
            <Tiles assets={market.data} period={period} />
            <Status feed={market} />
          </>
        ) : (
          <div className="waiting">No market caps available.</div>
        )}
      </section>
      <Sectors />
    </div>
  );
}
