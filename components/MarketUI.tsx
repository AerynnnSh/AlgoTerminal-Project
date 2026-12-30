"use client";
import { useState } from "react";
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
      {asset.symbol.slice(0, 2)}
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
  return (
    <span className={"number " + (!value ? "" : value > 0 ? "gain" : "loss")}>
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
  compact = false,
}: {
  feed: Resource<unknown>;
  source?: string;
  compact?: boolean;
}) {
  const stale = !!feed.error || (feed.busy && feed.data != null);
  if (compact && !stale) return null;
  return (
    <div className="status" role="status">
      {feed.data != null && (
        <span className={stale ? "cached" : "live"}>
          {stale ? "Cached" : "Live"}
        </span>
      )}
      {source}
      {feed.updatedAt && (
        <time
          dateTime={new Date(feed.updatedAt).toISOString()}
          title={new Date(feed.updatedAt).toLocaleString()}
        >
          Updated {timeLabel(feed.updatedAt)}
        </time>
      )}
      {feed.busy
        ? " Updating…"
        : feed.error && (
            <>
              <span className="warning">
                {feed.error}
                {feed.retryAt && feed.error === "Rate limited"
                  ? " until " + timeLabel(feed.retryAt)
                  : ""}
              </span>
              <button className="text-action" onClick={feed.retry}>
                Retry
              </button>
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
