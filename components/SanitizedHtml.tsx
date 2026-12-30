"use client";

import { useEffect, useState } from "react";
import { sanitizeHtml } from "@/lib/sanitize";

// Membungkus dangerouslySetInnerHTML dengan sanitasi whitelist tag.
// Render ditunda ke efek supaya tidak ada mismatch HTML antara server
// (belum disanitasi) dan client (sudah disanitasi).
export default function SanitizedHtml({
  html,
  className,
}: {
  html: string;
  className?: string;
}) {
  const [safe, setSafe] = useState("");

  useEffect(() => {
    setSafe(sanitizeHtml(html));
  }, [html]);

  if (!safe) {
    return (
      <p className="text-muted-foreground text-sm">
        No description data available in database.
      </p>
    );
  }

  return (
    <div
      className={
        className ??
        "prose prose-zinc dark:prose-invert max-w-none leading-relaxed font-sans text-sm md:text-base"
      }
      dangerouslySetInnerHTML={{ __html: safe }}
    />
  );
}
