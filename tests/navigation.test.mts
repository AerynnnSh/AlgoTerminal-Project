import { test } from "node:test";
import assert from "node:assert/strict";
import { destinations, isActive, repositoryUrl } from "../lib/navigation.ts";

import { newsSelection } from "../lib/news.ts";
import {
  coinOrigin,
  marketView,
  fundingView,
  heatPeriod,
  assetQuery,
} from "../lib/views.ts";

test("footer repository targets the full AlgoTerminal project slug", () => {
  assert.equal(
    repositoryUrl,
    "https://github.com/AerynnnSh/AlgoTerminal-Project",
  );
});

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
    "/whales",
    "/ibit",
  ])
    assert.deepEqual(current(path), [path]);
  assert.deepEqual(current("/portfolio/bitget"), ["/portfolio"]);
  assert.deepEqual(current("/coin/bitcoin"), []);
  assert.deepEqual(current("/funding-more"), []);
});

test("reader only accepts known filters and stable publisher-link IDs", () => {
  const parse = (query: string) => newsSelection(new URLSearchParams(query));
  assert.deepEqual(parse("category=Crypto&article=0123456789abcdef01234567"), {
    category: "Crypto",
    article: "0123456789abcdef01234567",
  });
  assert.deepEqual(parse("category=<script>&article=https://example.org"), {
    category: "All",
    article: "invalid",
  });
  assert.equal(parse("").article, null);
});

test("only allow known internal coin origins and public list controls", () => {
  for (const path of [
    "//evil.test",
    "https://evil.test",
    "javascript:alert(1)",
    "/heatmap/../private",
    "/portfolio",
    "/favorites#test",
    "/\\evil.test",
    null,
  ])
    assert.equal(coinOrigin(path), "/");
  for (const path of [
    "/?q=bit&sort=price&dir=asc&page=2",
    "/favorites?sort=day",
    "/heatmap?period=7d",
    "/funding?q=btc&sort=oi&extreme=1",
  ])
    assert.equal(coinOrigin(path), path);
  assert.equal(
    coinOrigin("/heatmap?period=7d&redirect=//example.org"),
    "/heatmap?period=7d",
  );
});
test("malformed filters, pagination, search and sort fall back safely", () => {
  const params = new URLSearchParams(
    "q=<svg>&page=2e3&sort=__proto__&dir=bad&extreme=yes&period=8d",
  );
  assert.deepEqual(marketView(params), {
    sort: "rank",
    asc: true,
    requested: 1,
  });
  assert.equal(assetQuery(params), "");
  assert.deepEqual(fundingView(params), { sort: "cap", extreme: false });
  assert.equal(heatPeriod(params), "day");
});
