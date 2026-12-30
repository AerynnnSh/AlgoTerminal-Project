import { accountServices } from "@/lib/server/auth";
import { listFavorites, mutateFavorites } from "@/db/favorites";

const reply = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });

export async function GET() {
  try {
    const services = accountServices();
    const userId = services && (await services.auth())?.user?.id;
    if (!services || !userId)
      return reply({ configured: !!services, signedIn: false });
    try {
      const ids = await listFavorites(services.db, userId);
      return reply({ configured: true, signedIn: true, ids });
    } catch {
      return reply(
        { configured: true, signedIn: true, error: "Favorites unavailable" },
        503,
      );
    }
  } catch {
    return reply({ error: "Account unavailable" }, 503);
  }
}

export async function POST(request: Request) {
  // Next can normalize the loopback hostname in request.url.
  const host = request.headers.get("host");
  if (
    !host ||
    request.headers.get("origin") !==
      `${new URL(request.url).protocol}//${host}` ||
    request.headers.get("content-type")?.split(";")[0] !== "application/json"
  ) {
    return reply({ error: "Expected same-origin JSON" }, 403);
  }
  try {
    const services = accountServices();
    const userId = services && (await services.auth())?.user?.id;
    if (!services || !userId) return reply({ error: "Sign in required" }, 401);
    const body = await request.json().catch(() => null);
    const status = await mutateFavorites(services.db, userId, body);
    if (status !== 200)
      return reply({ error: "Invalid favorite operation" }, status);
    return reply({ ids: await listFavorites(services.db, userId) });
  } catch {
    return reply({ error: "Could not update favorites" }, 503);
  }
}
