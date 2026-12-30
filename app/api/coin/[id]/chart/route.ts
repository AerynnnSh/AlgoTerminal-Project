// Data chart per timeframe. Client memanggil route ini saat user ganti range,
// jadi CoinGecko tetap hanya diakses dari server (cache + retry terpusat).

import { NextResponse } from "next/server";
import { getCoinHistory, getCoinOhlc } from "@/lib/api";
import { isCurrencyCode, type CurrencyCode } from "@/lib/currency";

export const revalidate = 0;

const ALLOWED_DAYS = new Set(["1", "7", "30", "90", "365", "max"]);

function parseDays(raw: string | null): number | "max" | null {
  if (!raw || !ALLOWED_DAYS.has(raw)) return null;
  return raw === "max" ? "max" : Number(raw);
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const url = new URL(request.url);
  const days = parseDays(url.searchParams.get("days"));
  const rawCurrency = url.searchParams.get("currency");
  const currency: CurrencyCode = isCurrencyCode(rawCurrency)
    ? rawCurrency
    : "usd";

  if (!days) {
    return NextResponse.json(
      { error: "BAD_REQUEST", message: "days harus 1,7,30,90,365, atau max" },
      { status: 400 },
    );
  }

  try {
    const [history, ohlc] = await Promise.all([
      getCoinHistory(id, days, currency),
      getCoinOhlc(id, days, currency),
    ]);

    if (!history && !ohlc) {
      return NextResponse.json(
        { error: "UPSTREAM_ERROR", message: "Data chart tidak tersedia" },
        { status: 502 },
      );
    }

    return NextResponse.json({
      days,
      currency,
      prices: history?.prices ?? [],
      totalVolumes: history?.total_volumes ?? [],
      ohlc: ohlc ?? [],
    });
  } catch (error) {
    return NextResponse.json(
      {
        error: "UPSTREAM_ERROR",
        message: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 502 },
    );
  }
}
