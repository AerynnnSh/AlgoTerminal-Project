"use client";
import Link from "next/link";
import { Wallet, Landmark } from "lucide-react";
import { useTerminal } from "./Terminal";

export function PortfolioSource({ spot = false }: { spot?: boolean }) {
  const { setSearch } = useTerminal();
  return (
    <nav aria-label="Portfolio source" className="portfolio-source">
      <Link
        href="/portfolio"
        onClick={() => setSearch("")}
        aria-current={spot ? undefined : "page"}
      >
        <Wallet size={16} />
        Manual
      </Link>
      <Link
        href="/portfolio/bitget"
        onClick={() => setSearch("")}
        aria-current={spot ? "page" : undefined}
      >
        <Landmark size={16} />
        Bitget Spot
      </Link>
    </nav>
  );
}
