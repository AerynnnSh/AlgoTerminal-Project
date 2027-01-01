import { test } from "node:test";
import assert from "node:assert/strict";
import {
  convert,
  money,
  paginate,
  percent,
  scenario,
  selectAssets,
} from "../lib/markets.ts";
import {
  detail,
  fx,
  globalMarket,
  markets,
  series,
  trends,
} from "../lib/normalize.ts";
import { FeedCache } from "../lib/cache.ts";
import { ema, sma } from "../lib/indicators.ts";

test("formatting distinguishes missing, zero, small and signed values", () => {
  assert.equal(money(null, "USD"), "—");
  assert.equal(money(0, "USD"), "$0.00");
  assert.equal(money(0.00001234, "USD"), "$0.00001234");
  assert.equal(money(1e-9, "USD"), "< $0.000001");
  assert.equal(money(-1e-9, "USD"), "> −$0.000001");
  assert.equal(money(1e-12, "IDR"), "< Rp 0.000001");
  assert.equal(percent(1), "+1.00%");
  assert.equal(percent(-1), "-1.00%");
});

test("conversion needs a valid USD rate", () => {
  assert.equal(convert(2, "IDR", 15000), 30000);
  assert.equal(convert(2, "IDR", null), null);
  assert.equal(convert(2, "USD", null), 2);
  assert.equal(
    fx({ result: "success", base_code: "USD", rates: { IDR: -1 } }),
    null,
  );
});

const assets = markets(
  Array.from({ length: 42 }, (_, i) => ({
    id: "asset-" + i,
    name: "Asset " + i,
    symbol: "ABC" + i,
    market_cap_rank: i + 1,
    current_price: i || null,
  })),
)!;
test("search by name and symbol, sort either way with nulls last, clamp pages", () => {
  assert.equal(selectAssets(assets, " aBc22 ", "price", false)[0].rank, 23);
  assert.equal(selectAssets(assets, "Asset 40", "rank", true).length, 1);
  for (const asc of [true, false]) {
    const sorted = selectAssets(assets, "", "price", asc);
    assert.equal(sorted[0].price, asc ? 1 : 41);
    assert.equal(sorted.at(-1)?.price, null);
  }
  assert.equal(paginate(assets, 2).items.length, 20);
  assert.equal(paginate(assets, 9).items.length, 2);
  assert.equal(paginate([], 4).page, 1);
});

test("USD position math, losses and invalid inputs", () => {
  assert.deepEqual(scenario(100, 20, 25), {
    amount: 5,
    value: 125,
    profit: 25,
    change: 25,
  });
  assert.equal(scenario(100, 20, 0)?.change, -100);
  assert.equal(scenario(100, 20, 15)?.profit, -25);
  assert.equal(scenario(100, null, 20), null);
  assert.equal(scenario(NaN, 20, 25), null);
});

test("bad payloads and impossible candles do not create prices", () => {
  assert.equal(markets([null, {}, false]), null);
  assert.equal(globalMarket({ data: {} }), null);
  assert.equal(trends({ coins: [null] }), null);
  assert.equal(
    series(
      [
        [1, 10, 1, 2, 20],
        [2, 4, 6, 1, 2],
      ],
      true,
    ),
    null,
  );
  const d = detail({
    id: "btc",
    name: "Bitcoin",
    symbol: "btc",
    market_data: { current_price: { usd: 100 } },
    links: { homepage: ["javascript:void(0)"] },
    description: { en: "<b>Bitcoin</b>" },
  });
  assert.equal(d?.ath, null);
  assert.equal(d?.description, "Bitcoin");
  assert.deepEqual(d?.links, []);
});

test("indicator warm-up stays empty", () => {
  assert.deepEqual(sma([1, 2, 3, 4], 3), [null, null, 2, 3]);
  assert.deepEqual(ema([1, 2, 3, 4], 3), [null, null, 2, 3]);
});

test("normalizes current and historical data without supplying missing quotes", () => {
  const row = {
    id: "bitcoin",
    name: "Bitcoin",
    symbol: "btc",
    current_price: 100,
  };
  const data = markets([row, row, null]);
  assert.equal(data?.length, 1);
  assert.equal(data?.[0].symbol, "BTC");
  assert.equal(data?.[0].hour, null);
  const trend = trends({
    coins: [
      {
        item: {
          ...row,
          data: { price: 100, price_change_percentage_24h: { usd: -1 } },
        },
      },
    ],
  });
  assert.equal(trend?.[0].day, -1);
  assert.deepEqual(
    series(
      {
        prices: [
          [1, 10],
          [2, null],
          [3, 15],
        ],
      },
      false,
    ),
    [
      { time: 1, close: 10 },
      { time: 3, close: 15 },
    ],
  );
  const points = series(
    [
      [1, 10, 12, 9, 11],
      [2, 11, 14, 10, 13],
    ],
    true,
  );
  assert.deepEqual(points?.[0], {
    time: 1,
    open: 10,
    high: 12,
    low: 9,
    close: 11,
  });
});

test("cold upstream errors offer retry without a quote or invented timestamp", async () => {
  const cache = new FeedCache();
  const failed = await cache.read(
    "cold",
    120,
    async () => new Response(null, { status: 503 }),
    markets,
  );
  assert.equal(failed.data, null);
  assert.equal(failed.updatedAt, null);
  assert.equal(failed.error, "Unavailable");
  assert.ok(failed.retryAt);
  const invalid = await cache.read(
    "malformed",
    120,
    async () => Response.json([{ price: "unknown" }]),
    markets,
  );
  assert.equal(invalid.error, "No data");
  assert.equal(invalid.data, null);
});

test("coalesces requests, honors TTL and preserves timestamp through a 429", async (t) => {
  const cache = new FeedCache();
  let calls = 0;
  const read = (seconds = 120) =>
    cache.read(
      "a",
      seconds,
      async () =>
        ++calls === 1
          ? Response.json({ ok: true })
          : new Response(null, { status: 429 }),
      (x) => x,
    );
  const [first, second] = await Promise.all([read(), read()]);
  assert.deepEqual(first, second);
  await read();
  assert.equal(calls, 1);
  const original = Date.now;
  t.mock.method(Date, "now", () => original() + 121000);
  const stale = await read();
  assert.equal(stale.updatedAt, first.updatedAt);
  assert.equal(stale.error, "Rate limited");
  assert.deepEqual(stale.data, { ok: true });
  await read();
  assert.equal(calls, 2);
});
