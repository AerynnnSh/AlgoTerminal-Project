<h1 align="center">AlgoTerminal</h1>

<p align="center">Track crypto markets and your portfolio in USD or IDR without creating an account.</p>

<p align="center"><strong><a href="https://algoterminal.vercel.app/">Open AlgoTerminal →</a></strong></p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-191917?style=flat" alt="Next.js">
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=flat" alt="TypeScript">
  <img src="https://img.shields.io/badge/CoinGecko-467721?style=flat" alt="CoinGecko">
  <img src="https://img.shields.io/badge/Bitget-read--only-087885?style=flat" alt="Bitget read-only">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-36599D?style=flat" alt="MIT License"></a>
</p>

<p align="center"><strong>10 views</strong> ? Top 100 assets ? USD / IDR ? Guest mode</p>

<p align="center">
  <img src="docs/screenshots/markets-desktop.png" width="100%" alt="Markets in light mode with total market cap, BTC and ETH dominance, trending coins and seven-day price charts">
</p>

## What you can do

- **Track** — Narrow the top 100 to a watchlist. Open a coin for moving averages, simulate a return and set a USD price alert.
- **Own** — Keep favorites, manual holdings and alerts in your browser. Sign in with GitHub for cross-device sync or add a separate read-only Bitget Spot view.
- **Compare** — Check funding and open interest alongside price changes. Use the heatmap and Sector Rotation to compare individual assets with 14 categories.
- **Context** — Match a move to an economic release, read the publisher’s summary and check whether large transfers or ETF flows changed that day.

## A closer look

**Is the move market-wide?** Compare daily or weekly performance across the top 100. Tile size reflects market cap and color shows price change.

<img src="docs/screenshots/heatmap.png" width="100%" alt="Light market heatmap showing the relative size and daily price change of the top 100 assets">

**From spot to futures on mobile.** Check market dominance and trending coins, then compare Bitcoin funding on Bitget with open interest on OKX.

<p align="center">
  <img src="docs/screenshots/markets-mobile.png" width="42%" alt="Mobile Markets with currency controls, market dominance and trending coins">
  <img src="docs/screenshots/funding-mobile.png" width="42%" alt="Mobile Funding and OI with Bitcoin funding and open interest labeled by exchange">
</p>

## Where the numbers come from

**Live** means a snapshot is within its freshness window. **Cached** shows an earlier result with its timestamp. **Restricted** means a provider blocked access. **Unavailable** means no usable result. Rate limits and regional restrictions can affect one feed while others keep updating.

| Coverage | Sources and limits |
| --- | --- |
| Prices and currencies | CoinGecko supplies market, trending and category snapshots. ExchangeRate-API supplies USD/IDR rates. These feeds refresh independently. |
| Derivatives | Binance, OKX and Bitget supply public contract data. [Venue matching and calculations](docs/market-analytics.md) explain gaps and mixed sources. |
| News and events | RSS from CNBC, BBC News, CoinDesk, Cointelegraph and MarketWatch. Forex Factory supplies the weekly calendar. |
| Whale activity | dRPC supplies Ethereum blocks and logs, DefiLlama prices ERC-20 tokens, and mempool.space and Blockstream supply Bitcoin data. [On-demand scans](docs/whale-sources.md) can miss transfers. A withdrawal from a known exchange address does not prove a purchase. |
| ETF reports | btcfundflows.com publishes daily reports. Missing reports stay distinct from zero flows. A warning appears when reported IBIT holdings materially exceed the total for all ETFs combined. |

Alerts evaluate fresh prices while the terminal is open. A crossing between refreshes can be missed. Sector rankings reflect market cap changes, including changes in supply.

**When ETF totals disagree.** This end-of-day report puts IBIT holdings above the total for all funds. The tracker shows the reported figures and quantifies the gap so you can judge the discrepancy.

<img src="docs/screenshots/ibit.png" width="100%" alt="IBIT Tracker showing the holdings discrepancy above the daily net flow chart">

## Read-only Bitget sync

**Signed GET requests only.** AlgoTerminal reads Classic Spot balances and history. It has no trading, transfer or withdrawal actions. Use a dedicated read-only key. The server rejects detected write permissions and requires acknowledgement if permissions cannot be verified.

Credentials are encrypted server-side with AES-256-GCM and a versioned key. Disconnecting deletes the encrypted connection, synced holdings and cost overrides. Revoke the key separately on Bitget.

Balance sync time is separate from market price freshness. If the available 90-day history cannot establish cost basis, automatic profit and loss stays unavailable. You can enter a manual average cost. See the [Bitget guide](docs/bitget.md).

## Architecture

The Next.js 16 App Router serves a React 19 interface built with TypeScript, Tailwind CSS 4 and Recharts. Server routes combine concurrent requests and normalize provider responses before returning snapshots.

