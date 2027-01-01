import assert from 'node:assert/strict';
import test from 'node:test';
import type postgres from 'postgres';
import { amenities } from './amenities.js';
import { PropertyDraftStore } from './property.js';
import { PublicListingStore } from './public-listing.js';

const water = { id: 'WATER_CONNECTION', state: 'ABSENT' };
const fence = { id: 'FENCED', state: 'PRESENT' };

void test('canonical provider facts are bounded, tri-state and type-specific', () => {
  assert.deepEqual(amenities(undefined, 'LAND'), []);
  assert.deepEqual(amenities([fence, water], 'LAND'), [water, fence]);
  const ids = ['WATER_CONNECTION', 'ELECTRICITY_CONNECTION', 'FENCED', 'PARKING', 'BACKUP_POWER', 'AIR_CONDITIONING'];
  const full = ids.map(id => ({ id, state: 'PRESENT' }));
  for (const kind of ['HOUSE', 'APARTMENT', 'ROOM', 'COMMERCIAL']) assert.deepEqual(amenities(full, kind), full);
  for (const bad of [null, {}, [null], [water, water], [water, { ...water, state: 'PRESENT' }],
    [{ ...water, id: 'UNKNOWN' }], [{ ...water, state: false }], [{ ...water, notes: 'extra' }],
    [...full, fence], ...full.slice(3).map(entry => [entry])]) {
    assert.throws(() => amenities(bad, 'LAND'), { code: 'PROPERTY_INPUT_INVALID' });
  }
});

// Tagged-template double. Checks store control flow only, never runs SQL.
void test('amenity-only writes respect the existing account, listing and version gates', async () => {
  const rows = [[{ account_id: 'provider' }], [{ id: 'property' }], [{ publication_status: 'DRAFT' }],
    [{ version: 2, property_type: 'LAND' }], [{ blocked: false }]];
  for (const [index, replacement, code] of [
    [0, [], 'PROVIDER_ELIGIBILITY_REQUIRED'], [1, [], 'PROPERTY_SCOPE_DENIED'],
    [2, [{ publication_status: 'PENDING_REVIEW' }], 'PROPERTY_EDIT_STATE_INVALID'],
    [2, [{ publication_status: 'PUBLISHED' }], 'PROPERTY_EDIT_STATE_INVALID'],
    [3, [{ version: 3, property_type: 'LAND' }], 'STALE_VERSION'],
    [4, [{ blocked: true }], 'PROPERTY_EDIT_STATE_INVALID'],
  ] as const) {
    let step = 0;
    const client = { begin: (run: (tx: () => unknown) => unknown) =>
      run(() => step++ === index ? replacement : rows[step - 1]) };
    const store = new PropertyDraftStore(client as unknown as postgres.Sql);
    await assert.rejects(store.updateSpecifications('provider', 'property', { expectedVersion: 2, amenities: [water] }), { code });
    assert.equal(step, index + 1);
  }
});

void test('unapproved detail never reaches the public declaration projection', async () => {
  let reads = 0;
  const client = { begin: (_mode: string, run: (tx: () => unknown) => unknown) =>
    run(() => { reads++; return []; }) };
  const store = new PublicListingStore(client as unknown as postgres.Sql, false, async () =>
    new Map([['listing', { visible: false, reason: 'LISTING_NOT_PUBLISHED' }]]));
  await assert.rejects(store.detail('listing'), { code: 'PUBLIC_LISTING_NOT_FOUND' });
  assert.equal(reads, 0);
});

void test('both public projections carry the same controlled declarations and respect a later veto', async () => {
  const listing = { id: 'listing', property_type: 'LAND', amenities: [water, fence], expires_at: '2030-01-01' };
  function query(parts: TemplateStringsArray) {
    const sql = parts.join('?');
    if (!sql.trim()) return [];
    if (sql.includes('SELECT pp.display_name')) return [{ display_name: 'TEST provider' }];
    if (sql.includes('derivative_manifest')) return [];
    if (sql.includes('to_char(l.approved_at')) return [{ id: listing.id }];
    assert.match(sql, /p\.amenities/);
    return [listing];
  }
  const client = Object.assign(query, {
    unsafe: (fragment: string) => fragment,
    begin: (_mode: string, run: (tx: typeof query) => unknown) => run(query),
  });
  let allowed = true;
  const store = new PublicListingStore(client as unknown as postgres.Sql, false, async () =>
    new Map([[listing.id, { visible: allowed, reason: allowed ? 'VISIBLE' : 'APPROVED_SNAPSHOT_STALE' }]]));
  assert.deepEqual((await store.detail(listing.id)).property.amenities, listing.amenities);
  assert.deepEqual((await store.search({})).items[0]?.property.amenities, listing.amenities);
  allowed = false;
  assert.deepEqual((await store.search({})).items, []);
  await assert.rejects(store.detail(listing.id), { code: 'PUBLIC_LISTING_NOT_FOUND' });
});

void test('property correction binds the locked relationship and provider while checking every draft', async () => {
  const rows = [[{ account_id: 'account' }], [{ id: 'relationship' }], [{ publication_status: 'DRAFT' }],
    [{ version: 2, property_type: 'LAND' }], [{ blocked: false }], [], [],
    [{ id: 'property', property_type: 'LAND', amenities: [], size_sqm: null }]];
  const calls: { sql: string; args: unknown[] }[] = [];
  function query(parts: TemplateStringsArray, ...args: unknown[]) {
    calls.push({ sql: parts.join('?'), args });
    return rows.shift();
  }
  const client = { begin: (run: (tx: typeof query) => unknown) => run(query) };
  await new PropertyDraftStore(client as unknown as postgres.Sql)
    .updateSpecifications('actor', 'property', { expectedVersion: 2, amenities: [] });
  assert.match(calls[1]!.sql, /SELECT r.id .*valid_until>now\(\)\) FOR SHARE OF r/);
  assert.deepEqual(calls[1]!.args, ['property', 'actor', 'account']);
  assert.deepEqual(calls[2]!.args, ['property']);
  assert.match(calls[6]!.sql, /l\.provider_account_id=\?\s+AND l\.provider_property_relationship_id=\?/);
  assert.deepEqual(calls[6]!.args, ['actor', 'property', 'account', 'relationship']);
});
