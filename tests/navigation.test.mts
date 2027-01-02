import { test } from "node:test";
import assert from "node:assert/strict";
import { destinations, isActive } from "../lib/navigation.ts";

test("only the matching destination is current, including the Bitget subroute", () => {
  const current = (path: string) =>
    destinations.filter(([href]) => isActive(path, href)).map(([href]) => href);
  for (const path of [
    "/",
    "/favorites",
    "/portfolio",
    "/alerts",
    "/funding",
    "/heatmap",
    "/news",
    "/calendar",
  ])
    assert.deepEqual(current(path), [path]);
  assert.deepEqual(current("/portfolio/bitget"), ["/portfolio"]);
  assert.deepEqual(current("/coin/bitcoin"), []);
  assert.deepEqual(current("/funding-more"), []);
});
