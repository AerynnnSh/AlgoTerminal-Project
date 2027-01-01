# AlgoTerminal

[Live demo](https://algoterminal.vercel.app) · [Repository](https://github.com/AerynnnSh/AlgoTerminal-Project) · Built by AerynnnSh

Astra brings market comparisons, favorites, manual portfolios and price alerts to desktop, tablet and mobile. The public deployment may be on an earlier revision.

## Phase 2B · Bitget Spot

Open **Portfolio → Bitget Spot** after GitHub sign-in to connect one dedicated read-only Classic Spot key. AlgoTerminal reads balances and recent history on connect and on **Sync now**. The manual and Bitget views keep separate holdings and totals. The app has no trading, transfer or withdrawal actions.

Only positive balances appear. The app omits unavailable prices from the total. Automatic cost estimates require reconciled USDT purchases within 90 days. Older purchases, transfers or gaps may require a manual USD average. **Disconnect** deletes the local connection, synced balances and overrides. Revoke the API key separately at Bitget.

See the [Bitget setup and review guide](docs/bitget.md) for permission checks, deployment, key rotation and limitations. Without a vault key, new connections and exchange sync are disabled. The manual portfolio, favorites and alerts remain available.

## Phase 2A · Portfolio and price alerts

Open **Portfolio** or **Alerts** from the market tabs. Both pages use the same top 100 USD snapshot as All assets. The header search filters the current list. Currency changes convert the display with the same USD/IDR rate as the terminal. Stored amounts and USD prices stay unchanged.

- **Portfolio** supports one manual holding per asset. Choose an asset, enter its amount and average USD purchase price, then edit those quantities or confirm deletion. Cost basis is amount times average price. Value is amount times current price. Unrealized PnL compares the two, and allocation uses the total priced value. Best and worst rank percentage returns when at least two prices are available.
- **Missing prices** can occur when an asset leaves the top 100 or a quote is unavailable. The position stays visible. Total cost includes it, while value, PnL, return percentages and allocation use only priced positions. A list with no prices shows unavailable values. Retained quotes display Cached and their original update time.
- **Price alerts** compare USD prices at or above, or at or below, the target. Distance is the absolute price gap divided by the current price. Pause or resume a waiting alert. A fresh snapshot on open or refresh while the terminal is running can trigger it. The first matching snapshot time stays recorded until deletion. Delete and recreate to rearm. Cached, absent and expired quotes cannot trigger an alert. There is no background monitor, push, email or browser notification.
- Enter positive decimals with up to 15 significant digits and 14 fractional places, without grouping separators. The form accepts a dot or comma as the decimal separator.
- Guests keep up to 1,000 combined entries in localStorage on this device. Signing in merges them into Neon once confirmed. An existing account holding wins on the same coin. Identical alerts match by coin, direction and numeric USD target, preserving the account status. Failed saves leave the previous list visible. See the [migration and account checklist](docs/accounts.md) before enabling account features.

## Screenshots

Local guest-mode captures with real market snapshots. Prices reflect the capture time. Holdings and targets were entered for the walkthrough.

![Manual portfolio in USD](docs/portfolio.png)

[Price alerts in IDR on a 390px screen](docs/alerts-390.png)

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

## Markets and favorites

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

**Live** means a successful snapshot inside its freshness window. Times show the last successful fetch in the browser's time zone. Global statistics, trending ranks, market quotes, metadata and history have separate refresh windows. Automatic polling follows each open feed’s expiry. Manual refresh skips fresh feeds and pending cooldowns. Trending cards use market quotes where available and identify prices taken from the trending feed. The detail header and simulator share the same quote. The chart labels its last sample separately from the fetch time.

**Cached** marks retained data while updating, after expiry or after failure. Switching chart ranges or modes keeps the last successful plot and identifies the requested view until the new series arrives. Rate-limited feeds automatically retry after the cooldown. Amounts use international grouping and compact units up to Q (quadrillion).

The server coalesces concurrent requests by URL and keeps up to 256 entries per process. CoinGecko 429 responses pause expired and cold requests across its feeds until Retry-After (seconds or HTTP date, default 60 seconds). FX cooldowns are independent. Other upstream failures retry after 10 seconds. The last successful data remains visible with its original timestamp while retained. A restart or cold process starts empty unless shared caching is configured. On a cold miss, the screen shows an error with either a retry time or a manual retry action. A dash means a field was unavailable.

Seven- and 30-day price charts reuse the last samples of the 90-day hourly series. Seven-day candles use the last week of the 30-day OHLC series. Both views keep upstream timestamps and prices. The app never constructs candles from a price line. It uses no Binance WebSocket, static FX rates or paid market keys.

### Optional shared market cache

Create an Upstash Redis database near the deployment region. In its [REST settings](https://upstash.com/docs/redis/features/restapi), obtain the endpoint and standard read/write token. Configure `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` as **server-only** variables in the intended Vercel environment, then redeploy. Use a separate database for local development. Missing settings or Redis errors fall back to process memory. No market API key is needed.

Only public feed data, retry deadlines and short refresh leases enter Redis. Snapshot retention is 24 hours (48 hours for the category index), separate from the freshness windows above. One instance acquires a 13-second refresh lease per key. Others recheck after 350 ms and retry shortly if the result is still pending. Without Redis, separate processes may each make one upstream request per key. Portfolio and Alerts never request a quote per row. Favorites outside the top 100 use one sorted batch of up to 100 IDs with a two-minute TTL.

## Optional GitHub sign-in

Follow the [Neon, GitHub and Vercel setup guide](docs/accounts.md) to provision a database, apply the committed migrations and register OAuth Apps. Set `DATABASE_URL`, `AUTH_SECRET`, `AUTH_GITHUB_ID` and `AUTH_GITHUB_SECRET` on the server only. See the [blank template](.env.example). If any are missing, sign-in stays disabled and the market terminal runs in guest mode.

Auth.js links a GitHub identity to an internal user ID and stores sessions in Postgres. The server uses the session to read and change only that user's favorites. On sign-in, missing guest favorites merge into the account without duplicates. The browser clears the guest copy after confirmation. Failed account changes retain the previous list. Signing out returns to guest mode and leaves the account list intact.

**Limitations.** Guest favorites belong to one browser profile and depend on local storage. The initial migration creates an empty schema and does not import earlier remote accounts or lists. Offline tests use PGlite. Real sign-in requires a configured GitHub OAuth App and a migrated Neon database.

GitHub sign-in and account favorites were verified in the Phase 1 production deployment. Phase 2A account data requires a separate migration and verification.

## Roadmap

Later phases are planned for Funding and OI, Heatmap, News, Calendar, Whale Alerts and IBIT Tracker, followed by final refinements to the live terminal.

## License

No license has been selected yet.
