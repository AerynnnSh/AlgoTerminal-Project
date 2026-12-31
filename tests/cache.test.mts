import { test } from "node:test";
import assert from "node:assert/strict";
import { FeedCache, type RedisCommand } from "../lib/cache.ts";

test("one 429 pauses all CoinGecko paths while FX and fresh snapshots stay available", async () => {
  const cache = new FeedCache();
  let calls = 0;
  const fetcher = async () => {
    calls++;
    return Response.json({ price: 1 });
  };
  const fresh = await cache.read("market", 120, fetcher, (x) => x);
  const limited = await cache.read(
    "chart",
    300,
    async () =>
      new Response(null, { status: 429, headers: { "retry-after": "85" } }),
    (x) => x,
  );
  for (const key of ["trending", "other chart", "detail", "similar"]) {
    const blocked = await cache.read(key, 300, fetcher, (x) => x);
    assert.equal(blocked.retryAt, limited.retryAt);
    assert.equal(blocked.error, "Rate limited");
  }
  assert.deepEqual(await cache.read("market", 120, fetcher, (x) => x), fresh);
  assert.equal(calls, 1);
  assert.ok((await cache.read("fx", 900, fetcher, (x) => x, "fx")).data);
  assert.equal(calls, 2);
});
test("shared lease coalesces instances and propagates provider cooldown", async () => {
  const data = new Map<string, unknown>();
  const redis: RedisCommand = async (op, key, val, ...rest) => {
    if (op === "MGET") return [data.get(String(key)), data.get(String(val))];
    if (op === "EVAL") {
      data.set(String(rest[0]), rest[1]);
      return 1;
    }
    if (rest.includes("NX") && data.has(String(key))) return null;
    data.set(String(key), val);
    return "OK";
  };
  let calls = 0;
  const load = async () => {
    calls++;
    return Response.json({ price: 3 });
  };
  const read = (cache: FeedCache) => cache.read("global", 120, load, (x) => x);
  const [a, b] = await Promise.all([
    read(new FeedCache(redis)),
    read(new FeedCache(redis)),
  ]);
  assert.equal(calls, 1);
  assert.deepEqual(a, b);
  await new FeedCache(redis).read(
    "detail",
    120,
    async () => new Response(null, { status: 429 }),
    (x) => x,
  );
  const cold = await new FeedCache(redis).read("chart", 300, load, (x) => x);
  assert.equal(cold.error, "Rate limited");
  assert.equal(calls, 1);
});
test("unavailable Redis falls back locally, stale data keeps its original time", async () => {
  const cache = new FeedCache(async () => {
    throw Error();
  });
  let calls = 0;
  const read = () =>
    cache.read(
      "market",
      0,
      async () =>
        ++calls === 1
          ? Response.json([1])
          : new Response(null, { status: 429 }),
      (x) => x,
    );
  const fresh = await read();
  const stale = await read();
  assert.equal(stale.updatedAt, fresh.updatedAt);
  assert.deepEqual(stale.data, fresh.data);
  assert.equal(stale.error, "Rate limited");
  await read();
  assert.equal(calls, 2);
});
