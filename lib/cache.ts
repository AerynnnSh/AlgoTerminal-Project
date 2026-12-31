export type Problem = "Rate limited" | "Unavailable" | "No data" | "Offline";
export interface Feed<T> {
  data: T | null;
  updatedAt: number | null;
  expiresAt: number;
  error: Problem | null;
  retryAt?: number;
}

type Entry = Feed<unknown>;

// Keep old data through a failed refresh, including its original timestamp.
// Client views keep their last result while this cache revalidates.
export class FeedCache {
  private cache = new Map<string, Entry>();
  private pending = new Map<string, Promise<Entry>>();

  async read<T>(
    key: string,
    seconds: number,
    load: () => Promise<Response>,
    parse: (raw: unknown) => T | null,
    refresh = false,
  ): Promise<Feed<T>> {
    const now = Date.now();
    const old = this.cache.get(key) as Feed<T> | undefined;
    if (old && ((old.retryAt ?? 0) > now || (!refresh && old.expiresAt > now)))
      return old;
    const running = this.pending.get(key);
    if (running) return running as Promise<Feed<T>>;
    const task = (async (): Promise<Feed<T>> => {
      let error: Problem = "Unavailable";
      let wait = 10;
      try {
        const r = await load();
        if (r.status === 429) {
          error = "Rate limited";
          const after = r.headers.get("retry-after");
          const seconds =
            after && !Number.isFinite(Number(after))
              ? (Date.parse(after) - Date.now()) / 1000
              : Number(after);
          wait = Math.max(1, seconds || 60);
        } else if (r.ok) {
          const data = parse(await r.json());
          if (data != null) {
            const updatedAt = Date.now();
            return {
              data,
              updatedAt,
              expiresAt: updatedAt + seconds * 1000,
              error: null,
            };
          }
          error = "No data";
        }
      } catch {
        /* Network, timeout or invalid JSON. Never return an upstream body. */
      }
      return {
        data: old?.data ?? null,
        updatedAt: old?.updatedAt ?? null,
        expiresAt: 0,
        error,
        retryAt: Date.now() + wait * 1000,
      };
    })();
    this.pending.set(key, task);
    try {
      const result = await task;
      this.cache.delete(key);
      if (this.cache.size >= 256)
        this.cache.delete(this.cache.keys().next().value!);
      this.cache.set(key, result);
      return result;
    } finally {
      this.pending.delete(key);
    }
  }
}
