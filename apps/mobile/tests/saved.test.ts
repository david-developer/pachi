import test from "node:test";
import assert from "node:assert/strict";
import { pageOf, savedRequest, type SavedSession } from "../src/data/saved";

const id = "00000000-0000-4000-8000-000000000151";
const key = "00000000-0000-4000-8000-000000000161";
const item = {
  listing_id: id,
  saved_at: "2026-12-01T00:00:00Z",
  listing: null,
};
const page = { items: [item], version: 2, next_cursor: id };
function session(request: SavedSession["request"]): SavedSession {
  return {
    generation: "first",
    expiresAt: Date.now() + 60000,
    revoked: new AbortController().signal,
    uuid: () => key,
    request,
  };
}

void test("Saved projects unavailable references without retaining arbitrary account fields", () => {
  assert.deepEqual(
    pageOf({ ...page, items: [{ ...item, extra: "discard" }] }),
    page,
  );
  for (const invalid of [
    { ...page, version: -1 },
    { ...page, version: 1.5 },
    { ...page, items: [item, item] },
    { ...page, next_cursor: key },
    { ...page, items: [{ ...item, listing: { id } }] },
  ])
    assert.throws(() => pageOf(invalid));
});

void test("the private transport uses the scoped route, current version and a stable retry key", async () => {
  const signal = new AbortController().signal;
  const command = { listing_id: id, saved: true, expected_version: 2 };
  let posts = 0;
  const binding = session(async (path, init) => {
    assert.equal(init.signal, signal);
    assert.equal(init.cache, "no-store");
    assert.equal(init.credentials, "omit");
    assert.equal(init.redirect, "error");
    if (init.method === "POST") {
      assert.equal(path, "/v1/account/saved-listings");
      assert.equal(new Headers(init.headers).get("Idempotency-Key"), key);
      assert.deepEqual(JSON.parse(String(init.body)), command);
      posts++;
      return Response.json({ version: 3, saved: true, listing_id: id });
    }
    assert.equal(path, "/v1/account/saved-listings?cursor=" + id);
    return Response.json({ items: [], version: 3, next_cursor: null });
  });
  const write = { command, key: binding.uuid() };
  for (let i = 0; i < 2; i++)
    assert.equal(await savedRequest(binding, signal, { write }), null);
  assert.equal(posts, 2);
  assert.equal(
    (await savedRequest(binding, signal, { cursor: id }))?.version,
    3,
  );
});

void test("expired and revoked bindings cannot issue reads or writes", async () => {
  const binding = session(async () => assert.fail("unexpected transport"));
  const signal = new AbortController().signal;
  const revoked = new AbortController(); revoked.abort();
  for (const blocked of [
    { ...binding, expiresAt: 0 },
    { ...binding, revoked: revoked.signal },
  ]) {
    await assert.rejects(savedRequest(blocked, signal), { status: 401 });
    await assert.rejects(
      savedRequest(blocked, signal, {
        write: {
          key,
          command: { listing_id: id, saved: false, expected_version: 2 },
        },
      }),
      { status: 401 },
    );
  }
});
void test("a per-card read rejects a different membership and propagates failures", async () => {
  const signal = new AbortController().signal;
  await assert.rejects(
    savedRequest(
      session(async () => Response.json({ ...page, next_cursor: null })),
      signal,
      { listing: key },
    ),
    { status: 502 },
  );
  for (const status of [401, 403, 404, 409, 503])
    await assert.rejects(
      savedRequest(
        session(async () => new Response(null, { status })),
        signal,
      ),
      { status },
    );
});
