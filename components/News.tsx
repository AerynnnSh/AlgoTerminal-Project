"use client";

import Image from "next/image";
import { ArrowLeft, ArrowUpRight, Newspaper } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  categories,
  type Category,
  type NewsSnapshot,
  type Story,
} from "@/lib/news";
import { freshness } from "@/lib/freshness";
import { useFeed } from "@/lib/useFeed";
import { timeLabel } from "./MarketUI";
import { useTerminal } from "./Terminal";

function Picture({ src }: { src: string | null }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="news-media" aria-hidden>
      {src && !failed ? (
        <Image
          unoptimized
          src={src}
          alt=""
          width={640}
          height={360}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="news-placeholder">
          <Newspaper size={26} /> AlgoTerminal News
        </span>
      )}
    </span>
  );
}

function age(published: number, now: number) {
  const minutes = Math.floor((now - published) / 60000);
  if (minutes < 0) return new Date(published).toLocaleString();
  if (minutes < 1) return "Just now";
  if (minutes < 60) return minutes + " min ago";
  if (minutes < 1440) return Math.floor(minutes / 60) + " hr ago";
  const days = Math.floor(minutes / 1440);
  return days + (days === 1 ? " day ago" : " days ago");
}

function Byline({
  story,
  now,
  full = false,
}: {
  story: Story;
  now: number;
  full?: boolean;
}) {
  const published = new Date(story.published);
  return (
    <span className="news-byline">
      <strong>{story.source}</strong>
      {" · "}
      <time
        dateTime={published.toISOString()}
        title={published.toLocaleString()}
      >
        {age(story.published, now)}
        {full &&
          " · " +
            published.toLocaleString(undefined, {
              dateStyle: "medium",
              timeStyle: "short",
            })}
      </time>
    </span>
  );
}

function Reader({
  story,
  now,
  close,
}: {
  story: Story;
  now: number;
  close: () => void;
}) {
  const back = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
    back.current?.focus({ preventScroll: true });
  }, []);
  return (
    <article className="news-reader" aria-labelledby="story-title">
      <button ref={back} onClick={close}>
        <ArrowLeft size={17} /> All news
      </button>
      <Byline story={story} now={now} full />
      <h1 id="story-title">{story.title}</h1>
      <Picture src={story.image} />
      <p>{story.summary || "No summary was provided for this article."}</p>
      <div className="news-credit">
        <span>
          Published by {story.source}
          {story.summary && " · Summary from the publisher’s RSS feed"}
        </span>
        <a href={story.link} rel="noopener noreferrer" target="_blank">
          View original article <ArrowUpRight size={16} />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </div>
    </article>
  );
}

export function News() {
  const { refresh } = useTerminal();
  const feed = useFeed<NewsSnapshot>("/api/news", refresh);
  const [category, setCategory] = useState<Category | "All">("All");
  const [selected, select] = useState<Story | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const origin = useRef<{ index: number; scroll: number } | null>(null);
  const grid = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  useLayoutEffect(() => {
    if (selected || !origin.current) return;
    const { index, scroll } = origin.current;
    const cards = grid.current?.querySelectorAll("button");
    cards?.[index]?.focus({ preventScroll: true });
    window.scrollTo(0, scroll);
    origin.current = null;
  }, [selected]);
  if (selected)
    return <Reader story={selected} now={now} close={() => select(null)} />;

  const data = feed.data;
  const state = freshness(feed, feed.busy, now);
  const stories =
    data?.stories.filter(
      (s) => category === "All" || s.category === category,
    ) ?? [];
  return (
    <section className="news" aria-labelledby="news-title">
      <div className="heading">
        <div className="news-title">
          <h1 id="news-title">News</h1>
          {state && feed.updatedAt && (
            <div role="status" className="status">
              <span className={state === "Live" ? "live" : "cached"}>
                {state}
              </span>{" "}
              <time
                dateTime={new Date(feed.updatedAt).toISOString()}
                title={new Date(feed.updatedAt).toLocaleString()}
              >
                {state === "Live" ? "Updated " : ""}
                {timeLabel(feed.updatedAt)}
              </time>
            </div>
          )}
        </div>
        <div role="group" aria-label="News categories" className="segments">
          {(["All", ...categories] as const).map((label) => (
            <button
              key={label}
              aria-pressed={category === label}
              onClick={() => setCategory(label)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {data && (
        <div className="news-sources">
          <span>Sources</span>
          {data.sources.map(({ name, status, count, updatedAt }) => (
            <span className={count ? "" : "news-missing"} key={name}>
              {name}
              {!count ? (
                status === "Unavailable" ? (
                  " (unavailable)"
                ) : (
                  " (outside latest stories)"
                )
              ) : (status === "Cached" || feed.retained) && updatedAt ? (
                <span className="warning">
                  {" "}
                  (Cached {timeLabel(updatedAt)})
                </span>
              ) : null}
            </span>
          ))}
        </div>
      )}
      {!data ? (
        <div role="status" className="waiting">
          {feed.busy ? (
            "Loading news…"
          ) : (
            <>
              <strong>News unavailable</strong>
              <p>We couldn’t load any publisher feeds.</p>
              <button className="text-action" onClick={feed.retry}>
                Try again
              </button>
            </>
          )}
        </div>
      ) : !stories.length ? (
        <div className="waiting" role="status">
          <strong>
            No {category === "All" ? "" : category + " "}stories available
          </strong>
          {category !== "All" && (
            <button className="text-action" onClick={() => setCategory("All")}>
              Show all news
            </button>
          )}
        </div>
      ) : (
        <>
          <span role="status" className="sr-only">
            {stories.length} stories in {category}
          </span>
          <div className="news-grid" ref={grid}>
            {stories.map((story, index) => (
              <button
                key={story.link}
                className="news-card"
                aria-label={
                  story.title +
                  " · " +
                  story.source +
                  " · " +
                  age(story.published, now)
                }
                onClick={() => {
                  origin.current = { index, scroll: window.scrollY };
                  select(story);
                }}
              >
                <Picture key={story.image} src={story.image} />
                <span className="news-copy">
                  <Byline story={story} now={now} />
                  <strong className="news-headline">{story.title}</strong>
                  {story.summary && (
                    <span className="news-summary">{story.summary}</span>
                  )}
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
