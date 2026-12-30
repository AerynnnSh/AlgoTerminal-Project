import { test } from "node:test";
import { FeedCache } from "../lib/cache.ts";
import assert from "node:assert/strict";
import { freshness, requestUrl, retain } from "../lib/freshness.ts";
import {
  compactNumber,
  money,
  percent,
  inputNumber,
  snapTarget,
  targetStep,
  scenario,
} from "../lib/markets.ts";
import { sma, ema, intervalLabel } from "../lib/indicators.ts";

const prior = {
  data: [1, 2, 3],
  dataUrl: "area",
  updatedAt: 1000,
  expiresAt: 2000,
  error: null,
};
test("freshness ends exactly at expiry or when revalidating or offline", () => {
  assert.equal(freshness(prior, false, 1999), "Live");
  assert.equal(freshness(prior, false, 2000), "Cached");
  assert.equal(freshness(prior, true, 1500), "Cached");
  assert.equal(
    freshness({ ...prior, error: "Offline" }, false, 1500),
    "Cached",
  );
  assert.equal(freshness({ ...prior, data: null }, false, 1500), null);
});
test("retain chart data, mode and timestamp on a failed switch but isolate unrelated feeds", () => {
  const limited = {
    data: null,
    updatedAt: null,
    expiresAt: 0,
    error: "Rate limited" as const,
    retryAt: 3000,
  };
  const next = retain(prior, limited, "ohlc", true);
  assert.equal(next.updatedAt, 1000);
  assert.equal(next.dataUrl, "area");
  assert.equal(next.retryAt, 3000);
  assert.deepEqual(next.data, prior.data);
  assert.equal(retain(prior, limited, "other", false).data, null);
  assert.equal(retain(prior, limited, "area", false).data, prior.data);
  assert.equal(
    retain(next, { ...prior, data: [4] }, "ohlc", true).dataUrl,
    "ohlc",
  );
});
test("manual refresh preserves query parameters on every feed", () => {
  for (const key of [
    "/api/market",
    "/api/market?feed=trending",
    "/api/market?feed=global",
    "/api/coin/bitcoin?similar",
    "/api/coin/bitcoin/chart?days=7&mode=area",
  ]) {
    assert.equal(requestUrl(key, false), key);
    assert.equal(
      requestUrl(key, true),
      key + (key.includes("?") ? "&" : "?") + "refresh=1",
    );
  }
});
test("compact amounts extend beyond trillions and normalize signed zero", () => {
  assert.equal(money(1030.77e12, "IDR", true), "Rp 1.03Q");
  assert.equal(money(3584.23e12, "IDR", true), "Rp 3.58Q");
  assert.equal(money(1122.2e12, "IDR", true), "Rp 1.12Q");
  assert.equal(money(1234000000, "USD", true), "$1.23B");
  assert.equal(compactNumber(21000000), "21M");
  assert.equal(percent(-0.003), "0.00%");
  assert.equal(percent(0.001), "0.00%");
});
test("scenario control rounding and currency conversion preserve position math", () => {
  assert.equal(inputNumber(53748.2, "USD"), "53,748.2");
  assert.equal(inputNumber(950000000, "IDR"), "950,000,000");
  const step = targetStep(48860);
  assert.equal(step, 100);
  assert.equal(snapTarget(60000 + step, step), 60100);
  assert.equal(snapTarget(0.000012341, 1e-7), 0.0000123);
  const usd = scenario(1000, 50000, 60000)!;
  const idr = scenario(18000000, 900000000, 1080000000)!;
  assert.equal(usd.amount, idr.amount);
  assert.equal(usd.change, idr.change);
  assert.equal(usd.profit * 18000, idr.profit);
});
test("indicator warm-up uses samples, independent of interval", () => {
  const values = Array.from({ length: 50 }, (_, i) => i + 1);
  assert.deepEqual(ema(values.slice(0, 49), 50), Array(49).fill(null));
  assert.equal(ema(values, 50)[49], 25.5);
  assert.deepEqual(sma(values, 14).slice(0, 13), Array(13).fill(null));
  assert.equal(sma(values, 14)[13], 7.5);
  for (const [minutes, label] of [
    [5, "5m"],
    [60, "1h"],
    [240, "4h"],
    [1440, "1d"],
  ] as const)
    assert.equal(
      intervalLabel(values.map((n) => ({ time: n * minutes * 60000 }))),
      label,
    );
});
test("retry respects provider cooldown even on forced refresh", async () => {
  const cache = new FeedCache();
  let calls = 0;
  const read = () =>
    cache.read(
      "cooldown",
      120,
      async () => {
        calls++;
        return new Response(null, {
          status: 429,
          headers: { "Retry-After": "450" },
        });
      },
      (v) => v,
      true,
    );
  const start = Date.now();
  const first = await read();
  assert.ok(first.retryAt && first.retryAt >= start + 450000);
  assert.equal((await read()).retryAt, first.retryAt);
  assert.equal(calls, 1);
});
