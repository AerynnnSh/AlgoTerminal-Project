import { test } from "node:test";
import assert from "node:assert/strict";
import { FeedCache } from "../lib/cache.ts";
import {
  filterFunding,
  signal,
  severity,
  universe,
} from "../lib/derivatives.ts";
import { interestChange, perpetuals } from "../lib/server/perpetuals.ts";
import { markets } from "../lib/normalize.ts";

const assets = markets(
  ["BTC", "ETH", "BTC", "USDT"].map((symbol, i) => ({
    symbol,
    id: ["bitcoin", "ethereum", "other", "tether"][i],
    name: symbol,
    current_price: i === 3 ? 0.99 : 100,
  })),
)!;
test("funding rules use inclusive thresholds, ordered signals and no inferred direction", () => {
  const cases: [number | null, number | null, number | null, string][] = [
    [0.05, 3, 1, "Longs piling in"],
    [-0.05, 3, 1, "Shorts piling in"],
    [0.0499, 3, 1, "New money entering"],
    [0.1, -3, -1, "Shorts covering"],
    [-0.1, -3, 1, "Longs exiting"],
    [0.1, null, null, "Extreme long funding"],
    [-0.1, 2, 0, "Extreme short funding"],
    [null, null, null, "Balanced"],
    [0.0999, 2.999, 1, "Balanced"],
  ];
  for (const [funding, change, day, expected] of cases)
    assert.equal(signal({ funding, change, day }), expected);
  assert.deepEqual([null, 0.049, -0.05, 0.099, -0.1].map(severity), [
    null,
    null,
    "ELEVATED",
    "ELEVATED",
    "EXTREME",
  ]);
});
test("mapping keeps first ticker, limits enrichment and compares exactly one day", () => {
  const all = universe(Array.from({ length: 42 }, (_, i) => assets[i % 4]));
  assert.equal(all.length, 40);
  assert.equal(all.filter((a) => a.enrich).length, 25);
  assert.deepEqual(
    all.filter((a) => a.mapped).map((a) => a.asset.id),
    ["bitcoin", "ethereum"],
  );
  const n = Date.now();
  assert.equal(
    interestChange([
      [n, 0, "103"],
      [n - 86400000, 0, "100"],
    ]),
    3,
  );
  assert.equal(
    interestChange([
      [n, 0, "103"],
      [n - 86000000, 0, "100"],
    ]),
    null,
  );
});
test("Binance snapshot converts USDT, sorts with missing data last and filters absolute extremes", async () => {
  const request: typeof fetch = async (u) => {
    const url = String(u);
    assert.ok(url.includes("binance.com"));
    if (url.includes("premiumIndex"))
      return Response.json([
        { symbol: "BTCUSDT", lastFundingRate: "0.0005", markPrice: "10" },
        { symbol: "ETHUSDT", lastFundingRate: "-0.0007", markPrice: "5" },
      ]);
    if (url.includes("fundingInfo"))
      return Response.json([{ symbol: "ETHUSDT", fundingIntervalHours: 4 }]);
    if (url.includes("/openInterest?"))
      return Response.json({ openInterest: "2" });
    return Response.json([]);
  };
  const feed = await perpetuals(new FeedCache(), assets, request);
  assert.deepEqual(feed.data?.venues, ["Binance"]);
  const rows = feed.data!.rows;
  assert.equal(rows[0].oi, 19.8);
  assert.equal(rows[1].funding, -0.14);
  assert.equal(rows[2].oi, null);
  assert.equal(filterFunding(rows, "", "cap", false)[0].id, "bitcoin");
  assert.equal(filterFunding(rows, "", "funding", false)[0].id, "ethereum");
  assert.equal(filterFunding(rows, "", "oi", false)[0].id, "bitcoin");
  assert.deepEqual(
    filterFunding(rows, "eth", "cap", true).map((r) => r.id),
    ["ethereum"],
  );
});
test("blocked primary falls back per field; shared TTL, 429 and stale sources stay honest", async (t) => {
  let now = 1700000000000;
  t.mock.method(Date, "now", () => now);
  const cache = new FeedCache();
  let calls = 0,
    down = false;
  const request: typeof fetch = async (u) => {
    calls++;
    const url = String(u);
    if (down)
      return new Response(null, {
        status: 429,
        headers: { "retry-after": "90" },
      });
    if (url.includes("binance")) return new Response(null, { status: 451 });
    if (url.includes("bitget"))
      return Response.json({
        code: "00000",
        data: [
          {
            symbol: "BTCUSDT",
            fundingRate: "0.0001",
            fundingRateInterval: "8",
          },
        ],
      });
    return Response.json({
      code: "0",
      data: url.includes("public/open-interest")
        ? [{ instId: "BTC-USDT-SWAP", oiUsd: "500" }]
        : url.includes("long-short")
          ? [[Date.now(), "3"]]
          : [],
    });
  };
  const feed = await perpetuals(cache, assets, request);
  const btc = feed.data!.rows[0];
  assert.deepEqual(btc.source, { oi: "OKX", ratio: "OKX", funding: "Bitget" });
  assert.equal(btc.long, 75);
  assert.equal(btc.oi, 500);
  assert.equal(feed.expiresAt, Date.now() + 300000);
  const count = calls;
  await perpetuals(cache, assets, request);
  assert.equal(calls, count);
  down = true;
  now += 301000;
  const stale = await perpetuals(cache, assets, request);
  assert.equal(stale.error, "Rate limited");
  assert.equal(stale.retryAt, Date.now() + 90000);
  assert.equal(stale.data?.rows[0].stale, true);
  assert.equal(stale.updatedAt, feed.updatedAt);
  assert.equal(stale.data?.rows[0].oi, 500);
  const cold = await perpetuals(new FeedCache(), assets, request);
  assert.equal(cold.data, null);
});

test("venue diagnostics expose only safe reasons through cooldown", async () => {
  const cache = new FeedCache();
  let calls = 0;
  const request: typeof fetch = async (url) => {
    calls++;
    const status = String(url).includes("binance")
      ? 451
      : String(url).includes("okx")
        ? 429
        : 502;
    return new Response("upstream details", { status });
  };
  const result = await perpetuals(cache, assets, request);
  assert.deepEqual(result.venueStatus, [
    { venue: "Binance", status: "Restricted" },
    { venue: "OKX", status: "Rate limited" },
    { venue: "Bitget", status: "Unavailable" },
  ]);
  assert.equal(result.updatedAt, null);
  assert.ok(!JSON.stringify(result).includes("upstream details"));
  const count = calls;
  assert.deepEqual(
    (await perpetuals(cache, assets, request)).venueStatus,
    result.venueStatus,
  );
  assert.equal(calls, count);
});
