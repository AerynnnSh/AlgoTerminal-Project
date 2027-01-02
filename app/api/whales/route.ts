import { cache, sampleReply } from "@/lib/provider";
import { accumulationFeed } from "@/lib/server/accumulation";
export const maxDuration = 60;
export async function GET() {
  return sampleReply(await accumulationFeed(cache));
}
