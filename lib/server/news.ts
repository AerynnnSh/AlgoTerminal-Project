import { createHash } from "node:crypto";
import { DomUtils, Parser, parseDocument } from "htmlparser2";
import type { Feed, FeedCache } from "../cache.ts";
import type { NewsSnapshot, Story } from "../news.ts";

export const publishers = [
  {
    name: "CNBC",
    category: "Macro",
    url: "https://www.cnbc.com/id/20910258/device/rss/rss.html",
  },
  {
    name: "BBC News",
    category: "Macro",
    url: "https://feeds.bbci.co.uk/news/business/rss.xml",
  },
  {
    name: "CoinDesk",
    category: "Crypto",
    url: "https://www.coindesk.com/arc/outboundfeeds/rss/",
  },
  {
    name: "Cointelegraph",
    category: "Crypto",
    url: "https://cointelegraph.com/rss",
  },
  {
    name: "MarketWatch",
    category: "Markets",
    url: "https://feeds.content.dowjones.io/public/rss/mw_topstories",
  },
] as const;

function webUrl(value: string, article = false) {
  if (!/^https?:\/\//i.test(value) || /[\p{Cc}\s<>]/u.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password) return null;
    if (article) {
      url.hash = "";
      for (const key of Array.from(url.searchParams.keys())) {
        if (/^utm_/i.test(key)) url.searchParams.delete(key);
      }
    }
    return url.href;
  } catch {
    return null;
  }
}

const hidden = new Set([
  "script",
  "style",
  "iframe",
  "noscript",
  "template",
  "svg",
]);
function plain(value: string, limit: number) {
  let skip = 0;
  let result = "";
  new Parser({
    onopentag(name) {
      if (hidden.has(name)) skip++;
      if (["p", "br", "div", "li"].includes(name)) result += " ";
    },
    onclosetag(name) {
      if (hidden.has(name)) skip--;
      if (["p", "div", "li"].includes(name)) result += " ";
    },
    ontext(text) {
      if (!skip) result += text;
    },
  }).end(value);
  const chars = Array.from(result.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim());
  if (chars.length <= limit) return chars.join("");
  const prefix = chars.slice(0, limit - 1).join("");
  const whole = chars[limit - 1] === " " ? prefix : prefix.replace(/\S+$/u, "");
  return whole.trimEnd().replace(/[.,;:…]+$/u, "") + "…";
}

// Prefer publisher language tags. For untagged items reject only strong signals.
function english(language: string, text: string) {
  if (language && !/^en([-_]|$)/i.test(language)) return false;
  const letters = text.match(/\p{L}/gu) ?? [];
  if (
    !letters.length ||
    (text.match(/\p{Script=Latin}/gu)?.length ?? 0) < letters.length * 0.6
  )
    return false;
  const foreign = text.match(
    /\b(?:el|la|las|los|del|una|para|que|con|por|les|des|une|dans|pour|der|das|und|ist|yang|dan|untuk|dengan)\b/gi,
  );
  return (foreign?.length ?? 0) < 3;
}

