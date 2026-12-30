"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { Loader2 } from "lucide-react";
import { CURRENCIES, type CurrencyCode } from "@/lib/currency";
import { useCurrency } from "@/store/useCurrency";

// Currency switcher versi halaman detail: mengubah query ?cur= supaya
// server merender ulang data koin dalam mata uang pilihan.
// Parameter lain (tf, view) dipertahankan.
export default function DetailCurrencySwitcher({
  current,
}: {
  current: CurrencyCode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const setCurrency = useCurrency((s) => s.setCurrency);
  const [pending, startTransition] = useTransition();

  const change = (code: CurrencyCode) => {
    setCurrency(code);

    const params = new URLSearchParams(searchParams.toString());
    params.set("cur", code);

    startTransition(() => {
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    });
  };

  return (
    <div className="flex items-center gap-1 bg-card border border-border rounded-lg p-1">
      {pending && (
        <Loader2 size={12} className="animate-spin text-primary ml-1" />
      )}
      {(Object.keys(CURRENCIES) as CurrencyCode[]).map((code) => (
        <button
          key={code}
          onClick={() => change(code)}
          disabled={pending && code !== current}
          className={`px-2 py-1 rounded text-[10px] font-mono uppercase transition-all disabled:opacity-40 ${
            current === code
              ? "bg-primary/15 text-primary border border-primary/40 font-bold"
              : "text-muted-foreground hover:text-foreground border border-transparent"
          }`}
        >
          {CURRENCIES[code].label}
        </button>
      ))}
    </div>
  );
}
