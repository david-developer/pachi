import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { createDatabase } from './client.js';
import { fixtureFor } from './conversation-fixture.js';
import { SavedListingStore } from './saved-listing.js';

const url = process.env.DATABASE_TEST_URL;
const integration = url ? test : test.skip;

function testClient() {
  const target = new URL(url!);
  assert.deepEqual([target.hostname, target.port, target.pathname], ['localhost', '5433', '/pachi_test']);
  return createDatabase(url).client;
}

async function session(client: ReturnType<typeof testClient>, userId: string) {
  const [row] = await client<{ id: string }[]>`INSERT INTO security_sessions
    (user_id,issuer,app_client_id,origin_jti,current_jti,expires_at)
    VALUES (${userId},'https://local.test/saved','account',${randomUUID()},${randomUUID()},statement_timestamp()+interval '1 hour')
    RETURNING id`;
  return { userId, sessionId: row!.id, securityVersion: 0 };
}

void integration('private saved set serializes duplicate and competing changes, including retries after removal', async () => {
  const client = testClient();
  try {
    await client`TRUNCATE users RESTART IDENTITY CASCADE`;
    const { seekerId, otherUserId, listingId, otherListingId } = await fixtureFor(client);
    const a = await session(client, seekerId), b = await session(client, otherUserId);
    const store = new SavedListingStore(client, true);
    const key = randomUUID();
    const save = { listing_id: listingId, saved: true, expected_version: 0 };
    const initial = await Promise.all([key, key, randomUUID()].map(k => store.change(a, k, save)));
    for (const result of initial) assert.deepEqual(result, { listing_id: listingId, saved: true, version: 1 });
    const page = await store.list(a);
    assert.equal(page.items.length, 1);
    assert.equal(page.items[0]?.listing?.id, listingId);
    assert.equal((await new SavedListingStore(client).list(a)).items[0]?.listing, null);
    assert.equal((await store.list(b)).items.length, 0);
    await store.change(b, key, save);
    await assert.rejects(store.change(a, key, { ...save, saved: false }), { code: 'IDEMPOTENCY_CONFLICT' });
    const remove = { ...save, saved: false, expected_version: 1 };
    const removeKey = randomUUID();
    await Promise.all([removeKey, randomUUID()].map(k => store.change(a, k, remove)));
    assert.deepEqual(await store.change(a, key, save), { listing_id: listingId, saved: false, version: 2 });
    assert.equal((await store.list(b)).items.length, 1);
    await assert.rejects(store.change(a, randomUUID(), save), { code: 'STALE_VERSION' });
    const writes = await Promise.allSettled([listingId, otherListingId].map(id =>
      store.change(a, randomUUID(), { ...save, listing_id: id, expected_version: 2 })));
    assert.equal(writes.filter(r => r.status === 'fulfilled').length, 1);
    const rejected = writes.find(r => r.status === 'rejected');
    assert.equal(rejected?.reason.code, 'STALE_VERSION');
    const current = await store.list(a);
    assert.equal(current.version, 3);
    assert.equal(current.items.length, 1);
    await store.change(a, removeKey, remove);
    assert.deepEqual(await store.list(a), current);

    await client`UPDATE listings SET last_confirmed_at=statement_timestamp()-interval '2 seconds',expires_at=statement_timestamp()-interval '1 second' WHERE id=${listingId}`;
    const hidden = (await store.list(b)).items[0]!;
    assert.deepEqual(hidden, { listing_id: listingId, saved_at: hidden.saved_at, listing: null });
    await assert.rejects(store.change(b, key, save), { code: 'PUBLIC_LISTING_NOT_FOUND' });
    await assert.rejects(store.change(b, randomUUID(), save), { code: 'PUBLIC_LISTING_NOT_FOUND' });
    await store.change(b, randomUUID(), remove);
    assert.equal((await store.list(b)).items.length, 0);
    await store.change(b, randomUUID(), { ...save, listing_id: otherListingId, expected_version: 2 });
    await client`UPDATE listings SET publication_status='REMOVED' WHERE id=${otherListingId}`;
    const removed = await store.list(b, otherListingId);
    assert.equal(removed.items.length, 1);
    assert.equal(removed.items[0]!.listing, null);
    await assert.rejects(store.change(b, randomUUID(), {
      ...save, listing_id: otherListingId, expected_version: 3,
    }), { code: 'PUBLIC_LISTING_NOT_FOUND' });
    await store.change(b, randomUUID(), { ...remove, listing_id: otherListingId, expected_version: 3 });

    // Seed stale references directly to exercise the page boundary without publishing 21 listings.
    await client`WITH stale AS (
      INSERT INTO listings (property_id, provider_account_id, provider_property_relationship_id, purpose, created_by_user_id)
      SELECT property_id, provider_account_id, provider_property_relationship_id, purpose, created_by_user_id
      FROM listings CROSS JOIN generate_series(1,21) WHERE id=${listingId} RETURNING id
    ) INSERT INTO saved_listings (user_id, listing_id) SELECT ${otherUserId}, id FROM stale`;
    const first = await store.list(b);
    assert.equal(first.items.length, 20);
    assert.equal(first.next_cursor, first.items.at(-1)!.listing_id);
    const last = await store.list(b, undefined, first.next_cursor!);
    assert.equal(last.items.length, 1);
    assert.equal(last.next_cursor, null);
    const all = [...first.items, ...last.items];
    assert.equal(new Set(all.map(item => item.listing_id)).size, 21);
    assert.ok(all.every(item => item.listing === null));
    assert.equal((await store.list(a, first.items[0]!.listing_id)).items.length, 0);

    await client`UPDATE phone_contacts SET replaced_at=statement_timestamp() WHERE user_id=${seekerId}`;
    await assert.rejects(store.list(a), { code: 'CAPABILITY_RESTRICTED' });
    await assert.rejects(store.change(a, key, save), { code: 'CAPABILITY_RESTRICTED' });
    await client`UPDATE security_sessions SET revoked_at=statement_timestamp() WHERE id=${b.sessionId}`;
    await assert.rejects(store.list(b), { code: 'AUTH_REQUIRED' });
    assert.equal((await client`SELECT count(*)::int AS n FROM interactions`)[0]!.n, 0);
  } finally {
    await client`TRUNCATE users RESTART IDENTITY CASCADE`;
    await client.end();
  }
});

