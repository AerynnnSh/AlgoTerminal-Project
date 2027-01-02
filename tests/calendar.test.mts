import test from "node:test";
import assert from "node:assert/strict";
import { FeedCache } from "../lib/cache.ts";
import {
  byDay,
  countdown,
  upcoming,
  wibStamp,
  wibTime,
} from "../lib/calendar.ts";
import { calendarFeed, normalizeCalendar } from "../lib/server/calendar.ts";

const item = {
  title: "<b>Jobs</b> &amp; pay<script>bad()</script>",
  date: "2027-01-01T12:00:00-05:00",
  country: " usd ",
  impact: "HIGH",
  forecast: "",
  previous: 0,
  actual: "untrusted",
};
test("next event excludes past and current times, even with an unsorted filtered list", () => {
  const [event] = normalizeCalendar([item])!;
  const medium = { ...event, at: event.at + 10, impact: "Medium" as const };
  const list = [{ ...medium, at: medium.at + 1 }, event, medium];
  assert.equal(upcoming(list, event.at), medium);
  assert.equal(
    upcoming(
      list.filter((row) => row.impact === "High"),
      event.at,
    ),
    null,
  );
  assert.equal(upcoming(list, medium.at + 2), null);
  assert.equal(
    wibStamp(Date.parse("2027-01-02T07:01:35Z")),
    "2 Jan 2027 14:01 WIB",
  );
});
test("calendar normalizes text, keeps zero, omits absent figures and actuals", () => {
  assert.deepEqual(normalizeCalendar([item]), [
    {
      title: "Jobs & pay",
      at: Date.parse(item.date),
      currency: "USD",
      impact: "High",
      forecast: null,
      previous: "0",
    },
  ]);
  const result = normalizeCalendar([
    { ...item, country: "invalid", impact: "Unknown", forecast: "<i>4%</i>" },
    { ...item, impact: "Holiday" },
  ])!;
  assert.equal(result[0].impact, "Low");
  assert.equal(result[0].currency, null);
  assert.equal(result[0].forecast, "4%");
  assert.equal(result[1].impact, "Holiday");
});
test("reject invalid titles, dates, missing offsets and distinguish empty schedules from invalid feeds", () => {
  assert.deepEqual(normalizeCalendar([]), []);
  assert.equal(normalizeCalendar({}), null);
  const bad = [
    null,
    { ...item, title: " <br> " },
    ...["2027-02-30T05:00:00Z", "2027-01-01T12:00:00", "not a date"].map(
      (date) => ({ ...item, date }),
    ),
  ];
  assert.equal(normalizeCalendar(bad), null);
  assert.equal(normalizeCalendar([...bad, item])?.length, 1);
});
test("chronological groups follow midnight in Jakarta, independent of the host timezone", () => {
  const events = normalizeCalendar([
    item,
    { ...item, date: "2027-01-01T16:59:59Z", impact: "Medium" },
  ])!;
  assert.deepEqual(
    events.map((e) => wibTime(e.at)),
    ["23:59", "00:00"],
  );
  assert.deepEqual(
    [...byDay(events).keys()],
    ["Friday, 1 Jan 2027", "Saturday, 2 Jan 2027"],
  );
  assert.equal(countdown(86400001), "1d 00:00:01");
  assert.equal(countdown(-1), "00:00:00");
});
test("calendar coalesces, expires after 30 minutes and keeps the original snapshot on failure", async (t) => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const cache = new FeedCache();
  let calls = 0;
  const read = () =>
    calendarFeed(cache, async () =>
      ++calls === 1
        ? Response.json([item])
        : new Response(null, { status: 504 }),
    );
  const [first] = await Promise.all([read(), read()]);
  now += 1799999;
  await read();
  assert.equal(calls, 1);
  now++;
  const stale = await read();
  assert.equal(calls, 2);
  assert.equal(stale.error, "Timeout");
  assert.deepEqual(stale.data, first.data);
  assert.equal(stale.updatedAt, first.updatedAt);
});
