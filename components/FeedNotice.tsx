import type { Resource } from "@/lib/useFeed";
import { Status } from "./MarketUI";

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
          <Status feed={feed} source={source} />
          {feed.retryAt && (
            <button className="text-action" onClick={feed.retry}>
              Try again
            </button>
          )}
        </>
      )}
    </div>
  );
}
