"use client";

import { useEffect, useState } from "react";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { useFeed, type Resource } from "@/lib/useFeed";
import { useControlParams, updateQuery } from "@/lib/query";
import {
  accumulationSummary,
  addressLink,
  recent,
  transactionLink,
  type Accumulation,
  type Withdrawal,
} from "@/lib/whales";
import {
  direction,
  transferSummary,
  whaleFilter,
  type Transfer,
  type TransferSample,
} from "@/lib/transfers";
import { useTerminal } from "./Terminal";
import { Status, timeLabel } from "./MarketUI";
import { quantity, ScanNotice } from "./FlowUI";

function pct(value: number | null) {
  return value === null
    ? "Supply unavailable"
    : (value > 0 && value < 0.0001 ? "<0.0001" : quantity(value)) +
        "% of supply";
}
function short(address: string) {
  return address.slice(0, 6) + "…" + address.slice(-4);
}
function Wallet({
  address,
  label,
}: {
  address: string;
  label?: string | null;
}) {
  const href = addressLink(address);
  const text = label || short(address);
  return href ? (
    <a
      target="_blank"
      rel="noopener noreferrer"
      href={href}
      title={address}
      aria-label={(label ? label + " · " : "") + address + " on Blockscout"}
    >
      {text}
    </a>
  ) : (
    <span title={address}>{text}</span>
  );
}
function Age({ at, now }: { at: number; now: number }) {
  const elapsed = Math.floor((now - at) / 60000);
  const date = new Date(at);
  return (
    <time dateTime={date.toISOString()} title={date.toLocaleString()}>
      {elapsed < 1
        ? "Just now"
        : elapsed < 60
          ? elapsed + " min ago"
          : Math.floor(elapsed / 60) + " hr ago"}
    </time>
  );
}
function Movements({
  events,
  now,
}: {
  events: (Withdrawal | Transfer)[];
  now: number;
}) {
  const { format } = useTerminal();
  return (
    <ul className="flow-moves">
      {events.map((row) => {
        const native = "chain" in row;
        const href = transactionLink(row.hash);
        return (
          <li key={row.id}>
            <div>
              <strong>
                {quantity(row.amount, 6)} {native ? row.chain : row.symbol}
              </strong>
              <p>
                {format(row.usd, true)}
                {!native && " · " + pct(row.supplyPercent)}
              </p>
            </div>
            <div className="flow-parties">
              <div>
                <Wallet
                  address={row.from}
                  label={native ? row.fromExchange : row.exchange}
                />{" "}
                <ArrowRight size={15} aria-label="to" />{" "}
                <Wallet
                  address={row.to}
                  label={native ? row.toExchange : null}
                />
              </div>
              <p>
                {native
                  ? direction(row) + " · " + row.source
                  : "Exchange withdrawal"}
              </p>
            </div>
            <div className="move-meta">
              {native && <span className="flow-tag">{row.chain}</span>}{" "}
              <Age now={now} at={row.at} />
            </div>
            {href && (
              <a
                className="tx-link"
                target="_blank"
                rel="noopener noreferrer"
                href={href}
                aria-label={"View transaction " + row.hash}
              >
                View transaction <ArrowUpRight size={15} />
              </a>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Withdrawals({ now }: { now: number }) {
  const { refresh, format } = useTerminal();
  const feed = useFeed<Accumulation>("/api/whales", refresh);
  const data = feed.data;
  const events = recent(data?.events ?? [], 200, now);
  const summary = accumulationSummary(events);
  return (
    <section className="flow-section">
      <div className="heading">
        <h2>Exchange withdrawals</h2>
        {data && <Status feed={feed} source="dRPC · Ethereum" />}
      </div>
      <p className="flow-note">
        Sampled ERC-20 withdrawals of {format(50000, true)} or more from known
        exchange wallets. Recent Transfer logs, refreshed every 10 minutes while
        open.
      </p>
      <div className="panel">
        <ScanNotice feed={feed} name="dRPC · DefiLlama withdrawals" />
        {data && (
          <>
            <div className="flow-line">
              <h3>Accumulated per coin · Last 24 hours</h3>
              <span>
                {data.scanned} tokens · {data.wallets} exchange wallets ·{" "}
                {data.blocks} blocks · {data.logs} candidate transfers
                {data.logs > 0 && " · " + data.priced + " tokens priced"}
              </span>
            </div>
            {data.unpriced > 0 && (
              <p className="flow-warning">
                Partial coverage · {data.unpriced} unpriced withdrawals
                excluded.
              </p>
            )}
            {events.length ? (
              <>
                <div className="token-summary">
                  {summary.map((coin) => (
                    <article key={coin.symbol}>
                      <div className="heading">
                        <h3>{coin.symbol}</h3>
                        <strong>{format(coin.usd, true)}</strong>
                      </div>
                      <p>
                        {quantity(coin.amount)} {coin.symbol} ·{" "}
                        {pct(coin.supplyPercent)}
                      </p>
                      <p>
                        {coin.withdrawals}{" "}
                        {coin.withdrawals === 1 ? "withdrawal" : "withdrawals"}{" "}
                        · {coin.whales} {coin.whales === 1 ? "whale" : "whales"}
                      </p>
                      <p>
                        Biggest whale <Wallet address={coin.biggest.address} />{" "}
                        · {format(coin.biggest.value, true)}
                      </p>
                    </article>
                  ))}
                </div>
                <Movements events={events} now={now} />
              </>
            ) : (
              <p className="flow-empty">
                No qualifying withdrawals in the available samples.
              </p>
            )}
          </>
        )}
      </div>
      <p className="flow-note">
        Each recipient address counts as one whale. The biggest whale received
        the most by value. Withdrawals do not prove a purchase. Only curated
        exchange addresses are recognized. Other exchanges and deposit addresses
        can be missed. Token prices use DefiLlama quotes up to one hour old.
        Supply comes from the token contract.
      </p>
    </section>
  );
}

function ChainStatus({
  feed,
  name,
}: {
  feed: Resource<TransferSample>;
  name: string;
}) {
  const { data } = feed;
  if (!data)
    return (
      <ScanNotice
        feed={feed}
        name={name === "ETH" ? "ETH · dRPC" : "BTC · keyless providers"}
      />
    );
  return (
    <div className="chain-status">
      <Status feed={feed} source={name + " · " + (data.btcSource ?? "dRPC")} />
      <span>
        {data.blocks &&
          data.blocks + " blocks · " + data.transactions + " transactions · "}
        {data.partial ? "Partial sample · " : ""}CoinGecko price at{" "}
        {timeLabel(data.priceAt)}
      </span>
    </div>
  );
}
function Native({ now }: { now: number }) {
  const { refresh, format } = useTerminal();
  const filter = whaleFilter(useControlParams());
  const btc = useFeed<TransferSample>("/api/transfers?chain=BTC", refresh);
  const eth = useFeed<TransferSample>("/api/transfers?chain=ETH", refresh);
  const events = recent(
    [...(btc.data?.events ?? []), ...(eth.data?.events ?? [])],
    100,
    now,
  );
  const rows = events.filter((row) => filter === "All" || row.chain === filter);
  const summary = transferSummary(events);
  const available = btc.data || eth.data;
  const active = filter === "BTC" ? btc : filter === "ETH" ? eth : null;
  return (
    <section className="flow-section">
      <div className="heading">
        <h2>Large transfers</h2>
        <div
          className="segments"
          role="group"
          aria-label="Filter transfers by chain"
        >
          {(["All", "BTC", "ETH"] as const).map((chain) => (
            <button
              key={chain}
              aria-pressed={filter === chain}
              onClick={() =>
                updateQuery({ chain: chain === "All" ? null : chain }, {})
              }
            >
              {chain}
            </button>
          ))}
        </div>
      </div>
      <p className="flow-note">
        Native BTC and ETH above {format(1000000, true)} at the sampled market
        price. Totals cover all available chains over the last 24 hours,
        regardless of filter.
      </p>
      <div className="panel">
        <div className="chain-statuses">
          <ChainStatus feed={btc} name="BTC" />
          <ChainStatus feed={eth} name="ETH" />
        </div>
        {available || active ? (
          <>
            {available && (
              <dl className="flow-metrics">
                <div>
                  <dt>Left exchanges</dt>
                  <dd>{format(eth.data ? summary.left : null, true)}</dd>
                </div>
                <div>
                  <dt>Sent to exchanges</dt>
                  <dd>{format(eth.data ? summary.sent : null, true)}</dd>
                </div>
                <div>
                  <dt>Largest move</dt>
                  <dd>{format(summary.largest?.usd ?? null, true)}</dd>
                </div>
              </dl>
            )}
            {active && !active.data ? (
              <div className="flow-empty missing-sample" role="status">
                <strong>
                  {filter} sample {active.busy ? "loading…" : "unavailable"}
                </strong>
                {!active.busy && (
                  <>
                    <p>
                      {filter === "ETH" ? "dRPC" : "Bitcoin providers"} ·{" "}
                      {active.error ?? "Unavailable"}. No cached {filter}{" "}
                      transfers.
                    </p>
                    <button
                      className="text-action"
                      onClick={() => updateQuery({ chain: null })}
                    >
                      {available
                        ? "Show available transfers"
                        : "View both sources"}
                    </button>
                  </>
                )}
              </div>
            ) : rows.length ? (
              <Movements events={rows} now={now} />
            ) : (
              <p className="flow-empty">
                No matching transfers in the available samples.
              </p>
            )}
          </>
        ) : (
          !btc.busy &&
          !eth.busy && (
            <p className="flow-empty">
              Both transfer sources are unavailable. No cached sample.
            </p>
          )
        )}
      </div>
      <p className="flow-note">
        Exchange totals require the ETH sample. They count known labels only and
        exclude exchange-to-exchange moves. These scans can miss events. BTC
        samples the latest block from the first responding provider. The sample
        covers up to 12 large transactions from mempool.space, the first 75
        transactions from blockstream.info or a full block from blockchain.info.
        Value includes all outputs, including possible change. Addresses
        represent the largest input and output. ETH samples successful top-level
        transactions in recent blocks, excluding self-transfers and internal
        calls. Wallet means no known exchange label. Most BTC owners are
        unknown.
      </p>
    </section>
  );
}
export function Whales() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="flows">
      <h1>Whale alerts</h1>
      <Withdrawals now={now} />
      <Native now={now} />
    </div>
  );
}
