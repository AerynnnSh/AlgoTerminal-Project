"use client";
import { useEffect, useRef, useState } from "react";
import type { Feed } from "./cache";
import { retain, requestUrl, type Snapshot } from "./freshness";

export interface Resource<T> extends Snapshot<T> {
  busy: boolean;
  retained: boolean;
  retry: () => void;
}
const empty = {
  data: null,
  dataUrl: null,
  updatedAt: null,
  expiresAt: 0,
  error: null,
  busy: true,
  retained: false,
};

export function useFeed<T>(
  url: string | null,
  refresh = 0,
  keepPrevious = false,
): Resource<T> {
  const [state, setState] = useState<
    Snapshot<T> & { url: string | null; busy: boolean; retained: boolean }
  >({ ...empty, url });
  const [attempt, setAttempt] = useState(0);
  const next = useRef({ key: "", at: 0 });
  const last = useRef({ refresh, attempt });
  useEffect(() => {
    const force =
      last.current.refresh !== refresh || last.current.attempt !== attempt;
    last.current = { refresh, attempt };
    if (!url) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load(key: string, force: boolean) {
      setState((old) =>
        old.url === key || keepPrevious
          ? { ...old, url: key, busy: true, error: null, retryAt: undefined }
          : { ...empty, url: key },
      );
      let result: Feed<T>;
      try {
        const r = await fetch(requestUrl(key, force), {
          signal: controller.signal,
          cache: "no-store",
        });
        const payload = await r.json().catch(() => null);
        if (r.status === 429) {
          result = {
            data: null,
            updatedAt: null,
            expiresAt: 0,
            ...payload,
            error: "Rate limited",
            retryAt:
              payload?.retryAt ??
              Date.now() + 1000 * (Number(r.headers.get("retry-after")) || 60),
          };
        } else {
          if (!payload || !("data" in payload)) throw new Error();
          result = payload;
        }
      } catch {
        result = {
          data: null,
          error: "Offline",
          updatedAt: null,
          expiresAt: 0,
        };
      }
      if (controller.signal.aborted) return;
      setState((old) => {
        const snapshot = retain(old, result, key, keepPrevious);
        return {
          ...snapshot,
          retained: snapshot.data !== null && snapshot.data !== result.data,
          url: key,
          busy: false,
        };
      });
      const delay = result.retryAt
        ? Math.max(1000, result.retryAt - Date.now() + 500)
        : result.error
          ? 60000
          : Math.max(1000, result.expiresAt - Date.now());
      next.current = { key, at: Date.now() + delay };
      timer = setTimeout(() => load(key, false), delay);
    }
    const delay = next.current.at - Date.now();
    if (force && next.current.key === url && delay > 0)
      timer = setTimeout(() => load(url, false), delay);
    else {
      next.current = { key: url, at: 0 };
      void load(url, force);
    }
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [url, refresh, attempt, keepPrevious]);
  const visible =
    state.url === url
      ? state
      : keepPrevious
        ? { ...state, error: null, busy: true }
        : empty;
  function retry() {
    // Local network failures have no provider deadline. Allow an explicit retry
    // without waiting for the automatic offline poll.
    if (visible.error && !visible.retryAt) next.current.at = 0;
    setAttempt((n) => n + 1);
  }
  return { ...visible, retry };
}
