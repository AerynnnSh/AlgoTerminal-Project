# Public market analytics

## Funding and open interest

The server selects the first 40 CoinGecko market rows. Only the first occurrence of an uppercase alphanumeric ticker can match an exact USDT perpetual. USDT itself is excluded. No multiplier, wrapped-token or renamed-token aliases are guessed. Tickers cannot guarantee identity across venues. Rows without coverage stay visible with dashes.

Binance USDⓈ-M supplies the premium index, adjusted funding intervals, open interest, hourly OI history and global account ratio. A failed primary or missing funding or OI coverage activates the composite. OKX supplies USDT swap OI, hourly history and contract account ratios. Bitget supplies USDT futures funding and a second OI source. Mixed rows label the venue below each value. OI changes always come from the venue supplying OI. The snapshot timestamp is the oldest contributing fetch. Spot prices and changes use a separate CoinGecko timestamp.

Binance and Bitget base quantities are multiplied by mark price and CoinGecko’s USDT/USD quote. OKX supplies USD directly. Missing conversions are unavailable. OI changes compare base quantities exactly 24 hours apart using hourly samples. Only the first 25 market rows are eligible for history and ratio enrichment. Long share is ratio divided by one plus ratio. An 8h equivalent uses linear scaling of the native interval for sorting, thresholds and signals. Signals describe heuristics, not verified trader actions.

The existing process cache and optional Upstash share five-minute snapshots per venue, including retry deadlines and stale data on failure. Newly ranked symbols may lack coverage until the next refresh. Requests are public GETs with a bounded time budget. The connector never uses private exchange credentials.

## Heatmap and sector rotation

The squarified map includes positive market caps from the existing top 100. The color scale saturates at ±10% daily or ±25% weekly. Missing moves use the neutral shade. Small tiles keep accessible labels and detail links.

The category endpoint supplies the IDs for 14 sectors and their leading coins. The server looks up the union of leader IDs in one additional batch. Both feeds use the same CoinGecko cooldown and 15-minute freshness window. A missing or failed leader lookup leaves those links out. Category moves reflect total capitalization, including supply changes. The ranking excludes unknown moves when selecting strongest and weakest.
