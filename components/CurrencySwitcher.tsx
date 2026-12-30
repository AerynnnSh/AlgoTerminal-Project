"use client";

import { Coins } from "lucide-react";
import { CURRENCIES, type CurrencyCode } from "@/lib/currency";
import { useCurrency } from "@/store/useCurrency";

export default function CurrencySwitcher() {
  const { currency, setCurrency } = useCurrency();

  return (
    <div className="flex items-center gap-1 bg-background border border-border rounded-lg p-1">
      <Coins size={12} className="text-muted-foreground ml-1 hidden sm:block" />
      {(Object.keys(CURRENCIES) as CurrencyCode[]).map((code) => (
        <button
          key={code}
          onClick={() => setCurrency(code)}
          className={`px-2 py-1 rounded text-[10px] font-mono uppercase transition-all ${
            currency === code
              ? "bg-primary/15 text-primary border border-primary/40 font-bold"
              : "text-muted-foreground hover:text-foreground border border-transparent"
          }`}
          title={`Tampilkan harga dalam ${CURRENCIES[code].label}`}
        >
          {CURRENCIES[code].label}
        </button>
      ))}
    </div>
  );
}
