import { NextResponse } from "next/server";
import { searchCoins } from "@/lib/api";

export const revalidate = 0;

// Proxy pencarian koin lintas seluruh pasar (bukan cuma top 100).
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get("q") ?? "";
  const coins = await searchCoins(query);
  return NextResponse.json({ coins });
}
