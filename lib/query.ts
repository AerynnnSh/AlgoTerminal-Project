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
  entry: Record<string, unknown> | "replace" | "search" = {},
) {
  const url = new URL(window.location.href);
  for (const [name, value] of Object.entries(changes)) {
    if (value === null) url.searchParams.delete(name);
    else url.searchParams.set(name, value);
  }
  if (url.href === window.location.href) return;
  // Discrete selections are reversible. Only coalesced typing and cleanup
  // of a direct/expired link should overwrite the current entry.
  if (entry === "search") {
    const state = { terminalSearch: changes.q ? url.pathname : null };
    if (changes.q && window.history.state?.terminalSearch === url.pathname)
      window.history.replaceState(state, "", url);
    else window.history.pushState(state, "", url);
  } else if (entry === "replace") window.history.replaceState(null, "", url);
  else window.history.pushState(entry, "", url);
  notifyQuery();
}
