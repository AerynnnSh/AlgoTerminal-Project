export interface Movement {
  id: string;
  hash: string;
  at: number;
  from: string;
  to: string;
  amount: number;
  usd: number;
}
export interface Withdrawal extends Movement {
  symbol: string;
  exchange: string;
  supplyPercent: number | null;
}
export interface Accumulation {
  events: Withdrawal[];
  scanned: number;
  blocks: number;
  wallets: number;
  logs: number;
  priced: number;
  unpriced: number;
}
export const dayMs = 86_400_000;
export function recent<T extends Pick<Movement, "id" | "at">>(
  rows: T[],
  limit: number,
  now: number,
): T[] {
  const seen = new Set<string>();
  return rows
    .filter((row) => {
      if (row.at <= now - dayMs || row.at > now || seen.has(row.id))
        return false;
      seen.add(row.id);
      return true;
    })
    .sort((a, b) => b.at - a.at)
    .slice(0, limit);
}

// A whale is one recipient address, not an identified person. Rank recipients
// by the cumulative value of their sampled withdrawals for this token.
export function accumulationSummary(events: Withdrawal[]) {
  const coins = new Map<string, Withdrawal[]>();
  for (const event of events) {
    if (!coins.has(event.symbol)) coins.set(event.symbol, []);
    coins.get(event.symbol)!.push(event);
  }
  return Array.from(coins, ([symbol, rows]) => {
    const recipients = new Map<string, number>();
    let amount = 0,
      usd = 0;
    let supplyPercent: number | null = 0;
    for (const row of rows) {
      amount += row.amount;
      usd += row.usd;
      if (row.supplyPercent === null) supplyPercent = null;
      else if (supplyPercent !== null) supplyPercent += row.supplyPercent;
      recipients.set(row.to, (recipients.get(row.to) ?? 0) + row.usd);
    }
    const [address, value] = [...recipients].sort((a, b) => b[1] - a[1])[0];
    return {
      symbol,
      amount,
      usd,
      supplyPercent,
      withdrawals: rows.length,
      whales: recipients.size,
      biggest: { address, value },
    };
  }).sort((a, b) => b.usd - a.usd);
}

export const ethAddress = /^0x[0-9a-f]{40}$/i;
export const ethHash = /^0x[0-9a-f]{64}$/i;
export function addressLink(address: string) {
  return ethAddress.test(address)
    ? "https://eth.blockscout.com/address/" + address
    : undefined;
}
export function transactionLink(hash: string) {
  if (ethHash.test(hash)) return "https://eth.blockscout.com/tx/" + hash;
  if (/^[0-9a-f]{64}$/i.test(hash)) return "https://mempool.space/tx/" + hash;
  return undefined;
}
