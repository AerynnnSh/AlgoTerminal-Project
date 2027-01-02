import { cache, dashboard, reply, sampleReply } from "@/lib/provider";
import { perpetuals } from "@/lib/server/perpetuals";
import type { Asset } from "@/lib/markets";
import type { Feed } from "@/lib/cache";

export async function GET() {
  const prices = (await dashboard("market", null)) as Feed<Asset[]>;
  if (!prices.data) return reply(prices);
  const feed = await perpetuals(cache, prices.data);
  if (!feed.data) return sampleReply(feed);
  return reply({
    ...feed,
    data: {
      ...feed.data,
      priceTime: prices.updatedAt,
      pricesCached: !!prices.error || prices.expiresAt <= Date.now(),
    },
    error: feed.error ?? prices.error,
    retryAt: feed.retryAt ?? prices.retryAt,
    expiresAt: Math.min(prices.expiresAt, feed.expiresAt),
  });
}
