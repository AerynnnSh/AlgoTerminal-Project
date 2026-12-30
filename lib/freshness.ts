import type { Feed } from "./cache";

export type Snapshot<T> = Feed<T> & { dataUrl: string | null };

export function freshness(feed: Feed<unknown>, busy: boolean, now: number) {
  if (feed.data == null) return null;
  return feed.error || busy || !feed.updatedAt || feed.expiresAt <= now
    ? "Cached"
    : "Live";
}

export function retain<T>(
  old: Snapshot<T>,
  result: Feed<T>,
  url: string,
  keepPrevious: boolean,
): Snapshot<T> {
  if (
    result.data != null &&
    !(result.error && keepPrevious && old.data && old.dataUrl !== url)
  )
    return { ...result, dataUrl: url };
  if (old.data != null && (keepPrevious || old.dataUrl === url)) {
    return {
      ...result,
      data: old.data,
      updatedAt: old.updatedAt,
      dataUrl: old.dataUrl,
    };
  }
  return { ...result, dataUrl: null };
}

export function requestUrl(url: string, force: boolean) {
  return force ? url + (url.includes("?") ? "&" : "?") + "refresh=1" : url;
}
