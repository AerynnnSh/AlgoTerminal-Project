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
  function close() {
    // A slow save may finish after the user has already navigated Back.
    const current = new URLSearchParams(window.location.search).get("dialog");
    if (!requested || current !== requested) return;
    if (window.history.state?.terminalForm === requested) window.history.back();
    else updateQuery({ dialog: null });
  }
  function finish() {
    close();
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
      updateQuery({ dialog: null });
  }, [requested, active]);
  return { editor, active, open, close, finish };
}
