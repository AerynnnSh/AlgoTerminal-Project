"use client";
import { useEffect, useRef, useState } from "react";
import {
  applyAction,
  emptyBook,
  validBook,
  evaluate,
  type Action,
  type Book,
} from "./tracker";
import type { Asset } from "./markets";
import type { Resource } from "./useFeed";

const storageKey = "astra-tracker-v1";
function readGuest(raw: string | null): Book {
  if (raw === null) return emptyBook;
  const data = JSON.parse(raw);
  if (!validBook(data)) throw Error("Saved data could not be read.");
  return data;
}
async function account(key: string, cmd?: Action): Promise<Book> {
  const res = await fetch("/api/tracker", {
    method: cmd ? "POST" : "GET",
    cache: "no-store",
    headers: { "Content-Type": "application/json", "X-Account-Key": key },
    body: cmd ? JSON.stringify(cmd) : undefined,
  });
  if (res.status === 401 || res.status === 412)
    throw Error("Session changed. Reload this page before editing.");
  if (res.status === 409)
    throw Error("Record already exists or changed. Reload your list.");
  if (res.status === 422)
    throw Error("Asset no longer in the top 100. Refresh the market.");
  if (!res.ok)
    throw Error("Account sync failed. Check your sign-in and retry.");
  const data = await res.json();
  if (!validBook(data))
    throw Error("Unable to read your account. Reload to retry.");
  return data;
}

type State = { key: string | null; book: Book };
export function useTracker(
  key: string | null | undefined,
  market: Resource<Asset[]>,
) {
  const [state, setState] = useState<State>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, reload] = useState(0);
  const lock = useRef(false);
  const generation = useRef(0);
  const attempted = useRef("");
  const book = state && state.key === key ? state.book : null;
  useEffect(() => {
    if (key === undefined) return;
    const epoch = ++generation.current;
    lock.current = true;
    attempted.current = "";
    async function sync() {
      setBusy(true);
      setMessage("");
      try {
        let raw: string | null = null;
        try {
          raw = localStorage.getItem(storageKey);
        } catch {
          if (!key) throw Error();
        }
        const guest = readGuest(raw);
        let result = guest;
        if (key) {
          const merge = guest.holdings.length + guest.alerts.length > 0;
          result = await account(
            key,
            merge ? { action: "merge", guest } : undefined,
          );
          if (epoch !== generation.current) return;
          if (merge && localStorage.getItem(storageKey) === raw)
            localStorage.removeItem(storageKey);
        }
        setState({ key: key ?? null, book: result });
      } catch {
        if (epoch === generation.current)
          setMessage(
            key
              ? "Could not sync your portfolio and alerts. Check sign-in and retry."
              : "Cannot load your saved data. Check browser storage and retry.",
          );
      } finally {
        if (epoch === generation.current) {
          setBusy(false);
          lock.current = false;
        }
      }
    }
    function refresh() {
      if (!lock.current) reload((n) => n + 1);
    }
    function storage(e: StorageEvent) {
      if (e.key === storageKey) refresh();
    }
    void sync();
    window.addEventListener("storage", storage);
    return () => {
      generation.current = epoch + 1;
      window.removeEventListener("storage", storage);
    };
  }, [key, revision]);

  async function save(cmd: Action) {
    if (lock.current || !book || key === undefined) return false;
    const epoch = generation.current;
    lock.current = true;
    setBusy(true);
    setMessage("");
    try {
      const next = applyAction(
        book,
        cmd,
        market.data ?? [],
        market.updatedAt ?? 0,
      );
      let result = next;
      if (key) result = await account(key, cmd);
      else {
        if (next.alerts.length + next.holdings.length > 1000)
          throw Error("Device limit reached. Remove an entry to continue.");
        localStorage.setItem(storageKey, JSON.stringify(next));
      }
      if (epoch !== generation.current) return false;
      setState({ key, book: result });
      return true;
    } catch (e) {
      if (epoch === generation.current)
        setMessage(
          e instanceof Error && e.name === "Error"
            ? e.message
            : "Could not save. Check storage or connection and retry.",
        );
      return false;
    } finally {
      if (epoch === generation.current) {
        setBusy(false);
        lock.current = false;
      }
    }
  }
  useEffect(() => {
    if (
      !book ||
      busy ||
      market.busy ||
      !market.data ||
      !market.updatedAt ||
      market.error ||
      market.expiresAt <= Date.now()
    )
      return;
    const hits = evaluate(book.alerts, market.data, market.updatedAt).filter(
      (a, i) => a !== book.alerts[i],
    );
    if (!hits.length) {
      attempted.current = "";
      return;
    }
    const signature = JSON.stringify(hits);
    if (attempted.current === signature) return;
    attempted.current = signature;
    void save({ action: "evaluate" });
  });
  return { book, save, busy, message, retry: () => reload((n) => n + 1) };
}
