import { sql } from "drizzle-orm";
import { check, numeric, bigint, boolean } from "drizzle-orm/pg-core";
import type { AdapterAccountType } from "next-auth/adapters";
import {
  index,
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
