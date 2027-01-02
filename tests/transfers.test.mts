import test from "node:test";
import assert from "node:assert/strict";
import { direction, transferSummary, whaleFilter } from "../lib/transfers.ts";
import { bitcoinRace, bitcoinTransfer } from "../lib/server/bitcoin.ts";
import { ethereumTransfer, transferFeed } from "../lib/server/transfers.ts";
import { FeedCache } from "../lib/cache.ts";

const txid = "b".repeat(64);
const a = "1" + "B".repeat(30),
  b = "3" + "A".repeat(30);
const inputs = [
  { value: 8e8, addr: a },
  { value: 15e8, addr: b },
];
const btc = {
  hash: txid,
  inputs: inputs.map((prev_out) => ({ prev_out })),
  out: [
    { value: 12e8, addr: a },
    { value: 8e8, addr: b },
  ],
};
const eth = {
  hash: "0x" + txid,
  status: "ok",
  value: "500000000000000000000",
  timestamp: new Date().toISOString(),
  from: {
    hash: "0x" + "2".repeat(40),
    public_tags: [{ display_name: "Binance 14" }],
  },
  to: { hash: "0x" + "e".repeat(40), name: "Kraken" },
};

test("native transfers strictly above $1M, total BTC outputs and largest endpoints", () => {
  const transfer = bitcoinTransfer(btc, 51000, "blockchain.info", 1234)!;
  assert.equal(transfer.from, b);
  assert.equal(transfer.to, a);
  assert.equal(transfer.amount, 20);
  assert.equal(bitcoinTransfer(btc, 50000, "blockchain.info", 1234), null);
  assert.equal(
    bitcoinTransfer({ ...btc, inputs: [{}] }, 51000, "blockchain.info", 1234),
    null,
  );
  assert.equal(ethereumTransfer(eth, 2000), null);
  assert.equal(ethereumTransfer({ ...eth, status: "error" }, 3000), null);
  assert.equal(
    ethereumTransfer({ ...eth, to: { hash: "0x" + "0".repeat(40) } }, 3000),
    null,
  );
});
test("directions use exchange tags only and exclude inter-exchange movements from net sides", () => {
  const left = ethereumTransfer(eth, 2100)!;
  const sent = { ...left, fromExchange: null, toExchange: "OKX", usd: 1200000 };
  const both = { ...left, toExchange: "OKX" };
  const neither = { ...sent, toExchange: null };
  assert.deepEqual([left, sent, both, neither].map(direction), [
    "Exchange to wallet",
    "Wallet to exchange",
    "Exchange to exchange",
    "Wallet to wallet",
  ]);
  assert.deepEqual(transferSummary([left, sent, both, neither]), {
    left: 1050000,
    sent: 1200000,
    largest: sent,
  });
});
test("chain filter accepts exact BTC or ETH only", () => {
  for (const chain of ["BTC", "ETH", "All", "javascript:alert(1)", "btc", ""]) {
    assert.equal(
      whaleFilter(new URLSearchParams({ chain })),
      ["BTC", "ETH"].includes(chain) ? chain : "All",
    );
  }
});
test("BTC race ignores broken providers and keeps winning source", async () => {
  const result = await bitcoinRace(51000, async (input) => {
    const url = String(input);
    if (!url.startsWith("https://blockchain.info/"))
      return new Response(null, { status: 503 });
    return Response.json(
      url.endsWith("/latestblock") ? { hash: txid } : { time: 1234, tx: [btc] },
    );
  });
  assert.ok(!(result instanceof Response));
  assert.equal(result.btcSource, "blockchain.info");
  assert.equal(result.events.length, 1);
});
test("ETH scans eight pages and remains available on BTC failure", async () => {
  const cache = new FeedCache();
  const quotes = async () => ({
    updatedAt: Date.now(),
    expiresAt: Date.now() + 60000,
    error: null,
    data: [
      { id: "ethereum", price: 2100 },
      { id: "bitcoin", price: 51000 },
    ],
  });
  let count = 0;
  const feed = await transferFeed(cache, "ETH", quotes, async () =>
    Response.json({ items: [eth], next_page_params: { index: ++count } }),
  );
  assert.equal(count, 8);
  assert.equal(feed.data?.events.length, 1);
  const failed = await transferFeed(
    cache,
    "BTC",
    quotes,
    async () => new Response(null, { status: 503 }),
  );
  assert.equal(failed.data, null);
  assert.equal(
    (await transferFeed(cache, "ETH", quotes)).data?.events.length,
    1,
  );
});