// Observe actual waiters behind this transaction in the isolated TEST database.
// Never await a blocked command until the transaction holding its lock has ended.
async function waitForCommands(tx: import('postgres').TransactionSql, count: number, query: string) {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    await tx`SELECT pg_stat_clear_snapshot()`;
    const rows = await tx`SELECT pid FROM pg_stat_activity
      WHERE datname=current_database() AND pg_backend_pid()=ANY(pg_blocking_pids(pid))
        AND query LIKE ${query}`;
    if (rows.length === count) return;
    await new Promise<void>(resolve => setImmediate(resolve));
  }
  assert.fail('Saved commands did not reach the expected database lock');
}

void integration('a session expiring behind the listing lock cannot save or replay a save', async () => {
  const client = testClient();
  try {
    await client`TRUNCATE users RESTART IDENTITY CASCADE`;
    const { seekerId, listingId } = await fixtureFor(client);
    const store = new SavedListingStore(client, true);
    const save = { listing_id: listingId, saved: true, expected_version: 0 };
    const key = randomUUID();
    const valid = await session(client, seekerId);
    for (const replay of [false, true]) {
      if (replay) {
        await store.change(valid, key, save);
        await store.change(valid, randomUUID(), { ...save, saved: false, expected_version: 1 });
      }
      const actor = await session(client, seekerId);
      let pending!: Promise<unknown>;
      await client.begin(async tx => {
        await tx`SELECT id FROM listings WHERE id=${listingId} FOR UPDATE`;
        await client`UPDATE security_sessions SET expires_at=clock_timestamp()+interval '2 seconds'
          WHERE id=${actor.sessionId}`;
        pending = store.change(actor, key, save).catch((error: unknown) => error);
        await waitForCommands(tx, 1, '%FROM listings%FOR SHARE%');
        const [live] = await tx`SELECT expires_at>clock_timestamp() AS active FROM security_sessions WHERE id=${actor.sessionId}`;
        assert.equal(live!.active, true);
        await tx`SELECT pg_sleep(extract(epoch FROM expires_at-clock_timestamp())::float8)
          FROM security_sessions WHERE id=${actor.sessionId}`;
        const [expired] = await tx`SELECT expires_at<=clock_timestamp() AS expired FROM security_sessions WHERE id=${actor.sessionId}`;
        assert.equal(expired!.expired, true);
      });
      const outcome = await pending;
      const [counts] = await client`SELECT
        (SELECT count(*)::int FROM saved_listings WHERE user_id=${seekerId}) AS memberships,
        (SELECT count(*)::int FROM saved_listing_receipts WHERE user_id=${seekerId}) AS receipts`;
      assert.deepEqual({ denied: outcome instanceof Error && 'code' in outcome && outcome.code === 'AUTH_REQUIRED', ...counts },
        { denied: true, memberships: 0, receipts: replay ? 2 : 0 });
    }
  } finally {
    await client`TRUNCATE users RESTART IDENTITY CASCADE`;
    await client.end();
  }
});

