export interface CalendarEvent {
  title: string;
  currency: string | null;
  impact: "High" | "Medium" | "Low" | "Holiday";
  at: number;
  forecast: string | null;
  previous: string | null;
}

const zone = "Asia/Jakarta";
const date = new Intl.DateTimeFormat("en-GB", {
  timeZone: zone,
  weekday: "long",
  day: "numeric",
  month: "short",
  year: "numeric",
});
const time = new Intl.DateTimeFormat("en-GB", {
  timeZone: zone,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
export const wibDay = (at: number) => date.format(at);
export const wibTime = (at: number) => time.format(at);

const shortDate = new Intl.DateTimeFormat("en-GB", {
  timeZone: zone,
  day: "numeric",
  month: "short",
  year: "numeric",
});
export const wibStamp = (at: number) =>
  shortDate.format(at) + " " + wibTime(at) + " WIB";

export function upcoming(events: CalendarEvent[], now: number) {
  return events.reduce<CalendarEvent | null>(
    (nearest, event) =>
      event.at > now && (!nearest || event.at < nearest.at) ? event : nearest,
    null,
  );
}

export function byDay(events: CalendarEvent[]) {
  const groups = new Map<string, CalendarEvent[]>();
  for (const event of events) {
    const day = wibDay(event.at);
    if (!groups.has(day)) groups.set(day, []);
    groups.get(day)!.push(event);
  }
  return groups;
}

export function countdown(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const days = Math.floor(total / 86400);
  const clock = [
    Math.floor(total / 3600) % 24,
    Math.floor(total / 60) % 60,
    total % 60,
  ]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
  return (days ? days + "d " : "") + clock;
}
