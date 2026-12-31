import { eq, and, isNull, or } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { holdings as h, priceAlerts as a } from "./schema.ts";
import {
  evaluate,
  validAction,
  type Book,
  type AlertRule,
  type Quote,
} from "../lib/tracker.ts";

type Database = Pick<
  PgDatabase<PgQueryResultHKT>,
  "select" | "insert" | "update" | "delete"
>;
export async function readBook(db: Database, userId: string): Promise<Book> {
  const [holdings, alerts] = await Promise.all([
    db
      .select({ coinId: h.coinId, amount: h.amount, average: h.average })
      .from(h)
      .where(eq(h.userId, userId))
      .orderBy(h.coinId),
    db
      .select({
        coinId: a.coinId,
        target: a.target,
        condition: a.condition,
        enabled: a.enabled,
        triggered: a.triggered,
      })
      .from(a)
      .where(eq(a.userId, userId))
      .orderBy(a.coinId, a.target, a.condition),
  ]);
  return { holdings, alerts };
}

const match = (item: AlertRule) =>
  and(
    eq(a.coinId, item.coinId),
    eq(a.condition, item.condition),
    eq(a.target, item.target),
  );
export async function changeBook(
  db: Database,
  userId: string | null,
  cmd: unknown,
  quotes: Quote[] = [],
  updatedAt = 0,
) {
  if (!userId) return 401;
  if (!validAction(cmd)) return 400;
  const own = eq(a.userId, userId);
  switch (cmd.action) {
    case "merge": {
      // Historical guest positions may have left the top 100. Never use their IDs to fetch prices.
      const { holdings, alerts } = cmd.guest;
      if (holdings.length)
        await db
          .insert(h)
          .values(holdings.map((row) => ({ ...row, userId })))
          .onConflictDoNothing();
      if (alerts.length)
        await db
          .insert(a)
          .values(alerts.map((row) => ({ ...row, userId })))
          .onConflictDoNothing();
      break;
    }
    case "evaluate": {
      if (!updatedAt) return 503;
      const { alerts } = await readBook(db, userId);
      const hits = evaluate(
        alerts.filter((x) => !x.triggered),
        quotes,
        updatedAt,
      ).filter((x) => x.triggered);
      if (hits.length)
        await db
          .update(a)
          .set({ triggered: updatedAt })
          .where(
            and(
              own,
              eq(a.enabled, true),
              isNull(a.triggered),
              or(...hits.map(match)),
            ),
          );
      break;
    }
    case "add":
    case "create": {
      const id = "holding" in cmd ? cmd.holding.coinId : cmd.alert.coinId;
      if (!quotes.some((q) => q.id === id)) return 422;
      const inserted =
        "holding" in cmd
          ? await db
              .insert(h)
              .values({ ...cmd.holding, userId })
              .onConflictDoNothing()
              .returning({ id: h.coinId })
          : await db
              .insert(a)
              .values({ ...cmd.alert, userId })
              .onConflictDoNothing()
              .returning({ id: a.coinId });
      if (!inserted.length) return 409;
      break;
    }
    case "toggle":
      await db
        .update(a)
        .set({ enabled: !cmd.alert.enabled })
        .where(and(own, match(cmd.alert), isNull(a.triggered)));
      break;
    case "delete":
      await db.delete(a).where(and(own, match(cmd.alert)));
      break;
    case "edit":
    case "remove": {
      const { coinId, amount, average } = cmd.holding;
      const where = and(eq(h.userId, userId), eq(h.coinId, coinId));
      if (cmd.action === "remove") await db.delete(h).where(where);
      else if (
        !(
          await db
            .update(h)
            .set({ amount, average })
            .where(where)
            .returning({ id: h.coinId })
        ).length
      )
        return 409;
    }
  }
  return 200;
}