void integration('opposing save and unsave at the same version converge without stale replay writes', async () => {
  const client = testClient();
  try {
    await client`TRUNCATE users RESTART IDENTITY CASCADE`;
    const { seekerId, listingId } = await fixtureFor(client);
    const actor = await session(client, seekerId);
    const store = new SavedListingStore(client, true);
    const add = { listing_id: listingId, saved: true, expected_version: 0 };
    const remove = { ...add, saved: false };
    const addKey = randomUUID(), removeKey = randomUUID();
    const race = () => Promise.allSettled([store.change(actor, addKey, add), store.change(actor, removeKey, remove)]);
    let pending!: ReturnType<typeof race>;
    await client.begin(async tx => {
      await tx`SELECT pg_advisory_xact_lock(hashtextextended(${'saved:' + seekerId}, 0))`;
      pending = race();
      await waitForCommands(tx, 2, '%pg_advisory_xact_lock%');
    });
    const [added, removed] = await pending;
    const saved = { listing_id: listingId, saved: true, version: 1 };
    assert.deepEqual(added, { status: 'fulfilled', value: saved });
    // Remove first is a no-op. Remove second cannot undo the intervening save.
    if (removed.status === 'fulfilled') {
      assert.deepEqual(removed.value, { listing_id: listingId, saved: false, version: 0 });
      assert.deepEqual(await store.change(actor, removeKey, remove), saved);
    } else {
      assert.equal(removed.reason.code, 'STALE_VERSION');
      await assert.rejects(store.change(actor, removeKey, remove), { code: 'STALE_VERSION' });
    }
    const current = await store.list(actor);
    assert.equal(current.version, 1);
    assert.deepEqual(current.items.map(item => item.listing_id), [listingId]);
    await store.change(actor, randomUUID(), { ...remove, expected_version: 1 });
    assert.deepEqual(await store.change(actor, addKey, add), { ...saved, saved: false, version: 2 });
    assert.deepEqual(await store.list(actor), { items: [], next_cursor: null, version: 2 });
  } finally {
    await client`TRUNCATE users RESTART IDENTITY CASCADE`;
    await client.end();
  }
});

