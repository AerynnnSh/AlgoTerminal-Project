import { sql } from "drizzle-orm";
import { check, numeric, bigint, boolean } from "drizzle-orm/pg-core";
import type { AdapterAccountType } from "next-auth/adapters";
import {
  index,
  uniqueIndex,
  uuid,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text("name"),
  email: text("email").unique(),
  emailVerified: timestamp("email_verified", { withTimezone: true }),
  image: text("image"),
});

const owner = () =>
  text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" });

export const accounts = pgTable(
  "accounts",
  {
    userId: owner(),
    type: text("type").$type<AdapterAccountType>().notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state"),
  },
  (t) => [
    primaryKey({ columns: [t.provider, t.providerAccountId] }),
    index("accounts_owner").on(t.userId),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    sessionToken: text("session_token").primaryKey(),
    userId: owner(),
    expires: timestamp("expires", { withTimezone: true }).notNull(),
  },
  (t) => [index("sessions_owner").on(t.userId)],
);

export const verificationTokens = pgTable(
  "verification_tokens",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: timestamp("expires", { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.identifier, t.token] })],
);

export const favorites = pgTable(
  "favorites",
  {
    userId: owner(),
    coinId: varchar("coin_id", { length: 125 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.coinId] })],
);
const coinColumn = () => varchar("coin_id", { length: 125 }).notNull();
export const holdings = pgTable(
  "holdings",
  {
    userId: owner(),
    coinId: coinColumn(),
    amount: numeric("amount").notNull(),
    average: numeric("average_usd").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.coinId] }),
    check("holding_coin", sql`${t.coinId} ~ '^[a-z0-9][a-z0-9_-]{0,124}$'`),
    check(
      "positive_amount",
      sql`${t.amount}>0 AND ${t.amount}<1e15 AND scale(${t.amount})<=14`,
    ),
    check(
      "positive_average",
      sql`${t.average}>0 AND ${t.average}<1e15 AND scale(${t.average})<=14`,
    ),
  ],
);
export const priceAlerts = pgTable(
  "price_alerts",
  {
    userId: owner(),
    coinId: coinColumn(),
    condition: text("condition").$type<"above" | "below">().notNull(),
    target: numeric("target_usd").notNull(),
    enabled: boolean("enabled").default(true).notNull(),
    triggered: bigint("triggered_at_ms", { mode: "number" }),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.coinId, t.condition, t.target] }),
    check("alert_coin", sql`${t.coinId} ~ '^[a-z0-9][a-z0-9_-]{0,124}$'`),
    check("alert_direction", sql`${t.condition} IN ('above','below')`),
    check(
      "positive_target",
      sql`${t.target}>0 AND ${t.target}<1e15 AND scale(${t.target})<=14`,
    ),
  ],
);

const millis = (name: string) => bigint(name, { mode: "number" });
export const exchangeConnections = pgTable(
  "exchange_connections",
  {
    id: uuid("id").primaryKey(),
    userId: owner(),
    exchange: text("exchange").notNull().default("bitget"),
    label: text("label").notNull().default("Bitget Spot"),
    ciphertext: text("ciphertext").notNull(),
    iv: text("iv").notNull(),
    authTag: text("auth_tag").notNull(),
    keyVersion: integer("key_version").notNull(),
    permissions: text("permissions").array().notNull(),
    connectedAt: millis("connected_at_ms").notNull(),
    syncedAt: millis("synced_at_ms").notNull(),
    retryAt: millis("retry_at_ms").notNull(),
    lastError: text("last_error"),
    syncFailed: boolean("sync_failed").notNull().default(false),
  },
  (t) => [
    uniqueIndex("one_exchange_per_owner").on(t.userId, t.exchange),
    check(
      "bitget_spot",
      sql`${t.exchange}='bitget' AND ${t.label}='Bitget Spot'`,
    ),
    check(
      "sealed_credential",
      sql`${t.keyVersion}>0 AND length(${t.iv})=16 AND length(${t.authTag})=24 AND length(${t.ciphertext}) BETWEEN 32 AND 4096`,
    ),
    check(
      "exchange_times",
      sql`${t.connectedAt}>0 AND ${t.syncedAt}>0 AND ${t.retryAt}>0`,
    ),
    check(
      "exchange_error_code",
      sql`${t.lastError} in ('invalid','clock','access','unsafe','limited','provider','history','key','incomplete')`,
    ),
  ],
);

export const exchangeHoldings = pgTable(
  "exchange_holdings",
  {
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => exchangeConnections.id, { onDelete: "cascade" }),
    coin: varchar("coin", { length: 32 }).notNull(),
    amount: numeric("amount").notNull(),
    costUsdt: numeric("cost_usdt"),
    averageUsd: numeric("manual_average_usd"),
  },
  (t) => [
    primaryKey({ columns: [t.connectionId, t.coin] }),
    check("exchange_coin", sql`${t.coin} ~ '^[A-Z0-9][A-Z0-9._-]{0,31}$'`),
    check(
      "exchange_balance",
      sql`${t.amount}>0 AND ${t.amount}<1e30 AND scale(${t.amount})<=24`,
    ),
    check("exchange_cost", sql`${t.costUsdt}>0 AND ${t.costUsdt}<1e33`),
    check(
      "exchange_override",
      sql`${t.averageUsd}>0 AND ${t.averageUsd}<1e15 AND scale(${t.averageUsd})<=14`,
    ),
  ],
);

// Shared fixed-window counters. Only digests are persisted, never raw IP addresses.
export const exchangeAttempts = pgTable(
  "exchange_attempts",
  {
    bucket: varchar("bucket", { length: 64 }).primaryKey(),
    until: millis("until_ms").notNull(),
    attempts: integer("attempts").notNull(),
  },
  (t) => [
    index("exchange_attempt_expiry").on(t.until),
    check("positive_attempts", sql`${t.attempts}>0`),
  ],
);
