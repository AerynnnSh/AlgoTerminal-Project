"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useLayoutEffect, useRef, type ComponentProps } from "react";
import { ArrowLeft } from "lucide-react";
import { coinOrigin } from "@/lib/views";

type Props = Omit<ComponentProps<typeof Link>, "href" | "onNavigate"> & {
  coin: string;
  area: string;
};

export function CoinLink({ coin, area, ...props }: Props) {
  const path = usePathname();
  const params = useSearchParams();
  const from = coinOrigin(path + "?" + params.toString());
  const anchor = area + ":" + coin;
  const ref = useRef<HTMLAnchorElement>(null);
  // Browser restoration can run before async rows or the treemap exist.
  // Restore when the original link mounts, not by its previous row number.
  useLayoutEffect(() => {
    const saved = window.history.state?.coinReturn;
    const link = ref.current;
    if (!link || saved?.anchor !== anchor || saved.from !== from) return;
    const rail = link.closest(".rail");
    if (rail) rail.scrollLeft = saved.left;
    link.focus({ preventScroll: true });
    const restore = () => {
      const y = window.scrollY + link.getBoundingClientRect().top - saved.top;
      window.scrollTo(0, y);
    };
    restore();
    const frame = requestAnimationFrame(restore);
    return () => cancelAnimationFrame(frame);
  }, [anchor, from]);

  return (
    <Link
      {...props}
      ref={ref}
      href={
        "/coin/" +
        encodeURIComponent(coin) +
        "?from=" +
        encodeURIComponent(from)
      }
      onNavigate={() => {
        const link = ref.current;
        if (!link) return;
        window.history.replaceState(
          {
            ...window.history.state,
            coinReturn: {
              from,
              anchor,
              top: link.getBoundingClientRect().top,
              left: link.closest(".rail")?.scrollLeft ?? 0,
            },
          },
          "",
        );
      }}
    />
  );
}

export function CoinBack() {
  const from = coinOrigin(useSearchParams().get("from"));
  const label = from.startsWith("/favorites")
    ? "Favorites"
    : from.startsWith("/heatmap")
      ? "Heatmap"
      : from.startsWith("/funding")
        ? "Funding and OI"
        : "All assets";
  return (
    <Link
      href={from}
      className="coin-back"
      replace
      onNavigate={(event) => {
        // Use Back only if the browser confirms the preceding same-origin entry.
        // Direct visits and older browsers use the validated local link.
        const nav = (
          window as Window & {
            navigation?: {
              currentEntry?: { index: number };
              entries: () => { url?: string }[];
            };
          }
        ).navigation;
        const previous =
          nav?.entries()[(nav.currentEntry?.index ?? 0) - 1]?.url;
        if (!previous) return;
        const url = new URL(previous);
        if (
          url.origin === location.origin &&
          url.pathname === from.split("?")[0] &&
          coinOrigin(url.pathname + url.search) === from
        ) {
          event.preventDefault();
          window.history.back();
        }
      }}
    >
      <ArrowLeft size={16} />
      Back to {label}
    </Link>
  );
}
