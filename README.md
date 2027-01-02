# AlgoTerminal

Track crypto markets and your portfolio in USD or IDR. Compare price moves with derivatives, on-chain transfers and daily Bitcoin ETF flows.

[Live demo](https://algoterminal.vercel.app) · [Repository](https://github.com/AerynnnSh/AlgoTerminal-Project) · [Run locally](#run-locally)

![AlgoTerminal Markets on desktop showing total market cap, BTC and ETH dominance, trending assets and seven-day price charts](docs/screenshots/markets-desktop.png)

<details>
<summary>Markets on mobile</summary>

<img src="docs/screenshots/markets-mobile.png" width="390" alt="Mobile Markets view with USD and IDR controls, a scrollable tab bar, dominance gauges and trending coins">

</details>

## Explore the terminal

Start as a guest. Favorites, manual holdings and alerts stay in your browser. Sign in with GitHub to sync them across devices.

| Tab | What you can do |
| --- | --- |
| **Markets** (All assets) | Search and sort the top 100, browse trending coins and open an asset for SMA and EMA charts and a profit simulator. |
| **Favorites** | Keep a shorter list of assets to compare as prices change. |
| **Portfolio** | Enter holdings manually or connect Bitget Classic Spot for read-only sync. All sources adds both totals, so entering the same holding twice counts it twice. |
| **Alerts** | Set upper or lower USD price targets. Alerts check fresh snapshots while the terminal is open and can miss crossings between refreshes. |
| **Funding and OI** | Compare perpetual funding rates and open interest across the top 40 assets where contracts match. Each value identifies its venue. |
| **Heatmap** | Switch between daily and weekly moves. Sector Rotation ranks 14 categories by 24-hour market cap change, which includes supply changes. |
| **News** | Filter by Macro, Crypto or Markets. Read an attributed RSS summary and open the original article. |
| **Calendar** | Follow this week’s economic events in Western Indonesian Time (WIB, UTC+7). Switch from high impact to all impacts to see the next event for that filter. |
| **Whale Alerts** | Inspect sampled exchange withdrawals of at least $50,000 across 25 ERC-20 tokens and BTC or ETH transfers above $1 million. |
| **IBIT Tracker** | Review end-of-day IBIT flows and BTC holdings alongside other US spot Bitcoin ETFs. |

## Reading the data

**Live** means the snapshot is within its freshness window. **Cached** keeps an earlier result visible with its timestamp. **Restricted** signals blocked access. **Unavailable** means there is no usable result. Providers can rate-limit requests or return partial coverage, so check the source and time on each panel.

| Coverage | Sources and limits |
| --- | --- |
| Prices and currencies | CoinGecko supplies market, trending and category snapshots. ExchangeRate-API supplies USD/IDR rates. These feeds refresh independently. |
| Derivatives | Binance, OKX and Bitget supply public contract data. [Venue matching and calculations](docs/market-analytics.md) explain gaps and mixed sources. |
| News and events | RSS from CNBC, BBC News, CoinDesk, Cointelegraph and MarketWatch. Forex Factory supplies the weekly calendar. |
| Whale activity | dRPC supplies Ethereum blocks and logs, DefiLlama prices ERC-20 tokens, and mempool.space and Blockstream supply Bitcoin data. [On-demand scans](docs/whale-sources.md) can miss transfers. A withdrawal from a known exchange address does not prove a purchase. |
| ETF reports | btcfundflows.com publishes daily reports. Missing reports stay distinct from zero flows. IBIT flags material differences between reported holdings and the change implied by flows. |

## Bitget access

Use a dedicated read-only key. The server sends signed GET requests only. AlgoTerminal cannot place trades, transfer funds or withdraw assets. It rejects detected write permissions and requires explicit acknowledgement when permissions cannot be verified.

Credentials are encrypted server-side with AES-256-GCM and a versioned key. Disconnecting deletes the encrypted connection, synced holdings and cost overrides. Revoke the key separately on Bitget.

Balance sync time is separate from market price freshness. If the available 90-day history cannot establish cost basis, automatic profit and loss stays unavailable. You can enter a manual average cost. See the [Bitget guide](docs/bitget.md).

## Architecture

- **Interface** — Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4 and Recharts.
- **Public data** — Server routes fetch and normalize provider responses, combine concurrent requests and cache snapshots in memory. Optional Upstash Redis shares public snapshots across Vercel instances.
- **Accounts** — Auth.js handles GitHub sign-in. Server routes derive ownership from the session and use Drizzle ORM with Neon Postgres. Private account data stays out of the shared market cache.

## Run locally

Use Node.js 22.14 or newer and npm. Guest mode works without an environment file.

```sh
git clone https://github.com/AerynnnSh/AlgoTerminal-Project.git
cd AlgoTerminal-Project
npm ci
npm run dev
```

Open `http://localhost:3000`. For optional integrations, set only the server variables you need in an untracked `.env.local` and restart the dev server.

| Integration | Variable names |
| --- | --- |
| Neon and GitHub sign-in | `DATABASE_URL`, `AUTH_SECRET`, `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET` |
| Explicit auth origin, if needed | `AUTH_URL` |
| Shared cache | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` |
| Bitget encryption | `EXCHANGE_CREDENTIAL_ENCRYPTION_KEY` (32 random bytes encoded as Base64) |
| Optional key rotation | `EXCHANGE_CREDENTIAL_KEY_VERSION`, `EXCHANGE_CREDENTIAL_PREVIOUS_KEYS` |

For account features, follow the [account setup guide](docs/accounts.md) to configure the GitHub callback and a separate development database. Use a pooled Neon connection for the app and a direct connection for migrations.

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

## Roadmap

- Compare provider coverage across deployment regions and expand tests for partial outages.
- Review exchange address labels and improve explanations for gaps in whale and ETF reports.

## License

No license has been selected yet.
