"use client";

import { useSearchParams } from "next/navigation";
import { updateQuery } from "@/lib/query";
import Image from "next/image";
import { ArrowLeft, ArrowUpRight, Newspaper } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  categories,
  newsSelection,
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
  backLabel,
  close,
}: {
  story: Story;
  now: number;
  backLabel: string;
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
        <ArrowLeft size={17} /> {backLabel}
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
  const { category, article } = newsSelection(useSearchParams());
  const backLabel =
    category === "All" ? "Back to news list" : "Back to " + category + " news";
  const [now, setNow] = useState(() => Date.now());
  const data = feed.data;
  const selected = data?.stories.find((story) => story.id === article);
  const grid = useRef<HTMLDivElement>(null);
  const origin = useRef<{ id: string; scroll: number } | null>(null);

  function setCategory(label: string) {
    updateQuery({ category: label === "All" ? null : label });
  }
  function close() {
    if (window.history.state?.newsReader === article) window.history.back();
    else updateQuery({ article: null });
  }
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  useLayoutEffect(() => {
    if (article) {
      // A popstate Forward can reopen the same story after the list was reordered.
      if (!origin.current)
        origin.current = { id: article, scroll: window.scrollY };
      return;
    }
    if (!origin.current || !grid.current) return;
    const { id, scroll } = origin.current;
    const card = Array.from(grid.current.querySelectorAll("button")).find(
      (button) => button.dataset.article === id,
    );
    card?.focus({ preventScroll: true });
    window.scrollTo(0, scroll);
    if (
      card &&
      (card.getBoundingClientRect().top < 100 ||
        card.getBoundingClientRect().bottom > innerHeight)
    )
      card.scrollIntoView({ block: "center" });
    origin.current = null;
  }, [article, data]);
  if (selected)
    return (
      <Reader backLabel={backLabel} story={selected} now={now} close={close} />
    );
  if (article && data)
    return (
      <div className="waiting" role="status">
        <strong>Article no longer available</strong>
        <p>This story is outside the current news feed.</p>
        <button className="text-action" onClick={close}>
          <ArrowLeft size={17} /> {backLabel}
        </button>
      </div>
    );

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
                {(state === "Live" ? "Updated " : "") +
                  timeLabel(feed.updatedAt)}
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
          <span>Sources </span>
          {data.sources.map(({ name, status, count, updatedAt }) => (
            <span className={count ? "" : "news-missing"} key={name}>
              {" " + name}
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
            {stories.length +
              (stories.length === 1 ? " story in " : " stories in ") +
              category}
          </span>
          <div className="news-grid" ref={grid}>
            {stories.map((story) => (
              <button
                key={story.id}
                data-article={story.id}
                className="news-card"
                aria-label={
                  story.title +
                  " · " +
                  story.source +
                  " · " +
                  age(story.published, now)
                }
                onClick={() => {
                  origin.current = { id: story.id, scroll: window.scrollY };
                  updateQuery({ article: story.id }, { newsReader: story.id });
                }}
              >
                <Picture key={story.image} src={story.image} />
                <span className="news-copy">
                  <Byline story={story} now={now} />
                  <strong className="news-headline">{story.title}</strong>
                  <span className="news-summary">
                    {story.summary ||
                      "No summary provided by " + story.source + "."}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
