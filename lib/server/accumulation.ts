import type { FeedCache } from "../cache.ts";
import {
  recent,
  ethHash,
  type Accumulation,
  type Withdrawal,
} from "../whales.ts";
import { contracts, type SymbolKey } from "./watchlist.ts";
import { failedScan, numeric, object, party, scanPages } from "./blockscout.ts";

export function withdrawal(
  row: Record<string, unknown>,
  symbol: SymbolKey,
): Withdrawal | "unpriced" | null {
  const token = object(row.token),
    total = object(row.total);
  const contract = token.address_hash ?? token.address;
  const hash = row.transaction_hash;
  const at =
    typeof row.timestamp === "string" ? Date.parse(row.timestamp) : NaN;
  if (
    typeof hash !== "string" ||
    !ethHash.test(hash) ||
    !Number.isFinite(at) ||
    typeof contract !== "string" ||
    contract.toLowerCase() !== contracts[symbol] ||
    token.type !== "ERC-20" ||
    /mint|burn/i.test(String(row.type))
  )
    return null;
  const from = party(row.from),
    to = party(row.to);
  if (
    !from?.exchange ||
    from.deposit ||
    !to ||
    to.isExchange ||
    to.deposit ||
    from.address === to.address
  )
    return null;
  const raw = numeric(total.value);
  const decimals = numeric(total.decimals ?? token.decimals);
  if (
    !Number.isInteger(decimals) ||
    decimals !== (symbol === "WBTC" ? 8 : 18) ||
    !(raw > 0) ||
    !Number.isFinite(raw)
  )
    return null;
  const amount = raw / 10 ** decimals;
  const usd = amount * numeric(token.exchange_rate);
  if (!(usd > 0) || !Number.isFinite(usd)) return "unpriced";
  if (usd < 50000) return null;
  const supply = numeric(token.total_supply);
  const index = numeric(row.log_index);
  const tx = hash.toLowerCase();
  const log = Number.isSafeInteger(index)
    ? index
    : [from.address, to.address, total.value].join(":");
  return {
    id: tx + ":" + symbol + ":" + log,
    hash: tx,
    symbol,
    at,
    amount,
    usd,
    exchange: from.exchange,
    from: from.address,
    to: to.address,
    supplyPercent:
      supply >= raw && Number.isFinite(supply) ? (raw / supply) * 100 : null,
  };
}

async function scanTokens(request: typeof fetch) {
  const symbols = Object.keys(contracts) as SymbolKey[];
  const result: Accumulation = {
    events: [],
    pages: 0,
    scanned: 0,
    incomplete: 0,
    unpriced: 0,
  };
  const signal = AbortSignal.timeout(42000);
  let failure = 502;
  for (let i = 0; i < symbols.length; i += 5) {
    const batch = await Promise.all(
      symbols.slice(i, i + 5).map(async (symbol) => {
        return scanPages(
          "tokens/" + contracts[symbol] + "/transfers",
          3,
          signal,
          (row) => {
            const event = withdrawal(row, symbol);
            if (event === "unpriced") result.unpriced++;
            else if (event) result.events.push(event);
          },
          request,
        );
      }),
    );
    for (const { status, pages } of batch) {
      result.pages += pages;
      if (pages) result.scanned++;
      if (status !== 200) failure = status;
      if (pages && status !== 200) result.incomplete++;
    }
    if (signal.aborted || batch.some((r) => [401, 403, 429].includes(r.status)))
      break;
  }
  if (!result.pages) return failedScan(failure);
  result.events = recent(result.events, 200, Date.now());
  return Response.json(result);
}

export async function accumulationFeed(
  cache: FeedCache,
  request: typeof fetch = fetch,
) {
  const feed = await cache.read<Accumulation>(
    "withdrawals:v1",
    600,
    () => scanTokens(request),
    (raw) => raw as Accumulation,
    "blockscout-tokens",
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
