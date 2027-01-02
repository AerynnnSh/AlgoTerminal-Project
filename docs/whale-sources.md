# Whale Alerts data sources

The server reads Ethereum mainnet through the [public dRPC endpoint](https://drpc.org/docs/ethereum-api) and [DefiLlama contract prices](https://docs.llama.fi/list-your-project/how-to-request-token-pricing). No extra environment variables, API keys, migrations or paid plans are required. Blockscout links still open the explorer. The feed no longer calls its REST API.

## What the sample measures

- Both Ethereum scans start two blocks behind the reported head to reduce reorg risk. This does not guarantee finality.
- The ERC-20 scanner sends six consecutive [eth_getLogs](https://drpc.org/docs/ethereum-api/eventlogs/eth_getLogs) queries of 100 blocks each. Every query filters by the 25 Ethereum contracts in `lib/server/watchlist.ts`, the Transfer signature and the curated sender addresses in `lib/server/ethereum.ts`. The server validates logs again, including the sender, recipient and contract. A candidate count is before pricing and threshold checks.
- Address labels are a limited manual list. Each entry includes an Etherscan label number. For example, [Coinbase 10](https://etherscan.io/address/0xa9d1e08c7793af67e9d92fe308d5697fb81d3e43) is a distribution contract. A withdrawal goes to an address outside this list. Unrecognized exchanges and deposit wallets can be misclassified. A withdrawal alone does not establish a purchase.
- A single DefiLlama request prices the watchlist by contract when there are candidates. Quotes older than one hour or with inconsistent decimals are excluded. For withdrawals of at least USD 50,000 the server checks the block hash and time and reads current ERC-20 total supply via eth_call. Price and supply reflect scan time.
- For native ETH the server reads 16 recent blocks with transactions. It checks the receipt and block hash of each candidate above USD 1 million using the CoinGecko price snapshot. Failed transactions, contract creation, internal calls, self-transfers and zero or burn addresses are excluded. BTC keeps its own independent providers.
- Each sample is cached for ten minutes in process and optionally in Upstash. The rolling 24-hour history merges observed events only, up to 200 withdrawals and 100 native transfers in the combined view. Scans run on demand. Even continuous polling can miss blocks, particularly for native ETH.

## Operating limits

The [dRPC terms](https://drpc.org/terms-of-use) apply. Shared public service can throttle or restrict access. The application spaces requests by at least 250 ms within each scan, uses a five-second request timeout and allows one retry per scan for transient failures. Overall budgets are 40 seconds for ERC-20 and 26 seconds for native ETH after the price lookup. A rate limit stops that scan and uses Retry-After where available. A failed refresh retains the last successful timestamp and displays Cached. With no previous sample the UI reports the problem.

For Preview verification, open /whales and compare the two scan timestamps, block counts and sources with /api/whales and /api/transfers?chain=ETH. Check that a successful scan with no qualifying events differs from a restricted or failed scan. Inspect the BTC tab independently.
