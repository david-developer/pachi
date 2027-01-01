import { test, expect } from '@playwright/test';

test('synthetic scoped listing queue can approve without redundant photo previews', async ({ page }) => {
  const submission = await setup(page);
  let pending = true;
  let mode = 'flat';
  await page.route('**/api/listing-revisions', route => {
    if (mode === 'error') return route.fulfill({ status: 503, json: {} });
    const item = mode === 'flat' ? submission : { ...submission, review_binding: 'c'.repeat(64),
      title: 'Synthetic plot', submitted_property: mode === 'legacy' ? null : { property_type: 'LAND', amenities: [] } };
    return route.fulfill({ json: { submissions: pending ? [item] : [] } });
  });
  const previews: string[] = [];
  await page.route('**/api/listing-revisions/*/media/*/variants/640', route => { previews.push(route.request().url()); return route.fulfill({ contentType: 'image/png', body: Buffer.from('synthetic-preview') }); });
  await page.route('**/api/listing-revisions/*/decision', route => {
    expect(route.request().headers()['x-csrf-token']).toBe('synthetic-csrf');
    expect(route.request().postDataJSON()).toMatchObject({ review_binding: submission.review_binding, submission_id: submission.submission_id, revision_id: submission.revision_id, expected_version: 1, command: 'APPROVE_AND_PUBLISH', reason_code: 'CONTENT_REVIEWED', reason_text: 'Synthetic exact revision approved.' });
    expect(route.request().postDataJSON().idempotency_key).toMatch(/^[0-9a-f-]{36}$/i);
    pending = false;
    return route.fulfill({ status: 201, json: { action_id: '00000000-0000-4000-8000-000000000029', listing_id: submission.listing_id, submission_id: submission.submission_id, revision_id: submission.revision_id, command: 'APPROVE_AND_PUBLISH', publication_status: 'PUBLISHED', moderation_status: 'APPROVED', idempotent: false } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Refresh submitted revisions' }).click();
  await expect(page.getByText('Synthetic pending flat', { exact: false })).toBeVisible();
  await page.getByLabel('Decision').selectOption('APPROVE_AND_PUBLISH');
  await page.getByLabel('Internal reason code').fill('CONTENT_REVIEWED');
  await page.getByLabel('Internal reason', { exact: true }).fill('Synthetic exact revision approved.');
  const refresh = page.getByRole('button', { name: 'Refresh submitted revisions' });
  const approve = page.getByRole('button', { name: 'Record approve and publish' });
  const ack = page.getByLabel(/I reviewed revision/);
  const panel = page.getByRole('region', { name: 'Listing revision moderation' });
  const capture = async (name: string) => {
    if (process.env.PACHI_MOBILE_EVIDENCE_DIR) await panel.screenshot({path: process.env.PACHI_MOBILE_EVIDENCE_DIR + '/' + name + '.png'});
  };
  await expect(approve).toBeDisabled();
  await expect(panel.getByText('Unknown', {exact:true})).toHaveCount(4);
  await expect(panel.getByText('Absent', {exact:true})).toBeVisible();
  await expect(panel.getByText('Present', {exact:true})).toBeVisible();
  await ack.check();
  await expect(approve).toBeEnabled();
  await capture('apartment');
  mode = 'land';
  await refresh.click();
  await expect(panel.getByText('Submitted amenities · LAND')).toBeVisible();
  await expect(panel.getByText('Unknown', {exact:true})).toHaveCount(3);
  await expect(panel.getByText('Parking')).toHaveCount(0);
  await expect(ack).not.toBeChecked();
  await expect(approve).toBeDisabled();
  await capture('land');
  mode = 'legacy';
  await refresh.click();
  await expect(panel.getByText(/Legacy submission/)).toBeVisible();
  await ack.check();
  await expect(approve).toBeDisabled();
  await capture('legacy');
  mode = 'error';
  await refresh.click();
  await expect(panel.getByText(/queue unavailable/)).toBeVisible();
  await expect(ack).toHaveCount(0);
  mode = 'flat';
  await refresh.click();
  await expect(ack).not.toBeChecked();
  await ack.check();
  await approve.click();
  await expect(page.getByRole('status').filter({ hasText: 'Decision recorded for the exact submitted revision.' })).toBeVisible();
  expect(previews).toHaveLength(0);
});

async function setup(page: import("@playwright/test").Page) {
  const submission = {
    review_binding: 'b'.repeat(64),
    submitted_property: { property_type: 'APARTMENT', amenities: [
      { id: 'FENCED', state: 'ABSENT' }, { id: 'PARKING', state: 'PRESENT' },
    ] },
    submission_id: '00000000-0000-4000-8000-000000000021',
    listing_id: '00000000-0000-4000-8000-000000000022',
    revision_id: '00000000-0000-4000-8000-000000000023',
    revision_version: 1,
    offering_id: '00000000-0000-4000-8000-000000000024',
    offering_version_id: '00000000-0000-4000-8000-000000000025',
    submitted_at: new Date().toISOString(),
    media_snapshot: [{ listing_media_id: '00000000-0000-4000-8000-000000000026', media_asset_id: '00000000-0000-4000-8000-000000000027', display_order: 0, is_cover: true }],
    region: 'Littoral', city: 'Douala', neighborhood: 'Akwa', purpose: 'RENT', title: 'Synthetic pending flat', description: 'A complete synthetic listing', currency: 'XAF', amount_minor: 200000, pricing_period: 'MONTHLY', available_from: '2026-10-01', owner_user_id: '00000000-0000-4000-8000-000000000028', market_status: 'AVAILABLE',
  };
  await page.route('**/api/session', route => route.fulfill({ json: { csrf: 'synthetic-csrf', session: { display_name: 'Synthetic listing moderator', grants: [{ role: 'LISTING_MODERATOR', scope: { kind: 'region', id: 'Littoral', permissions: ['listing:moderate'] }, expires_at: new Date(Date.now() + 3600000).toISOString() }], absolute_expires_at: new Date(Date.now() + 3600000).toISOString(), idle_expires_at: new Date(Date.now() + 1800000).toISOString(), reauthentication_expires_at: new Date(Date.now() + 900000).toISOString() } } }));
  return submission;
}

test('lost decision replays only the exact body, refresh discards it and expiry closes retry', async ({ page }) => {
  await page.clock.install();
  const item = await setup(page);
  let failRefresh = false;
  const bodies: string[] = [];
  await page.route('**/api/listing-revisions', route => route.fulfill(failRefresh
    ? { status: 503, json: {} } : { json: { submissions: [item] } }));
  await page.route('**/api/listing-revisions/*/decision', route => {
    const request = route.request();
    expect(request.headers()['x-csrf-token']).toBe('synthetic-csrf');
    bodies.push(request.postData()!);
    if (bodies.length === 1) return route.abort('failed');
    if (bodies.length === 2) return route.fulfill({ json: {
      action_id: '00000000-0000-4000-8000-000000000029', listing_id: item.listing_id,
      submission_id: item.submission_id, revision_id: item.revision_id,
      command: 'APPROVE_AND_PUBLISH', idempotent: true, publication_status: 'PUBLISHED', moderation_status: 'APPROVED',
    } });
    if (bodies.length === 4) return route.fulfill({ status: 409, json: {} });
    return route.fulfill({ status: 503, json: {} });
  });
  await page.goto('/');
  const panel = page.getByRole('region', { name: 'Listing revision moderation' });
  const refresh = panel.getByRole('button', { name: 'Refresh submitted revisions' });
  const retry = panel.getByRole('button', { name: 'Retry exact decision' });
  const decide = async (command: string) => {
    await refresh.click();
    await panel.getByRole('combobox').selectOption(command);
    await panel.getByLabel('Internal reason code').fill('CONTENT_REVIEWED');
    const reason = panel.getByRole('textbox', { name: 'Internal reason', exact: true });
    await expect(reason).toHaveValue('');
    await reason.fill('Synthetic decision.');
    const record = panel.getByRole('button', { name: /^Record / });
    await expect(record).toBeDisabled();
    await panel.getByLabel(/I reviewed revision/).check();
    await record.click();
  };
  await decide('APPROVE_AND_PUBLISH');
  await expect(retry).toBeVisible();
  await expect(panel.getByRole('combobox')).toHaveCount(0);
  if (process.env.PACHI_MOBILE_EVIDENCE_DIR) await panel.screenshot({path: process.env.PACHI_MOBILE_EVIDENCE_DIR + '/retry.png'});
  await retry.click();
  await expect(panel.getByText(/Decision recorded/)).toBeVisible();
  expect(bodies).toEqual([bodies[0], bodies[0]]);
  expect(JSON.parse(bodies[0]!).idempotency_key).toMatch(/^[0-9a-f-]{36}$/i);
  await decide('REJECT');
  await expect(retry).toBeVisible();
  failRefresh = true;
  await panel.getByRole('button', { name: 'Discard retry and refresh' }).click();
  await expect(panel.getByText(/queue unavailable/)).toBeVisible();
  await expect(retry).toHaveCount(0);
  failRefresh = false;
  await decide('APPROVE_AND_PUBLISH');
  await expect(panel.getByText(/Request denied/)).toBeVisible();
  await expect(retry).toHaveCount(0);
  expect(JSON.parse(bodies[2]!).command).toBe('REJECT');
  expect(new Set(bodies.map(body => JSON.parse(body).idempotency_key)).size).toBe(3);
  await decide('REJECT');
  await expect(retry).toBeVisible();
  await page.clock.fastForward(1801000);
  await expect(page.getByText(/Session expired/)).toBeVisible();
  await expect(retry).toHaveCount(0);
  expect(bodies).toHaveLength(5);
});
