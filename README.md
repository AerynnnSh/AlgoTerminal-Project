# 📈 AlgoTerminal | Built with ❤️ by AerynnnSh :3

> A real-time crypto market analytics dashboard built with Next.js 16, TypeScript, and Recharts.

![Project Banner](img/banner.png) 

## 🔗 Live Demo
🚀 **[View Live Demo](https://algoterminal.vercel.app)**

## ✨ Key Features

### 📊 Advanced Technical Charting
- **Two chart modes:** Gradient **area** chart and custom **candlestick** rendering (built on Recharts range bars).
- **Timeframes:** 1D, 7D, 1M, 3M, 1Y, and MAX, fetched through an internal proxy with per-range caching.
- **Indicators:** SMA 20, SMA 50, EMA 50, and Bollinger Bands (20, 2) overlaid on the price chart.
- **Sub-panels:** Volume bars (colored by candle direction), RSI-14, and MACD 12/26/9.
- **Signal summary:** Trend, momentum, and volatility readouts derived from the active series.
- **Deep links:** `?cur=idr&tf=90&view=candle&ind=sma20,bb,rsi,macd` reproduces the exact chart state.

### ⚡ Live Data Pipeline
- **Server-Sent Events:** The browser never calls CoinGecko directly. A server route polls with cache and retry, then pushes snapshots over SSE (`/api/stream`).
- **Shared snapshot:** All tabs share one poller per currency, so extra tabs do not multiply upstream requests.
- **Rate-limit hardening:** Memory cache with per-endpoint TTL, request coalescing, stale-while-error fallback, and a global cooldown after a `429`. Set `COINGECKO_API_KEY` in `.env.local` to lift the public limit.
- **Global Market Snapshot:** Total market cap, 24h volume, BTC/ETH dominance, and top gainers/losers.

### 🛠 Tools & Utilities
- **Scenario Simulator:** A built-in Profit Calculator to simulate investment returns based on future price targets.
- **Real-Time Search:** Instant filtering of assets by Name or Symbol without API refetching.
- **Watchlist System:** Save favorite coins locally (LocalStorage persistence) and sync them to Supabase when signed in.
- **Multi-Currency Display:** USD, IDR, EUR, GBP, and JPY across the table, detail page, and calculator.

### ⚡ Performance & UX
- **Server-Side Rendering (SSR):** Optimized initial load with Next.js App Router.
- **Loading Skeletons:** Zero layout shifts during data fetching.
- **Responsive Design:** Fully optimized for Desktop, Tablet, and Mobile.
- **Dark/Light Mode:** Theme-aware UI components.
- **Sanitized Content:** Coin descriptions are filtered through a tag allow-list before rendering.

## 🏗 Tech Stack

- **Framework:** Next.js 16 (App Router)
- **Language:** TypeScript
- **Styling:** Tailwind CSS v4
- **Visualization:** Recharts
- **State:** Zustand (with persist)
- **Auth & Storage:** Supabase
- **Data Source:** CoinGecko Public API
- **Icons:** Lucide React
- **Date Handling:** date-fns

## 🚀 Getting Started

1. **Clone the repository**
   ```bash
   git clone [https://github.com/username/algoterminal.git](https://github.com/username/algoterminal.git)

2. **Install dependencies**
   ```bash
   npm install
   # or
   yarn install

3. **Run the development server**
   ```bash
   npm run dev

4. **Open your browser** Navigate to http://localhost:3000

### Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | yes | Supabase project URL (auth + watchlist sync) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | Supabase anon key |
| `COINGECKO_API_KEY` | no | Demo API key; raises the public rate limit |

## 🧠 Algo Logic Highlight
All technical indicators live in `lib/indicators.ts` and share one contract: same-length arrays where `null` marks "not enough data yet", so the chart never draws fake lines. The EMA seed uses the SMA of the first period (standard practice) instead of starting from the first tick:

  ```ts
  export function ema(values: number[], period: number): Series {
    const k = 2 / (period + 1);
    let prev = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
    out[period - 1] = prev;

    for (let i = period; i < values.length; i++) {
      prev = values[i] * k + prev * (1 - k);
      out[i] = prev;
    }
    return out;
  }
  ```

