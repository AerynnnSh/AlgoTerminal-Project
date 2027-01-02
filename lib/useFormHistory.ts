"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { updateQuery } from "./query";

// Only the form kind travels in history. Record selection lives in the
// account-keyed component, so a reload can restore only a blank Add form.
export function useFormHistory<T extends { mode: string }>(
  scope: "holding" | "alert" | "bitget",
  initial: T | null = null,
) {
  const [editor, setEditor] = useState(initial);
  const requested = useSearchParams().get("dialog");
  const active = !!editor && requested === scope + "-" + editor.mode;

  function open(next: T) {
    const name = scope + "-" + next.mode;
    setEditor(next);
    updateQuery({ dialog: name }, { terminalForm: name });
  }
  function dismiss() {
    // A slow save may finish after the user has already navigated Back.
    const current = new URLSearchParams(window.location.search).get("dialog");
    if (!requested || current !== requested) return;
    if (window.history.state?.terminalForm === requested) window.history.back();
    else updateQuery({ dialog: null }, "replace");
  }
  function close() {
    const dialog = document.querySelector<HTMLDialogElement>("dialog[open]");
    if (
      !dialog ||
      !dialog.animate ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return dismiss();
    if (dialog.dataset.closing) return;
    dialog.dataset.closing = "true";
    const exit = dialog.animate(
      [
        { opacity: 1, transform: "translateY(0)" },
        { opacity: 0, transform: "translateY(4px)" },
      ],
      { duration: 110, easing: "ease-in", fill: "forwards" },
    );
    exit.onfinish = () => {
      if (dialog.isConnected && dialog.open) dismiss();
    };
  }
  function finish() {
    dismiss();
    // Forward must not revive an obsolete record after a write. A new
    // entry form has no record selection and may be opened blank again.
    setEditor(initial);
  }
  useEffect(() => {
    // Strip unknown or expired links without restoring a destructive action.
    if (
      requested !== null &&
      !active &&
      new URLSearchParams(window.location.search).get("dialog") === requested
    )
      updateQuery({ dialog: null }, "replace");
  }, [requested, active]);
  return { editor, active, open, close, finish };
}
