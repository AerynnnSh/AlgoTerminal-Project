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
}
