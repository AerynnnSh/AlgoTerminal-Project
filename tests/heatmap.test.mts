import { test } from "node:test";
import assert from "node:assert/strict";
import { squarify, heatColor, limits } from "../lib/heatmap.ts";
import { sectors, rankSectors, withLeaders } from "../lib/sectors.ts";
import { markets } from "../lib/normalize.ts";

test("treemap fills landscape and portrait bounds proportionally without overlap", () => {
  const assets = Array.from({ length: 100 }, (_, i) => ({
    cap: 10000 / (i + 1) ** 1.8,
  }));
  const sum = assets.reduce((a, b) => a + b.cap, 0);
  for (const [width, height] of [
    [1120, 480],
    [272, 520],
    [680, 680],
  ]) {
    const tiles = squarify(
      [...assets, { cap: 0 }, { cap: null }],
      width,
      height,
    );
    assert.equal(tiles.length, 100);
    for (const [i, a] of tiles.entries()) {
      assert.ok(
        a.width > 0 &&
          a.height > 0 &&
          a.x >= 0 &&
          a.y >= 0 &&
          a.x + a.width <= width + 1e-7 &&
          a.y + a.height <= height + 1e-7,
      );
      assert.ok(
        Math.abs((a.width * a.height) / (width * height) - a.asset.cap! / sum) <
          1e-9,
      );
      for (const b of tiles.slice(i + 1)) {
        assert.ok(
          a.x + a.width <= b.x + 1e-7 ||
            b.x + b.width <= a.x + 1e-7 ||
            a.y + a.height <= b.y + 1e-7 ||
            b.y + b.height <= a.y + 1e-7,
        );
      }
    }
  }
  assert.deepEqual(squarify([{ cap: null }], 320, 390), []);
  assert.deepEqual(squarify(assets, 0, 0), []);
});
test("colors clamp to the selected scale and handle unknown values neutrally", () => {
  for (const dark of [true, false]) {
    assert.deepEqual(heatColor(null, "day", dark), heatColor(0, "week", dark));
    for (const sign of [1, -1]) {
      assert.deepEqual(
        heatColor(sign * 10, "day", dark),
        heatColor(sign * 100, "day", dark),
      );
      assert.deepEqual(
        heatColor(sign * 25, "week", dark),
        heatColor(sign * 100, "week", dark),
      );
      assert.notDeepEqual(
        heatColor(sign * 10, "week", dark),
        heatColor(sign * 25, "week", dark),
      );
    }
  }
});
test("sector ranking uses only selected categories, ranks null last and matches leader ids", () => {
  assert.deepEqual(
    [...sectors.values()],
    [
      "AI",
      "AI Agents",
      "DeFi",
      "RWA",
      "Memes",
      "Layer 2",
      "Layer 1",
      "Gaming",
      "DePIN",
      "Liquid Staking",
      "DEX",
      "Perps",
      "Privacy",
      "Oracles",
    ],
  );
  assert.equal(sectors.get("decentralized-exchange"), "DEX");
  assert.equal(sectors.has("stablecoins"), false);
  const rows = rankSectors([
    { id: "unknown" },
    { id: "gaming" },
    { id: "layer-2", market_cap_change_24h: -3 },
    { id: "oracle", market_cap_change_24h: 0 },
    {
      id: "ai-agents",
      market_cap_change_24h: 2,
      top_3_coins_id: ["test", "unknown", "other", "extra"],
    },
  ])!;
  assert.deepEqual(
    rows.map((r) => r.name),
    ["AI Agents", "Oracles", "Layer 2", "Gaming"],
  );
  assert.equal(rows[0].ids.length, 3);
  assert.equal(withLeaders(rows, [])[0].leaders.length, 0);
  const quotes = markets([
    { id: "test", symbol: "T", name: "Test", current_price: 10 },
  ])!;
  assert.equal(withLeaders(rows, quotes)[0].leaders[0].symbol, "T");
  assert.equal(rankSectors({}), null);
  assert.deepEqual(rankSectors([]), []);
});

test("category chips reflect verified CoinGecko IDs even when categories overlap", () => {
  const ranking = rankSectors([
    { id: "privacy", top_3_coins_id: ["zcash", "monero", "chainlink"] },
    {
      id: "real-world-assets-rwa",
      top_3_coins_id: ["figure-heloc", "chainlink", "stellar"],
    },
    { id: "gaming", top_3_coins_id: ["another-asset"] },
  ])!;
  const quotes = markets([
    { id: "chainlink", symbol: "link", name: "Chainlink", current_price: 10 },
  ])!;
  assert.deepEqual(
    withLeaders(ranking, quotes).map((row) => row.leaders.map((c) => c.id)),
    [["chainlink"], ["chainlink"], []],
  );
});
test("legend and saturation share fixed percentage limits", () => {
  assert.deepEqual(limits, { day: 10, week: 25 });
});
