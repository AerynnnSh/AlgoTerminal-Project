import "server-only";
import type { RedisCommand } from "../cache";

export function redisCommand(): RedisCommand | undefined {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url?.startsWith("https://") || !token) return;
  return async (...args) => {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(1500),
    });
    if (!response.ok) throw Error("Shared cache unavailable");
    const payload = await response.json();
    if (payload.error || !("result" in payload))
      throw Error("Shared command failed");
    return payload.result;
  };
}
