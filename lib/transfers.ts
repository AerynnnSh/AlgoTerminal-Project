import type { Movement } from "./whales.ts";
export type Chain = "BTC" | "ETH";
export type BtcSource =
  | "mempool.space"
  | "blockchain.info"
  | "blockstream.info";
export interface Transfer extends Movement {
  chain: Chain;
  source: BtcSource | "dRPC";
  fromExchange: string | null;
  toExchange: string | null;
}
export interface TransferSample {
  events: Transfer[];
  btcSource?: BtcSource;
  blocks?: number;
  transactions?: number;
  partial: boolean;
  priceAt: number;
}
export function whaleFilter(params: Pick<URLSearchParams, "get">) {
  const chain = params.get("chain");
  return chain === "BTC" || chain === "ETH" ? chain : "All";
}
export function direction(row: Pick<Transfer, "fromExchange" | "toExchange">) {
  return row.fromExchange
    ? row.toExchange
      ? "Exchange to exchange"
      : "Exchange to wallet"
    : row.toExchange
      ? "Wallet to exchange"
      : "Wallet to wallet";
}
export function transferSummary(rows: Transfer[]) {
  let left = 0,
    sent = 0,
    largest: Transfer | null = null;
  for (const row of rows) {
    if (row.fromExchange && !row.toExchange) left += row.usd;
    if (!row.fromExchange && row.toExchange) sent += row.usd;
    if (!largest || row.usd > largest.usd) largest = row;
  }
  return { left, sent, largest };
}
