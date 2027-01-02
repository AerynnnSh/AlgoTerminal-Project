export const repositoryUrl =
  "https://github.com/AerynnnSh/AlgoTerminal-Project";

export const destinations = [
  ["/", "All assets"],
  ["/favorites", "Favorites"],
  ["/portfolio", "Portfolio"],
  ["/alerts", "Alerts"],
  ["/funding", "Funding and OI"],
  ["/heatmap", "Heatmap"],
  ["/news", "News"],
  ["/calendar", "Calendar"],
  ["/whales", "Whale Alerts"],
  ["/ibit", "IBIT Tracker"],
] as const;

export function isActive(path: string, href: string) {
  return (
    path === href || (href === "/portfolio" && path.startsWith("/portfolio/"))
  );
}
