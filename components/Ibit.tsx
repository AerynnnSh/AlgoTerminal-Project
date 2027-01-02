"use client";

import { useState } from "react";
import type { IbitDay, IbitSnapshot } from "@/lib/ibit";
import { useFeed } from "@/lib/useFeed";
import { useTerminal } from "./Terminal";
import { Status } from "./MarketUI";
import { ScanNotice } from "./FlowUI";
import { wibStamp } from "@/lib/calendar";

const btcDigits = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
function amount(value: number | null) {
  return value === null ? "—" : btcDigits.format(value);
}

const dayLabel = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
function date(day: string) {
  return dayLabel.format(new Date(day));
}
function tone(value: number | null) {
  return !value ? "" : value > 0 ? "gain" : "loss";
}
function btc(value: number | null, estimated = false) {
  return value === null
    ? "—"
    : (value > 0 ? "+" : "") +
        amount(value) +
        " BTC" +
        (estimated ? " est." : "");
}
function useFlowValue() {
  const { format } = useTerminal();
  return (value: number | null) =>
    value === null
      ? "—"
      : (value < 0 ? "−" : value > 0 ? "+" : "") +
        format(Math.abs(value), true);
}

function Chart({ days }: { days: IbitDay[] }) {
  const [selected, setSelected] = useState<string | null>(null);
  const money = useFlowValue();
  const { format, currency } = useTerminal();
  const focus = days.find((day) => day.date === selected) ?? days.at(-1)!;
  const max = Math.max(1, ...days.map((d) => Math.abs(d.usd ?? 0)));
  const describe = (day: IbitDay) =>
    date(day.date) +
    " · " +
    btc(day.btc, day.estimated) +
    " · " +
    money(day.usd);
  return (
    <section className="panel ibit-chart" aria-labelledby="chart-name">
      <div className="heading">
        <h2 id="chart-name">Daily net flows</h2>
        <p>
          {days.length} trading days · {currency}
        </p>
      </div>
      <div className="chart-reading" role="tooltip" id="ibit-reading">
        <time dateTime={focus.date}>{date(focus.date)}</time>{" "}
        <strong className={tone(focus.usd)}>{money(focus.usd)}</strong>{" "}
        <span>{btc(focus.btc, focus.estimated)}</span>
      </div>
      <div className="bar-field">
        <div className="bar-axis" aria-hidden>
          <span>{format(max, true)}</span>
          <span>0</span>
          <span>−{format(max, true)}</span>
        </div>
        <div
          className="ibit-bars"
          role="group"
          aria-label="Daily IBIT flows, oldest first"
        >
          {days.map((day) => (
            <button
              type="button"
              key={day.date}
              aria-label={describe(day)}
              title={describe(day)}
              aria-pressed={focus.date === day.date}
              onClick={() => setSelected(day.date)}
              onFocus={() => setSelected(day.date)}
              onMouseEnter={() => setSelected(day.date)}
            >
              {day.usd === null ? (
                <span aria-hidden>?</span>
              ) : (
                <i
                  className={tone(day.usd)}
                  style={{
                    height: (Math.abs(day.usd) / max) * 50 + "%",
                    [day.usd < 0 ? "top" : "bottom"]: "50%",
                  }}
                />
              )}
            </button>
          ))}
        </div>
      </div>
      <div className="bar-range">
        <span>{date(days[0].date)}</span>
        <span>{date(days.at(-1)!.date)}</span>
      </div>
      <div className="bar-legend">
        <span className="gain">Inflow</span>
        <span className="loss">Outflow</span>
        <span>Hover or select a day</span>
      </div>
    </section>
  );
}

