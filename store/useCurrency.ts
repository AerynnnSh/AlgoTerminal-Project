import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { CurrencyCode } from "@/lib/currency";

interface CurrencyState {
  currency: CurrencyCode;
  setCurrency: (code: CurrencyCode) => void;
}

const COOKIE_NAME = "algoterminal-currency";

// Cookie dipakai agar server bisa merender harga dalam mata uang yang sama
// dengan pilihan user (localStorage tidak terbaca server).
function writeCookie(code: CurrencyCode) {
  if (typeof document === "undefined") return;
  document.cookie = `${COOKIE_NAME}=${code}; path=/; max-age=31536000; samesite=lax`;
}

export const useCurrency = create<CurrencyState>()(
  persist(
    (set) => ({
      currency: "usd",
      setCurrency: (code) => {
        writeCookie(code);
        set({ currency: code });
      },
    }),
    {
      name: "algoterminal-currency",
      // Sinkronkan cookie saat store selesai rehydrate.
      onRehydrateStorage: () => (state) => {
        if (state?.currency) writeCookie(state.currency);
      },
    },
  ),
);
