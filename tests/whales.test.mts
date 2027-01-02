import test from "node:test";
import assert from "node:assert/strict";
import { FeedCache } from "../lib/cache.ts";
import {
  accumulationFeed,
  withdrawal,
  parseLog,
  priceOf,
} from "../lib/server/accumulation.ts";
import { contracts } from "../lib/server/watchlist.ts";
import {
  accumulationSummary,
  dayMs,
  recent,
  addressLink,
  transactionLink,
} from "../lib/whales.ts";

import { wallets, hex } from "../lib/server/ethereum.ts";
const hash = "0x" + "a".repeat(64);
const topic =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const pad = (a: string) => "0x" + a.slice(2).padStart(64, "0");
const [sender, other] = [...wallets.keys()];
const recipient = pad("0x" + "2".repeat(40));
const row = {
  transactionHash: hash,
  blockHash: hash,
  blockNumber: hex(999),
  logIndex: "0x3",
  address: contracts.WBTC,
  topics: [topic, pad(sender), recipient],
  data: pad(hex(100000000)),
};

test("logs require a curated sender and watchlisted ERC20; reject stablecoins, self, mint, burn, and removed logs", () => {
  assert.equal(new Set(Object.values(contracts)).size, 25);
  assert.ok(Object.values(contracts).every(addressLink));
  assert.ok([...wallets.keys()].every(addressLink));
  for (const invalid of [
    { address: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48" },
    { topics: [topic, pad(sender), pad(sender)] },
    { topics: [topic, pad(sender), pad(other)] },
    { topics: [topic, recipient, pad(sender)] },
    { topics: [topic, pad("0x0"), recipient] },
    { topics: [topic, pad(sender), pad("0xdead")] },
    { topics: [topic, pad(sender), pad("0x0")] },
    { topics: [hash, pad(sender), recipient] },
    { topics: [...row.topics, hash] },
    { topics: [topic, hash, recipient] },
    { transactionHash: "javascript:alert()" },
    { logIndex: null },
    { removed: true },
    { data: "0x11" },
  ])
    assert.equal(parseLog({ ...row, ...invalid }), null);
  assert.equal(addressLink("//example.org"), undefined);
  assert.equal(transactionLink(hash + "/bad"), undefined);
});

test("prices require recent quotes and correct decimal units", () => {
  const quote = { timestamp: 5000, price: 50, decimals: 8 };
  assert.equal(priceOf(quote, "WBTC", 5000000), 50);
  assert.equal(priceOf(quote, "WBTC", 8600001), null);
  assert.equal(priceOf(quote, "LINK", 5000000), null);
  assert.equal(priceOf({ ...quote, price: 0 }, "WBTC", 5000000), null);
});

test("inclusive withdrawal threshold, supply, and recipient summary", () => {
  const parsed = parseLog(row)!;
  const result = withdrawal(parsed, 50000, Date.now(), 1e11)!;
  assert.equal(result.usd, 50000);
  assert.equal(result.supplyPercent, 0.1);
  assert.equal(withdrawal(parsed, 49999.99, Date.now(), 1e11), null);
  const [coin] = accumulationSummary([
    result,
    result,
    { ...result, to: "other" },
  ]);
  assert.equal(coin.biggest.value, 100000);
  assert.equal(coin.whales, 2);
  assert.equal(coin.withdrawals, 3);
  assert.equal(coin.amount, 3);
});
test("rolling events keep unique logs, expire at 24 hours and cap newest first", () => {
  const now = Date.now();
  const list = Array.from({ length: 205 }, (_, i) => ({
    id: String(i),
    at: now - i,
  }));
  assert.deepEqual(
    recent([list[1], ...list, { id: "past", at: now - dayMs }], 200, now),
    list.slice(0, 200),
  );
  assert.equal(recent([{ id: "past", at: now - dayMs }], 100, now).length, 0);
});
test("RPC scan covers six contiguous ranges, deduplicates, merges and retains the original timestamp on failure", async (t) => {
  let now = Date.now(),
    index = 1;
  t.mock.method(Date, "now", () => now);
  const cache = new FeedCache();
  const ranges: number[] = [];
  const read = () =>
    accumulationFeed(cache, async (url, init) => {
      if (String(url).startsWith("https://coins.llama.fi/"))
        return Response.json({
          coins: {
            ["ethereum:" + contracts.WBTC]: {
              timestamp: now / 1000,
              price: 50000,
              decimals: 8,
            },
          },
        });
      const { method, params } = JSON.parse(String(init?.body));
      let result: unknown;
      if (method === "eth_getLogs") {
        const f = params[0];
        assert.equal(f.address.length, 25);
        assert.equal(f.topics[1].length, wallets.size);
        assert.equal(+f.toBlock - +f.fromBlock, 99);
        ranges.push(+f.toBlock);
        const log = { ...row, logIndex: hex(index) };
        result = [log, log];
      } else if (method === "eth_call") result = pad(hex(1e11));
      else
        result = {
          number: params[0] === "latest" ? hex(1001) : params[0],
          hash,
          timestamp: hex(Math.floor(now / 1000)),
        };
      return Response.json({ jsonrpc: "2.0", id: 1, result });
    });
  const first = await read();
  assert.equal(first.data?.events.length, 1);
  assert.equal(first.data?.events[0].supplyPercent, 0.1);
  await read();
  assert.deepEqual(ranges, [999, 899, 799, 699, 599, 499]);
  now += 600001;
  index++;
  const second = await read();
  assert.equal(second.data?.events.length, 2);
  now += 600001;
  const stale = await accumulationFeed(
    cache,
    async () => new Response(null, { status: 403 }),
  );
  assert.equal(stale.error, "Restricted");
  assert.equal(stale.updatedAt, second.updatedAt);
  assert.deepEqual(stale.data, second.data);
});

test("quota responses honor Retry-After; transient errors have one bounded retry", async () => {
  let requests = 0;
  const cache = new FeedCache();
  const read = () =>
    accumulationFeed(cache, async () => {
      requests++;
      return new Response(null, {
        status: 429,
        headers: { "retry-after": "120" },
      });
    });
  const start = Date.now();
  const limit = await read();
  assert.equal(limit.error, "Rate limited");
  assert.ok(limit.retryAt! >= start + 120000);
  await read();
  assert.equal(requests, 1);
  const retry = await accumulationFeed(new FeedCache(), async () => {
    requests++;
    return new Response(null, { status: 503 });
  });
  assert.equal(retry.error, "Unavailable");
  assert.equal(requests, 3);
});
