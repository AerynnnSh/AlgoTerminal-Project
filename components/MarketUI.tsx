"use client";
import { useEffect, useState } from "react";
import { freshness } from "@/lib/freshness";
import Image from "next/image";
import { Star } from "lucide-react";
import type { Resource } from "@/lib/useFeed";
import { percent, type Value } from "@/lib/markets";
import { useTerminal } from "./Terminal";

export function Icon({
  asset,
}: {
  asset: { image: string | null; symbol: string };
}) {
  const [broken, setBroken] = useState(false);
  return asset.image && !broken ? (
    <Image
      unoptimized
      width="32"
      height="32"
      className="coin"
      src={asset.image}
      alt=""
      loading="lazy"
      onError={() => setBroken(true)}
    />
  ) : (
    <span className="coin monogram" aria-hidden>
      {asset.symbol.slice(0, 3)}
    </span>
  );
}
export function Favorite({ id, name }: { id: string; name: string }) {
  const { favorites: f } = useTerminal();
  const saved = f.ids.includes(id);
  return (
    <button
      type="button"
      className="icon favorite"
      aria-label={
        (saved ? "Remove " : "Add ") +
        name +
        (saved ? " from favorites" : " to favorites")
      }
      aria-pressed={saved}
      disabled={f.pending || f.failed}
      onClick={() => f.toggle(id)}
    >
      <Star size={18} fill={saved ? "currentColor" : "none"} />
    </button>
  );
}
export function Change({ value }: { value: Value }) {
  const rounded = value == null ? 0 : Number(value.toFixed(2));
  return (
    <span
      className={"number " + (!rounded ? "" : rounded > 0 ? "gain" : "loss")}
    >
      {percent(value)}
    </span>
  );
}

export function timeLabel(t: number) {
  return new Date(t).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}
export function Status({
  feed,
  source = "CoinGecko",
  label,
}: {
  feed: Resource<unknown>;
  source?: string;
  label?: string;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!feed.expiresAt) return;
    const timer = setTimeout(
      () => setNow(Date.now()),
      Math.max(0, feed.expiresAt - Date.now() + 1),
    );
    return () => clearTimeout(timer);
  }, [feed.expiresAt]);
  const state = freshness(feed, feed.busy, now);
  return (
    <div className="status" role="status">
      {state && (!label || state === "Cached") && (
        <span className={state === "Cached" ? "cached" : "live"}>{state}</span>
      )}
      {" " + (label ?? source) + " "}
      {feed.updatedAt && (
        <time
          dateTime={new Date(feed.updatedAt).toISOString()}
          title={new Date(feed.updatedAt).toLocaleString()}
        >
          {label
            ? timeLabel(feed.updatedAt)
            : "Updated " + timeLabel(feed.updatedAt)}
        </time>
      )}
      {feed.busy
        ? " Updating…"
        : feed.error && (
            <>
              {" "}
              <span className="warning">
                {feed.error}
                {feed.retryAt
                  ? " · Auto-retry at " + timeLabel(feed.retryAt)
                  : ""}
              </span>
              {!feed.retryAt && (
                <button className="text-action" onClick={feed.retry}>
                  Retry
                </button>
              )}
            </>
          )}
    </div>
  );
}

export function Waiting({
  feed,
  label,
}: {
  feed: Resource<unknown>;
  label: string;
}) {
  return (
    <div className="waiting" role="status">
      {feed.busy ? (
        "Loading " + label + "…"
      ) : (
        <>
          <strong>{label} unavailable</strong>
          <Status feed={feed} />
        </>
      )}
    </div>
  );
}
