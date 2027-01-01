# Bitget Spot setup and review

Phase 2B supports one Bitget Classic Spot connection per signed-in GitHub account. The fixed label is **Bitget Spot**. The manual portfolio remains independent, even if both sources contain the same asset. Only connect a key you own. The connector needs no exchange credentials in project configuration.

## Owner checklist

1. Review the source, mock tests, environment design and [migration 0002](../drizzle/0002_bitget_read_only.sql) before release. Confirm migrations 0000 and 0001 are recorded on the intended Neon branch. Check the target and restore point. Test on an isolated development database with synthetic data first.
2. After approval, use the [trusted migration process](accounts.md) with the direct URL for the intended target, then run `npm run db:migrate` once for pending migrations. Verify the three new tables. Do not replay earlier SQL or run a schema reset. The app continues to use the pooled connection.
3. Prepare the server-only settings below separately for local development and Vercel Production. Use different keys and isolated databases for different environments. Keep production secrets out of previews. Restart the local server or redeploy after configuration changes.
4. Review the deployed revision and the production callback domain. Confirm guest users cannot access the connection form. Verify that signing in without exchange settings still allows manual holdings and alerts.
5. Only after review and deployment, create a dedicated **read-only** key in the owner's Bitget account. Disable every write capability, including trading, transfers and withdrawals. Restrict the IP allowlist to the actual server egress address if stable. Do not assume every serverless deployment has fixed egress. If access is denied, verify account mode, read scopes and IP configuration.
6. On the intended HTTPS deployment, sign in via GitHub and open **Portfolio → Bitget Spot**. Verify the origin before entering credentials. Check the permission message, compare balances against Bitget, switch currency, reload, then sync again after cooldown. Verify another account cannot see these balances.
7. Test a manual cost override and confirm disconnect removes the connection and its rows after reload. Confirm the manual portfolio remains. Delete the test key in Bitget separately.

Do not send credentials through chat, support tickets or screenshots. Keep request and response body logging, header capture, analytics form capture and session replay off for these routes. Review any infrastructure or monitoring added outside this repository.

## Server-only environment

Use a private secret manager or an ignored local settings file for development. In Vercel, scope the following variables to Production. Never add a public prefix or put a real value in the repository.

| Name | Purpose |
| --- | --- |
| `EXCHANGE_CREDENTIAL_ENCRYPTION_KEY` | Required for connect and sync. Generate 32 cryptographically random bytes in a trusted secret manager and store the standard padded Base64 encoding. Keep separate from Neon, Auth.js, Redis and the Bitget key. |
| `EXCHANGE_CREDENTIAL_KEY_VERSION` | Positive integer for the active key. Defaults to version 1. |
| `EXCHANGE_CREDENTIAL_PREVIOUS_KEYS` | Optional during rotation. JSON object mapping older decimal version numbers to their Base64 keys. Leave unset initially. |

Use independent encryption material. Never reuse `AUTH_SECRET`. Missing or malformed key settings disable connect and sync. With a migrated database, reading saved balances and disconnecting remain possible even when the key is unavailable.

### Storage and rotation

