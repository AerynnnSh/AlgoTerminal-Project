import { ethAddress } from "../whales.ts";

// Public exchange labels checked at https://etherscan.io/address/<address>.
// Do not infer ownership from ENS, contract names or a substring match.
const wallets = new Map([
  ["0x28c6c06298d514db089934071355e5743bf21d60", "Binance"], // 14
  ["0x21a31ee1afc51d94c2efccaa2092ad1028285549", "Binance"], // 15
  ["0x56eddb7aa87536c09ccc2793473599fd21a8b17f", "Binance"], // 17
  ["0x503828976d22510aad0201ac7ec88293211d23da", "Coinbase"], // 12
  ["0x267be1c1d684f78cb4f6a176c4911b741e4ffdc0", "Kraken"], // 4
  ["0x98ec059dc3adfbdd63429454aeb0c990fba4a128", "OKX"], // 6
]);
const venues = [
  "Binance",
  "Coinbase",
  "Kraken",
  "OKX",
  "Bybit",
  "Bitget",
  "KuCoin",
  "Gate.io",
  "Bithumb",
  "Upbit",
  "Gemini",
  "Bitfinex",
  "MEXC",
  "Crypto.com",
  "HTX",
  "Huobi",
];
export function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
export function numeric(value: unknown) {
  return typeof value === "number" ||
    (typeof value === "string" && /^\d+(?:\.\d+)?(?:e[-+]?\d+)?$/i.test(value))
    ? Number(value)
    : NaN;
}
export function party(value: unknown) {
  const raw = object(value);
  if (
    typeof raw.hash !== "string" ||
    !ethAddress.test(raw.hash) ||
    /^0x(?:0{40}|0{36}dead)$/i.test(raw.hash)
  )
    return null;
  const address = raw.hash.toLowerCase();
  const meta = object(raw.metadata);
  const tags = [
    meta,
    ...(Array.isArray(meta.tags) ? meta.tags : []),
    ...(Array.isArray(raw.public_tags) ? raw.public_tags : []),
  ];
  let exchange = wallets.get(address) ?? null;
  let deposit = false;
  let isExchange = exchange !== null;
  for (const tag of tags) {
    const info = object(tag);
    for (const label of [info.name, info.display_name, info.label]) {
      if (typeof label !== "string" || label.length > 100) continue;
      if (/\bdeposit(s)?\b/i.test(label)) deposit = true;
      if (/^(?:centralized exchange|cex|exchange)$/i.test(label))
        isExchange = true;
      const name = label
        .replace(
          /[:\s#-]+(?:hot wallet|cold wallet|exchange|wallet|deposit|deposits|\d+)(?:[\s#-]*\d+)?$/i,
          "",
        )
        .trim();
      const venue = venues.find((v) => v.toLowerCase() === name.toLowerCase());
      if (venue) {
        exchange ??= venue;
        isExchange = true;
      }
    }
  }
  return { address, exchange, deposit, isExchange };
}

class ScoutFailure extends Error {
  constructor(status: number) {
    super("Blockscout request failed");
    this.status = status;
  }
  status: number;
}
const base = "https://eth.blockscout.com/api/v2/";
export async function scanPages(
  path: string,
  limit: number,
  signal: AbortSignal,
  visit: (row: Record<string, unknown>) => void,
  request: typeof fetch,
) {
  let pages = 0;
  let params = new URLSearchParams();
  try {
    while (pages < limit) {
      const url = new URL(base + path);
      for (const [key, value] of params) url.searchParams.set(key, value);
      const response = await request(url, {
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.any([signal, AbortSignal.timeout(6500)]),
      });
      if (!response.ok) throw new ScoutFailure(response.status);
      const body = object(await response.json());
      if (!Array.isArray(body.items)) throw new ScoutFailure(502);
      for (const raw of body.items) visit(object(raw));
      pages++;
      if (!body.next_page_params || !body.items.length || pages === limit)
        break;
      const next = new URLSearchParams();
      for (const [key, value] of Object.entries(
        object(body.next_page_params),
      )) {
        if (
          /^[a-z_]{1,40}$/.test(key) &&
          (typeof value === "number" || typeof value === "string") &&
          String(value).length < 150
        )
          next.set(key, String(value));
      }
      if (!next.size || next.toString() === params.toString())
        throw new ScoutFailure(502);
      params = next;
    }
    return { pages, status: 200 };
  } catch (e) {
    return {
      pages,
      status:
        e instanceof ScoutFailure
          ? e.status
          : e instanceof Error && e.name === "TimeoutError"
            ? 504
            : 502,
    };
  }
}
export function failedScan(code: number) {
  return new Response(null, {
    status:
      code === 403 || code === 401
        ? 451
        : code === 429
          ? 429
          : code === 504
            ? 504
            : 502,
  });
}
