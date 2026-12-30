// Server-Sent Events: semua tab berbagi satu snapshot (lib/snapshot.ts),
// jadi jumlah request ke CoinGecko tidak bertambah per koneksi.

import { getUpstreamStatus } from "@/lib/api";
import { getSnapshot } from "@/lib/snapshot";
import { isCurrencyCode, type CurrencyCode } from "@/lib/currency";

export const runtime = "nodejs";
export const revalidate = 0;

// Snapshot katalog (rank, market cap, stats global). Harga per detik datang
// dari Binance WebSocket di browser, bukan dari sini.
const INTERVAL_MS = 60_000;

function readCurrency(request: Request): CurrencyCode {
  const raw = new URL(request.url).searchParams.get("currency");
  return isCurrencyCode(raw) ? raw : "usd";
}

export async function GET(request: Request) {
  const currency = readCurrency(request);
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const timers: { tick?: ReturnType<typeof setInterval>; beat?: ReturnType<typeof setInterval> } = {};

      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
          );
        } catch {
          closed = true;
        }
      };

      const pump = async () => {
        const snapshot = await getSnapshot(currency);

        if (!snapshot.coins) {
          const status = getUpstreamStatus();
          send("error", {
            message: "RATE_LIMIT",
            retryInMs: status.retryInMs,
          });
          return;
        }

        send("tick", snapshot);
      };

      const cleanup = () => {
        closed = true;
        if (timers.tick) clearInterval(timers.tick);
        if (timers.beat) clearInterval(timers.beat);
        try {
          controller.close();
        } catch {
          // sudah tertutup
        }
      };

      request.signal.addEventListener("abort", cleanup);

      await pump();
      timers.tick = setInterval(pump, INTERVAL_MS);
      timers.beat = setInterval(
        () => send("ping", { t: Date.now() }),
        20_000,
      );
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
