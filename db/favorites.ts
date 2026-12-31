import { and, eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { favorites } from "./schema.ts";
import { parseMutation } from "../lib/favorites.ts";

type Database = Pick<
  PgDatabase<PgQueryResultHKT>,
  "select" | "insert" | "delete"
>;

export async function listFavorites(db: Database, userId: string) {
  const rows = await db
    .select({ coinId: favorites.coinId })
    .from(favorites)
    .where(eq(favorites.userId, userId))
    .orderBy(favorites.createdAt, favorites.coinId);
  return rows.map((row) => row.coinId);
}

// sessionUserId is supplied exclusively by the server's auth() result.
export async function mutateFavorites(
  db: Database,
  sessionUserId: string | null,
  body: unknown,
) {
  if (!sessionUserId) return 401;
  const mutation = parseMutation(body);
  if (!mutation) return 400;
  if (mutation.action === "remove") {
    await db
      .delete(favorites)
      .where(
        and(
          eq(favorites.userId, sessionUserId),
          eq(favorites.coinId, mutation.coinId),
        ),
      );
  } else {
    const ids = mutation.action === "merge" ? mutation.ids : [mutation.coinId];
    await db
      .insert(favorites)
      .values(ids.map((coinId) => ({ userId: sessionUserId, coinId })))
      .onConflictDoNothing();
  }
  return 200;
}
