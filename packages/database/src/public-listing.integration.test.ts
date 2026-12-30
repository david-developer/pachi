import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { AuthorityRiskStore } from './authority-risk.js';
import { createDatabase } from './client.js';
import { ListingSubmissionStore } from './listing-submission.js';
import { PropertyDraftStore } from './property.js';
import { PublicListingStore } from './public-listing.js';
import { readPublicListingVisibilities } from './listing-visibility.js';

const integration = process.env.DATABASE_TEST_URL ? test : test.skip;
if (process.env.DATABASE_TEST_URL) {
  const url = new URL(process.env.DATABASE_TEST_URL);
  assert.equal(url.hostname, 'localhost');
  assert.equal(url.port, '5433');
  assert.equal(url.pathname, '/pachi_test');
}

void integration('newest cursor preserves microseconds, UUID ties and filter binding', async () => {
  const { client } = createDatabase(process.env.DATABASE_TEST_URL!);
  try {
    await client`TRUNCATE users RESTART IDENTITY CASCADE`;
    const store = new PublicListingStore(client, true);
    const authority = new AuthorityRiskStore(client);
    const first = await createPublishedFixture(client, false, 725.5);
    const tied = [await createPublishedFixture(client, false, 725.5), await createPublishedFixture(client, false, 725.5)];
    const last = await createPublishedFixture(client, false, 725.5);
    for (const row of [first, ...tied]) await authority.evaluate(row.relationshipId);
    await client`UPDATE listings SET approved_at = CASE id
      WHEN ${first.listingId} THEN '2026-10-01 12:00:00.123900+00'::timestamptz
      WHEN ${last.listingId} THEN '2026-10-01 12:00:00.122000+00'::timestamptz
      ELSE '2026-10-01 12:00:00.123400+00'::timestamptz END`;
    const query = { propertyType: 'LAND', minSizeSqm: '725.5', limit: 1 };
    const expected = [first.listingId, ...tied.map(item => item.listingId).sort().reverse(), last.listingId];
    assert.deepEqual((await store.search({ ...query, limit: 20 })).items.map(item => item.id), expected);
    let page = await store.search(query);
    const cursor = page.next_cursor;
    assert.ok(cursor);
    await assert.rejects(store.search({ ...query, minSizeSqm: '725.51', cursor }), { code: 'PUBLIC_CURSOR_INVALID' });
    const anchor = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as { value: string };
    assert.equal(anchor.value, '2026-10-01T12:00:00.123900Z');
    const legacy = Buffer.from(JSON.stringify({ ...anchor, value: '2026-10-01T12:00:00.123Z' })).toString('base64url');
    await assert.rejects(store.search({ ...query, cursor: legacy }), { code: 'PUBLIC_CURSOR_INVALID' });
    for (const [index, id] of expected.entries()) {
      assert.deepEqual(page.items.map(item => item.id), [id], `newest page ${index + 1}`);
      assert.equal(page.has_more, index < expected.length - 1);
      assert.equal(page.next_cursor !== null, page.has_more);
      if (page.next_cursor) page = await store.search({ ...query, cursor: page.next_cursor });
    }
  } finally { await client.end(); }
});

void integration('newest cursor scans through a full batch of ineligible candidates', async () => {
  const { client } = createDatabase(process.env.DATABASE_TEST_URL!);
  try {
    await client`TRUNCATE users RESTART IDENTITY CASCADE`;
    // Fill one complete internal batch with published rows lacking approved authority.
    for (let i = 0; i < 100; i++) await createPublishedFixture(client, true);
    const first = await createPublishedFixture(client);
    const last = await createPublishedFixture(client);
    await new AuthorityRiskStore(client).evaluate(first.relationshipId);
    await client`UPDATE listings SET approved_at = CASE id
      WHEN ${first.listingId} THEN '2026-10-01 12:00:00.124000+00'::timestamptz
      WHEN ${last.listingId} THEN '2026-10-01 12:00:00.123400+00'::timestamptz
      ELSE '2026-10-01 12:00:00.123900+00'::timestamptz END`;
    const store = new PublicListingStore(client, true);
    assert.equal((await store.detail(last.listingId)).id, last.listingId);
    const page = await store.search({ limit: 1 });
    const full = await store.search({ limit: 2 });
    assert.deepEqual(page.items.map(item => item.id), [first.listingId]);
    assert.deepEqual({ hasMore: page.has_more, loaded: full.items.length }, { hasMore: true, loaded: 2 });
    assert.deepEqual(full.items.map(item => item.id), [first.listingId, last.listingId]);
    assert.ok(page.next_cursor);
    const end = await store.search({ limit: 1, cursor: page.next_cursor });
    assert.deepEqual(end.items.map(item => item.id), [last.listingId]);
    assert.equal(end.has_more, false);
    assert.equal(end.next_cursor, null);
  } finally { await client.end(); }
});

