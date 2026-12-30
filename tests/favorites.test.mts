import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import { users, accounts, sessions, verificationTokens } from "../db/schema.ts";
import { listFavorites, mutateFavorites } from "../db/favorites.ts";
import { authConfigured } from "../lib/server/config.ts";
import {
  additions,
  batchSize,
  guestIds,
  parseMutation,
} from "../lib/favorites.ts";

test("guest mode needs no configuration, incomplete settings never enable OAuth", () => {
  assert.equal(authConfigured({}), false);
  const keys = [
    "DATABASE_URL",
    "AUTH_SECRET",
    "AUTH_GITHUB_ID",
    "AUTH_GITHUB_SECRET",
  ];
  const present = Object.fromEntries(keys.map((k) => [k, "present"]));
  assert.equal(authConfigured(present), true);
  for (const key of keys)
    assert.equal(authConfigured({ ...present, [key]: " " }), false);
});

test("preserve existing guest storage and only merge new valid coins", () => {
  const ids = guestIds(
    JSON.stringify({
      state: { savedIds: ["bitcoin", "bitcoin", false, "ethereum", "bad id"] },
      version: 0,
    }),
  );
  assert.deepEqual(ids, ["bitcoin", "ethereum"]);
  assert.deepEqual(additions(ids, ["ethereum", "solana"]), ["bitcoin"]);
  assert.deepEqual(additions(ids, ids), []);
  assert.deepEqual(guestIds(null), []);
});

test("only explicit coin operations are accepted", () => {
  for (const invalid of [
    null,
    [],
    {},
    { action: "add", coinId: "" },
    { action: "remove", coinId: 123 },
    { action: "merge", ids: ["bitcoin", null] },
    { action: "merge", ids: Array(batchSize + 1).fill("bitcoin") },
    { action: "add", coinId: "bitcoin", userId: "other" },
  ])
    assert.equal(parseMutation(invalid), null);
  assert.deepEqual(
    parseMutation({ action: "merge", ids: ["bitcoin", "bitcoin"] }),
    { action: "merge", ids: ["bitcoin"] },
  );
});

test("generated migrations, Auth.js adapter, account isolation and session removal in disposable PostgreSQL", async () => {
  const client = new PGlite();
  try {
    const db = drizzle(client);
    await migrate(db, { migrationsFolder: "./drizzle" });
    await migrate(db, { migrationsFolder: "./drizzle" });
    const adapter = DrizzleAdapter(db, {
      usersTable: users,
      accountsTable: accounts,
      sessionsTable: sessions,
      verificationTokensTable: verificationTokens,
    });
    const first = await adapter.createUser!({
      id: "",
      email: "one@example.invalid",
      emailVerified: null,
    });
    const second = await adapter.createUser!({
      id: "",
      email: "two@example.invalid",
      emailVerified: null,
    });
    assert.notEqual(first.id, second.id);
    const account = { provider: "github", providerAccountId: "local-fixture" };
    await adapter.linkAccount!({ ...account, type: "oauth", userId: first.id });
    assert.equal((await adapter.getUserByAccount!(account))?.id, first.id);
    const sessionToken = crypto.randomUUID();
    await adapter.createSession!({
      userId: first.id,
      sessionToken,
      expires: new Date(Date.now() + 60000),
    });
    const session = await adapter.getSessionAndUser!(sessionToken);
    assert.equal(session?.user.id, first.id);
    const body = { action: "merge", ids: ["bitcoin", "bitcoin", "ethereum"] };
    assert.equal(await mutateFavorites(db, null, body), 401);
    assert.deepEqual(await listFavorites(db, first.id), []);
    for (let i = 0; i < 2; i++)
      assert.equal(await mutateFavorites(db, first.id, body), 200);
    assert.deepEqual(await listFavorites(db, first.id), [
      "bitcoin",
      "ethereum",
    ]);
    assert.deepEqual(await listFavorites(db, second.id), []);
    const remove = { action: "remove", coinId: "bitcoin" };
    assert.equal(
      await mutateFavorites(db, second.id, { ...remove, userId: first.id }),
      400,
    );
    await mutateFavorites(db, second.id, { action: "add", coinId: "bitcoin" });
    await mutateFavorites(db, second.id, remove);
    assert.deepEqual(await listFavorites(db, second.id), []);
    await adapter.deleteSession!(sessionToken);
    assert.equal(await adapter.getSessionAndUser!(sessionToken), null);
    assert.deepEqual(await listFavorites(db, first.id), [
      "bitcoin",
      "ethereum",
    ]);
    await adapter.deleteUser!(first.id);
    assert.deepEqual(await listFavorites(db, first.id), []);
  } finally {
    await client.close();
  }
});
