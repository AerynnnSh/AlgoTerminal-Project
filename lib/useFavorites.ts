"use client";
import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { createClient } from "./supabase";
import { validId } from "./normalize";

const guestKey = "algoterminal-watchlist";
function guestList(): string[] {
  const ids = JSON.parse(localStorage.getItem(guestKey) ?? "null")?.state
    ?.savedIds;
  return Array.isArray(ids)
    ? ids.filter((id) => typeof id === "string" && validId(id))
    : [];
}

export function useFavorites() {
  const [user, setUser] = useState<User | null>(null);
  const [ids, setIds] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(true);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const client = createClient();
    let active = true;
    let generation = 0;
    let previous: string | null | undefined;
    async function sync(next: User | null) {
      const owner = next?.id ?? null;
      if (!active || previous === owner) return;
      previous = owner;
      const run = ++generation;
      setUser(next);
      setIds([]);
      setFailed(false);
      setPending(true);
      setMessage(
        new URLSearchParams(location.search).has("signin")
          ? "GitHub sign-in failed. Please try again."
          : "",
      );
      let guest: string[] = [];
      try {
        guest = guestList();
      } catch {
        setMessage(
          "Local storage unavailable. Favorites may only last this visit.",
        );
      }
      try {
        if (!owner || !client) {
          setIds(guest);
          return;
        }
        const { data, error } = await client
          .from("watchlist")
          .select("coin_id")
          .eq("user_id", owner);
        if (error) throw error;
        if (!active || run !== generation) return;
        const merged = new Set<string>(
          data.map((row) => row.coin_id).filter(validId),
        );
        const additions = guest.filter((id) => !merged.has(id));
        if (additions.length) {
          const { error } = await client.from("watchlist").upsert(
            additions.map((coin_id) => ({ user_id: owner, coin_id })),
            { onConflict: "user_id,coin_id", ignoreDuplicates: true },
          );
          if (error) throw error;
        }
        if (!active || run !== generation) return;
        setIds([...new Set([...merged, ...guest])]);
        if (guest.length) localStorage.removeItem(guestKey);
      } catch {
        if (active && run === generation) {
          setFailed(true);
          setMessage(
            "Could not sync favorites. Retry or sign out to use guest favorites.",
          );
        }
      } finally {
        if (active && run === generation) setPending(false);
      }
    }
    if (!client) {
      void sync(null);
      return;
    }
    const { data } = client.auth.onAuthStateChange((_, session) => {
      // Keep database calls outside the auth listener.
      setTimeout(() => void sync(session?.user ?? null), 0);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [retry]);

  async function toggle(id: string) {
    if (pending || failed) return;
    const remove = ids.includes(id);
    const next = remove ? ids.filter((x) => x !== id) : [...ids, id];
    setMessage("");
    if (!user) {
      setIds(next);
      try {
        localStorage.setItem(
          guestKey,
          JSON.stringify({ state: { savedIds: next }, version: 0 }),
        );
      } catch {
        setMessage(
          "Local storage unavailable. Favorites only last this visit.",
        );
      }
      return;
    }
    setPending(true);
    try {
      const table = createClient()!.from("watchlist");
      const row = { user_id: user.id, coin_id: id };
      const { error } = remove
        ? await table.delete().match(row)
        : await table.upsert(row, {
            onConflict: "user_id,coin_id",
            ignoreDuplicates: true,
          });
      if (error) throw error;
      setIds(next);
    } catch {
      setMessage("Favorite not saved. Try the star again.");
    } finally {
      setPending(false);
    }
  }

  async function account() {
    const client = createClient();
    if (!client) return;
    try {
      const { error } = user
        ? await client.auth.signOut()
        : await client.auth.signInWithOAuth({
            provider: "github",
            options: { redirectTo: location.origin + "/auth/callback" },
          });
      if (error) throw error;
    } catch {
      setMessage("Could not reach GitHub sign-in. Please try again.");
    }
  }
  return {
    ids,
    user,
    pending,
    failed,
    toggle,
    account,
    message,
    retry: () => setRetry((n) => n + 1),
  };
}