void integration('minimum plot size is inclusive, visibility guarded and bound to each page', async () => {
  const { client } = createDatabase(process.env.DATABASE_TEST_URL!);
  try {
    await client`TRUNCATE users RESTART IDENTITY CASCADE`;
    const store = new PublicListingStore(client, true);
    const flat = await createPublishedFixture(client);
    const plot = await createPublishedFixture(client, false, 725.5);
    const larger = await createPublishedFixture(client, false, 900);
    const unknown = await createPublishedFixture(client, false, null);
    // New properties advance the authority source clock for the preceding fixtures.
    const authority = new AuthorityRiskStore(client);
    for (const fixture of [flat, plot, larger]) await authority.evaluate(fixture.relationshipId);
    const land = { propertyType: 'LAND' };
    const ids = async (minSizeSqm: string) => (await store.search({ ...land, minSizeSqm })).items.map(item => item.id).sort();
    assert.equal((await store.search({})).items.length, 4);
    assert.ok((await store.search(land)).items.some(item => item.id === unknown.listingId));
    for (const size of ['0.01', '725.49', '725.5', '725.50']) {
      assert.deepEqual(await ids(size), [plot.listingId, larger.listingId].sort());
    }
    assert.deepEqual(await ids('725.51'), [larger.listingId]);
    assert.deepEqual(await ids('1000'), []);
    assert.deepEqual(await ids('999999999999.99'), []);
    await assert.rejects(store.search({ minSizeSqm: '1' }), { code: 'PUBLIC_FILTER_INVALID' });
    const query = { ...land, minSizeSqm: '725.50', limit: 1, sort: 'price_asc' } as const;
    const first = await store.search(query);
    const cursor = first.next_cursor;
    assert.ok(cursor);
    const last = await store.search({ ...query, minSizeSqm: '725.5', cursor });
    assert.deepEqual([...first.items, ...last.items].map(item => item.id).sort(), [plot.listingId, larger.listingId].sort());
    assert.equal(last.next_cursor, null);
    await assert.rejects(store.search({ ...query, cursor, minSizeSqm: '725.51' }), { code: 'PUBLIC_CURSOR_INVALID' });
    await assert.rejects(store.search({ ...land, limit: 1, sort: 'price_asc', cursor }), { code: 'PUBLIC_CURSOR_INVALID' });
    const payload = JSON.parse(Buffer.from(cursor, 'base64url').toString()) as { signature: string };
    payload.signature = payload.signature.replace('725.5', '1');
    await assert.rejects(store.search({ ...query, cursor: Buffer.from(JSON.stringify(payload)).toString('base64url') }), { code: 'PUBLIC_CURSOR_INVALID' });
    await client`UPDATE listings SET last_confirmed_at=statement_timestamp()-interval '2 seconds', expires_at=statement_timestamp()-interval '1 second' WHERE id=${larger.listingId}`;
    assert.deepEqual(await ids('725.5'), [plot.listingId]);
  } finally {
    await client.end();
  }
});

void integration('public search and detail share the current visibility policy and safe projection', async () => {
  const { client } = createDatabase(process.env.DATABASE_TEST_URL!);
  try {
    await client`TRUNCATE users RESTART IDENTITY CASCADE`;
    const fixture = await createPublishedFixture(client);
    const publicStore = new PublicListingStore(client, true);
    const defaultStore = new PublicListingStore(client);
    const search = await publicStore.search({ purpose: 'RENT', region: 'Littoral', city: 'Douala', minPrice: 100000, maxPrice: 300000, sort: 'price_asc', limit: 1 });
    assert.equal(search.items[0]?.id, fixture.listingId);
    assert.equal(search.items[0]?.location.neighborhood, 'Akwa');
    assert.equal(search.items[0]?.price.amount_minor, 200000);
    assert.ok(!JSON.stringify(search).includes(fixture.accountId));
    assert.ok(!JSON.stringify(search).includes(fixture.relationshipId));
    assert.ok(!JSON.stringify(search).includes('storage_reference'));
    assert.equal((await publicStore.detail(fixture.listingId)).id, fixture.listingId);
    assert.deepEqual((await defaultStore.search({})).items, []);
    await assert.rejects(defaultStore.detail(fixture.listingId), { code: 'PUBLIC_LISTING_NOT_FOUND' });
    await assert.rejects(defaultStore.media(fixture.listingId, fixture.mediaId, 640), { code: 'PUBLIC_LISTING_NOT_FOUND' });

    await client`UPDATE listings SET public_location_mode='HIDDEN' WHERE id=${fixture.listingId}`;
    const hidden = await publicStore.detail(fixture.listingId);
    assert.deepEqual(hidden.location, { region: 'Littoral', city: 'Douala' });
    assert.deepEqual((await publicStore.search({ neighborhood: 'Akwa' })).items, []);
    await client`UPDATE listings SET public_location_mode='NEIGHBORHOOD_ONLY' WHERE id=${fixture.listingId}`;
    const media = await publicStore.media(fixture.listingId, fixture.mediaId, 640);
    assert.equal(media.mime, 'image/webp');
    assert.equal(media.storageReference, fixture.storageReference);

    await client`UPDATE listings SET publication_status='DRAFT' WHERE id=${fixture.listingId}`;
    assert.deepEqual((await publicStore.search({})).items, []);
    await assert.rejects(publicStore.detail(fixture.listingId), { code: 'PUBLIC_LISTING_NOT_FOUND' });
    await assert.rejects(publicStore.media(fixture.listingId, fixture.mediaId, 640), { code: 'PUBLIC_LISTING_NOT_FOUND' });
  } finally {
    await client`TRUNCATE users RESTART IDENTITY CASCADE`;
    await client.end();
  }
});

void integration('public filter and cursor validation is bounded and deterministic', async () => {
  const { client } = createDatabase(process.env.DATABASE_TEST_URL!);
  try {
    await client`TRUNCATE users RESTART IDENTITY CASCADE`;
    await createPublishedFixture(client);
    const store = new PublicListingStore(client, true);
    await assert.rejects(store.search({ limit: 21 }), { code: 'PUBLIC_FILTER_INVALID' });
    await assert.rejects(store.search({ minPrice: 300000, maxPrice: 100000 }), { code: 'PUBLIC_FILTER_INVALID' });
    await assert.rejects(store.search({ minBedrooms: -1 }), { code: 'PUBLIC_FILTER_INVALID' });
    await assert.rejects(store.search({ cursor: 'not-a-cursor' }), { code: 'PUBLIC_CURSOR_INVALID' });
    const first = await store.search({ sort: 'newest', limit: 1 });
    assert.equal(first.items.length, 1);
    assert.equal(first.next_cursor, null);
  } finally {
    await client`TRUNCATE users RESTART IDENTITY CASCADE`;
    await client.end();
  }
});

