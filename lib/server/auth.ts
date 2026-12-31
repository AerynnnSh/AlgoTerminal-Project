import "server-only";
import { createHash } from "node:crypto";
import NextAuth from "next-auth";
import GitHub from "next-auth/providers/github";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import { drizzle } from "drizzle-orm/neon-http";
import { users, accounts, sessions, verificationTokens } from "@/db/schema";
import { authConfigured } from "./config";

function initialize() {
  const db = drizzle(process.env.DATABASE_URL!);
  const { auth, handlers } = NextAuth({
    adapter: DrizzleAdapter(db, {
      usersTable: users,
      accountsTable: accounts,
      sessionsTable: sessions,
      verificationTokensTable: verificationTokens,
    }),
    // GitHub is only an identity provider. Skip persisting provider tokens.
    providers: [GitHub({ account: () => ({}) })],
    session: { strategy: "database" },
    callbacks: {
      session({ session, user }) {
        return { user: { id: user.id }, expires: session.expires };
      },
    },
    // Do not log provider responses, query parameters or database errors.
    logger: { error: () => console.error("Authentication request failed.") },
  });
  return { db, auth, handlers };
}

let services: ReturnType<typeof initialize> | undefined;
export function accountServices() {
  if (!authConfigured(process.env)) return null;
  return (services ??= initialize());
}
// A version tag guards against writing from a tab left open across account changes.
// It never selects a user or authorizes a request.
export function accountTag(userId: string) {
  return '"' + createHash("sha256").update(userId).digest("hex") + '"';
}
