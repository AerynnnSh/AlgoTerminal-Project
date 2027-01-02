export type Problem =
  | "Timeout"
  | "Restricted"
  | "Rate limited"
  | "Unavailable"
  | "No data"
  | "Offline";
export interface Feed<T> {
  data: T | null;
  updatedAt: number | null;
  expiresAt: number;
  error: Problem | null;
  retryAt?: number;
  venueStatus?: { venue: string; status: Problem | "Available" }[];
}

export type RedisCommand = (...args: (string | number)[]) => Promise<unknown>;
type Entry = Feed<unknown>;

// Keep old data through a failed refresh, including its original timestamp.
// Client views keep their last result while this cache revalidates.
export class FeedCache {
  private cooldown = new Map<string, number>();
  private redis?: RedisCommand;
  constructor(redis?: RedisCommand) {
    this.redis = redis;
  }
  private cache = new Map<string, Entry>();
  private pending = new Map<string, Promise<Entry>>();

  async read<T>(
    key: string,
    seconds: number,
    load: () => Promise<Response>,
    parse: (raw: unknown) => T | null,
    provider = "gecko",
    options?: {
      // Rolling samples merge against the newest local or shared snapshot.
      merge?: (fresh: T, previous: T) => T;
      leaseSeconds?: number;
      failureSeconds?: number;
    },
  ): Promise<Feed<T>> {
    const now = Date.now();
    let old = this.cache.get(key) as Feed<T> | undefined;
    if (old && ((old.retryAt ?? 0) > now || old.expiresAt > now)) return old;
    const running = this.pending.get(key);
    if (running) return running as Promise<Feed<T>>;
    const task = (async (): Promise<Feed<T>> => {
      const prefix = "astra:v2:" + provider + ":";
      const sharedKey = prefix + "feed:" + key;
      const cooldownKey = prefix + "retry";
      const pause = (retryAt: number, error: Problem): Feed<T> => ({
        data: old?.data ?? null,
        updatedAt: old?.updatedAt ?? null,
        error,
        retryAt,
        expiresAt: 0,
      });
      const localUntil = this.cooldown.get(provider) ?? 0;
      if (localUntil > now && !this.redis)
        return pause(localUntil, "Rate limited");
      if (this.redis) {
        try {
          const readShared = async () => {
            const results = await this.redis!("MGET", sharedKey, cooldownKey);
            if (!Array.isArray(results)) throw Error();
            const entry = results[0]
              ? (JSON.parse(results[0]) as Feed<T>)
              : null;
            if (entry && (entry.updatedAt ?? 0) >= (old?.updatedAt ?? 0)) {
              if (
                entry.expiresAt > Date.now() ||
                (entry.retryAt ?? 0) > Date.now()
              )
                return entry;
              old = entry;
            }
            const until = Math.max(localUntil, Number(results[1]) || 0);
            if (until > Date.now()) return pause(until, "Rate limited");
          };
          const cached = await readShared();
          if (cached) return cached;
          // A short lease bounds work across cold instances. A follower
          // retries the cached result instead of issuing a second upstream call.
          const lease = await this.redis(
            "SET",
            prefix + "lease:" + key,
            "1",
            "NX",
            "EX",
            options?.leaseSeconds ?? 13,
          );
          if (!lease) {
            await new Promise((resolve) => setTimeout(resolve, 350));
            return (
              (await readShared()) ?? pause(Date.now() + 2500, "Unavailable")
            );
          }
        } catch {
          /* Redis failures fall back to this process. */
        }
      }
      const latest = this.cooldown.get(provider) ?? 0;
      if (latest > Date.now()) return pause(latest, "Rate limited");
      async function fetchFeed(): Promise<Feed<T>> {
        let error: Problem = "Unavailable";
        let wait = options?.failureSeconds ?? 10;
        try {
          const r = await load();
          if (r.status === 429) {
            error = "Rate limited";
            const after = r.headers.get("retry-after");
            const seconds =
              after && !Number.isFinite(Number(after))
                ? (Date.parse(after) - Date.now()) / 1000
                : Number(after);
            wait =
              Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 60;
          } else if (r.status === 504) {
            error = "Timeout";
          } else if (r.status === 451) {
            error = "Restricted";
          } else if (r.ok) {
            const data = parse(await r.json());
            if (data != null) {
              const updatedAt = Date.now();
              return {
                data:
                  options?.merge && old?.data != null
                    ? options.merge(data, old.data)
                    : data,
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
      }
      const result = await fetchFeed();
      if (this.redis) {
        try {
          if (result.error === "Rate limited" && result.retryAt) {
            this.cooldown.set(
              provider,
              Math.max(result.retryAt, this.cooldown.get(provider) ?? 0),
            );
            await this.redis(
              "EVAL",
              "local v=redis.call('GET',KEYS[1]); if not v or tonumber(v)<tonumber(ARGV[1]) then return redis.call('SET',KEYS[1],ARGV[1],'PX',ARGV[2]) end return 0",
              1,
              cooldownKey,
              result.retryAt,
              Math.max(1, result.retryAt - Date.now()),
            );
          }
          await this.redis(
            "SET",
            sharedKey,
            JSON.stringify(result),
            "EX",
            Math.max(86400, seconds * 2),
          );
        } catch {
          /* The local result remains usable. */
        }
      }
      return result;
    })();
    this.pending.set(key, task);
    try {
      const result = await task;
      if (result.error === "Rate limited" && result.retryAt)
        this.cooldown.set(
          provider,
          Math.max(result.retryAt, this.cooldown.get(provider) ?? 0),
        );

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