void integration('public detail exposes only the matching provider identity, declaration and server confirmation', async () => {
  const { client } = createDatabase(process.env.DATABASE_TEST_URL!);
  try {
    await client`TRUNCATE users RESTART IDENTITY CASCADE`;
    const first = await createPublishedFixture(client);
    const other = await createPublishedFixture(client);
    await client`UPDATE provider_profiles SET display_name='Fako Living' WHERE id=(SELECT provider_profile_id FROM provider_accounts WHERE id=${first.accountId})`;
    await client`UPDATE provider_profiles SET display_name='Other public provider' WHERE id=(SELECT provider_profile_id FROM provider_accounts WHERE id=${other.accountId})`;
    await client`UPDATE users SET display_name='PRIVATE_LEGAL_NAME_CANARY'`;
    const confirmed = (await client<{last_confirmed_at: Date}[]>`UPDATE listings SET last_confirmed_at=statement_timestamp()-interval '1 day' WHERE id=${first.listingId} RETURNING last_confirmed_at`)[0]!.last_confirmed_at;
    await new AuthorityRiskStore(client).evaluate(first.relationshipId);
    await new AuthorityRiskStore(client).evaluate(other.relationshipId);
    const store = new PublicListingStore(client, true);
    const detail = await store.detail(first.listingId);
    assert.deepEqual(detail.provider, { display_name: 'Fako Living', identity_verified: true, authority_declared: true });
    assert.equal(detail.last_confirmed_at, new Date(confirmed).toISOString());
    assert.deepEqual((await store.detail(other.listingId)).provider, { display_name: 'Other public provider', identity_verified: true, authority_declared: true });
    const serialized = JSON.stringify(detail);
    for (const privateValue of [first.accountId, first.relationshipId, first.storageReference, 'PRIVATE_LEGAL_NAME_CANARY', 'Other public provider'])
      assert.equal(serialized.includes(privateValue), false, privateValue);
    for (const field of ['provider_profile_id', 'provider_account_id', 'provider_property_relationship_id', 'phone_number', 'email', 'verification_case_id', 'authority_risk_case_id', 'authority_risk_evaluation_id', 'authority_verified'])
      assert.equal(serialized.includes(field), false, field);
    for (const listing of (await store.search({})).items) {
      assert.equal(Object.hasOwn(listing, 'provider'), false);
      assert.equal(Object.hasOwn(listing, 'last_confirmed_at'), false);
    }
    await client`UPDATE provider_profiles SET display_name=E'Fako\nLiving' WHERE id=(SELECT provider_profile_id FROM provider_accounts WHERE id=${first.accountId})`;
    assert.equal((await store.detail(first.listingId)).provider?.display_name, 'Fako Living');
    await client`UPDATE provider_profiles SET display_name=E'\t\n' WHERE id=(SELECT provider_profile_id FROM provider_accounts WHERE id=${first.accountId})`;
    const unnamed = await store.detail(first.listingId);
    assert.equal(Object.hasOwn(unnamed, 'provider'), false);
    assert.equal(unnamed.id, first.listingId);
  } finally { await client`TRUNCATE users RESTART IDENTITY CASCADE`; await client.end(); }
});

void integration('public search, detail and media reject invalid provider identity', async (t) => {
  const { client } = createDatabase(process.env.DATABASE_TEST_URL!);
  try {
    for (const loss of ['revoked', 'status', 'expired', 'future', 'source-case', 'source-profile', 'source-applicant'] as const) {
      await client`TRUNCATE users RESTART IDENTITY CASCADE`;
      const fixture = await createPublishedFixture(client);
      const store = new PublicListingStore(client, true);
      assert.equal((await store.search({})).items[0]?.id, fixture.listingId);
      assert.equal((await store.detail(fixture.listingId)).provider?.identity_verified, true);
      assert.equal((await store.media(fixture.listingId, fixture.mediaId, 640)).storageReference, fixture.storageReference);
      if (loss === 'source-profile' || loss === 'source-applicant') {
        const other = (await client<{id:string}[]>`INSERT INTO users(account_state) VALUES ('ACTIVE') RETURNING id`)[0]!;
        const subject = (await client<{profile_id:string;user_id:string}[]>`SELECT pp.id AS profile_id,pp.user_id FROM provider_accounts pa JOIN provider_profiles pp ON pp.id=pa.provider_profile_id WHERE pa.id=${fixture.accountId}`)[0]!;
        let profileId = subject.profile_id;
        if (loss === 'source-profile') {
          const profile = (await client<{id:string}[]>`INSERT INTO provider_profiles(user_id,provider_types,display_name,state) VALUES (${other.id},ARRAY['OWNER'],'Other identity subject','ACTIVE') RETURNING id`)[0]!;
          profileId = profile.id;
        }
        // Source-case snapshots are immutable. Seed a distinct mismatched
        // source, then exercise the claim FK's missing subject constraint.
        const source = (await client<{id:string}[]>`INSERT INTO verification_cases(provider_profile_id,applicant_user_id,verification_type,state,policy_version,idempotency_key,submitted_at,valid_until)
          VALUES (${profileId},${loss === 'source-applicant' ? other.id : subject.user_id},'PROVIDER_IDENTITY','VERIFIED','provider-identity-synthetic-v1',${randomUUID()},statement_timestamp(),statement_timestamp()+interval '1 year') RETURNING id`)[0]!;
        await client`UPDATE verification_claims SET source_case_id=${source.id} WHERE provider_profile_id=${subject.profile_id}`;
      } else if (loss === 'source-case')
        await client`UPDATE verification_cases SET state='REVOKED' WHERE provider_profile_id=(SELECT provider_profile_id FROM provider_accounts WHERE id=${fixture.accountId})`;
      else if (loss === 'revoked')
        await client`UPDATE verification_claims SET revoked_at=statement_timestamp() WHERE provider_profile_id=(SELECT provider_profile_id FROM provider_accounts WHERE id=${fixture.accountId})`;
      else if (loss === 'status')
        await client`UPDATE verification_claims SET status='REVOKED' WHERE provider_profile_id=(SELECT provider_profile_id FROM provider_accounts WHERE id=${fixture.accountId})`;
      else if (loss === 'expired')
        await client`UPDATE verification_claims SET valid_until=statement_timestamp()-interval '1 second' WHERE provider_profile_id=(SELECT provider_profile_id FROM provider_accounts WHERE id=${fixture.accountId})`;
      else
        await client`UPDATE verification_claims SET valid_from=statement_timestamp()+interval '1 day' WHERE provider_profile_id=(SELECT provider_profile_id FROM provider_accounts WHERE id=${fixture.accountId})`;
      await t.test(`${loss} hides search results`, async () => {
        assert.deepEqual((await store.search({})).items.map(item => item.id), []);
      });
      await t.test(`${loss} denies detail`, async () => {
        await assert.rejects(store.detail(fixture.listingId), { code: 'PUBLIC_LISTING_NOT_FOUND' });
      });
      await t.test(`${loss} denies media`, async () => {
        await assert.rejects(store.media(fixture.listingId, fixture.mediaId, 640), { code: 'PUBLIC_LISTING_NOT_FOUND' });
      });
    }
  } finally { await client`TRUNCATE users RESTART IDENTITY CASCADE`; await client.end(); }
});

