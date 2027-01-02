import { cache, reply } from "@/lib/provider";
import { calendarFeed } from "@/lib/server/calendar";

export async function GET() {
  return reply(await calendarFeed(cache));
}
