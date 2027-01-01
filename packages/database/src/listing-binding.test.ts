import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { ListingModerationStore, reviewBinding } from './listing-moderation.js';
import type { StaffPrincipal } from './staff.js';

void test('a review only acknowledges one session and exact submission, revision, offer, media and declarations', () => {
  const session = randomUUID();
  const item: Parameters<typeof reviewBinding>[1] = {
    submission_id: randomUUID(), listing_id: randomUUID(), revision_id: randomUUID(), revision_version: 1,
    offering_id: randomUUID(), offering_version_id: randomUUID(),
    media_snapshot: [{ listing_media_id: randomUUID(), media_asset_id: randomUUID(), display_order: 0, is_cover: true }],
    submitted_property: { property_type: 'LAND', amenities: [{ id: 'FENCED', state: 'ABSENT' }] },
  };
  const token = reviewBinding(session, item);
  assert.match(token, /^[a-f0-9]{64}$/);
  assert.equal(reviewBinding(session, structuredClone(item)), token);
  assert.notEqual(reviewBinding(randomUUID(), item), token);
  for (const key of ['submission_id', 'listing_id', 'revision_id', 'offering_id', 'offering_version_id']) {
    assert.notEqual(reviewBinding(session, { ...item, [key]: randomUUID() }), token);
  }
  assert.notEqual(reviewBinding(session, { ...item, revision_version: 2 }), token);
  assert.notEqual(reviewBinding(session, { ...item, media_snapshot: [] }), token);
  const variants = [null, { property_type: 'LAND', amenities: [] },
    { property_type: 'LAND', amenities: [{ id: 'FENCED', state: 'PRESENT' }] },
    { property_type: 'HOUSE', amenities: [] }] satisfies Array<typeof item.submitted_property>;
  assert.equal(new Set([token, ...variants.map(submitted_property =>
    reviewBinding(session, { ...item, submitted_property }))]).size, 5);
});

void test('legacy review can never publish even with the correct session acknowledgement', async () => {
  const principal = { row: { id: randomUUID(), user_id: randomUUID() } } as StaffPrincipal;
  const listing = randomUUID(), revision = randomUUID(), offer = randomUUID(), version = randomUUID(), id = randomUUID();
  const row = { listing_id: listing, offering_id: offer, offering_version_id: version, submitted_property: null, media_snapshot: [] };
  function query(parts: TemplateStringsArray) {
    const sql = parts.join('?');
    if (sql.includes('FROM staff_sessions')) return [{ recently_authenticated: true }];
    if (sql.includes('FROM staff_grants')) return [{ role: 'LISTING_MODERATOR', permission_scope: { kind: 'region', id: 'Littoral', permissions: ['listing:moderate'] } }];
    if (sql.includes('FROM listing_submissions WHERE')) return [{ ...row, id, listing_revision_id: revision }];
    if (sql.includes('FROM listings l JOIN properties')) return [{ ...row, region: 'Littoral', publication_status: 'PENDING_REVIEW',
      moderation_status: 'IN_REVIEW', current_revision_id: revision, revision_version: 1, current_offering_version_id: version }];
    assert.doesNotMatch(sql, /INSERT INTO listing_revision_moderation_actions|UPDATE listings/);
    return [];
  }
  const client = Object.assign(query, { begin: (run: (tx: typeof query) => unknown) => run(query) });
  const submissions = { readinessInTransaction: async () => ({ revisionId: revision, offeringVersionId: version, submission: { id, mediaSnapshot: [] } }) };
  const store = new ListingModerationStore(client as never, submissions as never);
  const input = { submissionId: id, revisionId: revision, expectedVersion: 1, command: 'APPROVE_AND_PUBLISH' as const,
    reasonCode: 'CONTENT_REVIEWED', reasonText: 'Synthetic review', requestId: randomUUID(), idempotencyKey: randomUUID(),
    reviewBinding: reviewBinding(principal.row.id, { ...row, revision_id: revision, submission_id: id, revision_version: 1 }) };
  await assert.rejects(store.decide(principal, listing, input), { code: 'STALE_VERSION', message: /Legacy submission/ });
  await assert.rejects(store.decide(principal, listing, { ...input, reviewBinding: '' }), { code: 'INVALID_INPUT' });
});
