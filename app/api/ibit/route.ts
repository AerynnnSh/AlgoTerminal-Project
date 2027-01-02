import { cache, reply } from "@/lib/provider";
import { ibitFeed } from "@/lib/server/ibit";
export async function GET() {
  return reply(await ibitFeed(cache));
}
