import assert from "node:assert/strict";
import { test } from "node:test";
import { accountTag, trackerAccess } from "../lib/server/trackerAccess.ts";

const origin = "https://example.invalid";
function request(method: string, key?: string, source = origin) {
  const headers = new Headers({
    host: "example.invalid",
    origin: source,
    "Content-Type": "application/json",
  });
  if (key) headers.set("X-Account-Key", key);
  return new Request(origin + "/api/tracker", { method, headers });
}

for (const method of ["GET", "POST"]) {
  test(
    method + " uses only the session owner and rejects missing or stale tags",
    async () => {
      const session = async () => "owner";
      const valid = request(method, accountTag("owner"));
      assert.deepEqual(await trackerAccess(valid, session), {
        status: 200,
        userId: "owner",
      });
      for (const key of [undefined, accountTag("another")]) {
        assert.equal(
          (await trackerAccess(request(method, key), session)).status,
          412,
        );
      }
      assert.equal((await trackerAccess(valid, async () => null)).status, 401);
      assert.equal(
        (await trackerAccess(request(method), async () => undefined)).status,
        401,
      );
    },
  );
}

test("cross-origin writes fail before session lookup even with a matching tag", async () => {
  const crossSite = request(
    "POST",
    accountTag("owner"),
    "https://other.invalid",
  );
  const result = await trackerAccess(crossSite, async () =>
    assert.fail("unexpected session lookup"),
  );
  assert.equal(result.status, 403);
});
