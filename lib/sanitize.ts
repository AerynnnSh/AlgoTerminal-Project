// Sanitasi ringan untuk HTML deskripsi koin dari CoinGecko.
// Deskripsi hanya boleh berisi teks dan beberapa tag format dasar;
// semua atribut, script, dan tag lain dibuang.

const ALLOWED_TAGS = new Set([
  "P",
  "BR",
  "B",
  "STRONG",
  "I",
  "EM",
  "U",
  "UL",
  "OL",
  "LI",
  "H3",
  "H4",
  "A",
]);

export function sanitizeHtml(dirty: string | null | undefined): string {
  if (!dirty) return "";

  // Buang blok berbahaya beserta isinya.
  const clean = dirty
    .replace(/<\s*(script|style|iframe|object|embed|form|link|meta)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
    .replace(/<\s*(script|style|iframe|object|embed|form|link|meta)[^>]*\/?>/gi, "");

  const doc = new DOMParser().parseFromString(
    `<div id="root">${clean}</div>`,
    "text/html",
  );
  const root = doc.getElementById("root");
  if (!root) return "";

  const walk = (node: Element) => {
    for (const child of Array.from(node.children)) {
      walk(child);

      if (!ALLOWED_TAGS.has(child.tagName)) {
        // Ganti tag tak dikenal dengan isi text-nya.
        child.replaceWith(doc.createTextNode(child.textContent ?? ""));
        continue;
      }

      // Buang semua atribut, kecuali href yang aman untuk <a>.
      for (const attr of Array.from(child.attributes)) {
        if (child.tagName === "A" && attr.name === "href") {
          const url = attr.value.trim().toLowerCase();
          if (url.startsWith("http://") || url.startsWith("https://")) continue;
        }
        child.removeAttribute(attr.name);
      }
      if (child.tagName === "A") {
        child.setAttribute("rel", "noopener noreferrer nofollow");
        child.setAttribute("target", "_blank");
      }
    }
  };

  walk(root);
  return root.innerHTML;
}
