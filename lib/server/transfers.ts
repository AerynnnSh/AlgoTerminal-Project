import type { FeedCache, Feed } from "../cache.ts";
import type { Chain, Transfer, TransferSample } from "../transfers.ts";
import { recent, ethHash } from "../whales.ts";
import {
  address,
  quantity,
  object,
  reader,
  failure,
  wallets,
} from "./ethereum.ts";
import { bitcoinRace } from "./bitcoin.ts";

export function ethereumTransfer(
  value: unknown,
  price: number,
  at: number,
): Transfer | null {
  const tx = object(value),
    from = address(tx.from),
    to = address(tx.to);
  const hash = tx.hash;
  const amount = quantity(tx.value) / 1e18,
    usd = amount * price;
  if (
    !from ||
    !to ||
    from === to ||
    typeof hash !== "string" ||
    !ethHash.test(hash) ||
    !Number.isFinite(usd) ||
    usd <= 1000000 ||
    !Number.isSafeInteger(at)
  )
    return null;
  return {
    id: "ETH:" + hash.toLowerCase(),
    chain: "ETH",
    hash,
    at,
    amount,
    usd,
    from,
    to,
    fromExchange: wallets.get(from) ?? null,
    toExchange: wallets.get(to) ?? null,
    source: "dRPC",
  };
}

async function sampleEth(price: number, request: typeof fetch) {
  const events: Transfer[] = [];
  const { head, block, rpc } = reader(request, 26000);
  const blocks = 16;
  let scanned = 0;
  try {
    const end = await head();
    for (let i = 0; i < blocks; i++) {
      const { at, hash, transactions } = await block(end - i, true);
      if (!Array.isArray(transactions)) throw Error();
      scanned += transactions.length;
      for (const tx of transactions) {
        if (object(tx).blockHash !== hash) throw Error();
        const event = ethereumTransfer(tx, price, at);
        if (!event) continue;
        const receipt = object(
          await rpc("eth_getTransactionReceipt", event.hash),
        );
        if (
          receipt.blockHash !== hash ||
          receipt.transactionHash !== event.hash ||
          (receipt.status !== "0x0" && receipt.status !== "0x1")
        )
          throw Error();
        if (receipt.status === "0x1") events.push(event);
      }
    }
    return { events, blocks, transactions: scanned, partial: false };
  } catch (error) {
    return failure(error);
  }
}

type Prices = Feed<{ id: string; price: number | null }[]>;
export async function transferFeed(
  cache: FeedCache,
  chain: Chain,
  quotes: () => Promise<Prices | undefined>,
  request: typeof fetch = fetch,
) {
  const feed = await cache.read<TransferSample>(
    chain === "ETH" ? "large:ETH:rpc1" : "large:BTC",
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
    chain === "ETH" ? "ethereum-rpc" : "large-BTC",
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
