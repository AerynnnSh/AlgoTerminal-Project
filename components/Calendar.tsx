"use client";

import { memo, useMemo, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  byDay,
  countdown,
  wibDay,
  wibTime,
  type CalendarEvent,
} from "@/lib/calendar";
import { freshness } from "@/lib/freshness";
import { updateQuery } from "@/lib/query";
import { useFeed } from "@/lib/useFeed";
import { useTerminal } from "./Terminal";

function EventRow({ event, past }: { event: CalendarEvent; past: boolean }) {
  return (
    <li className="event-row" data-past={past}>
      <time dateTime={new Date(event.at).toISOString()}>
        {wibTime(event.at)}
        <span className="sr-only">{past ? " WIB, past event" : " WIB"}</span>
      </time>
      <span className="event-code">{event.currency ?? "—"}</span>
      <div className="event-info">
        <strong>{event.title}</strong>
        {(event.forecast || event.previous) && (
          <div className="event-values">
            {event.forecast && (
              <span>
                Forecast <b>{event.forecast}</b>
              </span>
            )}{" "}
            {event.previous && (
              <span>
                Previous <b>{event.previous}</b>
              </span>
            )}
          </div>
        )}
      </div>
      <span className="event-impact" data-impact={event.impact}>
        {event.impact}
        <span className="sr-only"> impact</span>
      </span>
    </li>
  );
}

// Only update the grouped list when the snapshot, filter or next event changes.
const Schedule = memo(function Schedule({
  events,
  nextAt,
}: {
  events: CalendarEvent[];
  nextAt: number;
}) {
  return (
    <div className="event-list">
      {[...byDay(events)].map(([day, items]) => (
        <section key={day} aria-label={day}>
          <h2>
            {day}{" "}
            <span>
              {items.length === 1 ? "1 event" : items.length + " events"}
            </span>
          </h2>
          <ul className="panel">
            {items.map((event) => (
              <EventRow
                key={JSON.stringify([event.at, event.currency, event.title])}
                event={event}
                past={event.at < nextAt}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
});

export function Calendar() {
  const { refresh } = useTerminal();
  const feed = useFeed<CalendarEvent[]>("/api/calendar", refresh);
  const all = useSearchParams().get("impact") === "all";
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const state = freshness(feed, feed.busy, now);
  const events = useMemo(
    () => feed.data?.filter((event) => all || event.impact === "High") ?? [],
    [feed.data, all],
  );
  const next = events.find((event) => event.at > now);
  const waiting = !!feed.retryAt && feed.retryAt > now;
  return (
    <section className="calendar" aria-labelledby="calendar-title">
      <div className="heading">
        <h1 id="calendar-title">Economic calendar</h1>
        <div role="group" aria-label="Event impact" className="segments">
          <button
            aria-pressed={!all}
            onClick={() => updateQuery({ impact: null })}
          >
            High impact
          </button>
          <button
            aria-pressed={all}
            onClick={() => updateQuery({ impact: "all" })}
          >
            All impacts
          </button>
        </div>
      </div>
      <div className="status calendar-meta" role="status">
        <span>Times in WIB (UTC+7)</span>{" "}
        <span>
          Source{" "}
          <a href="https://www.forexfactory.com/calendar">ForexFactory</a>
        </span>{" "}
        {state && feed.updatedAt && (
          <>
            <span className={state === "Live" ? "live" : "cached"}>
              {state}
            </span>{" "}
            <time dateTime={new Date(feed.updatedAt).toISOString()}>
              {state === "Live" ? "Updated " : wibDay(feed.updatedAt) + " · "}
              {wibTime(feed.updatedAt)} WIB
            </time>
          </>
        )}
      </div>
      {!feed.data ? (
        <div className="waiting panel" role="status">
          {feed.busy ? (
            "Loading calendar…"
          ) : (
            <>
              <strong>Calendar unavailable</strong>
              <p>ForexFactory · {feed.error ?? "No data"}</p>
              {waiting && (
                <p aria-live="off">Retry in {countdown(feed.retryAt! - now)}</p>
              )}
              <button
                className="text-action"
                disabled={waiting}
                onClick={feed.retry}
              >
                Try again
              </button>
            </>
          )}
        </div>
      ) : (
        <>
          <section className="panel next-event" aria-label="Next event">
            <div>
              <span>Next event</span>
              {next ? (
                <>
                  <h2>{next.title}</h2>
                  <p>
                    {next.currency && (
                      <>
                        <span className="event-code">{next.currency}</span>{" "}
                      </>
                    )}
                    <span className="event-impact" data-impact={next.impact}>
                      {next.impact}
                      <span className="sr-only"> impact</span>
                    </span>{" "}
                    <time dateTime={new Date(next.at).toISOString()}>
                      {wibDay(next.at)} · {wibTime(next.at)} WIB
                    </time>
                  </p>
                </>
              ) : (
                <h2>
                  {!feed.data.length
                    ? "No events in this schedule"
                    : all
                      ? "No upcoming events in this schedule"
                      : "No upcoming high-impact events in this schedule"}
                </h2>
              )}
            </div>
            {next ? (
              <div className="event-clock">
                <span>Starts in</span>
                <strong role="timer">{countdown(next.at - now)}</strong>
              </div>
            ) : (
              !all &&
              feed.data.length > 0 && (
                <button
                  className="text-action"
                  onClick={() => updateQuery({ impact: "all" })}
                >
                  Show all impacts
                </button>
              )
            )}
          </section>
          {events.length > 0 && (
            <Schedule events={events} nextAt={next?.at ?? Infinity} />
          )}
        </>
      )}
    </section>
  );
}
