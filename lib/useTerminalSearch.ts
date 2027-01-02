"use client";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { updateQuery, useControlParams } from "./query";
import { assetQuery } from "./views";

// Keep the controlled input synchronous while Next transitions between URLs.
// Portfolio and alert searches stay private to the current view.
export function useTerminalSearch() {
  const path = usePathname();
  const linked = path === "/" || path === "/favorites" || path === "/funding";
  const query = assetQuery(useControlParams());
  const [draft, setDraft] = useState({ path: "", text: "" });
  function setSearch(text: string) {
    if (!linked) {
      setDraft({ path, text });
      return;
    }
    updateQuery(
      {
        q: assetQuery(new URLSearchParams({ q: text })) || null,
        page: null,
      },
      "search",
    );
  }
  return {
    search: linked ? query : draft.path === path ? draft.text : "",
    setSearch,
    clearDraft: () => setDraft({ path: "", text: "" }),
  };
}