for (const loss of ['identity', 'relationship'] as const) void integration(`public provider context rejects ${loss} revoked after the final visibility snapshot`, async () => {
  const { client } = createDatabase(process.env.DATABASE_TEST_URL!);
  const writer = postgres(process.env.DATABASE_TEST_URL!, { max: 1, prepare: false });
  drizzle(writer);
  try {
    await client`TRUNCATE users RESTART IDENTITY CASCADE`;
    const fixture = await createPublishedFixture(client);
    let visibilityReads = 0;
    const store = new PublicListingStore(client, true, async (sql, ids, options) => {
      const snapshot = await readPublicListingVisibilities(sql, ids, options);
      assert.equal(snapshot.get(fixture.listingId)?.visible, true);
      if (++visibilityReads === 2) {
        // Commit on an independent connection after the last shared check has
        // produced its eligible snapshot, immediately before context projection.
        if (loss === 'identity')
          await writer`UPDATE verification_claims SET revoked_at=statement_timestamp() WHERE provider_profile_id=(SELECT provider_profile_id FROM provider_accounts WHERE id=${fixture.accountId})`;
        else
          await writer`UPDATE provider_property_relationships SET authorization_status='REVOKED' WHERE id=${fixture.relationshipId}`;
      }
      return snapshot;
    });
    await assert.rejects(store.detail(fixture.listingId), { code: 'PUBLIC_LISTING_NOT_FOUND' });
    assert.equal(visibilityReads, 2, 'the final producing context query rejects the committed loss');
  } finally {
    await writer.end();
    await client`TRUNCATE users RESTART IDENTITY CASCADE`; await client.end();
  }
});

for (const loss of ['identity', 'relationship'] as const) void integration(`public provider context checks ${loss} expiry at the producing statement`, async () => {
  const { client } = createDatabase(process.env.DATABASE_TEST_URL!);
  const writer = postgres(process.env.DATABASE_TEST_URL!, { max: 1, prepare: false });
  drizzle(writer);
  try {
    await client`TRUNCATE users RESTART IDENTITY CASCADE`;
    const fixture = await createPublishedFixture(client);
    let reads = 0;
    const store = new PublicListingStore(client, true, async (sql, ids, options) => {
      const snapshot = await readPublicListingVisibilities(sql, ids, options);
      assert.equal(snapshot.get(fixture.listingId)?.visible, true);
      if (++reads === 2) {
        // Keep PostgreSQL microseconds: a transaction-time now() check would
        // accept this boundary, but the later producing statement must deny.
        const expiry = (await sql<{boundary:string}[]>`SELECT (transaction_timestamp()+interval '1 microsecond')::text AS boundary`)[0]!.boundary;
        if (loss === 'identity')
          await writer`UPDATE verification_claims SET valid_until=${expiry}::timestamptz WHERE provider_profile_id=(SELECT provider_profile_id FROM provider_accounts WHERE id=${fixture.accountId})`;
        else
          await writer`UPDATE provider_property_relationships SET valid_until=${expiry}::timestamptz WHERE id=${fixture.relationshipId}`;
      }
      return snapshot;
    });
    await assert.rejects(store.detail(fixture.listingId), { code: 'PUBLIC_LISTING_NOT_FOUND' });
    assert.equal(reads, 2);
  } finally {
    await writer.end();
    await client`TRUNCATE users RESTART IDENTITY CASCADE`; await client.end();
  }
});