```mermaid
flowchart TD
    B[Browser] --> UI[Next.js App Router]
    UI --> R[Server routes]
    R --> C[Public snapshot cache]
    C --> M[Process memory]
    C --> U[Optional Upstash Redis]
    C -->|Cache miss| N[Provider adapters and normalization]
    N --> S[Market APIs, RSS, calendar, RPC and ETF reports]
    R --> A[Auth.js session]
    A --> D[Drizzle ORM]
    D --> P[Neon Postgres]
    P --> K[Encrypted Bitget credentials]
    A --> X[Read-only Bitget sync]
    X -->|Signed GET| G[Bitget Classic Spot]
```

The server derives account ownership from the session. Private balances and credentials stay out of the public cache.

```text
app/          Pages, layouts and API routes
components/   Terminal navigation, charts, tables and forms
lib/          Provider adapters, caching, calculations and client hooks
db/           Database schema and client
drizzle/      Versioned database migrations
docs/         Setup guides, data methodology and screenshots
tests/        Feed fixtures, calculations, navigation and database tests
```

## Run locally

### 1. Guest mode · about two minutes

Use Node.js 22.14 or newer and npm. No environment file, account or database required.

```sh
git clone https://github.com/AerynnnSh/AlgoTerminal-Project.git
cd AlgoTerminal-Project
npm ci
npm run dev
```

Open `http://localhost:3000`. Try starring an asset and opening Favorites.

### 2. Accounts · GitHub sign-in and sync

Follow the [account guide](docs/accounts.md) to register a GitHub callback and provision a development database. Set `DATABASE_URL`, `AUTH_SECRET`, `AUTH_GITHUB_ID` and `AUTH_GITHUB_SECRET` in an untracked `.env.local`. Set `AUTH_URL` only when an explicit origin is needed.

Use a direct Neon connection for pending migrations and a pooled connection for the app. Restart the development server after configuration.

### 3. Optional services

| Service | Server variables |
| --- | --- |
| Shared cache | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` |
| Bitget encryption | `EXCHANGE_CREDENTIAL_ENCRYPTION_KEY` (32 random bytes encoded as Base64) |
| Optional key rotation | `EXCHANGE_CREDENTIAL_KEY_VERSION`, `EXCHANGE_CREDENTIAL_PREVIOUS_KEYS` |

### Scripts and testing

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server. |
| `npm run lint` / `npm run typecheck` | Run ESLint and TypeScript checks. |
| `npm test` | Run Node.js tests covering feed parsing, calculations, navigation and database behavior with disposable PGlite instances. |
| `npm run build` / `npm start` | Build and serve the production version locally. |
| `npm run db:generate` | Generate a migration after a schema change. |
| `npm run db:migrate` | Apply pending migrations to the verified target database. |

### Deployment

Import the repository into Vercel with the Next.js preset. Configure Preview and Production separately, including each GitHub callback. Review pending migrations before applying them to the intended database. After deployment, check guest access, sign-in, account sync and provider availability from the deployed region.

## View reference

Live indicates a shipped view. Each feed reports its own freshness.

| View | Use | Status |
| --- | --- | --- |
| [Markets](https://algoterminal.vercel.app) | All assets, trending, coin charts and simulator | Live |
| [Favorites](https://algoterminal.vercel.app/favorites) | Guest or account watchlist | Live |
| [Portfolio](https://algoterminal.vercel.app/portfolio) | Manual, Bitget Spot and All sources. Duplicate holdings count twice. | Live |
| [Alerts](https://algoterminal.vercel.app/alerts) | Upper and lower USD targets | Live |
| [Funding and OI](https://algoterminal.vercel.app/funding) | USDT perpetuals for matching top 40 assets | Live |
| [Heatmap](https://algoterminal.vercel.app/heatmap) | Daily and weekly moves, Sector Rotation | Live |
| [News](https://algoterminal.vercel.app/news) | Macro, crypto and markets RSS summaries | Live |
| [Calendar](https://algoterminal.vercel.app/calendar) | Economic events by impact in WIB (UTC+7) | Live |
| [Whale Alerts](https://algoterminal.vercel.app/whales) | Sampled withdrawals from $50,000 across 25 ERC-20 tokens and BTC or ETH transfers above $1 million | Live |
| [IBIT Tracker](https://algoterminal.vercel.app/ibit) | End-of-day holdings and US spot Bitcoin ETF flows | Live |

## Roadmap

- Compare provider coverage across deployment regions and expand tests for partial outages.
- Review exchange address labels and improve explanations for gaps in whale and ETF reports.

## License

AlgoTerminal’s original project code is available under the [MIT License](LICENSE). Copyright © 2026–2027 AerynnnSh.

Third-party data, logos and content belong to their respective owners and remain subject to their own terms.