function Activity({ days }: { days: IbitDay[] }) {
  const money = useFlowValue();
  return (
    <section className="panel ibit-log">
      <h2>IBIT activity</h2>
      <div aria-hidden className="log-labels">
        <span>Date</span>
        <span>BTC flow</span>
        <span>Value</span>
        <span>Held BTC</span>
      </div>
      <ol>
        {days
          .slice(-15)
          .reverse()
          .map((day) => (
            <li key={day.date}>
              <time dateTime={day.date}>{date(day.date)}</time>
              <span className={tone(day.btc)}>
                <small>BTC flow </small>
                {day.btc !== null && day.btc > 0 ? "+" : ""}
                {amount(day.btc)}
                {day.estimated ? " est." : ""}
              </span>
              <span className={tone(day.usd)}>
                <small>Value </small>
                {money(day.usd)}
              </span>
              <span>
                <small>Held BTC </small>
                {amount(day.held)}
                {day.heldEstimated ? " est." : ""}
              </span>
            </li>
          ))}
      </ol>
      <p className="flow-note">
        Earlier holdings are calculated backwards from the latest balance. An
        unknown BTC flow stops that calculation. “est.” marks estimates.
      </p>
    </section>
  );
}
function Funds({ data }: { data: IbitSnapshot }) {
  const money = useFlowValue();
  return (
    <section className="panel ibit-funds">
      <h2>All funds</h2>
      <p className="flow-note">
        {date(data.days.at(-1)!.date)} · By absolute flow
      </p>
      <dl>
        {data.funds.map((fund) => (
          <div
            key={fund.symbol}
            className={fund.symbol === "IBIT" ? "spotlight" : ""}
          >
            <dt>{fund.symbol}</dt>
            <dd className={tone(fund.usd)}>
              {fund.usd === null ? (
                <span aria-label="No confirmed report">—</span>
              ) : (
                money(fund.usd)
              )}
            </dd>
          </div>
        ))}
        <div className="fund-total">
          <dt>All ETFs combined</dt>
          <dd className={tone(data.combined)}>{money(data.combined)}</dd>
        </div>
      </dl>
      {data.funds.some((fund) => fund.usd === null) && (
        <p className="flow-note">
          A dash marks a missing report or an unconfirmed zero. The combined
          total comes from the provider.
        </p>
      )}
    </section>
  );
}
function Overview({ data }: { data: IbitSnapshot }) {
  const { format } = useTerminal();
  const money = useFlowValue();
  const latest = data.days.at(-1)!;
  const { net, streak } = data;
  return (
    <>
      <div className="panel ibit-overview">
        <div className="ibit-balance">
          <div>
            <p>IBIT holdings · {date(latest.date)}</p>
            <strong>
              {amount(latest.held)} <span>BTC</span>
            </strong>
            <p>
              AUM <b>{format(data.aum, true)}</b> · BTC snapshot{" "}
              {format(data.price)}
            </p>
          </div>
          <div className="ibit-streak">
            <p>Flow streak</p>
            <strong
              className={
                streak.side === "Inflow"
                  ? "gain"
                  : streak.side === "Outflow"
                    ? "loss"
                    : ""
              }
            >
              {streak.length
                ? streak.length +
                  (streak.length === 1 ? " day" : " days") +
                  " of " +
                  streak.side.toLowerCase()
                : streak.side}
            </strong>
          </div>
        </div>
        <dl className="flow-metrics">
          <div>
            <dt>Latest trading day</dt>
            <dd className={tone(latest.usd)}>{money(latest.usd)}</dd>
            <dd>{btc(latest.btc, latest.estimated)}</dd>
          </div>
          <div>
            <dt>Net · 15 trading days</dt>
            <dd className={tone(net.usd)}>{money(net.usd)}</dd>
            <dd>{btc(net.btc, net.estimated)}</dd>
          </div>
        </dl>
        {data.excessBtc != null && (
          <p className="flow-warning">
            The provider reports{" "}
            <strong>
              {data.excessBtc.toLocaleString("en-US", {
                maximumFractionDigits: 2,
              })}{" "}
              BTC
            </strong>{" "}
            more for IBIT than for all ETFs combined. Holdings and AUM use its
            IBIT figure and may be inaccurate.
          </p>
        )}
      </div>
      <Chart days={data.days} />
      <div className="ibit-columns">
        <Activity days={data.days} />
        <Funds data={data} />
      </div>
    </>
  );
}
export function Ibit() {
  const { refresh } = useTerminal();
  const feed = useFeed<IbitSnapshot>("/api/ibit", refresh);
  const data = feed.data;
  return (
    <div className="flows ibit">
      <div className="heading">
        <h1>IBIT tracker</h1>
        {data && <Status feed={feed} source="End of day · btcfundflows" />}
      </div>
      <p className="flow-note">
        BlackRock iShares Bitcoin Trust ETF · Reports may lag the trading day.
      </p>
      {!data ? (
        <div className="panel">
          <ScanNotice feed={feed} name="IBIT reports" />
        </div>
      ) : (
        <Overview data={data} />
      )}
      <p className="flow-note ibit-sources">
        <a
          href="https://btcfundflows.com/"
          target="_blank"
          rel="noopener noreferrer"
        >
          btcfundflows.com
        </a>{" "}
        · Farside USD flows · CoinGlass BTC flows · Generated{" "}
        {data?.generatedAt ? wibStamp(data.generatedAt) : "time unavailable"}.{" "}
        {data?.generatedAt &&
        feed.updatedAt &&
        feed.updatedAt - data.generatedAt > 86400000
          ? "The report was already over 24 hours old at refresh. "
          : ""}
        Figures may be revised. AUM uses the feed’s BTC price. BTC estimates use
        each reporting day’s price.
      </p>
    </div>
  );
}
