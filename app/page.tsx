import { cookies } from "next/headers";
import LiveTable from "@/components/LiveTable";
import { getSnapshot } from "@/lib/snapshot";
import { isCurrencyCode, type CurrencyCode } from "@/lib/currency";
import type { CoinData } from "@/types/coin";

// Snapshot pertama dikirim dari server (SSR), lalu LiveTable melanjutkan
// lewat SSE /api/stream. Currency dibaca dari cookie supaya cocok dengan
// pilihan terakhir user.
export default async function Home() {
  const cookieStore = await cookies();
  const raw = cookieStore.get("algoterminal-currency")?.value;
  const currency: CurrencyCode = isCurrencyCode(raw) ? raw : "usd";

  const snapshot = await getSnapshot(currency);
  const initialData = (snapshot.coins ?? []) as CoinData[];

  return (
    <main className="min-h-screen pt-24 pb-12 px-4 md:px-8 font-sans max-w-7xl mx-auto flex flex-col">
      <div className="w-full relative z-10">
        <LiveTable initialData={initialData} initialGlobal={snapshot.global} />
      </div>
    </main>
  );
}
