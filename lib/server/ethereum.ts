import { setTimeout as wait } from "node:timers/promises";
import { ethAddress, ethHash } from "../whales.ts";

// Ethereum mainnet. Public labels at https://etherscan.io/address/<address>.
// Only explicitly reviewed exchange wallets, never ENS or deposit heuristics.
export const wallets: ReadonlyMap<string, string> = new Map([
  ["0x28c6c06298d514db089934071355e5743bf21d60", "Binance"], // 14
  ["0x21a31ee1afc51d94c2efccaa2092ad1028285549", "Binance"], // 15
  ["0xdfd5293d8e347dfe59e90efd55b2956a1343963d", "Binance"], // 16
  ["0x56eddb7aa87536c09ccc2793473599fd21a8b17f", "Binance"], // 17
  ["0x9696f59e4d72e237be84ffd425dcad154bf96976", "Binance"], // 18
  ["0x4976a4a02f38326660d17bf34b431dc6e2eb2327", "Binance"], // 20
  ["0xa9d1e08c7793af67e9d92fe308d5697fb81d3e43", "Coinbase"], // 10
  ["0x503828976d22510aad0201ac7ec88293211d23da", "Coinbase"], // 12
  ["0x267be1c1d684f78cb4f6a176c4911b741e4ffdc0", "Kraken"], // 4
  ["0xda9dfa130df4de4673b89022ee50ff26f6ea73cf", "Kraken"], // 13
  ["0xa7efae728d2936e78bda97dc267687568dd593f3", "OKX"], // 3
  ["0x98ec059dc3adfbdd63429454aeb0c990fba4a128", "OKX"], // 6
]);

export function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function address(raw: unknown) {
  if (
    typeof raw !== "string" ||
    !ethAddress.test(raw) ||
    /^0x(?:0{40}|0{36}dead)$/i.test(raw)
  )
    return null;
  return raw.toLowerCase();
}

export function quantity(raw: unknown) {
  if (typeof raw !== "string" || !/^0x[a-f0-9]{1,64}$/i.test(raw)) return NaN;
  return Number(BigInt(raw));
}
export const hex = (n: number) => "0x" + n.toString(16);

class Failure extends Error {
  constructor(status: number, after?: string | null) {
    super("Public data request failed");
    this.status = status;
    this.after = after;
  }
  status: number;
  after?: string | null;
}

export function failure(error: unknown) {
  const f = error instanceof Failure ? error : null;
  const status =
    f?.status ??
    (error instanceof Error && error.name === "TimeoutError" ? 504 : 502);
  return new Response(null, {
    status,
    headers: status === 429 && f?.after ? { "retry-after": f.after } : {},
  });
}

export function reader(request: typeof fetch, budget: number) {
  const deadline = AbortSignal.timeout(budget);
  let retries = 1;
  let next = 0;
  async function json(url: string, init: RequestInit = {}): Promise<unknown> {
    // Pace both scans independently. A transient failure gets one retry per
    // scan, never retry a quota, permission or JSON-RPC error in a loop.
    const delay = next - performance.now();
    if (delay > 0) await wait(delay);
    deadline.throwIfAborted();
    next = performance.now() + 250;
    try {
      const response = await request(url, {
        ...init,
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.any([deadline, AbortSignal.timeout(5000)]),
      });
      if (response.status === 429)
        throw new Failure(429, response.headers.get("retry-after"));
      if ([401, 403, 451].includes(response.status)) throw new Failure(451);
      if (response.status >= 500)
        throw new Failure(response.status === 504 ? 504 : 502);
      if (!response.ok) {
        retries = 0;
        throw new Failure(502);
      }
      return await response.json();
    } catch (e) {
      if (deadline.aborted) deadline.throwIfAborted();
      if (
        (e instanceof Failure && (e.status === 429 || e.status === 451)) ||
        retries === 0
      )
        throw e;
      retries--;
      await wait(500);
      return json(url, init);
    }
  }
  async function rpc(method: string, ...params: unknown[]) {
    const body = object(
      await json("https://eth.drpc.org", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      }),
    );
    const err = object(body.error);
    if (body.error) {
      if (
        err.code === 429 ||
        err.code === -32005 ||
        /rate limit|too many requests/i.test(String(err.message))
      )
        throw new Failure(429);
      if (/forbidden|unauthorized|restricted/i.test(String(err.message)))
        throw new Failure(451);
      throw new Failure(502);
    }
    if (body.id !== 1 || body.jsonrpc !== "2.0" || body.result == null)
      throw new Failure(502);
    return body.result;
  }
  async function head() {
    const tip = object(await rpc("eth_getBlockByNumber", "latest", false));
    const n = quantity(tip.number),
      age = Date.now() - quantity(tip.timestamp) * 1000;
    if (!Number.isSafeInteger(n) || n < 602 || !(age >= -30000 && age < 600000))
      throw new Failure(502);
    return n - 2;
  }
  async function block(number: number, full: boolean) {
    const row = object(await rpc("eth_getBlockByNumber", hex(number), full));
    const at = quantity(row.timestamp) * 1000;
    if (
      quantity(row.number) !== number ||
      typeof row.hash !== "string" ||
      !ethHash.test(row.hash) ||
      !Number.isSafeInteger(at) ||
      at > Date.now() ||
      at <= Date.now() - 86400000
    )
      throw new Failure(502);
    return { at, hash: row.hash, transactions: row.transactions };
  }
  return { json, rpc, head, block };
}
