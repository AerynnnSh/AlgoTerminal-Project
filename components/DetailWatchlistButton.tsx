"use client";

import { useEffect, useState } from "react";
import { Star } from "lucide-react";
import { useWatchlist } from "@/store/useWatchlist";
import { createClient } from "@/lib/supabase";

// Tombol watchlist untuk halaman detail koin.
// Samanya dengan tabel: optimis ke localStorage, sync ke Supabase kalau login.
export default function DetailWatchlistButton({
  coinId,
  label,
}: {
  coinId: string;
  label: string;
}) {
  const { toggleCoin, savedIds } = useWatchlist();
  const isSaved = savedIds.includes(coinId);

  // Guard hydration: Zustand persist baru siap setelah mount.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const handleClick = async () => {
    const isAdding = !savedIds.includes(coinId);
    toggleCoin(coinId);

    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;

    if (isAdding) {
      const { error } = await supabase
        .from("watchlist")
        .insert({ user_id: user.id, coin_id: coinId });
      if (error) console.error("Gagal simpan ke DB:", error);
    } else {
      const { error } = await supabase
        .from("watchlist")
        .delete()
        .match({ user_id: user.id, coin_id: coinId });
      if (error) console.error("Gagal hapus dari DB:", error);
    }
  };

  return (
    <button
      onClick={handleClick}
      className={`flex items-center gap-2 px-3 py-1 rounded text-sm font-mono border transition-all ${
        isSaved && mounted
          ? "bg-yellow-400/10 border-yellow-400/50 text-yellow-400"
          : "bg-background border-border text-muted-foreground hover:border-yellow-400/50 hover:text-yellow-400"
      }`}
      title={isSaved ? `Hapus ${label} dari watchlist` : `Simpan ${label} ke watchlist`}
    >
      <Star
        size={14}
        className={isSaved && mounted ? "fill-yellow-400" : ""}
      />
      <span className="hidden sm:inline">
        {!mounted ? "Watchlist" : isSaved ? "In Watchlist" : "Add to Watchlist"}
      </span>
    </button>
  );
}
