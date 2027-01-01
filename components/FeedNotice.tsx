import type { Resource } from "@/lib/useFeed";
import { timeLabel } from "./MarketUI";

export function FeedNotice({
  feed,
  label,
  source,
}: {
  feed: Resource<unknown>;
  label: string;
  source: string;
}) {
  return (
    <div className="waiting" role="status">
      {feed.busy ? (
        "Loading " + label + "…"
      ) : (
        <>
          <strong>{label} unavailable</strong>
          <span>
            {source} · {feed.error ?? "No data"}
          </span>
          {feed.retryAt && (
            <span className="warning">
              Auto-retry at {timeLabel(feed.retryAt)}
            </span>
          )}
          <button
            type="button"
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