export function parseRss(
  xml: string,
  publisher: (typeof publishers)[number],
): Story[] {
  if (/<!DOCTYPE/i.test(xml)) return [];
  const doc = parseDocument(xml, {
    xmlMode: true,
    lowerCaseTags: true,
    lowerCaseAttributeNames: true,
  });
  const channel = DomUtils.getElementsByTagName(
    "channel",
    doc.children,
    true,
    1,
  )[0];
  if (!channel) return [];
  function field(parent: typeof channel, tag: string) {
    const el = DomUtils.getElementsByTagName(tag, parent.children, false, 1)[0];
    if (!el) return "";
    return el.children
      .map((child) =>
        "name" in child
          ? DomUtils.getOuterHTML(child)
          : DomUtils.textContent(child),
      )
      .join("")
      .trim();
  }
  const language =
    field(channel, "language") || channel.attribs["xml:lang"] || "";
  const stories: Story[] = [];
  for (const item of DomUtils.getElementsByTagName(
    "item",
    channel.children,
    false,
    25,
  )) {
    const link = webUrl(field(item, "link"), true);
    const date = field(item, "pubdate") || field(item, "dc:date");
    const published = Date.parse(date);
    const title = plain(field(item, "title"), 220);
    if (
      !title ||
      !link ||
      !/\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}\s+[A-Za-z]{3}\s+\d{4})/.test(date) ||
      !Number.isFinite(published)
    )
      continue;
    const summary = plain(field(item, "description"), 420);
    if (
      !english(
        field(item, "language") || item.attribs["xml:lang"] || language,
        title + " " + summary,
      )
    )
      continue;
    const media = DomUtils.getElementsByTagName(
      (name) =>
        ["media:content", "media:thumbnail", "enclosure"].includes(name),
      item.children,
    );
    const image =
      media
        .filter(
          ({ attribs: a }) =>
            (!a.type || a.type.startsWith("image/")) &&
            (!a.medium || a.medium === "image"),
        )
        .map((el) => webUrl(el.attribs.url || ""))
        .find(Boolean) ?? null;
    stories.push({
      link,
      title,
      published,
      image,
      summary,
      source: publisher.name,
      category: publisher.category,
    });
  }
  return stories;
}

export function latestStories(items: Story[]) {
  const seen = new Set<string>();
  return [...items]
    .sort((a, b) => b.published - a.published)
    .filter(({ link }) => {
      if (seen.has(link)) return false;
      seen.add(link);
      return true;
    })
    .slice(0, 60);
}

async function loadRss(
  publisher: (typeof publishers)[number],
  request: typeof fetch,
) {
  const response = await request(publisher.url, {
    cache: "no-store",
    signal: AbortSignal.timeout(7000),
    headers: { accept: "application/rss+xml, application/xml, text/xml" },
  });
  if (!response.ok || !response.body) return response;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let xml = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 2_000_000) {
      await reader.cancel();
      return new Response(null, { status: 413 });
    }
    xml += decoder.decode(value, { stream: true });
  }
  return Response.json(parseRss(xml + decoder.decode(), publisher));
}

export async function newsFeed(
  cache: FeedCache,
  request: typeof fetch = fetch,
): Promise<Feed<NewsSnapshot>> {
  const feeds = await Promise.all(
    publishers.map((publisher) =>
      cache.read<Story[]>(
        "news:v2:" + publisher.name,
        900,
        () => loadRss(publisher, request),
        (raw) => (Array.isArray(raw) && raw.length ? raw : null),
        "rss:" + publisher.name,
      ),
    ),
  );
  // Link identity survives a change in rank or headline. Never route to a query-supplied link.
  const stories = latestStories(feeds.flatMap((feed) => feed.data ?? [])).map(
    (story) => ({
      ...story,
      id: createHash("sha256").update(story.link).digest("hex").slice(0, 24),
    }),
  );
  const sources: NewsSnapshot["sources"] = feeds.map((feed, i) => ({
    name: publishers[i].name,
    count: stories.filter((item) => item.source === publishers[i].name).length,
    status: !feed.data ? "Unavailable" : feed.error ? "Cached" : "Live",
    updatedAt: feed.updatedAt,
  }));
  const serving = sources.filter((source) => source.count > 0);
  if (!serving.length)
    return { data: null, error: "Unavailable", updatedAt: null, expiresAt: 0 };
  // Report the oldest contributing snapshot, never a failed refresh time.
  const updatedAt = Math.min(...serving.map((source) => source.updatedAt!));
  const expiresAt = Math.min(
    ...feeds.filter((feed) => !feed.error).map((feed) => feed.expiresAt),
    Date.now() + 900000,
  );
  const error = serving.some((source) => source.status === "Cached")
    ? "Unavailable"
    : null;
  return {
    data: { stories, sources },
    updatedAt,
    error,
    expiresAt,
    ...(feeds.some((feed) => feed.error)
      ? { retryAt: Math.min(expiresAt, Date.now() + 60000) }
      : {}),
  };
}
