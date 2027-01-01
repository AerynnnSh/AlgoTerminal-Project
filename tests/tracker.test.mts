import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { users, holdings, priceAlerts, favorites } from "../db/schema.ts";
import { readBook, changeBook } from "../db/tracker.ts";
import { sameOriginJson } from "../lib/server/origin.ts";
import {
  applyAction,
  decimal,
  emptyBook,
  evaluate,
  mergeBooks,
  portfolio,
  validAction,
  type Book,
} from "../lib/tracker.ts";

const holding = { coinId: "bitcoin", average: "25", amount: "2" };
const alert = {
  coinId: "bitcoin",
  target: "50",
  enabled: true,
  condition: "above" as const,
  triggered: null,
};
const book: Book = { holdings: [holding], alerts: [alert] };
const quotes = [
  { id: "bitcoin", price: 50 },
  { id: "ethereum", price: 25 },
];
test("portfolio keeps missing costs outside marked PnL and allocations", () => {
  const t = portfolio(
    [
      holding,
      { coinId: "ethereum", amount: "4", average: "50" },
      { ...holding, coinId: "missing" },
    ],
    quotes,
  );
  assert.equal(t.value, 200);
  assert.equal(t.cost, 300);
  assert.equal(t.pnl, -50);
  assert.equal(t.change, -20);
  assert.deepEqual(
    t.rows.map((r) => r.allocation),
    [50, 50, null],
  );
  assert.deepEqual(
    t.rows.map((r) => r.pnl),
    [50, -100, null],
  );
  assert.equal(t.best?.coinId, "bitcoin");
  assert.equal(t.worst?.coinId, "ethereum");
  const offline = portfolio([holding], []);
  assert.equal(offline.value, null);
  assert.equal(offline.pnl, null);
  assert.equal(offline.cost, 50);
});
test("positive decimals canonicalize, operations reject invalid shapes and owners", () => {
  assert.equal(decimal("0000.0000100"), "0.00001");
  for (const v of [
    "0",
    "-1",
    "0.0",
    "1e3",
    "+1",
    "2.",
    "1,2",
    ".",
    "Infinity",
    1,
    null,
    "1234567890123456",
    "0.123456789012345",
  ])
    assert.equal(decimal(v), null);
  for (const bad of [
    { action: "add", holding, userId: "other" },
    { action: "add", holding: { ...holding, amount: "0" } },
    { action: "edit", holding: { ...holding, average: "NaN" } },
    { action: "add", holding: { ...holding, coinId: "bad id" } },
    { action: "create", alert: { ...alert, condition: "equal" } },
    { action: "create", alert: { ...alert, target: "-1" } },
    {
      action: "merge",
      guest: { holdings: [], alerts: [{ ...alert, userId: "other" }] },
    },
  ])
    assert.equal(validAction(bad), false);
});
test("failed and duplicate changes do not mutate previous state", () => {
  const snapshot = structuredClone(book);
  assert.throws(() => applyAction(book, { action: "add", holding }, quotes, 1));
  assert.throws(() =>
    applyAction(book, { action: "create", alert }, quotes, 1),
  );
  assert.throws(() =>
    applyAction(
      book,
      { action: "add", holding: { ...holding, coinId: "unknown" } },
      quotes,
      1,
    ),
  );
  applyAction(
    book,
    { action: "edit", holding: { ...holding, amount: "7" } },
    quotes,
    1,
  );
  assert.deepEqual(book, snapshot);
});
test("inclusive alerts latch once, skip missing prices and preserve account conflicts", () => {
  const rules = [
    alert,
    { ...alert, condition: "below" as const },
    { ...alert, target: "51" },
  ];
  assert.deepEqual(evaluate(rules, [], 10), rules);
  const paused = applyAction(book, { action: "toggle", alert }, quotes, 10);
  assert.equal(evaluate(paused.alerts, quotes, 10)[0].triggered, null);
  const matched = evaluate(rules, quotes, 10);
  assert.deepEqual(
    matched.map((r) => r.triggered),
    [10, 10, null],
  );
  assert.deepEqual(evaluate(matched, quotes, 11), matched);
  const guest = { holdings: [{ ...holding, amount: "12" }], alerts: matched };
  const merged = mergeBooks(book, guest);
  assert.deepEqual(merged.holdings, [holding]);
  assert.equal(merged.alerts.length, 3);
  assert.equal(merged.alerts[0].triggered, null);
  assert.deepEqual(mergeBooks(merged, guest), merged);
});
test("same-origin JSON only", () => {
  for (const origin of [
    "https://example.invalid",
    "https://other.invalid",
    "null",
  ]) {
    const req = new Request("https://example.invalid/api/tracker", {
      headers: {
        origin,
        host: "example.invalid",
        "content-type": "application/json",
      },
    });
    assert.equal(sameOriginJson(req), origin === "https://example.invalid");
  }
});
test("upgrade populated Phase 1 database, enforce constraints and isolate all tracker writes", async () => {
  const pg = new PGlite();
  try {
    const db = drizzle(pg);
    await pg.exec(readFileSync("drizzle/0000_auth_and_favorites.sql", "utf8"));
    const [one, two] = await db
      .insert(users)
      .values([{ name: "A" }, { name: "B" }])
      .returning();
    await db.insert(favorites).values({ coinId: "bitcoin", userId: one.id });
    await pg.exec(
      readFileSync("drizzle/0001_manual_portfolio_and_alerts.sql", "utf8"),
    );
    assert.equal((await db.select().from(favorites)).length, 1);
    const merge = { action: "merge", guest: book };
    assert.equal(await changeBook(db, null, merge), 401);
    assert.equal(
      await changeBook(db, two.id, { ...merge, userId: one.id }),
      400,
    );
    for (let i = 0; i < 2; i++)
      assert.equal(await changeBook(db, one.id, merge), 200);
    assert.deepEqual(await readBook(db, one.id), book);
    assert.deepEqual(await readBook(db, two.id), emptyBook);
    assert.equal(
      await changeBook(db, two.id, { action: "edit", holding }),
      409,
    );
    await changeBook(db, two.id, { action: "remove", holding });
    await changeBook(db, two.id, { action: "delete", alert });
    assert.deepEqual(await readBook(db, one.id), book);
    assert.equal(
      await changeBook(db, two.id, { action: "add", holding }, []),
      422,
    );
    assert.equal(
      await changeBook(db, two.id, { action: "add", holding }, quotes),
      200,
    );
    assert.equal(
      await changeBook(db, two.id, { action: "create", alert }, quotes),
      200,
    );
    assert.equal(
      await changeBook(db, two.id, { action: "create", alert }, quotes),
      409,
    );
    await changeBook(db, two.id, {
      action: "edit",
      holding: { ...holding, amount: "3.125" },
    });
    await changeBook(db, two.id, merge);
    await changeBook(db, two.id, { action: "toggle", alert });
    await changeBook(db, two.id, { action: "evaluate" }, quotes, 90);
    assert.equal((await readBook(db, two.id)).alerts[0].triggered, null);
    await changeBook(db, two.id, {
      action: "toggle",
      alert: { ...alert, enabled: false },
    });
    await changeBook(db, two.id, { action: "evaluate" }, quotes, 100);
    await changeBook(db, two.id, { action: "evaluate" }, quotes, 200);
    const data = await readBook(db, two.id);
    assert.equal(data.holdings[0].amount, "3.125");
    assert.equal(data.alerts[0].triggered, 100);
    assert.deepEqual(await readBook(db, one.id), book);
    await changeBook(db, two.id, { action: "remove", holding });
    await changeBook(db, two.id, { action: "delete", alert });
    assert.deepEqual(await readBook(db, two.id), emptyBook);
    await assert.rejects(
      db
        .insert(holdings)
        .values({ ...holding, userId: two.id, amount: "0" })
        .execute(),
    );
    await assert.rejects(
      db
        .insert(priceAlerts)
        .values({ ...alert, userId: two.id, target: "-1" })
        .execute(),
    );
    await db.delete(users);
    assert.deepEqual(await readBook(db, one.id), emptyBook);
  } finally {
    await pg.close();
  }
});
