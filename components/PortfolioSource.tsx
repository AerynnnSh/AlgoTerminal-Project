"use client";
import { useEffect, useState } from "react";
import { exchangeValue, type ExchangeState, type Issue } from "@/lib/exchange";
import { portfolio } from "@/lib/tracker";
import { Status } from "./MarketUI";
import { wibStamp } from "@/lib/calendar";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { updateQuery } from "@/lib/query";
import { Wallet, Landmark } from "lucide-react";
import { useTerminal } from "./Terminal";

// Read the stored snapshot only. Opening the comparison never initiates a sync.
export function useSpotSnapshot(accountKey: string) {
  const [state, setState] = useState<ExchangeState>();
  const [issue, setIssue] = useState<Issue | null>(null);
  const [revision, reload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const r = await fetch("/api/bitget", {
          headers: { "X-Account-Key": accountKey },
          cache: "no-store",
          redirect: "error",
          signal: controller.signal,
        });
        const data = await r.json();
        if (controller.signal.aborted) return;
        if (!r.ok) setIssue(data.error ?? "unavailable");
        else setState(data);
      } catch {
        if (!controller.signal.aborted) setIssue("unavailable");
      }
    }
    void load();
    return () => controller.abort();
  }, [accountKey, revision]);

  return { state, setState, issue, setIssue, reload };
}

type SnapshotProps = { snapshot?: ExchangeState; failed?: boolean };

function StoredComparison({ accountKey }: { accountKey: string }) {
  const { state, issue } = useSpotSnapshot(accountKey);
  return <AllSources snapshot={state} failed={!!issue} />;
}

function AllSources({ snapshot, failed }: SnapshotProps) {
  const { market, tracker, favorites, format } = useTerminal();
  const quotes = market.data ?? [];
  const manual = portfolio(tracker.book?.holdings ?? [], quotes);
  const link = snapshot?.connection;
  const spot = exchangeValue(link?.holdings ?? [], quotes);
  const spotStatus = !favorites.ready
    ? favorites.failed
      ? "Account unavailable"
      : "Checking account…"
    : !favorites.accountKey
      ? "Sign in to view"
      : !snapshot
        ? failed
          ? "Connection unavailable"
          : "Checking connection…"
        : !link
          ? snapshot.enabled
            ? "Not connected"
            : "Connection disabled"
          : "No positive balances";

  // Sum priced values before currency conversion. Unknown sources are not zero.
  const total =
    manual.value !== null && spot.total !== null
      ? manual.value + spot.total
      : (manual.value ?? spot.total);
  const scope =
    manual.value !== null && spot.total !== null
      ? "Manual + Bitget"
      : manual.value !== null
        ? "Manual only"
        : "Bitget only";
  return (
    <section className="comparison" aria-label="All sources">
      <dl>
        <div>
          <dt>{total === null ? "Total" : "Total · " + scope}</dt>
          <dd>{format(total)}</dd>
        </div>
        <div>
          <dt>Manual</dt>
          <dd>
            {!tracker.book
              ? tracker.message
                ? "Unavailable"
                : "Loading…"
              : manual.rows.length
                ? format(manual.value)
                : "No holdings"}
            {manual.missing > 0 && <small>{manual.missing} unpriced</small>}
          </dd>
        </div>
        <div>
          <dt>Bitget Spot</dt>
          <dd>
            {spot.rows.length ? format(spot.total) : spotStatus}
            {link && (
              <small>
                {spot.missing > 0 && spot.missing + " unpriced · "}
                {link.syncFailed
                  ? "Cached balances · Last sync"
                  : link.lastError
                    ? "Partial sync"
                    : "Last balance sync"}{" "}
                · {wibStamp(new Date(link.syncedAt).getTime())}
              </small>
            )}
          </dd>
        </div>
      </dl>
      <p>
        Priced holdings only. Holdings recorded in both sources may be counted
        twice.
      </p>
    </section>
  );
}

export function PortfolioSource({
  spot = false,
  snapshot,
  failed,
}: SnapshotProps & { spot?: boolean }) {
  const { setSearch, market, favorites } = useTerminal();
  const expanded = useSearchParams().get("source") === "all";
  return (
    <>
      <div className="table-bar">
        <nav aria-label="Portfolio source" className="portfolio-source">
          <Link
            href="/portfolio"
            onClick={() => setSearch("")}
            aria-current={expanded || spot ? undefined : "page"}
          >
            <Wallet size={16} />
            Manual
          </Link>
          <Link
            href="/portfolio/bitget"
            onClick={() => setSearch("")}
            aria-current={!expanded && spot ? "page" : undefined}
          >
            <Landmark size={16} />
            Bitget Spot
          </Link>
          <button
            type="button"
            aria-expanded={expanded}
            aria-pressed={expanded}
            onClick={() => updateQuery({ source: expanded ? null : "all" }, {})}
          >
            All sources
          </button>
        </nav>
        <Status feed={market} source="Market prices · CoinGecko" />
      </div>
      {expanded &&
        (!spot && favorites.ready && favorites.accountKey ? (
          <StoredComparison
            key={favorites.accountKey}
            accountKey={favorites.accountKey}
          />
        ) : (
          <AllSources snapshot={snapshot} failed={failed} />
        ))}
    </>
  );
}
