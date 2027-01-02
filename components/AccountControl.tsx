"use client";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, CircleUserRound, Github, LogOut } from "lucide-react";
import type { useFavorites } from "@/lib/useFavorites";

export function AccountControl({
  account,
}: {
  account: ReturnType<typeof useFavorites>;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function outside(event: Event) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const { user, configured, failed, pending, redirecting } = account;
  if (!account.ready && pending && !redirecting)
    return (
      <div className="account-slot">
        <span
          className="skeleton account-skeleton"
          role="status"
          aria-label="Checking account"
        />
      </div>
    );

  const canSignIn = !user && configured && !failed;
  const label = redirecting
    ? user
      ? "Signing out…"
      : "Signing in…"
    : user
      ? "Account"
      : failed
        ? "Retry"
        : canSignIn
          ? "Sign in"
          : "Guest";
  return (
    <div className="account-slot" ref={root}>
      <button
        ref={trigger}
        type="button"
        className="account"
        aria-label={
          canSignIn && !redirecting
            ? "Sign in with GitHub"
            : user && !redirecting
              ? "GitHub account"
              : label
        }
        aria-expanded={canSignIn || (failed && !user) ? undefined : open}
        aria-busy={redirecting}
        disabled={redirecting || (!!canSignIn && pending)}
        onClick={() => {
          if (canSignIn) void account.account();
          else if (failed && !user) account.retry();
          else setOpen(!open);
        }}
      >
        {user ? (
          <CircleUserRound size={22} aria-hidden />
        ) : (
          <Github size={17} aria-hidden />
        )}
        <span>{label}</span>
        {user && !redirecting && <ChevronDown size={14} aria-hidden />}
      </button>
      {user || (!configured && !failed) ? (
        <div
          className="account-menu"
          hidden={!open}
          role="group"
          aria-label="GitHub account options"
        >
          {user ? (
            <>
              <strong>Signed in with GitHub</strong>
              <button
                className="text-action"
                disabled={pending || !configured}
                onClick={() => {
                  setOpen(false);
                  void account.account();
                }}
              >
                <LogOut size={16} /> Sign out
              </button>
            </>
          ) : (
            <p role="status">
              Guest mode. GitHub sign-in is not configured on this deployment.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
