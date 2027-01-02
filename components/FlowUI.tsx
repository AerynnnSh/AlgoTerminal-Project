"use client";

import type { Resource } from "@/lib/useFeed";
import { timeLabel } from "./MarketUI";

export function quantity(amount: number | null, digits = 4) {
  if (amount === null || !Number.isFinite(amount)) return "—";
  return amount.toLocaleString("en-US", { maximumFractionDigits: digits });
}
export function ScanNotice({
  feed,
  name,
}: {
  feed: Resource<unknown>;
  name: string;
}) {
  if (feed.data) return null;
  return (
    <div className="scan-notice" role="status">
      {feed.busy ? (
        "Loading " + name + "…"
      ) : (
        <>
          <span>
            {name} · {feed.error ?? "Unavailable"}
            {feed.retryAt ? " · Auto-retry at " + timeLabel(feed.retryAt) : ""}
          </span>
          <button
            className="text-action"
            disabled={!!feed.retryAt}
            onClick={feed.retry}
          >
            Try again
          </button>
        </>
      )}
    </div>
  );
}
