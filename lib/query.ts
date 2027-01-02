// Change only query parameters on the current route. Never navigate to a URL
// supplied as a parameter. Next.js syncs these writes with useSearchParams.
export function updateQuery(
  changes: Record<string, string | null>,
  push = false,
) {
  const url = new URL(window.location.href);
  for (const [name, value] of Object.entries(changes)) {
    if (value === null) url.searchParams.delete(name);
    else url.searchParams.set(name, value);
  }
  if (url.href === window.location.href) return;
  if (push) window.history.pushState(null, "", url);
  else window.history.replaceState(null, "", url);
}
