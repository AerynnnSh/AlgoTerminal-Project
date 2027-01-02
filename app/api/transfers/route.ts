import { cache, marketSnapshot, reply } from "@/lib/provider";
import { transferFeed } from "@/lib/server/transfers";
export const maxDuration = 45;
export async function GET(request: Request) {
  const chain = new URL(request.url).searchParams.get("chain");
  if (chain !== "BTC" && chain !== "ETH") return reply();
  return reply(await transferFeed(cache, chain, marketSnapshot));
}
