import test from "node:test";
import assert from "node:assert/strict";
import { FeedCache } from "../lib/cache.ts";
import { accumulationFeed, withdrawal } from "../lib/server/accumulation.ts";
import { contracts } from "../lib/server/watchlist.ts";
import {
  accumulationSummary,
  dayMs,
  recent,
  addressLink,
  transactionLink,
} from "../lib/whales.ts";

const hash = "0x" + "a".repeat(64);
const row = {
  transaction_hash: hash,
  timestamp: new Date().toISOString(),
  log_index: 3,
  token: {
    address_hash: contracts.WBTC,
    type: "ERC-20",
    exchange_rate: "50000",
    total_supply: "100000000000",
  },
  from: {
    hash: "0x" + "1".repeat(40),
    metadata: { tags: [{ name: "Kraken: Hot Wallet 3" }] },
  },
  to: { hash: "0x" + "2".repeat(40) },
  total: { decimals: "8", value: "100000000" },
};
test("25 unique contracts, inclusive withdrawal threshold, supply and exchange exclusions", () => {
  assert.equal(new Set(Object.values(contracts)).size, 25);
  assert.ok(Object.values(contracts).every(addressLink));
  const result = withdrawal(row, "WBTC");
  assert.ok(result && result !== "unpriced");
  assert.equal(result.usd, 50000);
  assert.equal(result.supplyPercent, 0.1);
  assert.equal(
    withdrawal(
      { ...row, token: { ...row.token, exchange_rate: "49999.99" } },
      "WBTC",
    ),
    null,
  );
  assert.equal(
    withdrawal(
      { ...row, token: { ...row.token, exchange_rate: null } },
      "WBTC",
    ),
    "unpriced",
  );
  assert.equal(withdrawal(row, "LINK"), null);
  for (const invalid of [
    { to: row.from },
    { to: { hash: "0x" + "0".repeat(40) } },
    { from: { hash: row.from.hash, name: "Binance" } },
    {
      from: {
        hash: row.from.hash,
        public_tags: [{ display_name: "Kraken Deposit" }],
      },
    },
    { from: row.to },
    { type: "token_mint" },
    { transaction_hash: "javascript:alert()" },
  ]) {
    assert.equal(withdrawal({ ...row, ...invalid }, "WBTC"), null);
  }
  assert.equal(addressLink("//example.org"), undefined);
  assert.equal(transactionLink(hash + "/bad"), undefined);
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
test("five concurrent token scans, three pages per token, rolling merge and stale timestamp", async (t) => {
  let now = Date.now(),
    calls = 0,
    active = 0,
    max = 0;
  t.mock.method(Date, "now", () => now);
  const cache = new FeedCache();
  const read = () =>
    accumulationFeed(cache, async (input) => {
      calls++;
      max = Math.max(max, ++active);
      await Promise.resolve();
      active--;
      const url = new URL(String(input));
      const index = Number(url.searchParams.get("index") ?? 0);
      return Response.json({
        items: [{ ...row, log_index: calls > 75 ? 4 : 3 }],
        next_page_params: { index: index + 1 },
      });
    });
  const first = await read();
  assert.equal(calls, 75);
  assert.equal(max, 5);
  assert.equal(first.data?.events.length, 1);
  now += 600001;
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