void integration('public provider context remains readable during a pending identity renewal decision', async () => {
  const { client } = createDatabase(process.env.DATABASE_TEST_URL!);
  const reader = postgres(process.env.DATABASE_TEST_URL!, { max: 1, prepare: false });
  const writer = postgres(process.env.DATABASE_TEST_URL!, { max: 1, prepare: false });
  drizzle(reader); drizzle(writer);
  let release = () => {};
  let abort = (_error: Error) => {};
  let write: Promise<unknown> | undefined;
  let read: Promise<unknown> | undefined;
  try {
    await client`TRUNCATE users RESTART IDENTITY CASCADE`;
    const fixture = await createPublishedFixture(client);
    const subject = (await client<{id:string;user_id:string;source_case_id:string}[]>`SELECT pp.id,pp.user_id,vc.source_case_id FROM provider_accounts pa JOIN provider_profiles pp ON pp.id=pa.provider_profile_id JOIN verification_claims vc ON vc.provider_profile_id=pp.id WHERE pa.id=${fixture.accountId}`)[0]!;
    await client`UPDATE verification_claims SET valid_until=statement_timestamp()+interval '10 days' WHERE provider_profile_id=${subject.id}`;
    await client`UPDATE verification_cases SET valid_until=statement_timestamp()+interval '10 days' WHERE id=${subject.source_case_id}`;
    const renewal = (await client<{id:string}[]>`INSERT INTO verification_cases(provider_profile_id,applicant_user_id,previous_case_id,verification_type,state,policy_version,idempotency_key,submitted_at)
      VALUES (${subject.id},${subject.user_id},${subject.source_case_id},'PROVIDER_IDENTITY','PENDING','provider-identity-synthetic-v1',${randomUUID()},statement_timestamp()) RETURNING id`)[0]!;
    const readerPid = (await reader<{pid:number}[]>`SELECT pg_backend_pid() AS pid`)[0]!.pid;
    const writerPid = (await writer<{pid:number}[]>`SELECT pg_backend_pid() AS pid`)[0]!.pid;
    let acquired = () => {};
    const held = new Promise<void>(resolve => { acquired = resolve; });
    const gate = new Promise<void>((resolve, reject) => { release = resolve; abort = reject; });
    // Match the existing verification decision's case -> claim -> profile ->
    // account write order, pausing while the old committed claim remains valid.
    write = writer.begin(async tx => {
      await tx`UPDATE verification_cases SET state='VERIFIED',version=version+1,valid_until=statement_timestamp()+interval '1 year' WHERE id=${renewal.id}`;
      await tx`UPDATE verification_claims SET source_case_id=${renewal.id},valid_from=statement_timestamp(),valid_until=statement_timestamp()+interval '1 year' WHERE provider_profile_id=${subject.id}`;
      acquired();
      await gate;
      await tx`UPDATE provider_profiles SET verification_status='VERIFIED' WHERE id=${subject.id}`;
      await tx`UPDATE provider_accounts SET updated_at=statement_timestamp() WHERE id=${fixture.accountId}`;
    });
    await Promise.race([held, write.then(() => { throw Error('Renewal exited before its barrier'); })]);
    let settled = false;
    read = new PublicListingStore(reader, true).detail(fixture.listingId).then(
      value => { settled = true; return { value, error: null }; },
      error => { settled = true; return { value: null, error }; },
    );
    let blocked = false;
    const deadline = Date.now() + 5000;
    while (!settled && Date.now() < deadline) {
      if ((await client`SELECT pid FROM pg_stat_activity WHERE pid=${readerPid} AND wait_event_type='Lock' AND ${writerPid}=ANY(pg_blocking_pids(${readerPid}))`)[0]) { blocked = true; break; }
      await new Promise<void>(resolve => setImmediate(resolve));
    }
    if (blocked || !settled) abort(new Error('Read-only provider context waited on identity renewal'));
    assert.equal(blocked, false, 'read-only context adds no renewal row-lock dependency');
    assert.equal(settled, true, 'current committed provider information remains readable');
    const result = await read as {value:{provider?:{identity_verified:boolean}} | null;error:unknown};
    assert.equal(result.error, null);
    assert.equal(result.value?.provider?.identity_verified, true);
    release();
    await write;
    assert.equal((await client<{source_case_id:string}[]>`SELECT source_case_id FROM verification_claims WHERE provider_profile_id=${subject.id}`)[0]!.source_case_id, renewal.id);
  } finally {
    abort(new Error('Release bounded renewal fixture'));
    await write?.catch(() => {}); await read?.catch(() => {});
    await reader.end(); await writer.end();
    await client`TRUNCATE users RESTART IDENTITY CASCADE`; await client.end();
  }
});

void integration('public keyset pagination is deterministic across newest and tied price orders', async () => {
  const { client } = createDatabase(process.env.DATABASE_TEST_URL!);
  try {
    await client`TRUNCATE users RESTART IDENTITY CASCADE`;
    const first = await createPublishedFixture(client);
    const second = await createPublishedFixture(client);
    const third = await createPublishedFixture(client);
    const hidden = await createPublishedFixture(client);
    await client`UPDATE listings SET last_confirmed_at=statement_timestamp()-interval '2 seconds',expires_at=statement_timestamp()-interval '1 second' WHERE id=${hidden.listingId}`;
    const authority = new AuthorityRiskStore(client);
    await authority.evaluate(first.relationshipId); await authority.evaluate(second.relationshipId); await authority.evaluate(third.relationshipId);
    const store = new PublicListingStore(client, true);
    assert.equal((await client`SELECT count(*)::int AS count FROM listings WHERE publication_status='PUBLISHED' AND moderation_status='APPROVED'`)[0]?.count,4);
    assert.equal((await readPublicListingVisibilities(client,[first.listingId,second.listingId,third.listingId],{allowSyntheticVerification:true})).size,3);
    assert.equal((await store.detail(first.listingId)).id, first.listingId);
    let visibilityBatches = 0;
    const batchedStore = new PublicListingStore(client, true, async (sql, ids, options) => { visibilityBatches += 1; return readPublicListingVisibilities(sql, ids, options); });
    await batchedStore.search({ limit: 20 });
    assert.equal(visibilityBatches, 1);
    const newestOne = await store.search({ sort:'newest', limit:1 });
    assert.equal(newestOne.items.length,1); assert.equal(newestOne.has_more,true); assert.ok(newestOne.next_cursor);
    const newestTwo = await store.search({ sort:'newest', limit:1, cursor:newestOne.next_cursor! });
    assert.equal(newestTwo.items.length,1); assert.equal(newestTwo.has_more,true); assert.ok(newestTwo.next_cursor);
    const newestThree = await store.search({ sort:'newest', limit:1, cursor:newestTwo.next_cursor! });
    assert.equal(newestThree.items.length,1); assert.equal(new Set([newestOne.items[0]!.id,newestTwo.items[0]!.id,newestThree.items[0]!.id]).size,3);
    const ascending = await store.search({ sort:'price_asc', limit:2 });
    assert.equal(ascending.items.length,2); assert.equal(ascending.has_more,true);
    const ascendingNext = await store.search({ sort:'price_asc', limit:2, cursor:ascending.next_cursor! });
    assert.equal(ascendingNext.items.length,1); assert.equal(new Set([...ascending.items,...ascendingNext.items].map((item)=>item.id)).size,3);
    const descending = await store.search({ sort:'price_desc', limit:2 });
    const descendingNext = await store.search({ sort:'price_desc', limit:2, cursor:descending.next_cursor! });
    assert.equal(new Set([...descending.items,...descendingNext.items].map((item)=>item.id)).size,3);
    await assert.rejects(store.search({ sort:'price_desc', limit:1, cursor:newestOne.next_cursor! }), { code:'PUBLIC_CURSOR_INVALID' });
    await assert.rejects(store.search({ sort:'newest', city:'Douala', limit:1, cursor:newestOne.next_cursor! }), { code:'PUBLIC_CURSOR_INVALID' });
    await assert.rejects(store.search({ limit:21 }), { code:'PUBLIC_FILTER_INVALID' });
    assert.ok([first.listingId,second.listingId,third.listingId].every((id)=>[...ascending.items,...ascendingNext.items].some((item)=>item.id===id)));
  } finally { await client`TRUNCATE users RESTART IDENTITY CASCADE`; await client.end(); }
});

