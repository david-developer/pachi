import { expect, test } from '@playwright/test';
import { marketplaceFixture, testListing } from './fixtures/marketplace';

const detail = '/listings/' + testListing.id;
const endpoint = '**/api/account/saved-listings**';

test('anonymous and restricted visitors have no save action', async ({ page }) => {
  await marketplaceFixture(page);
  let status = 401;
  await page.route(endpoint, route => route.fulfill({ status }));
  await page.goto(detail);
  await expect(page.getByRole('link', { name: 'Sign in to save' })).toHaveAttribute('href', '/api/auth/login?returnTo=' + encodeURIComponent(detail));
  await page.goto('/saved');
  await expect(page.getByText('Sign in to see saved listings')).toBeVisible();
  status = 403;
  await page.reload();
  await expect(page.getByText(/active account and verified phone/)).toBeVisible();
  await expect(page.locator('main button, main .listingCard')).toHaveCount(0);
});

test('save is explicit, recovers an uncertain write by reading, and allows removal after visibility loss', async ({ page }) => {
  await marketplaceFixture(page);
  let version = 0;
  let visible = true;
  let failedRead = false;
  const writes: string[] = [];
  const contacts: string[] = [];
  page.on('request', request => {
    if (request.method() === 'POST' && /inquiry|viewing|conversation/.test(request.url())) contacts.push(request.method());
  });
  await page.route(endpoint, route => {
    const request = route.request();
    if (request.method() === 'POST') {
      const saved = version === 0;
      expect(request.postDataJSON()).toEqual({ listing_id: testListing.id, saved, expected_version: version });
      expect(request.headers()['x-csrf-token']).toBe('synthetic');
      const key = request.headers()['idempotency-key']!;
      expect(key).toMatch(/^[a-f0-9-]{36}$/);
      expect(writes).not.toContain(key);
      writes.push(key);
      version++;
      if (saved) return route.abort();
      return route.fulfill({ json: { listing_id: testListing.id, version, saved } });
    }
    if (failedRead) return route.fulfill({ status: 503 });
    const item = { listing_id: testListing.id, saved_at: '2026-01-01T00:00:00Z', listing: visible ? testListing : null };
    return route.fulfill({ headers: { 'x-csrf-token': 'synthetic' }, json: { items: version === 1 ? [item] : [], version, next_cursor: null } });
  });
  await page.goto(detail + '#saved-control');
  await expect(page.locator('#saved-control button')).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Save listing' }).press('Enter');
  await expect(page.getByText(/couldn’t confirm/)).toBeVisible();
  await page.getByRole('button', { name: 'Check again' }).click();
  await expect(page.getByRole('button', { name: 'Remove from saved' })).toBeVisible();
  await expect(page.locator('#saved-control button')).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('link', { name: 'View saved' }).click();
  await expect(page).toHaveURL(/\/saved$/);
  await expect(page.locator('main .listingCard').getByRole('heading', { name: testListing.title })).toBeVisible();
  failedRead = true;
  await page.reload();
  await expect(page.getByText(/couldn’t confirm/)).toBeVisible();
  await expect(page.locator('main .listingCard')).toHaveCount(0);
  failedRead = false;
  visible = false;
  await page.getByRole('button', { name: 'Check again' }).click();
  await expect(page.getByText('Listing unavailable')).toBeVisible();
  await expect(page.locator('main img, main a[href^="/listings/"]')).toHaveCount(0);
  await page.getByRole('button', { name: /Remove from saved/ }).click();
  await expect(page.getByText(/No saved listings yet/)).toBeVisible();
  expect(writes).toHaveLength(2);
  expect(contacts).toEqual([]);
});
