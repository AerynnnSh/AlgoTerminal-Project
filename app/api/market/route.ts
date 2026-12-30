// Proxy market data: client tidak pernah memanggil CoinGecko langsung.

import { NextResponse } from "next/server";
import { getUpstreamStatus } from "@/lib/api";
import { getSnapshot } from "@/lib/snapshot";
import { isCurrencyCode, type CurrencyCode } from "@/lib/currency";

export const revalidate = 0;

export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get("currency");
  const currency: CurrencyCode = isCurrencyCode(raw) ? raw : "usd";

  const snapshot = await getSnapshot(currency);

  if (!snapshot.coins) {
    const { coolingDown, retryInMs } = getUpstreamStatus();
    return NextResponse.json(
      {
        error: coolingDown ? "RATE_LIMIT" : "UPSTREAM_ERROR",
        message: coolingDown
          ? `Rate limit CoinGecko aktif. Coba lagi dalam ${Math.ceil(
              retryInMs / 1000,
            )} detik.`
          : "Data pasar tidak tersedia.",
        retryInMs,
      },
      { status: coolingDown ? 429 : 502 },
    );
  }

  return NextResponse.json(snapshot);
}