void integration('public visibility loss removes listings from search, detail and media', async () => {
  const cases: Array<{ name: string; setup?: boolean; mutate: (client: ReturnType<typeof createDatabase>['client'], fixture: Fixture) => Promise<void> }> = [
    { name: 'publication', mutate: async (client, fixture) => { await client`UPDATE listings SET publication_status='DRAFT' WHERE id=${fixture.listingId}`; } },
    { name: 'moderation', mutate: async (client, fixture) => { await client`UPDATE listings SET moderation_status='IN_REVIEW' WHERE id=${fixture.listingId}`; } },
    { name: 'approved revision mismatch', mutate: async (client, fixture) => { const rows=await client<{id:string}[]>`INSERT INTO listing_revisions(listing_id,version,title,description,created_by_user_id) SELECT l.id,r.version+1,r.title,r.description,l.created_by_user_id FROM listings l JOIN listing_revisions r ON r.id=l.current_revision_id WHERE l.id=${fixture.listingId} RETURNING id`; await client`UPDATE listings SET current_revision_id=${rows[0]!.id} WHERE id=${fixture.listingId}`; } },
    { name: 'approved submission mismatch', mutate: async (client, fixture) => { const rows=await client<{revision_id:string;submission_id:string}[]>`WITH revision AS (INSERT INTO listing_revisions(listing_id,version,title,description,created_by_user_id) SELECT l.id,r.version+1,r.title,r.description,l.created_by_user_id FROM listings l JOIN listing_revisions r ON r.id=l.current_revision_id WHERE l.id=${fixture.listingId} RETURNING id), submission AS (INSERT INTO listing_submissions(listing_id,listing_revision_id,offering_id,offering_version_id,provider_property_relationship_id,submitted_by_user_id,idempotency_key,media_snapshot) SELECT l.id,revision.id,o.id,ov.id,l.provider_property_relationship_id,l.created_by_user_id,${randomUUID()},jsonb_agg(jsonb_build_object('listing_media_id',lm.id,'media_asset_id',lm.media_asset_id,'display_order',lm.display_order,'is_cover',lm.is_cover)) FROM listings l JOIN revision ON true JOIN offerings o ON o.listing_id=l.id JOIN offering_versions ov ON ov.id=o.current_version_id JOIN listing_media lm ON lm.listing_id=l.id WHERE l.id=${fixture.listingId} GROUP BY l.id,revision.id,o.id,ov.id,l.provider_property_relationship_id,l.created_by_user_id RETURNING id,listing_revision_id) SELECT submission.listing_revision_id AS revision_id,submission.id AS submission_id FROM submission`; await client`UPDATE listings SET approved_submission_id=${rows[0]!.submission_id} WHERE id=${fixture.listingId}`; } },
    { name: 'freshness', mutate: async (client, fixture) => { await client`UPDATE listings SET last_confirmed_at=statement_timestamp()-interval '2 seconds',expires_at=statement_timestamp()-interval '1 second' WHERE id=${fixture.listingId}`; } },
    { name: 'provider', mutate: async (client, fixture) => { await client`UPDATE provider_profiles SET state='SUSPENDED' WHERE user_id=(SELECT pp.user_id FROM listings l JOIN provider_accounts pa ON pa.id=l.provider_account_id JOIN provider_profiles pp ON pp.id=pa.provider_profile_id WHERE l.id=${fixture.listingId})`; } },
    { name: 'identity', mutate: async (client, fixture) => { await client`UPDATE verification_claims SET valid_until=statement_timestamp()-interval '1 second' WHERE provider_profile_id=(SELECT pp.id FROM listings l JOIN provider_accounts pa ON pa.id=l.provider_account_id JOIN provider_profiles pp ON pp.id=pa.provider_profile_id WHERE l.id=${fixture.listingId})`; } },
    { name: 'relationship', mutate: async (client, fixture) => { await client`UPDATE provider_property_relationships SET authorization_status='REVOKED' WHERE id=${fixture.relationshipId}`; } },
    { name: 'principal mismatch', mutate: async (client, fixture) => { const user=await client<{id:string}[]>`INSERT INTO users(account_state) VALUES ('ACTIVE') RETURNING id`; const profile=await client<{id:string}[]>`INSERT INTO provider_profiles(user_id,provider_types,display_name,state) VALUES (${user[0]!.id},ARRAY['OWNER'],'Other public owner','ACTIVE') RETURNING id`; const account=await client<{id:string}[]>`INSERT INTO provider_accounts(provider_profile_id,state) VALUES (${profile[0]!.id},'ACTIVE') RETURNING id`; await client`UPDATE listings SET provider_account_id=${account[0]!.id} WHERE id=${fixture.listingId}`; } },
    { name: 'property', mutate: async (client, fixture) => { await client`UPDATE properties SET record_state='ARCHIVED' WHERE id=(SELECT property_id FROM listings WHERE id=${fixture.listingId})`; } },
    { name: 'offering', mutate: async (client, fixture) => { await client`UPDATE offering_versions SET amount_minor=NULL WHERE id=(SELECT current_version_id FROM offerings WHERE listing_id=${fixture.listingId})`; } },
    { name: 'stale offering replacement', mutate: async (client, fixture) => { const rows=await client<{id:string;offering_id:string}[]>`INSERT INTO offering_versions(offering_id,version,currency,amount_minor,pricing_period,available_from,created_by_user_id) SELECT ov.offering_id,ov.version+1,ov.currency,ov.amount_minor,ov.pricing_period,ov.available_from,l.created_by_user_id FROM offering_versions ov JOIN offerings o ON o.current_version_id=ov.id JOIN listings l ON l.id=o.listing_id WHERE l.id=${fixture.listingId} RETURNING id,offering_id`; await client`UPDATE offerings SET current_version_id=${rows[0]!.id} WHERE id=${rows[0]!.offering_id}`; } },
    { name: 'media processing', mutate: async (client, fixture) => { await client`UPDATE media_assets SET lifecycle='PROCESSING' WHERE id=(SELECT media_asset_id FROM listing_media WHERE id=${fixture.mediaId})`; } },
    { name: 'media approval', mutate: async (client, fixture) => { await client`UPDATE listing_media SET review_status='NOT_REVIEWED' WHERE id=${fixture.mediaId}`; } },
    { name: 'cover', mutate: async (client, fixture) => { await client`UPDATE listing_media SET is_cover=false WHERE id=${fixture.mediaId}`; } },
    { name: 'media removed', mutate: async (client, fixture) => { await client`UPDATE listing_media SET removed_at=statement_timestamp() WHERE id=${fixture.mediaId}`; } },
    { name: 'media replaced', mutate: async (client, fixture) => { const asset=await client<{id:string}[]>`INSERT INTO media_assets(owner_provider_account_id,classification,storage_reference,lifecycle,original_mime,original_bytes,derivative_manifest) VALUES (${fixture.accountId},'PUBLIC_MARKETPLACE',${randomUUID()},'READY','image/png',128,'{"640":{"mime":"image/webp","width":16,"height":12,"bytes":160}}'::jsonb) RETURNING id`; await client`UPDATE listing_media SET media_asset_id=${asset[0]!.id} WHERE id=${fixture.mediaId}`; } },
    { name: 'market', mutate: async (client, fixture) => { await client`UPDATE listings SET market_status='RENTED' WHERE id=${fixture.listingId}`; } },
    { name: 'authority absent', mutate: async () => {} },
    { name: 'authority stale', mutate: async (client) => { await client`UPDATE authority_risk_source_clock SET version=version+1 WHERE singleton`; } },
    { name: 'authority incomplete', mutate: async (client, fixture) => { await client`UPDATE authority_risk_source_clock SET version=version+1 WHERE singleton`; await client`INSERT INTO authority_risk_evaluations(relationship_id,relationship_version,principal_id,principal_version,source_version,rule_version,outcome,source_coverage,trigger_findings,applicable_case_ids) SELECT r.id,r.authority_version,r.provider_account_id,a.authority_principal_version,c.version,'authority-risk-internal-v1','INCOMPLETE','{"relationships":"INCOMPLETE"}'::jsonb,'{"dispute":"UNAVAILABLE"}'::jsonb,'{}'::uuid[] FROM listings l JOIN provider_property_relationships r ON r.id=l.provider_property_relationship_id JOIN provider_accounts a ON a.id=r.provider_account_id CROSS JOIN authority_risk_source_clock c WHERE l.id=${fixture.listingId} AND c.singleton`; } },
    { name: 'authority hold', mutate: async (client, fixture) => { const relation=await client<{relationship_id:string;property_id:string;principal_id:string}[]>`SELECT provider_property_relationship_id AS relationship_id,property_id,provider_account_id AS principal_id FROM listings WHERE id=${fixture.listingId}`; const cases=await client<{id:string}[]>`INSERT INTO authority_risk_cases(property_id,relationship_id,principal_id,subject_scope,trigger_kind,allegation_kind,assigned_staff_user_id,source_provenance,received_at,reason_code,safe_remediation) VALUES (${relation[0]!.property_id},${relation[0]!.relationship_id},${relation[0]!.principal_id},'RELATIONSHIP','DISPUTE','REPORTED',(SELECT created_by_user_id FROM properties WHERE id=${relation[0]!.property_id}),'STAFF_OBSERVATION',statement_timestamp(),'DISPUTE_REPORTED','Contact support for authority review.') RETURNING id`; await client`INSERT INTO authority_risk_case_actions(case_id,action,reason_code,request_id) VALUES (${cases[0]!.id},'OPENED','DISPUTE_REPORTED',${randomUUID()})`; await new AuthorityRiskStore(client).evaluate(relation[0]!.relationship_id); } },
  ];
  for (const current of cases) {
    const { client } = createDatabase(process.env.DATABASE_TEST_URL!);
    try {
      await client`TRUNCATE users RESTART IDENTITY CASCADE`;
      const fixture = await createPublishedFixture(client, current.name === 'authority absent');
      const store = new PublicListingStore(client, true);
      if (current.name !== 'authority absent') assert.equal((await store.search({})).items[0]?.id, fixture.listingId, current.name);
      await current.mutate(client, fixture);
      assert.deepEqual((await store.search({})).items, [], current.name);
      await assert.rejects(store.detail(fixture.listingId), { code: 'PUBLIC_LISTING_NOT_FOUND' }, current.name);
      await assert.rejects(store.media(fixture.listingId, fixture.mediaId, 640), { code: 'PUBLIC_LISTING_NOT_FOUND' }, current.name);
    } finally { await client`TRUNCATE users RESTART IDENTITY CASCADE`; await client.end(); }
  }
});