void integration('saved revision survives deletion of aged receipts and rejects stale writes and replays', async () => {
  const client = testClient();
  try {
    await client`TRUNCATE users RESTART IDENTITY CASCADE`;
    const { seekerId, otherUserId, listingId } = await fixtureFor(client);
    const actor = await session(client, seekerId);
    const other = await session(client, otherUserId);
    const store = new SavedListingStore(client, true);
    const add = { listing_id: listingId, saved: true, expected_version: 0 };
    const remove = { ...add, saved: false };
    const noopKey = randomUUID(), addKey = randomUUID(), removeKey = randomUUID();
    assert.equal((await store.list(actor)).version, 0);
    assert.equal((await store.change(actor, noopKey, remove)).version, 0);
    assert.equal((await store.change(actor, addKey, add)).version, 1);
    assert.equal((await store.change(actor, removeKey, { ...remove, expected_version: 1 })).version, 2);

    // Simulate future cleanup only for named synthetic operations older than the retention floor.
    async function discardAged(keys: string[]) {
      await client`UPDATE saved_listing_receipts SET created_at=statement_timestamp()-interval '25 hours'
        WHERE user_id=${seekerId} AND operation_id=ANY(${keys}::uuid[])`;
      const deleted = await client`DELETE FROM saved_listing_receipts
        WHERE user_id=${seekerId} AND operation_id=ANY(${keys}::uuid[])
          AND created_at<statement_timestamp()-interval '24 hours' RETURNING operation_id`;
      assert.equal(deleted.length, keys.length);
    }
    await discardAged([addKey, removeKey]);
    const empty = { items: [], next_cursor: null, version: 2 };
    assert.deepEqual(await store.list(actor), empty);
    assert.deepEqual(await store.change(actor, noopKey, remove), { listing_id: listingId, saved: false, version: 2 });
    await assert.rejects(store.change(actor, noopKey, add), { code: 'IDEMPOTENCY_CONFLICT' });
    await discardAged([noopKey]);
    assert.deepEqual(await store.list(actor), empty);
    await assert.rejects(store.change(actor, randomUUID(), { ...add, expected_version: 1 }), { code: 'STALE_VERSION' });
    await assert.rejects(store.change(actor, addKey, add), { code: 'STALE_VERSION' });
    assert.deepEqual(await store.list(actor), empty);
    assert.equal((await client`SELECT count(*)::int AS n FROM saved_listing_receipts WHERE user_id=${seekerId}`)[0]!.n, 0);
    assert.equal((await store.change(actor, randomUUID(), { ...add, expected_version: 2 })).version, 3);
    assert.equal((await store.change(actor, randomUUID(), { ...add, expected_version: 3 })).version, 3);
    assert.equal((await store.list(other)).version, 0);
  } finally {
    await client`TRUNCATE users RESTART IDENTITY CASCADE`;
    await client.end();
  }
});

