import { expect, test, type Page } from '@playwright/test';
import { marketplaceFixture, testListings } from './fixtures/marketplace';

const first = testListings[0]!;
const second = testListings[1]!;
const card = (page: Page) => page.locator('main .listingCard');

async function sessions(page: Page) {
  const account = await page.context().newPage();
  await marketplaceFixture(page);
  await marketplaceFixture(account);
  let current: typeof first | null = first;
  let writes = 0;
  let reads = 0;
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  let finish!: () => void;
  const finished = new Promise<void>(resolve => { finish = resolve; });
  let delay = false;
  await account.route('**/api/session', route => route.fulfill({
    json: { authenticated: true, accountState: 'ACTIVE', participationAllowed: true, csrfToken: 'synthetic' },
  }));
  await account.route('**/api/account/provider', route => route.fulfill({ json: { provider: null } }));
  await account.route('**/api/auth/logout', route => {
    expect(route.request().method()).toBe('POST');
    current = null;
    return route.fulfill({ json: { status: 'ok' } });
  });
  await page.route('**/api/account/saved-listings**', async route => {
    if (route.request().method() !== 'GET') { writes++; return route.fulfill({ status: 403 }); }
    const listing = current;
    reads++;
    const held = delay;
    if (held) { delay = false; await pending; }
    if (!listing) return route.fulfill({ status: 401 });
    const item = { listing_id: listing.id, listing, saved_at: '2026-01-01T00:00:00Z' };
    await route.fulfill({ headers: { 'x-csrf-token': 'synthetic' }, json: { items: [item], version: 1, next_cursor: null } });
    if (held) finish();
  });
  return {
    account, release, finished, reads: () => reads, writes: () => writes,
    delay: () => { delay = true; },
    replace: () => { current = second; },
  };
}

test('visible Saved clears after sign out in another window', async ({ page }) => {
  const s = await sessions(page);
  await s.account.goto('/account');
  await expect(s.account.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible();
  await page.goto('/saved');
  await expect(card(page)).toContainText(first.title);
  await s.account.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(s.account).toHaveURL('/');
  expect(await page.evaluate(() => document.hidden)).toBe(false);
  await expect(page.getByRole('link', { name: 'Sign in to see saved listings' })).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  expect(s.writes()).toBe(0);
});

for (const delayed of [false, true]) {
  test(`visible Saved revalidates another account's arrival, delayed first read: ${delayed}`, async ({ page }) => {
    const s = await sessions(page);
    if (delayed) s.delay();
    try {
      await page.goto('/saved');
      await expect.poll(s.reads).toBe(1);
      if (!delayed) await expect(card(page)).toContainText(first.title);
      s.replace();
      await s.account.goto('/account');
      await expect(s.account.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
      expect(await page.evaluate(() => document.hidden)).toBe(false);
      await expect(card(page)).toContainText(second.title);
      s.release();
      if (delayed) await s.finished;
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      await expect(card(page)).toContainText(second.title);
      await expect(page.getByRole('main')).not.toContainText(first.title);
      expect(s.writes()).toBe(0);
    } finally { s.release(); }
  });
}

test('Back obtains current membership after an account change', async ({ page }) => {
  const s = await sessions(page);
  await page.goto('/saved');
  await expect(card(page)).toContainText(first.title);
  await page.goto('/listings');
  s.replace();
  await page.goBack();
  await expect(card(page)).toContainText(second.title);
  await expect(page.getByRole('main')).not.toContainText(first.title);
  expect(s.writes()).toBe(0);
});

test('a late Saved read cannot render private membership after logout', async ({ page }) => {
  const s = await sessions(page);
  await s.account.goto('/account');
  const logout = s.account.getByRole('button', { name: 'Sign out', exact: true });
  await expect(logout).toBeVisible();
  s.delay();
  await page.goto('/saved');
  await expect.poll(s.reads).toBe(1);
  await logout.click();
  await expect(s.account).toHaveURL('/');
  expect(await page.evaluate(() => document.hidden)).toBe(false);
  s.release();
  await s.finished;
  await expect(page.getByRole('link', { name: 'Sign in to see saved listings' })).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  expect(s.writes()).toBe(0);
});

test('returning directly to Saved in another window revalidates the visible set', async ({ page }) => {
  const s = await sessions(page);
  await page.goto('/saved');
  await expect(card(page)).toContainText(first.title);
  s.replace();
  await s.account.route('**/api/account/saved-listings**', route => {
    expect(route.request().method()).toBe('GET');
    return route.fulfill({ headers: { 'x-csrf-token': 'synthetic' }, json: {
      items: [{ listing_id: second.id, listing: second, saved_at: '2026-01-01T00:00:00Z' }],
      version: 1, next_cursor: null,
    } });
  });
  await s.account.goto('/saved');
  await expect(card(s.account)).toContainText(second.title);
  expect(await page.evaluate(() => document.hidden)).toBe(false);
  await expect(card(page)).toContainText(second.title);
  await expect(page.getByRole('main')).not.toContainText(first.title);
  expect(s.writes()).toBe(0);
});

test('an invalidation before an in-flight removal commits cannot leave the old card visible', async ({ page }) => {
  await marketplaceFixture(page);
  const peer = await page.context().newPage();
  await marketplaceFixture(peer);
  const events: string[] = [];
  let release!: () => void;
  const blocked = new Promise<void>(resolve => { release = resolve; });
  let removed = false;
  const endpoint = '**/api/account/saved-listings**';
  const item = { listing_id: first.id, listing: first, saved_at: '2026-01-01T00:00:00Z' };
  for (const tab of [page, peer]) {
    await tab.route(endpoint, async route => {
      if (route.request().method() === 'POST') {
        expect(tab === page).toBe(true);
        expect(route.request().postDataJSON()).toEqual({ listing_id: first.id, saved: false, expected_version: 1 });
        events.push('remove');
        await blocked;
        removed = true;
        events.push('commit');
        return route.fulfill({ json: { listing_id: first.id, saved: false, version: 2 } });
      }
      events.push((tab === page ? 'original' : 'peer') + (removed ? '-v2' : '-v1'));
      return route.fulfill({ headers: { 'x-csrf-token': 'synthetic' },
        json: { items: removed ? [] : [item], version: removed ? 2 : 1, next_cursor: null } });
    });
  }
  try {
    await page.goto('/saved');
    await expect(card(page)).toContainText(first.title);
    await page.getByRole('button', { name: /Remove from saved/ }).click();
    await expect.poll(() => events.includes('remove')).toBe(true);
    await peer.goto('/saved');
    await expect(card(peer)).toContainText(first.title);
    await expect.poll(() => events.slice(events.indexOf('remove')).includes('original-v1')).toBe(true);
    await expect(card(page)).toContainText(first.title);
    release();
    await expect.poll(() => events.includes('commit')).toBe(true);
    for (const tab of [page, peer]) {
      await expect(tab.getByText('No saved listings yet.', { exact: false })).toBeVisible();
      await expect(card(tab)).toHaveCount(0);
    }
    expect(events.filter(event => event === 'remove')).toHaveLength(1);
  } finally {
    release();
    console.log('Saved ordering', events.join(' '));
  }
});
