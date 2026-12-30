// Daftar base asset USDT untuk client. Browser butuh ini sebelum membuka
// WebSocket supaya tidak mengirim nama stream yang tidak ada.

import { NextResponse } from "next/server";
import { getTradableAssets } from "@/lib/binance-server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const assets = await getTradableAssets();
    return NextResponse.json({ assets: [...assets].sort() });
  } catch (error) {
    return NextResponse.json(
      {
        assets: [],
        message: error instanceof Error ? error.message : "unknown error",
      },
      { status: 502 },
    );
  }
}
