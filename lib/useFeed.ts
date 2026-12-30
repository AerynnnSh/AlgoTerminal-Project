"use client";
import { useEffect, useRef, useState } from "react";
import type { Feed } from "./cache";

export interface Resource<T> extends Feed<T> {
  busy: boolean;
  retry: () => void;
}
const empty = {
  data: null,
  updatedAt: null,
  expiresAt: 0,
  error: null,
  busy: true,
};

export function useFeed<T>(url: string | null, refresh = 0): Resource<T> {
  const [state, setState] = useState<
    Feed<T> & { url: string | null; busy: boolean }
  >({ ...empty, url });
  const [attempt, setAttempt] = useState(0);
  const lastRequest = useRef({ refresh, attempt });
  useEffect(() => {
    const force =
      lastRequest.current.refresh !== refresh ||
      lastRequest.current.attempt !== attempt;
    lastRequest.current = { refresh, attempt };
    if (!url) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load(force: boolean) {
      if (!url) return;
      setState((old) =>
        old.url === url ? { ...old, busy: true } : { ...empty, url },
      );
      let result: Feed<T>;
      try {
        const r = await fetch(
          url + (force ? (url.includes("?") ? "&" : "?") + "refresh=1" : ""),
          {
            signal: controller.signal,
            cache: "no-store",
          },
        );
        const payload = await r.json();
        if (!payload || !("data" in payload)) throw new Error();
        result = payload;
      } catch {
        result = {
          data: null,
          error: "Offline",
          updatedAt: null,
          expiresAt: 0,
        };
      }
      if (controller.signal.aborted) return;
      setState((old) => ({
        ...result,
        url,
        busy: false,
        ...(old.url === url && !result.data && old.data
          ? { data: old.data, updatedAt: old.updatedAt }
          : {}),
      }));
      const delay = result.retryAt
        ? Math.max(1000, result.retryAt - Date.now() + 500)
        : result.error
          ? 60000
          : Math.max(5000, result.expiresAt - Date.now() + 500);
      timer = setTimeout(() => load(false), delay);
    }
    void load(force);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [url, refresh, attempt]);
  return {
    ...(state.url === url ? state : empty),
    retry: () => setAttempt((v) => v + 1),
  };
}
