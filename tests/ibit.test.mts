import test from "node:test";
import assert from "node:assert/strict";
import { flowStreak, net15, walkBack } from "../lib/ibit.ts";
import { parseIbit, ibitFeed } from "../lib/server/ibit.ts";
import { FeedCache } from "../lib/cache.ts";
const days = Array.from({ length: 16 }, (_, i) => ({
  date: String(i),
  usd: i ? 100 : -200,
  btc: 1,
  estimated: i === 5,
}));
test("IBIT streak stops at flat, unknown or reversal, net requires 15 complete sessions", () => {
  assert.deepEqual(flowStreak(days), { side: "Inflow", length: 15 });
  assert.deepEqual(flowStreak([{ usd: 0 }, { usd: -4 }, { usd: -2 }]), {
    side: "Outflow",
    length: 2,
  });
  assert.equal(flowStreak([{ usd: null }]).side, "Unknown");
  assert.equal(flowStreak([{ usd: 0 }]).length, 0);
  assert.deepEqual(net15(days), { btc: 15, usd: 1500, estimated: true });
  assert.equal(net15(days.slice(2)).usd, null);
  assert.equal(
    net15([...days, { btc: null, usd: 5, estimated: false }]).btc,
    null,
  );
});
test("walk back from latest closing holdings; unknown BTC breaks all earlier balances", () => {
  const list = walkBack(
    [days[0], { ...days[1], btc: null }, days[5], { ...days[3], btc: -4 }],
    100,
  );
  assert.deepEqual(
    list.map((d) => d.held),
    [null, 103, 104, 100],
  );
  assert.deepEqual(
    list.map((d) => d.heldEstimated),
    [false, true, false, false],
  );
});
const sample = {
  generated_at: "2026-12-30T12:00:00Z",
  latest_date: "2026-12-30",
  ibit_holdings: 100,
  btc_price: 50000,
  total_etf_btc: 50,
  flows: [
    {
      date: "2026-12-30",
      IBIT: -1,
      totalNetFlow: 4,
      perFund: { IBIT: -1, FBTC: 5, "<script>": 42 },
    },
    { date: "2026-12-29", IBIT: 1, btcPrice: 50000 },
    {
      date: "2026-12-28",
      IBIT: 1,
      btcPrice: 50000,
      rawBtc: { ibitStatus: "unknown" },
    },
    { date: "2026-12-27", IBIT: 40 },
    { date: "bad", IBIT: 2 },
  ],
  ibit_tracker_coinglass: [
    { date: "2026-12-30", rawBtc: { ibit: -19, ibitStatus: "reported" } },
  ],
};
test("Farside USD millions, CoinGlass BTC, same-day estimates, source mismatch and fund order", () => {
  const s = parseIbit(sample)!;
  assert.equal(s.combined, 4000000);
  assert.equal(s.inconsistent, true);
  assert.equal(s.excessBtc, 50);
  assert.equal(s.aum, 5000000);
  assert.deepEqual(
    s.funds.map((f) => f.symbol),
    ["FBTC", "IBIT"],
  );
  assert.deepEqual(
    s.days.map((d) => [d.usd, d.btc, d.estimated]),
    [
      [1000000, null, false],
      [1000000, 20, true],
      [-1000000, -19, false],
    ],
  );
  assert.equal(parseIbit({ ...sample, latest_date: "2027-01-01" })?.aum, null);
  assert.equal(parseIbit({ flows: [] }), null);
});
test("IBIT warning uses the aligned holdings difference and ignores rounding or missing totals", () => {
  const gap = (total: null | number) =>
    parseIbit({ ...sample, total_etf_btc: total })?.excessBtc;
  assert.equal(gap(89.5), 10.5);
  assert.equal(gap(99), null);
  assert.equal(gap(120), null);
  assert.equal(gap(null), null);
  assert.equal(
    parseIbit({ ...sample, latest_date: "2027-01-01" })?.excessBtc,
    null,
  );
});

test("whole BTC rounding cannot trigger a discrepancy, larger differences do", () => {
  assert.equal(
    parseIbit({ ...sample, total_etf_btc: 99 })?.inconsistent,
    false,
  );
  assert.equal(parseIbit({ ...sample, total_etf_btc: 98 })?.inconsistent, true);
  assert.equal(
    parseIbit({ ...sample, total_etf_btc: null })?.inconsistent,
    false,
  );
});
test("unconfirmed ETF zeros and missing reports stay distinct from reported zero", () => {
  const date = sample.latest_date;
  const snapshot = parseIbit({
    ...sample,
    flows: [
      { date: "2026-12-29", IBIT: 1, perFund: { ORD: 2 } },
      { date, IBIT: 0, perFund: { IBIT: 0, FBTC: 0, GBTC: null, ARKB: -3 } },
    ],
    ibit_tracker_coinglass: [
      { date, rawBtc: { ibit: 0, ibitStatus: "reported" } },
    ],
  })!;
  assert.deepEqual(
    snapshot.funds.map((f) => [f.symbol, f.usd]),
    [
      ["ARKB", -3000000],
      ["IBIT", 0],
      ["ORD", null],
      ["FBTC", null],
      ["GBTC", null],
    ],
  );
});
test("IBIT caches for one hour and does not refresh the timestamp on empty data", async (t) => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const cache = new FeedCache();
  let calls = 0;
  const read = () =>
    ibitFeed(cache, async () =>
      Response.json(++calls === 1 ? sample : { flows: [] }),
    );
  const first = await read();
  now += 3599999;
  await read();
  assert.equal(calls, 1);
  now++;
  const stale = await read();
  assert.equal(stale.error, "No data");
  assert.equal(stale.updatedAt, first.updatedAt);
});