The server encrypts the API key, secret and passphrase together using [Node AES-256-GCM](https://nodejs.org/api/crypto.html) with a fresh random 12-byte IV and a 16-byte authentication tag. Authenticated context binds the ciphertext to Bitget, the application user, connection UUID and key version. Only a claimed manual sync opens the encrypted record. Temporary plaintext buffers are cleared where possible. JavaScript strings and runtime copies cannot be guaranteed to be erased immediately.

- `exchange_connections` stores the encrypted envelope, version, label, allowlisted permission codes, timestamps, cooldown and a bounded error code. Public reads select only display metadata and holdings.
- `exchange_holdings` stores positive balances, eligible USDT acquisition totals and optional manual USD averages. The database applies the snapshot in one statement. A user deletion cascades to connections and positions. Disconnect removes the live database rows. Database backups follow the owner's retention policy.
- `exchange_attempts` stores hashed counter identifiers and expirations. Connect is limited to five attempts per account and twenty per IP per 15-minute window. Expired rows are removed on subsequent attempts. The trusted IP source on Vercel is [x-vercel-forwarded-for](https://vercel.com/docs/headers/request-headers). Outside Vercel or without a usable address, requests share one conservative network bucket.

For rotation, retain the existing key in the previous-keys map under its current version. Generate a fresh active key and increment the version. Deploy all three settings together. A successful manual sync reseals older credentials with the new key. Check counts grouped by `key_version` before retiring an older key. Inactive accounts need to sync or disconnect. Keep recovery copies separate from the database, including for retained backups. If a key is lost, affected users can disconnect and reconnect. If compromise is suspected, revoke the exchange keys at Bitget.

## Request boundary

The browser uses same-origin JSON POST to `/api/bitget` over HTTPS or loopback HTTP in development. Credentials are submitted once on connect. Only connection identifiers and the requested changes are sent for subsequent actions. The server derives ownership from the Auth.js session and checks `X-Account-Key` for stale tabs. GET reads stored data only. Responses are private and uncached. The app stores no exchange secrets in browser storage. Password managers may apply their own settings even with autocomplete disabled.

The server sends only GET requests to the fixed Bitget API host, with redirects disabled. The [Bitget REST guide](https://www.bitget.com/docs/classic/rest-api) specifies millisecond timestamps, HMAC-SHA256 and Base64 signing over the method and exact request path including the query.

| Official Classic Spot endpoint | Use |
| --- | --- |
| [`/api/v2/spot/account/info`](https://www.bitget.com/legacy-docs/classic/spot/account/Get-Account-Info) | Authenticate and check the authorities on connect and every sync. |
| [`/api/v2/spot/account/assets`](https://www.bitget.com/legacy-docs/classic/spot/account/Get-Account-Assets) | Read held assets. Add available, frozen and locked quantities. Restricted availability is not added again. |
| [`/api/v2/spot/trade/fills`](https://www.bitget.com/legacy-docs/classic/spot/trade/Get-Fills) | Read up to 100 recent fills across symbols. |
| [`/api/v2/spot/account/bills`](https://www.bitget.com/legacy-docs/classic/spot/account/Get-Account-Bills) | Check up to 500 ledger entries for transfers and unexplained inventory. |

Only documented read codes are accepted. For example, `stor` permits spot trade reads while `stow`, `wtow` and `wwow` are rejected. Unknown codes also fail closed. A missing or empty authority list on an otherwise valid account response is explicitly **unverified**. The form requires advance confirmation of read-only restrictions and consent to this possibility. Cancel if unsure. A failed account check stops the sync. The app does not test access by attempting a write.

## Interpreting the numbers

- Sync runs on connect and on demand. There is no background exchange polling. The server enforces a 60-second cooldown and respects longer rate-limit delays. On a failed balance refresh the old snapshot keeps its timestamp. A partial sync may update balances while withholding automatic costs. Only categorized [Bitget errors](https://www.bitget.com/legacy-docs/classic/spot/error-code/restapi) reach the UI. For timestamp errors, check the server clock.
- The displayed balance time is when the server fetched balances. Prices have their own Live or Cached status and time. The app uses a unique case-insensitive ticker match in the existing top 100 snapshot. Missing, duplicate or invalid quotes stay unpriced and outside totals. Tickers alone cannot prove token identity. Check renamed assets against the exchange.
- Automatic cost is a conservative estimate. Both history windows cover at most 90 days. A full page, unsupported fee, sale, transfer, missing order, deposit, unexplained opening balance or quantity mismatch prevents automatic attribution. The supported case is buy-only USDT fills whose net quantities, fees and account bills reconcile from zero to the current balance. Older inventory generally needs a manual basis.
- The original purchase total is in USDT. Displayed cost and unrealized PnL use the **current** USDT/USD market quote and, for IDR, the current USD/IDR conversion. If the required quote is missing, the corresponding result is unavailable. These estimates do not reconstruct historical FX or tax lots.
- **Set basis** stores an average USD cost per unit and labels it as a manual override. Clear the field to remove it. A changed quantity or removed coin clears the override. Review it after any activity that returns the quantity to its previous level.

Only Classic Spot is supported. Unified Trading Accounts, margin, derivatives, transfers and exchange order management are outside this release. Offline tests use synthetic credentials, a mock transport and disposable PostgreSQL. Live compatibility still requires the owner's post-deployment checks.