for (const action of ['read', 'unsave'] as const) {
  void integration(`expiry during a blocked Saved ${action} denies access and leaves the account unchanged`, async () => {
    const client = testClient();
    try {
      await client`TRUNCATE users RESTART IDENTITY CASCADE`;
      const { seekerId, listingId } = await fixtureFor(client);
      const store = new SavedListingStore(client, true);
      const live = await session(client, seekerId);
      const actor = await session(client, seekerId);
      const save = { listing_id: listingId, saved: true, expected_version: 0 };
      const remove = { ...save, saved: false, expected_version: 1 };
      const operation = randomUUID();
      await store.change(live, randomUUID(), save);
      let pending!: Promise<unknown>;
      await client.begin(async tx => {
        if (action === 'read') await tx`LOCK TABLE saved_listings IN ACCESS EXCLUSIVE MODE`;
        else await tx`SELECT listing_id FROM saved_listings WHERE user_id=${seekerId} FOR UPDATE`;
        await client`UPDATE security_sessions SET expires_at=clock_timestamp()+interval '2 seconds' WHERE id=${actor.sessionId}`;
        pending = (action === 'read' ? store.list(actor) : store.change(actor, operation, remove))
          .catch((error: unknown) => error);
        await waitForCommands(tx, 1, action === 'read' ? '%SELECT listing_id, saved_at FROM saved_listings%' : '%DELETE FROM saved_listings%');
        const [before] = await tx`SELECT expires_at>clock_timestamp() AS active FROM security_sessions WHERE id=${actor.sessionId}`;
        assert.equal(before!.active, true);
        await tx`SELECT pg_sleep(extract(epoch FROM expires_at-clock_timestamp())::float8) FROM security_sessions WHERE id=${actor.sessionId}`;
        const [after] = await tx`SELECT expires_at<=clock_timestamp() AS expired FROM security_sessions WHERE id=${actor.sessionId}`;
        assert.equal(after!.expired, true);
      });
      const outcome = await pending;
      const denied = outcome instanceof Error && 'code' in outcome && outcome.code === 'AUTH_REQUIRED';
      const current = await store.list(live);
      const [counts] = await client`SELECT count(*)::int AS receipts FROM saved_listing_receipts WHERE user_id=${seekerId}`;
      assert.deepEqual({ denied, memberships: current.items.length, version: current.version, receipts: counts!.receipts },
        { denied: true, memberships: 1, version: 1, receipts: 1 });
      assert.equal(current.items[0]?.listing?.id, listingId);
      const result = await store.change(live, operation, remove);
      assert.deepEqual(result, { listing_id: listingId, saved: false, version: 2 });
      assert.deepEqual(await store.change(live, operation, remove), result);
    } finally {
      await client`TRUNCATE users RESTART IDENTITY CASCADE`;
      await client.end();
    }
  });
}

void integration('a future-version no-op cannot become a write after aged receipts are removed', async () => {
  const client = testClient();
  try {
    await client`TRUNCATE users RESTART IDENTITY CASCADE`;
    const { seekerId, listingId } = await fixtureFor(client);
    const actor = await session(client, seekerId);
    const store = new SavedListingStore(client, true);
    const remove = { listing_id: listingId, saved: false, expected_version: 0 };
    const currentKey = randomUUID();
    const noChange = { listing_id: listingId, saved: false, version: 0 };
    assert.deepEqual(await store.change(actor, currentKey, remove), noChange);
    assert.deepEqual(await store.change(actor, currentKey, remove), noChange);
    const futureKey = randomUUID();
    const future = { ...remove, expected_version: 1 };
    const outcome = await store.change(actor, futureKey, future).then(() => 'accepted', (e: unknown) => {
      assert.equal((e as { code?: string }).code, 'STALE_VERSION');
      return 'rejected';
    });
    const saveKey = randomUUID();
    const keys = [currentKey, futureKey, saveKey];
    const saved = await store.change(actor, saveKey, { ...remove, saved: true });
    assert.equal(saved.version, 1);
    await client`UPDATE saved_listing_receipts SET created_at=statement_timestamp()-interval '25 hours'
      WHERE user_id=${seekerId} AND operation_id=ANY(${keys}::uuid[])`;
    const aged = await client`DELETE FROM saved_listing_receipts WHERE user_id=${seekerId}
      AND operation_id=ANY(${keys}::uuid[]) AND created_at < statement_timestamp()-interval '24 hours' RETURNING version`;
    await assert.rejects(store.change(actor, currentKey, remove), { code: 'STALE_VERSION' });
    // Only replay a command the server actually acknowledged.
    if (outcome === 'accepted') await store.change(actor, futureKey, future);
    const page = await store.list(actor);
    const [counts] = await client`SELECT count(*)::int AS receipts FROM saved_listing_receipts WHERE user_id=${seekerId}`;
    assert.deepEqual({ outcome, aged: aged.length, memberships: page.items.length, version: page.version, receipts: counts!.receipts },
      { outcome: 'rejected', aged: 2, memberships: 1, version: 1, receipts: 0 });
  } finally { await client.end(); }
});
