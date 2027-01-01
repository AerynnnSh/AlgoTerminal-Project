"use client";
import { useEffect, useState } from "react";
import { exchangeValue, type ExchangeState, type Issue } from "@/lib/exchange";
import { portfolio } from "@/lib/tracker";
import { Status } from "./MarketUI";
import Link from "next/link";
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

function SpotValue({ snapshot, failed }: SnapshotProps) {
  const { market, format } = useTerminal();
  if (!snapshot)
    return failed ? "Connection unavailable" : "Checking connection…";
  const link = snapshot.connection;
  if (!link) return snapshot.enabled ? "Not connected" : "Connection disabled";
  const value = exchangeValue(link.holdings, market.data ?? []);
  return (
    <>
      {link.holdings.length ? format(value.total) : "No positive balances"}
      <small>
        {value.missing > 0 && value.missing + " unpriced · "}
        {link.syncFailed
          ? "Cached balances"
          : link.lastError
            ? "Partial sync"
            : "Synced"}{" "}
        · {new Date(link.syncedAt).toLocaleString()}
      </small>
    </>
  );
}

function StoredSpotValue({ accountKey }: { accountKey: string }) {
  const { state, issue } = useSpotSnapshot(accountKey);
  return <SpotValue snapshot={state} failed={!!issue} />;
}

function AllSources({
  spot,
  snapshot,
  failed,
}: SnapshotProps & { spot: boolean }) {
  const { market, tracker, favorites, format } = useTerminal();
  const manual = portfolio(tracker.book?.holdings ?? [], market.data ?? []);
  return (
    <section className="comparison" aria-label="All sources">
      <dl>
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
            {!favorites.ready ? (
              favorites.failed ? (
                "Account unavailable"
              ) : (
                "Checking account…"
              )
            ) : !favorites.accountKey ? (
              "Sign in to view"
            ) : spot ? (
              <SpotValue snapshot={snapshot} failed={failed} />
            ) : (
              <StoredSpotValue
                key={favorites.accountKey}
                accountKey={favorites.accountKey}
              />
            )}
          </dd>
        </div>
      </dl>
      <p>
        Values use priced holdings only. Sources stay separate because manual
        entries may also appear in Bitget.
      </p>
    </section>
  );
}

export function PortfolioSource({
  spot = false,
  snapshot,
  failed,
}: SnapshotProps & { spot?: boolean }) {
  const { setSearch, market } = useTerminal();
  const [expanded, setExpanded] = useState(false);
  return (
    <>
      <div className="table-bar">
        <nav aria-label="Portfolio source" className="portfolio-source">
          <Link
            href="/portfolio"
            onClick={() => setSearch("")}
            aria-current={spot ? undefined : "page"}
          >
            <Wallet size={16} />
            Manual
          </Link>
          <Link
            href="/portfolio/bitget"
            onClick={() => setSearch("")}
            aria-current={spot ? "page" : undefined}
          >
            <Landmark size={16} />
            Bitget Spot
          </Link>
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            All sources
          </button>
        </nav>
        <Status feed={market} />
      </div>
      {expanded && (
        <AllSources spot={spot} snapshot={snapshot} failed={failed} />
      )}
    </>
  );
}