type Fixture = { listingId: string; mediaId: string; accountId: string; relationshipId: string; storageReference: string };

async function createPublishedFixture(client: ReturnType<typeof createDatabase>['client'], skipAuthority = false, plotSize?: number | null): Promise<Fixture> {
  const users = await client<{id:string}[]>`INSERT INTO users(account_state) VALUES ('ACTIVE') RETURNING id`;
  const ownerId = users[0]!.id;
  const phone = `+237690${randomUUID().replace(/\D/g,'').slice(0,7).padEnd(7,'0')}`;
  await client`INSERT INTO phone_contacts(user_id,normalized_e164,verified_at,verification_version) VALUES (${ownerId},${phone},statement_timestamp(),1)`;
  const profile = await client<{id:string}[]>`INSERT INTO provider_profiles(user_id,provider_types,display_name,state,verification_status) VALUES (${ownerId},ARRAY['OWNER'],'Public synthetic owner','ACTIVE','VERIFIED') RETURNING id`;
  const account = await client<{id:string}[]>`INSERT INTO provider_accounts(provider_profile_id,state) VALUES (${profile[0]!.id},'ACTIVE') RETURNING id`;
  const propertyStore = new PropertyDraftStore(client);
  const property = await propertyStore.createProperty(ownerId,{
    region:'Littoral',city:'Douala',neighborhood:'Akwa',relationshipType:'OWNER',
    ...(plotSize === undefined ? {propertyType:'APARTMENT',bedrooms:2} :
      // A legacy plot can have a specification other than area.
      {propertyType:'LAND', ...(plotSize === null ? {bedrooms:0} : {sizeSqm:plotSize})}),
  });
  const draft = await propertyStore.createDraft(ownerId,{propertyId:property.id,purpose:'RENT',title:'Public synthetic flat',description:'A public synthetic listing for isolated discovery',amountMinor:200000,availableFrom:'2026-10-01'});
  const verificationCase = await client<{id:string}[]>`INSERT INTO verification_cases(provider_profile_id,applicant_user_id,verification_type,state,policy_version,idempotency_key,submitted_at,valid_until) VALUES (${profile[0]!.id},${ownerId},'PROVIDER_IDENTITY','VERIFIED','provider-identity-synthetic-v1',${randomUUID()},statement_timestamp(),statement_timestamp()+interval '1 year') RETURNING id`;
  await client`INSERT INTO verification_claims(provider_profile_id,claim_type,status,source_case_id,valid_from,valid_until) VALUES (${profile[0]!.id},'PROVIDER_IDENTITY','VERIFIED',${verificationCase[0]!.id},statement_timestamp(),statement_timestamp()+interval '1 year')`;
  const storageReference = randomUUID();
  const asset = await client<{id:string}[]>`INSERT INTO media_assets(owner_provider_account_id,classification,storage_reference,lifecycle,original_mime,original_bytes,derivative_manifest) VALUES (${account[0]!.id},'PUBLIC_MARKETPLACE',${storageReference},'READY','image/png',128,'{"320":{"mime":"image/webp","width":8,"height":6,"bytes":80},"640":{"mime":"image/webp","width":16,"height":12,"bytes":160}}'::jsonb) RETURNING id`;
  const media = await client<{id:string}[]>`INSERT INTO listing_media(listing_id,media_asset_id,display_order,is_cover,review_status,attached_by_user_id) VALUES (${draft.id},${asset[0]!.id},0,true,'APPROVED',${ownerId}) RETURNING id`;
  const relationship = await client<{id:string}[]>`SELECT provider_property_relationship_id AS id FROM listings WHERE id=${draft.id}`;
  if (!skipAuthority) await new AuthorityRiskStore(client).evaluate(relationship[0]!.id);
  let submittedId: string;
  let submittedRevisionId: string;
  if (skipAuthority) {
    const rows = await client<{id:string;listing_revision_id:string}[]>`INSERT INTO listing_submissions(listing_id,listing_revision_id,offering_id,offering_version_id,provider_property_relationship_id,submitted_by_user_id,idempotency_key,media_snapshot) SELECT l.id,r.id,o.id,ov.id,l.provider_property_relationship_id,${ownerId},${randomUUID()},jsonb_agg(jsonb_build_object('listing_media_id',lm.id,'media_asset_id',lm.media_asset_id,'display_order',lm.display_order,'is_cover',lm.is_cover)) FROM listings l JOIN listing_revisions r ON r.id=l.current_revision_id JOIN offerings o ON o.listing_id=l.id JOIN offering_versions ov ON ov.id=o.current_version_id JOIN listing_media lm ON lm.listing_id=l.id WHERE l.id=${draft.id} GROUP BY l.id,r.id,o.id,ov.id,l.provider_property_relationship_id RETURNING id,listing_revision_id`;
    submittedId = rows[0]!.id; submittedRevisionId = rows[0]!.listing_revision_id;
  } else {
    const result = await new ListingSubmissionStore(client,true).submit(ownerId,draft.id,{revisionId:draft.revisionId,offeringVersionId:draft.offeringVersionId,idempotencyKey:randomUUID(),requestId:randomUUID()});
    assert.ok(result.submission); submittedId = result.submission.id; submittedRevisionId = result.submission.revisionId;
  }
  await client`UPDATE listings SET publication_status='PUBLISHED',moderation_status='APPROVED',approved_revision_id=${submittedRevisionId},approved_submission_id=${submittedId},approved_by_user_id=${ownerId},approved_at=statement_timestamp(),last_confirmed_at=statement_timestamp(),expires_at=statement_timestamp()+interval '30 days' WHERE id=${draft.id}`;
  return { listingId:draft.id,mediaId:media[0]!.id,accountId:account[0]!.id,relationshipId:relationship[0]!.id,storageReference };
}
