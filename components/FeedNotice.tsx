import type { Resource } from "@/lib/useFeed";
import { timeLabel } from "./MarketUI";

export function FeedNotice({
  feed,
  label,
  source,
  children,
}: {
  feed: Resource<unknown>;
  label: string;
  source: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="waiting" role="status">
      {feed.busy ? (
        <span className="loading-copy">Loading {label}…</span>
      ) : (
        <>
          <strong>{label} unavailable</strong>
          {children ?? (
            <span>
              {source} · {feed.error ?? "No data"}
            </span>
          )}
          {feed.retryAt && (
            <span className="warning">
              Auto-retry at {timeLabel(feed.retryAt)}
            </span>
          )}
          <button
            type="button"
            className="text-action"
            disabled={!!feed.retryAt}
            aria-disabled={!!feed.retryAt}
            onClick={feed.retry}
          >
            Try again
          </button>
        </>
      )}
    </div>
  );
}
