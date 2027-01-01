# Public market analytics

## Funding and open interest

The server selects the first 40 CoinGecko market rows. Only the first occurrence of an uppercase alphanumeric ticker can match an exact USDT perpetual. USDT itself is excluded. No multiplier, wrapped-token or renamed-token aliases are guessed. Tickers cannot guarantee identity across venues. Rows without coverage stay visible with dashes.

Binance USDⓈ-M supplies the premium index, adjusted funding intervals, open interest, hourly OI history and global account ratio. A failed primary or missing funding or OI coverage activates the composite. OKX supplies USDT swap OI, hourly history and contract account ratios. Bitget supplies USDT futures funding and a second OI source. Mixed rows label the venue below each value. OI changes always come from the venue supplying OI. The snapshot timestamp is the oldest contributing fetch. Spot prices and changes use a separate CoinGecko timestamp.

Binance and Bitget base quantities are multiplied by mark price and CoinGecko’s USDT/USD quote. OKX supplies USD directly. Missing conversions are unavailable. OI changes compare base quantities exactly 24 hours apart using hourly samples. Only the first 25 market rows are eligible for history and ratio enrichment. Long share is ratio divided by one plus ratio. An 8h equivalent uses linear scaling of the native interval for sorting, thresholds and signals. Signals describe heuristics, not verified trader actions.

The existing process cache and optional Upstash share five-minute snapshots per venue, including retry deadlines and stale data on failure. Newly ranked symbols may lack coverage until the next refresh. Requests are public GETs with a bounded time budget. The connector never uses private exchange credentials.
