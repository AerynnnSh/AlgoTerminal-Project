# AlgoTerminal

A crypto market terminal for comparing assets, tracking holdings and setting price alerts in USD or IDR.

[Live demo](https://algoterminal.vercel.app) · [Repository](https://github.com/AerynnnSh/AlgoTerminal-Project) · [Run locally](#run-locally) · [Architecture](#architecture)

![AlgoTerminal in guest mode showing market totals, trending assets and the ranked market table](docs/markets.png)

[Coin chart](docs/bitcoin.png) · [Mobile markets](docs/home-320.png) · [Rate limit state](docs/chart-cooldown.png)

## Release status

| Phase | Status | Scope |
| --- | --- | --- |
| 1 | Live | Astra interface, markets, asset details and favorites. GitHub sign-in and account favorites verified in production. |
| 2A | Live | Manual portfolio and price alerts verified in production. Shared market caching is optional. |
| 2B | [In review · PR #4](https://github.com/AerynnnSh/AlgoTerminal-Project/pull/4) | Read-only Bitget Classic Spot sync. The signed-in connection form was verified locally. A real exchange connection still needs verification after merge and deployment. |

## Features

- **Markets** — Browse the top 100 assets by market cap and ten trending coins. Press `/` to search by name or ticker. Sort by rank, price, price changes or market cap.
- **Asset details** — Inspect market stats and supply, switch between area and OHLC charts from one day to one year, and overlay SMA 14 or EMA 50. The simulator estimates profit or loss at a target price before fees and taxes.
- **Favorites** — Save coins as a guest or sign in with GitHub to sync across devices.
- **Manual portfolio** — Enter an amount and average USD purchase price per asset. Track cost, market value, unrealized profit or loss and allocation.
- **Price alerts** — Set an inclusive upper or lower USD target. Pause or resume a waiting alert. Triggered alerts keep their first match until deleted.
- **Bitget Spot** — Connect one Classic Spot account and refresh balances on demand. Its holdings and totals stay separate from the manual portfolio, even for the same coin.
- **Display** — Switch between light and dark themes or USD and IDR. Preferences stay in the browser. Currency changes leave stored USD prices and targets intact.

## Architecture

| Layer | Technology | Responsibility |
| --- | --- | --- |
| Interface | Next.js 16 App Router, React 19, TypeScript 5 | Market views and interactive portfolio tools |
| Presentation | Tailwind CSS 4, Recharts 3, Lucide React, next-themes | Responsive layouts, charts, icons and themes |
| Public data | Next.js Route Handlers, CoinGecko, ExchangeRate-API | Fetch market snapshots and USD/IDR rates on the server |
| Accounts | Auth.js v5 beta, GitHub OAuth, Neon Postgres, Drizzle ORM | Persist sessions and account-owned data using the [database schema](db/schema.ts) |
| Cache | Process memory, optional Upstash Redis | Share public snapshots, refresh coordination and retry deadlines across instances |
| Verification | ESLint 9, TypeScript, Node.js test runner, PGlite | Check types and behavior and exercise migrations against disposable Postgres |

**Guest to account.** Guests use browser local storage. On sign-in, missing favorites merge into the account. An existing account holding wins for the same coin. Alerts match by coin, direction and numeric USD target, preserving the account alert's status. Guest entries are cleared only after confirmation.

**Market refresh.** Portfolio and alerts reuse the market snapshot. The server combines concurrent requests for the same feed. Private account data and exchange credentials stay out of the shared market cache.

## Data freshness and limits

**Live** means a successful snapshot is within its freshness window. **Cached** keeps the last available data and its original timestamp visible during refreshes or upstream failures. Each feed has its own clock.

| Feed | Refresh window |
| --- | --- |
| Markets, global stats and extra favorite quotes | 2 minutes |
| Asset details and charts | 5 minutes |
| Trending, similar assets and exchange rate checks | 15 minutes |
| Category index | 24 hours |

- **Rate limits** — A CoinGecko HTTP 429 pauses requests across its feeds until `Retry-After` expires, with a 60-second fallback. The currency feed has a separate cooldown. A cold cache can leave data unavailable until retry.
- **Alerts** — Only a fresh snapshot while the terminal is open can trigger an alert. A crossing between refreshes can be missed. Cached or missing prices never trigger alerts.
- **Valuation** — Assets without a usable quote remain visible. Manual portfolio cost includes unpriced holdings, while valuation and returns use priced holdings only. Chart indicators count samples, whose duration varies by range.
- **Bitget history** — Automatic cost basis requires buy-only USDT fills reconciled with bills and balances within a 90-day window. Estimates use the current USDT rate. Incomplete history leaves automatic cost and profit or loss unavailable. A manual USD average is labeled separately.

## Security

- **Ownership** — The server derives the owner from the Auth.js session. `X-Account-Key` guards against stale tabs after account changes. Account mutations require same-origin JSON requests.
- **Exchange access** — The server sends only signed GET requests to Bitget for account information, Spot assets, fills and bills. Trading, transfers and withdrawals are unsupported. Detected write permissions and unsupported permission codes are rejected. Missing permission evidence requires explicit acknowledgement and remains marked unverified.
- **Credential storage** — The server encrypts exchange credentials with AES-256-GCM and records the key version for rotation. Disconnect deletes the encrypted connection and cascades to synced holdings and cost overrides. Revoke the key separately in Bitget.
- **Abuse controls** — Connection attempts are limited to five per account and twenty per IP every 15 minutes. Manual sync has a 60-second cooldown and respects longer provider limits. IP allowlisting may be impractical on Vercel when outbound addresses vary.

## Run locally

Use Node.js 22.14 or newer and npm. Guest mode works without an environment file.

```sh
git clone https://github.com/AerynnnSh/AlgoTerminal-Project.git
cd AlgoTerminal-Project
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). For optional integrations, see the [environment template](.env.example). Keep settings server-side and use separate development and production resources.

| Integration | Environment variables |
| --- | --- |
| Neon and GitHub sign-in | `DATABASE_URL`, `AUTH_SECRET`, `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET` |
| Explicit authentication origin when needed | `AUTH_URL` |
| Optional shared cache | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` |
| Bitget credential encryption | `EXCHANGE_CREDENTIAL_ENCRYPTION_KEY` (32 random bytes encoded as Base64) |
| Optional key rotation | `EXCHANGE_CREDENTIAL_KEY_VERSION`, `EXCHANGE_CREDENTIAL_PREVIOUS_KEYS` |

### Commands

| Command | Purpose |
| --- | --- |
| `npm run lint` / `npm run typecheck` | Run ESLint and TypeScript checks |
| `npm test` | Run the test suite, including disposable database tests |
| `npm run build` / `npm start` | Build and serve the production app locally |
| `npm audit` | Check dependency advisories |
| `npm run db:generate` | Generate a migration after an intentional schema change |
| `npm run db:migrate` | Apply pending migrations to a verified database target |

### Migrations and deployment

1. Follow the [account setup guide](docs/accounts.md) to register the GitHub callback and configure a pooled Neon connection for the app.
2. For a new database, review pending migrations and supply the direct Neon connection as `DATABASE_URL` only to the migration process. [Migration 0002](drizzle/0002_bitget_read_only.sql) has already been applied to the current production database. Do not rerun it as a release step.
3. Configure server settings in the intended Vercel environment and redeploy. Verify sign-in, favorites, manual holdings and alerts on the deployed domain.
4. After Phase 2B ships, follow the [Bitget review checklist](docs/bitget.md) with a dedicated read-only key. Compare balances, sync, reload, check a manual override, disconnect and revoke the test key.

## Roadmap

| Planned phase | Scope |
| --- | --- |
| 3 | Funding rates, open interest and heatmap |
| 4 | News and calendar |
| 5 | Whale alerts and IBIT tracker |
| Final polish | Accessibility, responsive layouts and performance review |

## License

No license has been selected yet.
