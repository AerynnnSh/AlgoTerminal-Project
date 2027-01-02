import type { BtcSource, Transfer } from "../transfers.ts";
import { object } from "./blockscout.ts";

const txid = /^[a-f0-9]{64}$/i;
const address =
  /^(?:bc1[ac-hj-np-z02-9]{11,87}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$/i;

function largest(items: unknown[]) {
  let amount = -1;
  let target = "";
  for (const item of items) {
    const output = object(item);
    const value = output.value;
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
      return null;
    if (value > amount) {
      amount = value;
      const addr = output.scriptpubkey_address ?? output.addr;
      target = typeof addr === "string" && address.test(addr) ? addr : "";
    }
  }
  return target || null;
}
export function bitcoinTransfer(
  raw: unknown,
  price: number,
  source: BtcSource,
  blockTime?: number,
): Transfer | null {
  const row = object(raw);
  const hash = row.txid ?? row.hash;
  const inputs = row.vin ?? row.inputs,
    outputs = row.vout ?? row.out;
  const seconds = blockTime ?? object(row.status).block_time;
  if (
    typeof hash !== "string" ||
    !txid.test(hash) ||
    typeof seconds !== "number" ||
    !Number.isSafeInteger(seconds) ||
    !Array.isArray(inputs) ||
    !inputs.length ||
    !Array.isArray(outputs) ||
    !outputs.length ||
    inputs.some((i) => object(i).is_coinbase)
  )
    return null;
  const from = largest(
    inputs.map((i) => object(i).prevout ?? object(i).prev_out),
  );
  const to = largest(outputs);
  if (!from || !to) return null;
  const sats = outputs.reduce((sum, o) => sum + Number(object(o).value), 0);
  if (!Number.isSafeInteger(sats) || sats <= 0 || sats > 21000000e8)
    return null;
  const amount = sats / 1e8,
    usd = amount * price;
  if (!Number.isFinite(usd) || usd <= 1000000) return null;
  return {
    id: "BTC:" + hash,
    hash,
    chain: "BTC",
    at: seconds * 1000,
    amount,
    usd,
    from,
    to,
    source,
    fromExchange: null,
    toExchange: null,
  };
}

type FetchJSON = (path: string) => Promise<unknown>;
async function sample(source: BtcSource, price: number, get: FetchJSON) {
  const events: Transfer[] = [];
  let partial = false;
  function collect(item: unknown, seconds?: number) {
    const transfer = bitcoinTransfer(item, price, source, seconds);
    if (transfer) events.push(transfer);
  }
  if (source === "blockchain.info") {
    const tip = object(await get("/latestblock"));
    if (typeof tip.hash !== "string" || !txid.test(tip.hash)) throw Error();
    const block = object(await get("/rawblock/" + tip.hash));
    if (
      !Array.isArray(block.tx) ||
      !block.tx.length ||
      typeof block.time !== "number"
    )
      throw Error();
    for (const tx of block.tx) collect(tx, block.time);
  } else {
    const blocks = await get("/api/blocks");
    const tip = object(Array.isArray(blocks) ? blocks[0] : null);
    if (typeof tip.id !== "string" || !txid.test(tip.id)) throw Error();
    if (source === "mempool.space") {
      // Screen the confirmed block first. Fetch bounded detail for ownership.
      const summary = await get("/api/v1/block/" + tip.id + "/summary");
      if (
        !Array.isArray(summary) ||
        !summary.length ||
        !summary.some((tx) => typeof tx?.value === "number")
      )
        throw Error();
      const candidates = summary
        .filter(
          (tx) =>
            typeof tx?.txid === "string" &&
            txid.test(tx.txid) &&
            (tx.value / 1e8) * price > 1000000,
        )
        .sort((a, b) => b.value - a.value)
        .slice(0, 12);
      let fetched = 0;
      for (let i = 0; i < candidates.length; i += 4) {
        await Promise.all(
          candidates.slice(i, i + 4).map(async (tx) => {
            try {
              const item = object(await get("/api/tx/" + tx.txid));
              if (
                item.txid !== tx.txid ||
                object(item.status).block_hash !== tip.id
              )
                throw Error();
              collect(item);
              fetched++;
            } catch {
              partial = true;
            }
          }),
        );
      }
      if (candidates.length && !fetched) throw Error();
    } else {
      const batches = await Promise.allSettled(
        [0, 25, 50].map((offset) =>
          get("/api/block/" + tip.id + "/txs/" + offset),
        ),
      );
      let fetched = 0;
      for (const batch of batches) {
        if (
          batch.status === "fulfilled" &&
          Array.isArray(batch.value) &&
          batch.value.length
        ) {
          for (const tx of batch.value) collect(tx);
          fetched++;
        } else partial = true;
      }
      if (!fetched) throw Error();
    }
  }
  return { events, btcSource: source, partial };
}
export async function bitcoinRace(price: number, request: typeof fetch) {
  const done = new AbortController();
  const timeout = AbortSignal.timeout(14000);
  const sources: BtcSource[] = [
    "mempool.space",
    "blockchain.info",
    "blockstream.info",
  ];
  try {
    return await Promise.any(
      sources.map((source) =>
        sample(source, price, async (path) => {
          const response = await request("https://" + source + path, {
            cache: "no-store",
            redirect: "error",
            signal: AbortSignal.any([done.signal, timeout]),
          });
          if (!response.ok) throw Error();
          return response.json();
        }),
      ),
    );
  } catch {
    return new Response(null, { status: timeout.aborted ? 504 : 502 });
  } finally {
    done.abort();
  }
}
