import { useSyncExternalStore } from "react";

// A controlled input needs the new value in the same tick. Next's URL hooks
// otherwise update in a transition after the browser has reset the input.
function subscribe(notify: () => void) {
  window.addEventListener("popstate", notify);
  window.addEventListener("terminal-query", notify);
  return () => {
    window.removeEventListener("popstate", notify);
    window.removeEventListener("terminal-query", notify);
  };
}
export function notifyQuery() {
  window.dispatchEvent(new Event("terminal-query"));
}
function read() {
  return window.location.search;
}
export function useControlParams() {
  return new URLSearchParams(useSyncExternalStore(subscribe, read, () => ""));
}

// Change only query parameters on the current route. Never navigate to a URL
// supplied as a parameter. Next.js syncs these writes with useSearchParams.
export function updateQuery(
  changes: Record<string, string | null>,
  entry?: Record<string, unknown>,
) {
  const url = new URL(window.location.href);
  for (const [name, value] of Object.entries(changes)) {
    if (value === null) url.searchParams.delete(name);
    else url.searchParams.set(name, value);
  }
  if (url.href === window.location.href) return;
  if (entry) window.history.pushState(entry, "", url);
  else window.history.replaceState(null, "", url);
  notifyQuery();
}
