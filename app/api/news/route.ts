import { cache, reply } from "@/lib/provider";
import { newsFeed } from "@/lib/server/news";

export async function GET() {
  return reply(await newsFeed(cache));
}
