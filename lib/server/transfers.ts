import type { FeedCache, Feed } from "../cache.ts";
import type { Chain, Transfer, TransferSample } from "../transfers.ts";
import { recent, ethHash } from "../whales.ts";
import { numeric, party, scanPages, failedScan } from "./blockscout.ts";
import { bitcoinRace } from "./bitcoin.ts";

export function ethereumTransfer(
  row: Record<string, unknown>,
  price: number,
): Transfer | null {
  const from = party(row.from),
    to = party(row.to);
  const hash = row.hash;
  const at =
    typeof row.timestamp === "string" ? Date.parse(row.timestamp) : NaN;
  const amount = numeric(row.value) / 1e18;
  const usd = amount * price;
  if (
    row.status !== "ok" ||
    !from ||
    !to ||
    typeof hash !== "string" ||
    !ethHash.test(hash) ||
    !Number.isFinite(at) ||
    !Number.isFinite(usd) ||
    usd <= 1000000
  )
    return null;
  return {
    id: "ETH:" + hash.toLowerCase(),
    chain: "ETH",
    hash,
    at,
    amount,
    usd,
    from: from.address,
    to: to.address,
    fromExchange: from.exchange,
    toExchange: to.exchange,
    source: "Blockscout",
  };
}

async function sampleEth(price: number, request: typeof fetch) {
  const events: Transfer[] = [];
  const { pages, status } = await scanPages(
    "transactions?filter=validated",
    8,
    AbortSignal.timeout(24000),
    (row) => {
      const event = ethereumTransfer(row, price);
      if (event) events.push(event);
    },
    request,
  );
  return !pages
    ? failedScan(status)
    : { events, pages, partial: status !== 200 };
}

type Prices = Feed<{ id: string; price: number | null }[]>;
export async function transferFeed(
  cache: FeedCache,
  chain: Chain,
  quotes: () => Promise<Prices | undefined>,
  request: typeof fetch = fetch,
) {
  const feed = await cache.read<TransferSample>(
    "large:" + chain,
    600,
    async () => {
      const market = await quotes();
      const price = market?.data?.find(
        (a) => a.id === (chain === "BTC" ? "bitcoin" : "ethereum"),
      )?.price;
      if (
        !market?.updatedAt ||
        market.error ||
        !price ||
        !Number.isFinite(price) ||
        price < 0
      )
        return new Response(null, { status: 502 });
      const result =
        chain === "BTC"
          ? await bitcoinRace(price, request)
          : await sampleEth(price, request);
      if (result instanceof Response) return result;
      return Response.json({
        ...result,
        priceAt: market.updatedAt,
        events: recent(result.events, 100, Date.now()),
      });
    },
    (raw) => raw as TransferSample,
    "large-" + chain,
    {
      failureSeconds: 60,
      leaseSeconds: 40,
      merge: (fresh, old) => ({
        ...fresh,
        events: recent([...fresh.events, ...old.events], 100, Date.now()),
      }),
    },
  );
  if (!feed.data) return feed;
  return {
    ...feed,
    data: { ...feed.data, events: recent(feed.data.events, 100, Date.now()) },
  };
}
