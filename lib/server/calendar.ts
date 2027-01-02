import type { FeedCache } from "../cache.ts";
import type { CalendarEvent } from "../calendar.ts";
import { Parser } from "htmlparser2";

function clean(value: unknown, limit: number) {
  if (typeof value !== "string") return null;
  let text = "";
  let skip = 0;
  const hidden = new Set(["style", "script", "template", "iframe", "svg"]);
  new Parser({
    onopentag(name) {
      if (hidden.has(name)) skip++;
    },
    onclosetag(name) {
      if (hidden.has(name)) skip--;
    },
    ontext(chunk) {
      if (!skip) text += chunk;
    },
  }).end(value);
  const result = text.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim();
  return result && result.length <= limit ? result : null;
}

// ForexFactory publishes ISO timestamps with offsets, including DST changes.
// Reject ambiguous local times and calendar dates Date.parse would roll over.
function timestamp(value: unknown) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(
      value,
    )
  )
    return null;
  const at = Date.parse(value);
  const day = value.slice(0, 10);
  if (!Number.isFinite(at) || new Date(day).toISOString().slice(0, 10) !== day)
    return null;
  return at;
}

function figure(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return clean(value, 64);
}

export function normalizeCalendar(raw: unknown): CalendarEvent[] | null {
  if (!Array.isArray(raw)) return null;
  const events: CalendarEvent[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const title = clean(item.title, 500);
    const at = timestamp(item.date);
    if (!title || at === null) continue;
    const country = clean(item.country, 3)?.toUpperCase();
    const impact = clean(item.impact, 16)?.toLowerCase();
    events.push({
      title,
      at,
      currency: country && /^[A-Z]{3}$/.test(country) ? country : null,
      impact:
        impact === "high"
          ? "High"
          : impact === "medium"
            ? "Medium"
            : impact === "holiday"
              ? "Holiday"
              : "Low",
      forecast: figure(item.forecast),
      previous: figure(item.previous),
    });
  }
  if (raw.length && !events.length) return null;
  return events.sort((a, b) => a.at - b.at);
}

export function calendarFeed(cache: FeedCache, request: typeof fetch = fetch) {
  return cache.read(
    "calendar:thisweek",
    1800,
    () =>
      request("https://nfs.faireconomy.media/ff_calendar_thisweek.json", {
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
        headers: { accept: "application/json" },
      }),
    normalizeCalendar,
    "forexfactory",
  );
}
