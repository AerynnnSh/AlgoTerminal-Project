import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  exchangeConnections,
  exchangeHoldings,
  holdings,
  priceAlerts,
  users,
} from "../db/schema.ts";
import {
  connectLimit,
  connection,
  claimSync,
  saveSnapshot,
} from "../db/exchange.ts";
import { accountTag } from "../lib/server/trackerAccess.ts";
import { handleExchange } from "../lib/server/exchangeHandler.ts";
import { keyRing, seal, unlock } from "../lib/server/exchangeVault.ts";
import { signature, readPermissions, fetchSpot } from "../lib/server/bitget.ts";
import { withCosts, balances } from "../lib/server/bitgetData.ts";
import { exchangeValue, secureTransport } from "../lib/exchange.ts";
import {
  bill,
  fill,
  fixture,
  randomKey,
  synthetic,
  time,
  mockBitget,
} from "./bitget-fixture.mts";

test("HMAC-SHA256 signs the GET path and exact query, matching Web Crypto", async () => {
  const fields = synthetic();
  const key = await crypto.subtle.importKey(
    "raw",
    Buffer.from(fields.secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const path = "/api/v2/spot/account/assets?assetType=hold_only";
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    Buffer.from("1700000000000GET" + path),
  );
  assert.ok(
    signature(fields.secret, 1700000000000, path) ===
      Buffer.from(mac).toString("base64"),
  );
});
test("AES-GCM authenticates owner, connection, version and payload, and supports old keys", () => {
  assert.equal(keyRing({}), null);
  assert.equal(
    keyRing({ EXCHANGE_CREDENTIAL_ENCRYPTION_KEY: "invalid" }),
    null,
  );
  const first = randomKey();
  assert.equal(
    keyRing({ EXCHANGE_CREDENTIAL_ENCRYPTION_KEY: first, AUTH_SECRET: first }),
    null,
  );
  const ring = keyRing({ EXCHANGE_CREDENTIAL_ENCRYPTION_KEY: first })!;
  const rotated = keyRing({
    EXCHANGE_CREDENTIAL_ENCRYPTION_KEY: randomKey(),
    EXCHANGE_CREDENTIAL_KEY_VERSION: "2",
    EXCHANGE_CREDENTIAL_PREVIOUS_KEYS: JSON.stringify({ 1: first }),
  })!;
  const scope = { userId: randomUUID(), id: randomUUID() };
  const fields = synthetic();
  const envelope = seal(fields, scope, ring);
  assert.ok(envelope.iv !== seal(fields, scope, ring).iv);
  assert.ok(
    JSON.stringify(unlock(envelope, scope, rotated)) === JSON.stringify(fields),
  );
  assert.throws(() => unlock({ ...envelope, keyVersion: 2 }, scope, rotated));
  assert.throws(() =>
    unlock({ ...envelope, authTag: randomKey() }, scope, ring),
  );
  assert.throws(() =>
    unlock({ ...envelope, ciphertext: randomKey() }, scope, ring),
  );
  assert.throws(() =>
    unlock(envelope, { ...scope, userId: randomUUID() }, ring),
  );
  assert.throws(() => unlock(envelope, { ...scope, id: randomUUID() }, ring));
});
test("read-only authority allowlist, empty evidence and early rejection before fetching assets", async () => {
  assert.deepEqual(readPermissions({ userId: "u" }), []);
  assert.deepEqual(
    readPermissions({ userId: "u", authorities: ["stor", "wtor"] }),
    ["stor", "wtor"],
  );
  for (const code of [
    "stow",
    "wtow",
    "wwow",
    "coow",
    "smow",
    "ttow",
    "pllw",
    "p2p",
    "taxw",
    "unknown",
    "trade",
    "transfer",
    "withdraw",
  ]) {
    let calls = 0;
    await assert.rejects(
      fetchSpot(synthetic(), async () => {
        calls++;
        return {
          status: 200,
          body: {
            code: "00000",
            data: { userId: "u", authorities: ["stor", code] },
          },
        };
      }),
      { message: "unsafe" },
    );
    assert.equal(calls, 1);
  }
});
test("signed mock snapshot sums balances, excludes zero and only prices explained buys", async () => {
  const fields = synthetic();
  const paths: string[] = [];
  const result = await fetchSpot(fields, async (path, headers) => {
    paths.push(path);
    assert.ok(
      headers["ACCESS-KEY"] === fields.apiKey &&
        headers["ACCESS-PASSPHRASE"] === fields.passphrase,
    );
    assert.ok(
      headers["ACCESS-SIGN"] ===
        signature(fields.secret, Number(headers["ACCESS-TIMESTAMP"]), path),
    );
    if (path.includes("startTime")) {
      const q = new URLSearchParams(path.split("?")[1]);
      assert.equal(
        Number(q.get("endTime")) - Number(q.get("startTime")),
        90 * 86400000,
      );
    }
    return mockBitget(path, headers);
  });
  assert.equal(paths.length, 4);
  assert.equal(result.rows.length, 3);
  assert.deepEqual(result.rows[0], {
    coin: "BTC",
    amount: "0.124",
    costUsdt: "3500",
  });
  assert.equal(result.rows[1].costUsdt, null);
  assert.equal(result.lastError, "incomplete");
  const rows = result.rows.map((row) => ({ ...row, averageUsd: null }));
  const btc = { id: "bitcoin", symbol: "btc", price: 50000 };
  const priced = exchangeValue(rows, [
    btc,
    { id: "tether", symbol: "USDT", price: 0.99 },
  ]);
  assert.equal(priced.missing, 2);
  assert.equal(priced.total, 6200);
  assert.equal(priced.rows[0].pnl, 2735);
  assert.equal(priced.rows[1].pnl, null);
  assert.equal(exchangeValue(rows, [btc, btc]).total, null);
  assert.equal(exchangeValue(rows, [btc]).rows[0].cost, null);
  assert.equal(
    exchangeValue([{ ...rows[0], averageUsd: "10000" }], [btc]).rows[0].pnl,
    4960,
  );
});
test("transfers, old inventory, unmatched bills, sales and truncated pages never yield fabricated basis", () => {
  const rows = [{ coin: "BTC", amount: "0.124", costUsdt: null }];
  const end = time + 10000;
  for (const ledger of [
    [],
    [{ ...bill, businessType: "TRANSFER_IN" }],
    [{ ...bill, balance: "1" }],
    [{ ...bill, bizOrderId: "3" }],
  ]) {
    assert.equal(withCosts(rows, [fill], ledger, time, end)[0].costUsdt, null);
  }
  assert.equal(
    withCosts(rows, [{ ...fill, side: "sell" }], [bill], time, end)[0].costUsdt,
    null,
  );
  assert.equal(
    withCosts([{ ...rows[0], amount: "1" }], [fill], [bill], time, end)[0]
      .costUsdt,
    null,
  );
  assert.throws(() => withCosts(rows, [fill], [bill], time + 1, end));
  assert.throws(() =>
    withCosts(rows, Array(100).fill(fill), [bill], time, end),
  );
  assert.throws(() =>
    withCosts(rows, [fill], Array(500).fill(bill), time, end),
  );
  assert.throws(() =>
    balances([{ coin: "BTC", available: "-1", locked: "0", frozen: "0" }]),
  );
});
test("provider errors are redacted and throttled history preserves balances", async () => {
  for (const [code, message] of [
    ["40008", "clock"],
    ["40009", "invalid"],
    ["40036", "invalid"],
    ["40038", "access"],
    ["429", "limited"],
    ["50000", "provider"],
  ]) {
    await assert.rejects(
      fetchSpot(synthetic(), async () => ({
        status: 400,
        body: { code, msg: "never reflect me" },
      })),
      { message },
    );
  }
  const result = await fetchSpot(synthetic(), async (path, h) =>
    path.includes("fills")
      ? { status: 429, body: null, retryAfter: "125" }
      : mockBitget(path, h),
  );
  assert.equal(result.lastError, "limited");
  assert.equal(result.wait, 125000);
  assert.equal(result.rows.length, 3);
  assert.ok(result.rows.every((r) => r.costUsdt === null));
  assert.equal(secureTransport("http://example.invalid", true), false);
  assert.equal(secureTransport("http://localhost:3000", false), false);
  assert.equal(secureTransport("http://localhost:3000", true), true);
});
test("migrate populated 2A, guard requests, throttle across instances, isolate sync and delete credentials", async () => {
  const { pg, db, owner, other, services, expire, first } = await fixture();
  try {
    assert.equal((await db.select().from(holdings)).length, 1);
    assert.equal((await db.select().from(priceAlerts)).length, 1);
    const now = Date.now();
    for (let i = 0; i < 5; i++)
      assert.equal(await connectLimit(db, "example", "shared", now), null);
    assert.ok(await connectLimit(db, "example", "different", now));
    for (let i = 0; i < 15; i++)
      assert.equal(await connectLimit(db, "other" + i, "shared", now), null);
    assert.ok(await connectLimit(db, "new", "shared", now));
    assert.equal(
      await connectLimit(db, "example", "shared", now + 900001),
      null,
    );
    const fields = synthetic();
    const connect = { action: "connect", confirmed: true, ...fields };
    const origin = "https://example.invalid";
    let session: string | null = owner.id;
    services.sessionUser = async () => session;
    async function send(
      body?: unknown,
      source = origin,
      key = accountTag(session ?? "guest"),
    ) {
      const req = new Request(origin + "/api/bitget", {
        method: body ? "POST" : "GET",
        headers: {
          host: "example.invalid",
          origin: source,
          "X-Account-Key": key,
          "Content-Type": "application/json",
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      const response = await handleExchange(req, services);
      const raw = await response.text();
      assert.ok(Object.values(fields).every((v) => !raw.includes(v)));
      assert.ok(!/ciphertext|authTag|apiKey|passphrase/i.test(raw));
      return { status: response.status, ...JSON.parse(raw) };
    }
    session = null;
    assert.equal((await send(connect)).status, 401);
    session = owner.id;
    assert.equal((await send(connect, "https://other.invalid")).status, 403);
    assert.equal((await send(connect, origin, "mismatch")).status, 412);
    const keys = services.keys;
    services.keys = () => null;
    assert.equal((await send(connect)).error, "disabled");
    services.keys = keys;
    assert.equal((await send({ ...connect, userId: other.id })).status, 400);
    assert.equal((await send({ ...connect, confirmed: false })).status, 400);
    services.transport = async () => ({
      status: 400,
      body: { code: "40036", msg: fields.secret },
    });
    assert.equal((await send(connect)).error, "invalid");
    assert.equal(await connection(db, owner.id), null);
    services.transport = mockBitget;
    const linked = await send(connect);
    assert.equal(linked.status, 200);
    const { id } = linked.connection;
    const stored = await db.select().from(exchangeConnections);
    assert.ok(
      Object.values(fields).every((v) => !JSON.stringify(stored).includes(v)),
    );
    const sync = { action: "sync", id },
      remove = { action: "disconnect", id },
      basis = {
        action: "basis",
        id,
        coin: "ETH",
        amount: "0.5",
        averageUsd: "1400",
      };
    assert.equal((await send(sync)).status, 429);
    assert.equal((await send(basis)).connection.holdings[1].averageUsd, "1400");
    session = other.id;
    assert.equal((await send()).connection, null);
    for (const cmd of [basis, remove, sync])
      assert.equal((await send(cmd)).status, 409);
    session = owner.id;
    const second = randomKey();
    services.keys = () =>
      keyRing({
        EXCHANGE_CREDENTIAL_ENCRYPTION_KEY: second,
        EXCHANGE_CREDENTIAL_KEY_VERSION: "2",
        EXCHANGE_CREDENTIAL_PREVIOUS_KEYS: JSON.stringify({ 1: first }),
      });
    await expire();
    const updated = await send(sync);
    assert.equal(updated.connection.holdings[1].averageUsd, "1400");
    assert.equal(
      (await db.select().from(exchangeConnections))[0].keyVersion,
      2,
    );
    await expire();
    services.transport = async () => ({
      status: 429,
      body: null,
      retryAfter: "120",
    });
    const limited = await send(sync);
    assert.equal(limited.connection.lastError, "limited");
    assert.equal(limited.connection.syncFailed, true);
    assert.equal(limited.connection.syncedAt, updated.connection.syncedAt);
    assert.ok(limited.connection.retryAt > Date.now() + 115000);
    services.transport = async (path, headers) => {
      if (path.includes("assets"))
        return {
          status: 200,
          body: {
            code: "00000",
            data: [{ coin: "ETH", available: "1", frozen: "0", locked: "0" }],
          },
        };
      return mockBitget(path, headers);
    };
    await expire();
    const changed = await send(sync);
    assert.equal(changed.connection.syncFailed, false);
    assert.deepEqual(changed.connection.holdings, [
      { coin: "ETH", amount: "1", costUsdt: null, averageUsd: null },
    ]);
    assert.equal((await send(basis)).status, 409);
    services.transport = async (path, headers) =>
      path.includes("assets")
        ? { status: 200, body: { code: "00000", data: [] } }
        : mockBitget(path, headers);
    await expire();
    assert.deepEqual((await send(sync)).connection.holdings, []);
    await expire();
    const scope = { id, userId: owner.id };
    const claim = await claimSync(db, scope, Date.now());
    services.keys = () => null;
    assert.equal((await send(remove)).connection, null);
    assert.equal(
      await saveSnapshot(
        db,
        scope,
        claim,
        await fetchSpot(fields, mockBitget),
        claim.retryAt,
      ),
      false,
    );
    assert.equal((await db.select().from(exchangeConnections)).length, 0);
    assert.equal((await db.select().from(exchangeHoldings)).length, 0);
    assert.equal((await db.select().from(holdings)).length, 1);
    services.keys = keys;
    services.transport = mockBitget;
    assert.equal((await send(connect)).status, 200);
    await db.delete(users);
    assert.equal((await db.select().from(exchangeHoldings)).length, 0);
  } finally {
    await pg.close();
  }
});
