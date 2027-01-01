import { createHash } from "node:crypto";
import { and, eq, lt, lte, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import {
  exchangeConnections as connections,
  exchangeHoldings as holdings,
  exchangeAttempts as attempts,
} from "./schema.ts";
import type { Connection } from "../lib/exchange.ts";
import type { Snapshot } from "../lib/server/bitget.ts";
import type { Sealed } from "../lib/server/exchangeVault.ts";

export type Database = Pick<
  PgDatabase<PgQueryResultHKT>,
  "select" | "insert" | "update" | "delete" | "execute"
>;
export type Scope = { userId: string; id: string };
const owned = ({ userId, id }: Scope) =>
  and(
    eq(connections.userId, userId),
    eq(connections.id, id),
    eq(connections.exchange, "bitget"),
  );

export async function connection(
  db: Database,
  userId: string,
): Promise<Connection | null> {
  // Project the public fields explicitly. No credential columns in ordinary reads.
  const rows = await db
    .select({
      id: connections.id,
      label: connections.label,
      permissions: connections.permissions,
      connectedAt: connections.connectedAt,
      syncedAt: connections.syncedAt,
      retryAt: connections.retryAt,
      lastError: connections.lastError,
      syncFailed: connections.syncFailed,
      holding: {
        coin: holdings.coin,
        amount: holdings.amount,
        costUsdt: holdings.costUsdt,
        averageUsd: holdings.averageUsd,
      },
    })
    .from(connections)
    .leftJoin(holdings, eq(holdings.connectionId, connections.id))
    .where(
      and(eq(connections.userId, userId), eq(connections.exchange, "bitget")),
    )
    .orderBy(holdings.coin);
  if (!rows.length) return null;
  const first = rows[0];
  return {
    id: first.id,
    label: first.label,
    permissions: first.permissions,
    connectedAt: first.connectedAt,
    syncedAt: first.syncedAt,
    retryAt: first.retryAt,
    lastError: first.lastError as Connection["lastError"],
    syncFailed: first.syncFailed,
    holdings: rows.flatMap((r) => (r.holding ? [r.holding] : [])),
  };
}

const bucket = (subject: string) =>
  createHash("sha256").update(subject).digest("hex");
export async function connectLimit(
  db: Database,
  userId: string,
  ip: string,
  now = Date.now(),
) {
  const until = now + 15 * 60000;
  await db.delete(attempts).where(lte(attempts.until, now));
  for (const [subject, max] of [
    ["user:" + userId, 5],
    ["ip:" + ip, 20],
  ] as const) {
    const [row] = await db
      .insert(attempts)
      .values({ bucket: bucket(subject), until, attempts: 1 })
      .onConflictDoUpdate({
        target: attempts.bucket,
        set: { attempts: sql`${attempts.attempts}+1` },
        setWhere: lt(attempts.attempts, max),
      })
      .returning({ count: attempts.attempts });
    if (!row) {
      const [limit] = await db
        .select({ until: attempts.until })
        .from(attempts)
        .where(eq(attempts.bucket, bucket(subject)));
      return limit?.until ?? until;
    }
  }
  return null;
}
export async function pauseConnect(
  db: Database,
  userId: string,
  retryAt: number,
) {
  const [row] = await db
    .update(attempts)
    .set({ attempts: 5, until: sql`greatest(${attempts.until}, ${retryAt})` })
    .where(eq(attempts.bucket, bucket("user:" + userId)))
    .returning({ until: attempts.until });
  return row?.until ?? retryAt;
}
export async function claimSync(db: Database, scope: Scope, now: number) {
  const [row] = await db
    .update(connections)
    .set({ retryAt: now + 60000 })
    .where(and(owned(scope), lte(connections.retryAt, now)))
    .returning({
      iv: connections.iv,
      ciphertext: connections.ciphertext,
      authTag: connections.authTag,
      keyVersion: connections.keyVersion,
      retryAt: connections.retryAt,
    });
  return row;
}
export async function syncFailed(
  db: Database,
  scope: Scope,
  claim: number,
  lastError: string,
  retryAt: number,
) {
  await db
    .update(connections)
    .set({ lastError, retryAt, syncFailed: true })
    .where(and(owned(scope), eq(connections.retryAt, claim)));
}

// One PostgreSQL statement works with Neon's HTTP driver. Only rows authorized
// by the parent write can be inserted, pruned or refreshed. A stale sync cannot
// resurrect a disconnected account or overwrite a later sync.
export async function saveSnapshot(
  db: Database,
  scope: Scope,
  sealed: Sealed,
  snapshot: Snapshot,
  claim?: number,
) {
  const { id, userId } = scope;
  const { ciphertext, iv, authTag, keyVersion } = sealed;
  const { permissions, syncedAt, lastError, rows } = snapshot;
  const retryAt = Date.now() + Math.max(60000, snapshot.wait);
  const codes = sql`ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(permissions)}::jsonb))`;
  const parent =
    claim === undefined
      ? sql`
 INSERT INTO exchange_connections (id,user_id,ciphertext,iv,auth_tag,key_version,permissions,connected_at_ms,synced_at_ms,retry_at_ms,last_error)
 VALUES (${id},${userId},${ciphertext},${iv},${authTag},${keyVersion},${codes},${Date.now()},${syncedAt},${retryAt},${lastError})
 ON CONFLICT (user_id, exchange) DO NOTHING RETURNING id`
      : sql`
 UPDATE exchange_connections SET sync_failed=false,
 ciphertext=${ciphertext},iv=${iv},auth_tag=${authTag},key_version=${keyVersion},permissions=${codes},synced_at_ms=${syncedAt},retry_at_ms=${retryAt},last_error=${lastError}
 WHERE id=${id} AND user_id=${userId} AND exchange='bitget' AND retry_at_ms=${claim} RETURNING id`;
  const result = (await db.execute(sql`
 WITH parent AS (${parent}),
 incoming AS (
 SELECT parent.id, r.* FROM parent CROSS JOIN jsonb_to_recordset(${JSON.stringify(rows)}::jsonb)
 AS r(coin text, amount numeric, "costUsdt" numeric)
 ), pruned AS (
 DELETE FROM exchange_holdings h USING parent p WHERE h.connection_id=p.id
 AND NOT EXISTS (SELECT 1 FROM incoming i WHERE i.coin=h.coin)
 ), refreshed AS (
 INSERT INTO exchange_holdings AS h (connection_id,coin,amount,cost_usdt)
 SELECT id,coin,amount,"costUsdt" FROM incoming
 ON CONFLICT (connection_id,coin) DO UPDATE SET
 amount=excluded.amount, cost_usdt=excluded.cost_usdt,
 manual_average_usd=CASE WHEN h.amount=excluded.amount THEN h.manual_average_usd END
 ) SELECT id FROM parent`)) as { rows: unknown[] };
  return result.rows.length === 1;
}

export async function setAverage(
  db: Database,
  scope: Scope,
  coin: string,
  amount: string,
  averageUsd: string | null,
) {
  const rows = await db
    .update(holdings)
    .set({ averageUsd })
    .where(
      and(
        eq(holdings.connectionId, scope.id),
        eq(holdings.coin, coin),
        eq(holdings.amount, amount),
        sql`exists (${db.select({ id: connections.id }).from(connections).where(owned(scope))})`,
      ),
    )
    .returning({ coin: holdings.coin });
  return rows.length === 1;
}
export async function disconnect(db: Database, scope: Scope) {
  const rows = await db
    .delete(connections)
    .where(owned(scope))
    .returning({ id: connections.id });
  return rows.length === 1;
}
