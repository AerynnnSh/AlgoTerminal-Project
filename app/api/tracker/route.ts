import { accountServices } from "@/lib/server/auth";
import { trackerAccess } from "@/lib/server/trackerAccess";
import { dashboard } from "@/lib/provider";
import { changeBook, readBook } from "@/db/tracker";
import { validAction } from "@/lib/tracker";

const reply = (status: number, data: unknown = null) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
async function handle(request: Request) {
  try {
    const services = accountServices();
    const access = await trackerAccess(
      request,
      async () => services && (await services.auth())?.user?.id,
    );
    if (access.status !== 200) return reply(access.status);
    if (!services) return reply(401);
    const { userId } = access;
    if (request.method === "POST") {
      const cmd = await request.json().catch(() => null);
      if (!validAction(cmd)) return reply(400);
      const needMarket = ["add", "create", "evaluate"].includes(cmd.action);
      const market = needMarket ? await dashboard("market", null) : null;
      if (needMarket && !market?.data) return reply(503);
      if (
        cmd.action === "evaluate" &&
        (market?.error || !market?.expiresAt || market.expiresAt <= Date.now())
      )
        return reply(503);
      const status = await changeBook(
        services.db,
        userId,
        cmd,
        Array.isArray(market?.data) ? market.data : [],
        market?.updatedAt ?? 0,
      );
      if (status !== 200) return reply(status);
    }
    return reply(200, await readBook(services.db, userId));
  } catch {
    return reply(503);
  }
}
export const GET = handle;
export const POST = handle;
