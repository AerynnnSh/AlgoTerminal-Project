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
  blockHash: "0x" + "a".repeat(64),
  value: "0x" + BigInt("500000000000000000000").toString(16),
  from: "0x28c6c06298d514db089934071355e5743bf21d60",
  to: "0x" + "e".repeat(40),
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
  assert.equal(ethereumTransfer(eth, 2000, 1000), null);
  for (const to of [
    eth.from,
    eth.from.toUpperCase(),
    "0x" + "0".repeat(40),
    null,
    "invalid",
  ]) {
    assert.equal(ethereumTransfer({ ...eth, to }, 3000, 1000), null);
  }
});
test("directions use exchange tags only and exclude inter-exchange movements from net sides", () => {
  const left = ethereumTransfer(eth, 2100, 1000)!;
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
test("ETH checks successful receipts, deduplicates and remains available on BTC failure", async () => {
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
  const reverted = { ...eth, hash: "0x" + "c".repeat(64) };
  const feed = await transferFeed(cache, "ETH", quotes, async (_, init) => {
    const { method, params } = JSON.parse(String(init?.body));
    const result =
      method === "eth_getTransactionReceipt"
        ? {
            transactionHash: params[0],
            blockHash: eth.blockHash,
            status: params[0] === eth.hash ? "0x1" : "0x0",
          }
        : {
            number: params[0] === "latest" ? "0x999" : params[0],
            timestamp: "0x" + Math.floor(Date.now() / 1000).toString(16),
            hash: eth.blockHash,
            transactions: params[1] && ++count === 1 ? [eth, reverted] : [],
          };
    return Response.json({ id: 1, jsonrpc: "2.0", result });
  });
  assert.equal(count, 16);
  assert.equal(feed.data?.events[0].hash, eth.hash);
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
