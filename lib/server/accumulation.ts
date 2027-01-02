import type { FeedCache } from "../cache.ts";
import {
  recent,
  ethHash,
  type Accumulation,
  type Withdrawal,
} from "../whales.ts";
import { contracts, type SymbolKey } from "./watchlist.ts";
import {
  object,
  address,
  quantity,
  reader,
  failure,
  hex,
  wallets,
} from "./ethereum.ts";

const transferTopic =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const tokens = new Map(
  Object.entries(contracts).map(([symbol, contract]) => [
    contract as string,
    symbol as SymbolKey,
  ]),
);
const senders = [...wallets.keys()].map(
  (a) => "0x" + a.slice(2).padStart(64, "0"),
);
const word = /^0x[a-f0-9]{64}$/i;
function indexed(value: unknown) {
  return typeof value === "string" && /^0x0{24}[a-f0-9]{40}$/i.test(value)
    ? address("0x" + value.slice(-40))
    : null;
}

export function parseLog(value: unknown) {
  const r = object(value);
  const topics = r.topics;
  const symbol =
    typeof r.address === "string"
      ? tokens.get(r.address.toLowerCase())
      : undefined;
  const index = quantity(r.logIndex),
    block = quantity(r.blockNumber);
  if (
    !symbol ||
    r.removed === true ||
    !Array.isArray(topics) ||
    topics.length !== 3 ||
    topics[0] !== transferTopic ||
    typeof r.transactionHash !== "string" ||
    !ethHash.test(r.transactionHash) ||
    typeof r.blockHash !== "string" ||
    !ethHash.test(r.blockHash) ||
    !Number.isSafeInteger(index) ||
    !Number.isSafeInteger(block) ||
    typeof r.data !== "string" ||
    !word.test(r.data)
  )
    return null;
  const from = indexed(topics[1]),
    to = indexed(topics[2]);
  const exchange = from && wallets.get(from);
  if (!exchange || !from || !to || to === from || wallets.has(to)) return null;
  const raw = quantity(r.data);
  if (!(raw > 0)) return null;
  const hash = r.transactionHash.toLowerCase();
  return {
    symbol,
    exchange,
    from,
    to,
    hash,
    id: hash + ":" + symbol + ":" + index,
    raw,
    block,
    blockHash: r.blockHash,
  };
}

function decimals(symbol: SymbolKey) {
  return symbol === "WBTC" ? 8 : 18;
}
export function priceOf(value: unknown, symbol: SymbolKey, now: number) {
  const quote = object(value);
  const age =
    typeof quote.timestamp === "number" ? now - quote.timestamp * 1000 : NaN;
  return quote.decimals === decimals(symbol) &&
    typeof quote.price === "number" &&
    Number.isFinite(quote.price) &&
    quote.price > 0 &&
    age >= -30000 &&
    age <= 3600000
    ? quote.price
    : null;
}

type Log = NonNullable<ReturnType<typeof parseLog>>;
export function withdrawal(
  log: Log,
  price: number,
  at: number,
  supply: number,
): Withdrawal | null {
  const { id, hash, symbol, from, to, exchange, raw } = log;
  const amount = raw / 10 ** decimals(symbol),
    usd = amount * price;
  if (!Number.isFinite(usd) || usd < 50000) return null;
  return {
    id,
    hash,
    symbol,
    from,
    to,
    exchange,
    amount,
    usd,
    at,
    supplyPercent:
      Number.isFinite(supply) && supply >= raw ? (raw / supply) * 100 : null,
  };
}

const ranges = 6;
async function scanTokens(request: typeof fetch) {
  const { rpc, head, json, block } = reader(request, 40000);
  const end = await head();
  const addresses = [...tokens.keys()];
  const logs = new Map<string, Log>();
  for (let i = 0; i < ranges; i++) {
    const last = end - i * 100;
    const rows = await rpc("eth_getLogs", {
      address: addresses,
      topics: [transferTopic, senders],
      fromBlock: hex(last - 99),
      toBlock: hex(last),
    });
    if (!Array.isArray(rows)) throw Error();
    for (const row of rows) {
      const log = parseLog(row);
      if (log && log.block >= last - 99 && log.block <= last)
        logs.set(log.id, log);
    }
  }
  const result: Accumulation = {
    events: [],
    scanned: addresses.length,
    blocks: ranges * 100,
    wallets: senders.length,
    logs: logs.size,
    priced: 0,
    unpriced: 0,
  };
  if (!logs.size) return result;
  const key = (contract: string) => "ethereum:" + contract;
  const prices = object(
    object(
      await json(
        "https://coins.llama.fi/prices/current/" + addresses.map(key).join(","),
      ),
    ).coins,
  );
  const quotes = new Map<SymbolKey, number>();
  for (const [contract, symbol] of tokens) {
    const price = priceOf(prices[key(contract)], symbol, Date.now());
    if (price !== null) quotes.set(symbol, price);
  }
  result.priced = quotes.size;
  if (!quotes.size) throw Error();
  const times = new Map<string, number>(),
    supplies = new Map<SymbolKey, number>();
  for (const log of logs.values()) {
    const price = quotes.get(log.symbol);
    if (!price) {
      result.unpriced++;
      continue;
    }
    if ((log.raw / 10 ** decimals(log.symbol)) * price < 50000) continue;
    if (!times.has(log.blockHash)) {
      const header = await block(log.block, false);
      if (header.hash !== log.blockHash) throw Error();
      times.set(log.blockHash, header.at);
    }
    if (!supplies.has(log.symbol)) {
      const value = await rpc(
        "eth_call",
        { to: contracts[log.symbol], data: "0x18160ddd" },
        "latest",
      );
      supplies.set(log.symbol, quantity(value));
    }
    const event = withdrawal(
      log,
      price,
      times.get(log.blockHash)!,
      supplies.get(log.symbol)!,
    );
    if (event) result.events.push(event);
  }
  result.events = recent(result.events, 200, Date.now());
  return result;
}

export async function accumulationFeed(
  cache: FeedCache,
  request: typeof fetch = fetch,
) {
  const feed = await cache.read<Accumulation>(
    "withdrawals:rpc1",
    600,
    async () => {
      try {
        return Response.json(await scanTokens(request));
      } catch (e) {
        return failure(e);
      }
    },
    (raw) => raw as Accumulation,
    "ethereum-rpc",
    {
      leaseSeconds: 48,
      failureSeconds: 60,
      merge: (fresh, old) => ({
        ...fresh,
        events: recent([...fresh.events, ...old.events], 200, Date.now()),
      }),
    },
  );
  if (!feed.data) return feed;
  return {
    ...feed,
    data: { ...feed.data, events: recent(feed.data.events, 200, Date.now()) },
  };
}
