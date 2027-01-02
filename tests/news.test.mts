import test from "node:test";
import assert from "node:assert/strict";
import { FeedCache } from "../lib/cache.ts";
import {
  latestStories,
  newsFeed,
  parseRss,
  publishers,
} from "../lib/server/news.ts";

function rss(items: string, language = "en-US") {
  return (
    "<rss><channel><language>" +
    language +
    "</language>" +
    items +
    "</channel></rss>"
  );
}
function item(id: number, extra = "", title = "Market update") {
  return (
    "<item><title>" +
    title +
    "</title><link>https://example.org/" +
    id +
    "?utm_source=rss#top</link><pubDate>" +
    new Date(1700000000000 + id * 1000).toUTCString() +
    "</pubDate>" +
    extra +
    "</item>"
  );
}
function batch(start: number) {
  return rss(Array.from({ length: 30 }, (_, i) => item(start + i)).join(""));
}

test("RSS uses publisher categories, validates required fields and limits each feed to 25", () => {
  assert.deepEqual(
    publishers.map((p) => parseRss(batch(0), p)[0].category),
    ["Macro", "Macro", "Crypto", "Crypto", "Markets"],
  );
  assert.equal(parseRss(batch(0), publishers[0]).length, 25);
  for (const bad of [
    item(1, "", ""),
    item(1).replace(/<link>.*<\/link>/, ""),
    item(1).replace(/<pubDate>.*<\/pubDate>/, "<pubDate>invalid</pubDate>"),
  ]) {
    assert.deepEqual(parseRss(rss(bad), publishers[0]), []);
  }
});

test("RSS extracts bounded plain text, never encoded full articles or unsafe URLs", () => {
  const description =
    "<description><![CDATA[<p>Hello &amp; <b>goodbye</b></p><script>drop</script><img src='x'>" +
    "x".repeat(500) +
    "]]></description>";
  const [story] = parseRss(
    rss(
      item(
        1,
        description +
          '<media:content url="data:image/svg+xml,test"/><media:thumbnail url="https://example.org/image.jpg"/><content:encoded>full article</content:encoded>',
        "<![CDATA[<b>News</b> &amp; notes]]>",
      ),
    ),
    publishers[0],
  );
  assert.equal(story.title, "News & notes");
  assert.equal(story.summary, "Hello & goodbye…");
  assert.equal(story.image, "https://example.org/image.jpg");
  assert.equal(story.link, "https://example.org/1");
  for (const bad of [
    "javascript:alert(1)",
    "data:text/html,ok",
    "//other.example",
    "https://name@example.org",
  ]) {
    assert.equal(
      parseRss(
        rss(item(1).replace(/<link>.*<\/link>/, "<link>" + bad + "</link>")),
        publishers[0],
      ).length,
      0,
    );
    assert.equal(
      parseRss(rss(item(2, '<enclosure url="' + bad + '"/>')), publishers[0])[0]
        .image,
      null,
    );
  }
});

test("language tags and strong non-English signals are filtered conservatively", () => {
  assert.equal(parseRss(rss(item(1), "fr"), publishers[1]).length, 0);
  const items =
    item(1, "<language>de</language>") +
    item(2, "", "東京株式市場の終値") +
    item(3, "", "El mercado de las acciones en la bolsa") +
    item(4, "", "Tokyo shares rise as yen falls");
  assert.deepEqual(
    parseRss(rss(items), publishers[1]).map((s) => s.link),
    ["https://example.org/4"],
  );
});

test("newest canonical link wins before the global 60 story cap", () => {
  const all = publishers.flatMap((p, i) => parseRss(batch(i * 25), p));
  const duplicate = { ...all[0], published: all.at(-1)!.published + 1 };
  const items = latestStories([
    ...all,
    duplicate,
    { ...duplicate, title: "Repeat" },
  ]);
  assert.equal(items.length, 60);
  assert.deepEqual(items[0], duplicate);
  assert.equal(items[1].published, all.at(-1)!.published);
  assert.equal(new Set(items.map((s) => s.link)).size, 60);
});

test("partial result identifies contributing feeds, cold total failure returns no snapshot", async () => {
  const fail = () => new Response(null, { status: 503 });
  const partial = await newsFeed(new FeedCache(), async (url) =>
    url === publishers[2].url ? new Response(batch(0)) : fail(),
  );
  assert.equal(partial.data?.stories.length, 25);
  const ids = partial.data!.stories.map((s) => s.id);
  assert.equal(new Set(ids).size, 25);
  assert.match(ids[0], /^[a-f0-9]{24}$/);
  const shifted = await newsFeed(
    new FeedCache(),
    async () => new Response(batch(1)),
  );
  assert.equal(shifted.data!.stories[1].id, ids[0]);
  assert.deepEqual(
    partial.data?.sources.map((s) => s.status),
    ["Unavailable", "Unavailable", "Live", "Unavailable", "Unavailable"],
  );
  assert.equal(
    (await newsFeed(new FeedCache(), async () => fail())).data,
    null,
  );
});

test("concurrent readers share a 15 minute cache and retain original timestamps on failure", async (t) => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const cache = new FeedCache();
  let calls = 0;
  async function request() {
    calls++;
    return calls <= 5
      ? new Response(batch(0))
      : new Response(null, { status: 503 });
  }
  const [first] = await Promise.all([
    newsFeed(cache, request),
    newsFeed(cache, request),
  ]);
  assert.equal(calls, 5);
  now += 899000;
  await newsFeed(cache, request);
  assert.equal(calls, 5);
  now += 1001;
  const stale = await newsFeed(cache, request);
  assert.equal(calls, 10);
  assert.equal(stale.updatedAt, first.updatedAt);
  assert.equal(stale.error, "Unavailable");
  assert.deepEqual(stale.data?.stories, first.data?.stories);
  assert.ok(stale.data?.sources.every((s) => s.status === "Cached"));
});
