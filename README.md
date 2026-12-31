# AlgoTerminal

[Live demo](https://algoterminal.vercel.app) · [Repository](https://github.com/AerynnnSh/AlgoTerminal-Project) · Built by AerynnnSh

Astra is the Phase 1 interface for comparing crypto markets, saving favorites and exploring individual assets on desktop, tablet and mobile. The public deployment may be on an earlier revision.

## Screenshots

Local guest-mode captures with real market snapshots. Prices reflect the capture time.

![Light theme with market statistics, trending assets and sortable prices](docs/markets.png)

![Dark theme with Bitcoin price history, SMA and EMA overlays and the IDR simulator](docs/bitcoin.png)

Review captures show [Home at 320px](docs/home-320.png), [Favorites at 390px](docs/favorites-390.png), [Bitcoin at 768px](docs/bitcoin-768.png) and [a retained chart during a simulated HTTP 429](docs/chart-cooldown.png).

For comparison, the [original project banner](img/banner1.png) shows the interface before Astra.

## Run locally

Use Node.js 22.14 or newer and npm. The market terminal works without an environment file.

```sh
git clone https://github.com/AerynnnSh/AlgoTerminal-Project.git
cd AlgoTerminal-Project
npm install
npm run dev
```

Open [localhost:3000](http://localhost:3000). If you already have the Phase 1 working copy, start with `npm install` in the project root.

| Command | Purpose |
| --- | --- |
| `npm run lint` | ESLint with Next.js and TypeScript rules |
| `npm run typecheck` | Check TypeScript without emitting files |
| `npm test` | Run focused Node tests without external network access |
| `npm run build` | Create a production build |
| `npm start` | Serve the production build |
| `npm run db:generate` | Generate Drizzle migrations from schema changes |
| `npm run db:migrate` | Apply pending migrations to the configured database |
| `npm audit` | Check the dependency tree for known vulnerabilities |

## Tech stack

The app uses Next.js 16.5.3 with the App Router, React 19.2.3, TypeScript 5, Tailwind CSS 4 and next-themes 0.4. Charts use Recharts and date-fns. Lucide React provides icons. Optional accounts use Auth.js (next-auth v5 beta) with GitHub, Neon Postgres, Drizzle ORM and Drizzle Kit. See [package.json](package.json) and [the lockfile](package-lock.json) for versions.

## Phase 1

- **All assets** shows up to 100 assets by market cap, 20 per page. Search the loaded list by name or ticker. Press `/` to focus search and Escape to clear it. Sort rank, price, 1h, 24h, 7d or market cap in either direction. The desktop table includes 7-day price traces. Small screens use a compact list with a sort menu.
- **Trending** links to the first ten assets in CoinGecko's trending results. Their rank reflects trending order, independent of market-cap rank.
- **Favorites** persist in localStorage for guests and in Neon for signed-in users. The app requests quotes for up to 100 saved assets outside the market list.
- **Asset details** include price, daily movement, market statistics, supply, historical extremes, categories, plain-text descriptions and HTTPS links when available. Similar assets use a shared CoinGecko category. A labeled list of other top assets is the fallback.
- **Price history** offers 1, 7, 30, 90 and 365 days, an area view, and OHLC candles when available. Hover to inspect values or toggle the SMA 14 and EMA 50 overlays. Both indicators use closing samples from the selected view. The periods count samples, which may have different durations by range. No overlay is drawn before enough observations exist.
- **Scenario simulator** uses the asset's displayed entry quote. Switching between USD and IDR converts the investment, target price, position value and profit or loss together. The calculation excludes fees and taxes.
- Light and dark themes and the display currency persist locally.

## Market data and freshness

The browser requests market JSON through Next.js routes. [CoinGecko](https://docs.coingecko.com/reference/introduction) supplies the USD market data and token icons. [ExchangeRate-API](https://www.exchangerate-api.com/) supplies the USD to IDR rate. The same conversion applies to current and historical prices, so IDR charts use the current rate throughout. Percentage changes come from the USD series. If the FX request fails, IDR is disabled and prices display in USD.

| Route or resource | Source | Freshness window |
| --- | --- | --- |
| `/api/market` and `?feed=global` | CoinGecko markets and global stats | 2 minutes |
| `/api/market?feed=trending` | CoinGecko trending search | 15 minutes |
| `/api/market?feed=fx` | ExchangeRate-API open USD feed | 15 minutes between checks |
| `/api/coin/[id]` and `/api/coin/[id]/chart` | CoinGecko detail, market chart and OHLC | 5 minutes |
| `/api/coin/[id]?similar` | CoinGecko category markets | 15 minutes, category index 24 hours |

**Live** means a successful snapshot inside its freshness window. Times show the last successful fetch in the browser's time zone. Global statistics, trending ranks, market quotes, metadata and history have separate refresh windows. The refresh button requests every visible feed. Trending cards use market quotes where available and identify prices taken from the trending feed. The detail header and simulator share the same quote. The chart labels its last sample separately from the fetch time.

**Cached** marks retained data while updating, after expiry or after failure. Switching chart ranges or modes keeps the last successful plot and identifies the requested view until the new series arrives. Rate-limited feeds automatically retry after the cooldown. Amounts use international grouping and compact units up to Q (quadrillion).

The server coalesces concurrent requests in a bounded, per-process memory cache. A restart or a cold server instance starts empty. On a cold miss, the screen shows an error with either a retry time or a manual retry action. A dash means a field was unavailable.

Seven- and 30-day price charts reuse the last samples of the 90-day hourly series. Seven-day candles use the last week of the 30-day OHLC series. Both views keep upstream timestamps and prices. The app never constructs candles from a price line. It uses no Binance WebSocket, static FX rates or paid market keys.

## Optional GitHub sign-in

Follow the [Neon, GitHub and Vercel setup guide](docs/accounts.md) to provision a database, apply the committed migrations and register OAuth Apps. Set `DATABASE_URL`, `AUTH_SECRET`, `AUTH_GITHUB_ID` and `AUTH_GITHUB_SECRET` on the server only. See the [blank template](.env.example). If any are missing, sign-in stays disabled and the market terminal runs in guest mode.

Auth.js links a GitHub identity to an internal user ID and stores sessions in Postgres. The server uses the session to read and change only that user's favorites. On sign-in, missing guest favorites merge into the account without duplicates. The browser clears the guest copy after confirmation. Failed account changes retain the previous list. Signing out returns to guest mode and leaves the account list intact.

**Limitations.** Guest favorites belong to one browser profile and depend on local storage. The initial migration creates an empty schema and does not import earlier remote accounts or lists. Offline tests use PGlite. Real sign-in requires a configured GitHub OAuth App and a migrated Neon database.

Local GitHub sign-in and favorite syncing have been tested. Production authentication still needs verification after deployment.

## Roadmap

Phase 1 has no exchange access or exchange credential storage. The following work is planned for future releases.

- **Phase 2** will focus on Portfolio and Alerts with server-side, read-only Bitget integration.
- **Later phases** will cover Funding and OI, Heatmap, News, Calendar, Whale Alerts and IBIT Tracker, followed by final refinements to the live terminal.

## License

No license has been selected yet.
