"use client";

import { useEffect, useRef, useState } from "react";
import {
  additions,
  batchSize,
  guestIds,
  guestKey,
  type Mutation,
} from "./favorites";

async function mutate(body: Mutation) {
  const response = await fetch("/api/favorites", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error("Favorite change rejected");
  const { ids } = await response.json();
  if (!Array.isArray(ids)) throw new Error("Favorites unavailable");
  return ids as string[];
}

const storageWarning =
  "Local storage unavailable. Favorites only last this visit.";

export function useFavorites() {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [accountKey, setAccountKey] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState(false);
  const [ids, setIds] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(true);
  const [redirecting, setRedirecting] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const saving = useRef(false);

  useEffect(() => {
    let active = true;
    let loading = false;
    async function sync() {
      if (!active || loading || saving.current) return;
      loading = true;
      setPending(true);
      try {
        const response = await fetch("/api/favorites", {
          cache: "no-store",
          signal: AbortSignal.timeout(15000),
        });
        const result = await response.json();
        if (!active) return;
        if (typeof result.configured === "boolean")
          setConfigured(result.configured);
        if (typeof result.signedIn === "boolean") setUser(result.signedIn);
        if (!response.ok || typeof result.signedIn !== "boolean")
          throw new Error();
        if (result.signedIn && !result.accountKey) throw Error();
        setAccountKey(result.signedIn ? result.accountKey : null);
        let raw: string | null = null;
        let guest: string[] = [];
        let warning = "";
        try {
          raw = localStorage.getItem(guestKey);
          guest = guestIds(raw);
        } catch {
          warning = storageWarning;
        }
        if (!result.signedIn) {
          setIds(guest);
        } else {
          let saved: string[] = result.ids;
          if (!Array.isArray(saved)) throw new Error();
          const missing = additions(guest, saved);
          // Retain guest storage until every batch is acknowledged. Retrying
          // after a partial failure is safe because the database deduplicates.
          for (let i = 0; i < missing.length; i += batchSize) {
            saved = await mutate({
              action: "merge",
              ids: missing.slice(i, i + batchSize),
            });
            if (!active) return;
          }
          setIds(saved);
          if (guest.length) {
            try {
              if (localStorage.getItem(guestKey) === raw)
                localStorage.removeItem(guestKey);
            } catch {
              warning =
                "Saved to your account. Could not clear the browser copy.";
            }
          }
        }
        setReady(true);
        setMessage(warning);
        setFailed(false);
      } catch {
        if (active) {
          setReady(false);
          setIds([]);
          setFailed(true);
          setMessage(
            "Could not verify your account or sync favorites. Try again.",
          );
        }
      } finally {
        loading = false;
        if (active) setPending(false);
      }
    }
    const visible = () => {
      if (document.visibilityState === "visible") void sync();
    };
    const storage = (event: StorageEvent) => {
      if (event.key === guestKey) void sync();
    };
    void sync();
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("storage", storage);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("storage", storage);
    };
  }, [retry]);

  async function toggle(id: string) {
    if (pending || failed || saving.current) return;
    const remove = ids.includes(id);
    setMessage("");
    if (!user) {
      const next = remove ? ids.filter((item) => item !== id) : [...ids, id];
      setIds(next);
      try {
        localStorage.setItem(
          guestKey,
          JSON.stringify({ state: { savedIds: next }, version: 0 }),
        );
      } catch {
        setMessage(storageWarning);
      }
      return;
    }
    saving.current = true;
    setPending(true);
    try {
      setIds(await mutate({ action: remove ? "remove" : "add", coinId: id }));
    } catch {
      setMessage(
        "Favorite not saved. Try again or reload to check your session.",
      );
    } finally {
      saving.current = false;
      setPending(false);
    }
  }

  useEffect(() => {
    if (!redirecting) return;
    function restore() {
      setRedirecting(false);
    }
    // A cancelled redirect or a restored page must not leave the button locked.
    const timeout = setTimeout(() => {
      restore();
      setMessage(
        "Account request timed out. Check your connection and try again.",
      );
    }, 15000);
    window.addEventListener("pageshow", restore);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener("pageshow", restore);
    };
  }, [redirecting]);

  async function account() {
    if (!configured || pending || redirecting) return;
    setRedirecting(true);
    try {
      const { signIn, signOut } = await import("next-auth/react");
      if (user) await signOut({ redirectTo: "/" });
      else await signIn("github", { redirectTo: "/" });
    } catch {
      setMessage("Account request failed. Please try again.");
      setRedirecting(false);
    }
  }

  return {
    configured,
    accountKey,
    ready,
    user,
    ids,
    pending: pending || redirecting,
    redirecting,
    failed,
    message,
    toggle,
    account,
    retry: () => setRetry((n) => n + 1),
  };
}
