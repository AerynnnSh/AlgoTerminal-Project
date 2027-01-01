import "server-only";
import { accountServices } from "@/lib/server/auth";
import { failure, handleExchange } from "@/lib/server/exchangeHandler";
import { keyRing } from "@/lib/server/exchangeVault";

export const runtime = "nodejs";
async function handle(request: Request) {
  try {
    const services = accountServices();
    if (!services) return failure("session", 401);
    return await handleExchange(request, {
      db: services.db,
      sessionUser: async () => (await services.auth())?.user?.id,
      keys: () => keyRing(process.env),
      development: process.env.NODE_ENV === "development",
      vercel: process.env.VERCEL === "1",
    });
  } catch {
    return failure("unavailable", 503);
  }
}
export const GET = handle;
export const POST = handle;
