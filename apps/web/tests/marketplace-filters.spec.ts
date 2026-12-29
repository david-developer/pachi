import { expect, test } from '@playwright/test';
import { marketplaceFixture, testListing, testListings } from './fixtures/marketplace';

test('all supported filters roundtrip through the URL and reset to a fresh search', async ({ page }) => {
  await marketplaceFixture(page);
  const requests: URL[] = [];
  await page.route('**/api/public/listings?**', route => {
    const url = new URL(route.request().url());
    requests.push(url);
    return route.fulfill({ json: { items: [testListing], filters: {}, next_cursor: null, has_more: false } });
  });
  const filters = {
    purpose: 'RENT', region: 'Littoral', city: 'Douala', neighborhood: 'Akwa', property_type: 'APARTMENT',
    min_price: '100000', max_price: '400000', min_bedrooms: '2', min_bathrooms: '1', furnishing: 'PARTLY_FURNISHED', sort: 'price_asc',
  };
  await page.goto(`/listings?${new URLSearchParams(filters).toString()}`);
  await expect(page.getByRole('heading', { name: testListing.title })).toBeVisible();
  for (const [name, value] of Object.entries(filters)) await expect(page.locator(`[name="${name}"]`)).toHaveValue(value);
  expect(Object.fromEntries(requests.at(-1)!.searchParams)).toEqual(filters);
  const more = page.locator('details.searchFilters');
  if (!(await more.evaluate((element: HTMLDetailsElement) => element.open))) await more.locator('summary').click();
  await page.getByRole('combobox', { name: 'Purpose', exact: true }).selectOption('SHORT_LET');
  await page.getByRole('combobox', { name: 'Region', exact: true }).selectOption('Southwest');
  await page.getByLabel('City', { exact: true }).fill(' Buea ');
  await page.getByLabel('Neighborhood', { exact: true }).fill(' Molyko ');
  await page.getByRole('combobox', { name: 'Property type', exact: true }).selectOption('ROOM');
  await page.getByLabel('Min price', { exact: true }).fill('00050000');
  await page.getByLabel('Max price', { exact: true }).fill('150000');
  await page.locator('[name="min_bedrooms"]').fill('1');
  await page.getByLabel('Bathrooms', { exact: false }).fill('2');
  await page.getByRole('combobox', { name: 'Furnishing', exact: true }).selectOption('FURNISHED');
  await page.getByRole('combobox', { name: 'Sort', exact: true }).selectOption('price_desc');
  const expected = { purpose: 'SHORT_LET', region: 'Southwest', city: 'Buea', neighborhood: 'Molyko', property_type: 'ROOM', min_price: '50000', max_price: '150000', min_bedrooms: '1', min_bathrooms: '2', furnishing: 'FURNISHED', sort: 'price_desc' };
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(page).toHaveURL(`/listings?${new URLSearchParams(expected).toString()}`);
  await expect(page.getByRole('heading', { name: testListing.title })).toBeVisible();
  expect(Object.fromEntries(requests.at(-1)!.searchParams)).toEqual(expected);
  await page.reload();
  await expect(page.getByRole('heading', { name: testListing.title })).toBeVisible();
  for (const [name, value] of Object.entries(expected)) await expect(page.locator(`[name="${name}"]`)).toHaveValue(value);
  if (!(await more.evaluate((element: HTMLDetailsElement) => element.open))) await more.locator('summary').click();
  await page.getByRole('button', { name: 'Reset filters', exact: true }).click();
  await expect(page).toHaveURL('/listings');
  await expect(page.getByRole('heading', { name: testListing.title })).toBeVisible();
  expect([...requests.at(-1)!.searchParams]).toEqual([]);
  for (const name of Object.keys(filters)) await expect(page.locator(`[name="${name}"]`)).toHaveValue(name === 'sort' ? 'newest' : '');
});

test('invalid numeric filters and reversed price ranges never send a search request', async ({ page }) => {
  await marketplaceFixture(page);
  let searches = 0;
  await page.route('**/api/public/listings?**', route => {
    searches++;
    return route.fulfill({ json: { items: [testListing], filters: {}, next_cursor: null, has_more: false } });
  });
  await page.goto('/listings?city=Douala');
  await expect(page.getByRole('heading', { name: testListing.title })).toBeVisible();
  const baseline = searches;
  const more = page.locator('details.searchFilters');
  if (!(await more.evaluate((element: HTMLDetailsElement) => element.open))) await more.locator('summary').click();
  const minimum = page.locator('[name="min_price"]');
  const maximum = page.locator('[name="max_price"]');
  for (const value of ['-1', '1.5', '1e3', '9,000', '9007199254740992']) {
    await minimum.fill(value);
    await page.getByRole('button', { name: 'Apply filters' }).click();
    await expect(minimum).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByRole('main').getByRole('alert')).toContainText('Check your search filters.');
    expect(searches).toBe(baseline);
    await expect(page).toHaveURL('/listings?city=Douala');
    await expect(page.getByRole('heading', { name: testListing.title })).toBeVisible();
  }
  await minimum.fill('300000');
  await maximum.fill('200000');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(maximum).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText('Maximum price must be at least the minimum price.')).toBeVisible();
  expect(searches).toBe(baseline);
  await minimum.fill('');
  await maximum.fill('');
  const bedrooms = page.locator('[name="min_bedrooms"]');
  await bedrooms.fill('2.5');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(bedrooms).toHaveAttribute('aria-invalid', 'true');
  expect(searches).toBe(baseline);
  await bedrooms.fill('0');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(page).toHaveURL('/listings?city=Douala&min_bedrooms=0');
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: testListing.title })).toBeVisible();
  expect(searches).toBe(baseline + 1);
});

test('validation focus cannot steal a subsequent field edit when animation frames are released', async ({ page }) => {
  await marketplaceFixture(page);
  await page.goto('/listings');
  await expect(page.getByRole('heading', { name: testListing.title })).toBeVisible();
  const details = page.locator('details.searchFilters');
  if (!(await details.evaluate((element: HTMLDetailsElement) => element.open))) await details.locator('summary').click();
  const minimum = page.locator('[name="min_price"]');
  const maximum = page.locator('[name="max_price"]');
  await minimum.fill('300000');
  await maximum.fill('200000');

  // Hold only main-world scheduling after hydration. Playwright's own isolated
  // action world remains untouched; release is an explicit deterministic seam.
  await page.evaluate(() => {
    const nativeRequest = window.requestAnimationFrame.bind(window);
    const nativeCancel = window.cancelAnimationFrame.bind(window);
    const queued = new Map<number, FrameRequestCallback>();
    let sequence = 0;
    window.requestAnimationFrame = (callback) => { const id = --sequence; queued.set(id, callback); return id; };
    window.cancelAnimationFrame = (id) => { if (id < 0) queued.delete(id); else nativeCancel(id); };
    (window as typeof window & { releaseValidationFrames: () => void }).releaseValidationFrames = () => {
      window.requestAnimationFrame = nativeRequest;
      window.cancelAnimationFrame = nativeCancel;
      for (const callback of queued.values()) callback(performance.now());
      queued.clear();
    };
  });
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(maximum).toHaveAttribute('aria-invalid', 'true');
  await minimum.fill('125000');
  const edited = await page.evaluate(() => {
    (window as typeof window & { releaseValidationFrames: () => void }).releaseValidationFrames();
    return {
      focusedField: document.activeElement?.getAttribute('name'),
      minimum: document.querySelector<HTMLInputElement>('[name="min_price"]')?.value,
      maximum: document.querySelector<HTMLInputElement>('[name="max_price"]')?.value,
    };
  });
  expect(edited).toEqual({ focusedField: 'min_price', minimum: '125000', maximum: '200000' });
});

test('mobile secondary filters expand by keyboard and apply through their own controls', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await marketplaceFixture(page);
  const requests: URL[] = [];
  await page.route('**/api/public/listings?**', route => {
    requests.push(new URL(route.request().url()));
    return route.fulfill({ json: { items: [testListing], filters: {}, next_cursor: null, has_more: false } });
  });
  await page.goto('/listings');
  await expect(page.getByRole('heading', { name: testListing.title })).toBeVisible();
  const details = page.locator('details.searchFilters');
  const toggle = details.locator('summary');
  await expect(details).not.toHaveAttribute('open');
  await expect(page.getByLabel('Neighborhood', { exact: true })).not.toBeVisible();
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Neighborhood', { exact: true })).toBeVisible();
  await page.getByLabel('Neighborhood', { exact: true }).fill('Akwa');
  await page.getByRole('combobox', { name: 'Property type', exact: true }).selectOption('APARTMENT');
  await page.getByLabel('Max price', { exact: true }).fill('300000');
  await page.getByRole('button', { name: 'Update results', exact: true }).click();
  await expect(page).toHaveURL('/listings?neighborhood=Akwa&property_type=APARTMENT&max_price=300000');
  await expect(page.getByRole('heading', { name: testListing.title })).toBeVisible();
  expect(Object.fromEntries(requests.at(-1)!.searchParams)).toEqual({ neighborhood: 'Akwa', property_type: 'APARTMENT', max_price: '300000' });
  await toggle.focus();
  await page.keyboard.press('Space');
  await expect(details).not.toHaveAttribute('open');
  await expect(page.getByLabel('Neighborhood', { exact: true })).not.toBeVisible();
  await expect(page.getByRole('button', { name: 'Apply filters' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
});

test('pagination failure retains items and retries the same cursor without duplicate cards', async ({ page }) => {
  await marketplaceFixture(page);
  let failed = true;
  const requests: URL[] = [];
  await page.route('**/api/public/listings?**', route => {
    const url = new URL(route.request().url());
    requests.push(url);
    if (!url.searchParams.has('cursor')) return route.fulfill({ json: { items: [testListing], filters: {}, next_cursor: 'test-page-two', has_more: true } });
    if (failed) return route.fulfill({ status: 503, json: { message: 'TEST_PRIVATE_DIAGNOSTIC_DO_NOT_RENDER' } });
    return route.fulfill({ json: { items: [testListing, testListings[1]], filters: {}, next_cursor: null, has_more: false } });
  });
  await page.goto('/listings?city=Douala');
  await expect(page.getByRole('heading', { name: testListing.title })).toBeVisible();
  await page.getByRole('button', { name: 'Load more listings', exact: true }).click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Your results are still here.');
  await expect(page.getByRole('heading', { name: testListing.title })).toBeVisible();
  await expect(page.locator('.listingCard')).toHaveCount(1);
  await expect(page.getByText('TEST_PRIVATE_DIAGNOSTIC_DO_NOT_RENDER')).toHaveCount(0);
  expect(Object.fromEntries(requests.at(-1)!.searchParams)).toEqual({ city: 'Douala', cursor: 'test-page-two' });
  failed = false;
  await page.getByRole('button', { name: 'Try loading more again', exact: true }).click();
  await expect(page.getByRole('heading', { name: testListings[1]!.title })).toBeVisible();
  await expect(page.getByRole('heading', { name: testListing.title })).toHaveCount(1);
  await expect(page.locator('.listingCard')).toHaveCount(2);
  await expect(page.locator('.searchResults').getByRole('status')).toContainText('2 listings loaded');
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Load more listings', exact: true })).toHaveCount(0);
  expect(Object.fromEntries(requests.at(-1)!.searchParams)).toEqual({ city: 'Douala', cursor: 'test-page-two' });
});

test('minimum plot size follows applied land filters through type changes, Back and reset', async ({ page }) => {
  await marketplaceFixture(page);
  const requests: URL[] = [];
  await page.route('**/api/public/listings**', route => {
    requests.push(new URL(route.request().url()));
    return route.fulfill({ json: { items: [], filters: {}, next_cursor: null, has_more: false } });
  });
  await page.goto('/listings?min_bedrooms=1&furnishing=FURNISHED');
  const panel = page.locator('details.searchFilters');
  if (!(await panel.evaluate((element: HTMLDetailsElement) => element.open))) await panel.locator('summary').click();
  const type = page.locator('[name="property_type"]');
  const size = page.locator('[name="min_size_sqm"]');
  const apply = page.getByRole('button', { name: 'Apply filters' });
  await type.selectOption('LAND');
  await expect(page.locator('[name="min_bedrooms"],[name="min_bathrooms"],[name="furnishing"]')).toHaveCount(0);
  await size.fill('0');
  await apply.click();
  await expect(size).toHaveAttribute('aria-invalid', 'true');
  await size.fill('725.50');
  await page.locator('[name="purpose"]').selectOption('SALE');
  await apply.click();
  await expect.poll(() => Object.fromEntries(requests.at(-1)!.searchParams)).toEqual({ property_type: 'LAND', purpose: 'SALE', min_size_sqm: '725.5' });
  await type.selectOption('HOUSE');
  await expect(size).toHaveCount(0);
  await apply.click();
  await expect.poll(() => Object.fromEntries(requests.at(-1)!.searchParams)).toEqual({ property_type: 'HOUSE', purpose: 'SALE' });
  await page.goBack();
  await expect(size).toHaveValue('725.5');
  await page.getByRole('button', { name: 'Reset filters', exact: true }).click();
  await expect.poll(() => requests.at(-1)!.search).toBe('');
});

test('active Home filters stay editable across resize in both directions', async ({ page }) => {
  await marketplaceFixture(page);
  await page.setViewportSize({ width: 390, height: 850 });
  await page.goto('/');
  const type = page.locator('[name=property_type]');
  const size = page.locator('[name=min_size_sqm]');
  const budget = page.locator('[name=max_price]');
  await expect(page.locator('a.listingCard').first()).toBeVisible();
  await budget.fill('1500');
  await page.setViewportSize({ width: 900, height: 850 });
  await expect(budget).toBeVisible();
  await budget.fill('');
  await expect(budget).toBeFocused();
  await budget.fill('15000000');
  await page.setViewportSize({ width: 390, height: 850 });
  await type.selectOption('LAND');
  await size.fill('0');
  await page.setViewportSize({ width: 900, height: 850 });
  await page.locator('.homeSearchSubmit').click();
  await expect(size).toBeVisible();
  await expect(size).toHaveAccessibleDescription(/Select Land/);
  await size.fill('725.50');
  for (const width of [390, 600, 1280]) {
    await page.setViewportSize({ width, height: 850 });
    for (const field of [type, size, budget]) await expect(field).toBeVisible();
    await expect(size).toHaveValue('725.50');
    await expect(budget).toHaveValue('15000000');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.locator('.homeSearchSubmit').click();
  await expect(page).toHaveURL(/min_size_sqm=725\.5/);
  await expect(size).toHaveValue('725.5');
});

test('malformed plot links stay editable without applied chips or requests', async ({ page }) => {
  await marketplaceFixture(page);
  const searches: string[] = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/api/public/listings') searches.push(request.url());
  });
  await page.setViewportSize({ width: 390, height: 850 });
  const size = page.locator('[name=min_size_sqm]');
  for (const query of ['LAND&min_size_sqm=NaN', 'HOUSE&min_size_sqm=0', 'LAND&min_size_sqm=1&min_size_sqm=2']) {
    await page.goto('/listings?property_type=' + query);
    await expect(size).toHaveAttribute('aria-invalid', 'true');
    await expect(size).toBeVisible();
    await size.fill('725.5');
    await expect(page.locator('.searchChip')).toHaveCount(0);
    await expect(size).toBeVisible();
    expect(searches).toHaveLength(0);
  }
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(page.locator('.searchChip').filter({ hasText: '725.5' })).toBeVisible();
  await expect.poll(() => searches.length).toBe(1);
  expect(new URL(searches[0]!).searchParams.get('min_size_sqm')).toBe('725.5');
});

test('changing property type keeps unrelated price errors accessible', async ({ page }) => {
  await marketplaceFixture(page);
  await page.goto('/listings?property_type=LAND&min_size_sqm=725.5');
  await expect(page.locator('[name=min_size_sqm]')).toHaveValue('725.5');
  const price = page.locator('[name=min_price]');
  await price.fill('1.5');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(price).toHaveAttribute('aria-invalid', 'true');
  await page.locator('[name=property_type]').selectOption('HOUSE');
  await expect(price).toHaveAttribute('aria-invalid', 'true');
  await expect(price).toHaveAccessibleDescription(/whole/i);
  await expect(page.locator('[name=min_size_sqm]')).toHaveCount(0);
});

test('shared availability date filters plots through paging, edits, history and reset', async ({ page }, info) => {
  await marketplaceFixture(page);
  const plot = (suffix: string, date: string, amount: number) => ({
    ...testListing, id: '00000000-0000-4000-8000-000000000' + suffix, title: 'TEST plot ' + suffix,
    property: { property_type: 'LAND', size_sqm: '725.5', bedrooms: null, bathrooms: null, furnishing: null },
    price: { ...testListing.price, amount_minor: amount }, available_from: date, expires_at: '2027-03-01T00:00:00Z',
  });
  const early = plot('211', '2027-01-14', 100000);
  const late = plot('212', '2027-01-16', 200000);
  const home = { ...testListing, available_from: late.available_from, expires_at: late.expires_at };
  const requests: URL[] = [];
  await page.route('**/api/public/listings?**', route => {
    const url = new URL(route.request().url());
    requests.push(url);
    const params = url.searchParams;
    const items = [early, late, home].filter(item =>
      (!params.has('property_type') || item.property.property_type === params.get('property_type')) &&
      (!params.has('min_size_sqm') || Number(item.property.size_sqm) >= Number(params.get('min_size_sqm'))) &&
      item.available_from >= (params.get('available_from') ?? ''));
    if (params.get('sort') === 'price_desc') items.sort((a, b) => b.price.amount_minor - a.price.amount_minor);
    const paged = params.has('sort') && items.length > 1;
    const more = paged && !params.has('cursor');
    return route.fulfill({ json: { items: !paged ? items : more ? items.slice(0, 1) : items.slice(1),
      filters: {}, next_cursor: more ? 'second' : null, has_more: more } });
  });
  const cards = page.locator('a.listingCard');
  const ids = () => cards.evaluateAll(links => links.map(link => link.getAttribute('href')?.split('/').pop()));
  const date = page.locator('[name=available_from]');
  const apply = page.getByRole('button', { name: 'Apply filters' });
  const filters = { property_type: 'LAND', min_size_sqm: '725.5', available_from: '2027-01-15' };
  await page.goto('/listings?' + new URLSearchParams(filters));
  await expect(cards.first()).toBeVisible();
  await info.attach('shared-link', { body: JSON.stringify({ query: requests.at(-1)?.search, ids: await ids() }), contentType: 'application/json' });
  await info.attach('shared-results', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
  expect(Object.fromEntries(requests.at(-1)!.searchParams)).toEqual(filters);
  expect(await ids()).toEqual([late.id]);
  await expect(date).toHaveValue(filters.available_from);
  await expect(page.locator('.searchChip')).toContainText(['Available from: 2027-01-15']);
  await date.fill(early.available_from);
  await expect(cards).toHaveCount(1);
  await apply.click();
  await expect(cards).toHaveCount(2);
  expect(await ids()).toEqual([early.id, late.id]);
  await page.locator('[name=sort]').selectOption('price_desc');
  await apply.click();
  await expect(cards).toHaveCount(1);
  expect(await ids()).toEqual([late.id]);
  const sorted = { ...filters, available_from: early.available_from, sort: 'price_desc' };
  expect(Object.fromEntries(requests.at(-1)!.searchParams)).toEqual(sorted);
  await date.fill('2027-01-17');
  await page.getByRole('button', { name: 'Load more listings' }).click();
  await expect(cards).toHaveCount(2);
  expect(await ids()).toEqual([late.id, early.id]);
  expect(Object.fromEntries(requests.at(-1)!.searchParams)).toEqual({ ...sorted, cursor: 'second' });
  await apply.click();
  await expect(page.getByText('No listings match those filters.')).toBeVisible();
  await page.goBack();
  await expect(date).toHaveValue(early.available_from);
  await expect(cards).toHaveCount(1);
  expect(Object.fromEntries(requests.at(-1)!.searchParams)).toEqual(sorted);
  await date.clear();
  await apply.click();
  await expect.poll(() => requests.at(-1)!.searchParams.has('available_from')).toBe(false);
  await expect(page.locator('.searchChip').filter({ hasText: 'Available from' })).toHaveCount(0);
  await page.goBack();
  await expect(date).toHaveValue(early.available_from);
  await page.getByRole('button', { name: 'Reset filters', exact: true }).click();
  await expect(cards).toHaveCount(3);
  expect(requests.at(-1)!.search).toBe('');
  await expect(date).toHaveValue('');
});

test('invalid shared availability dates block search until corrected without clearing price errors', async ({ page }) => {
  await marketplaceFixture(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const requests: URL[] = [];
  await page.route('**/api/public/listings?**', route => {
    requests.push(new URL(route.request().url()));
    return route.fulfill({ json: { items: [], filters: {}, next_cursor: null, has_more: false } });
  });
  const date = page.getByRole('textbox', { name: /Available from/ });
  const price = page.locator('[name=min_price]');
  const apply = page.getByRole('button', { name: 'Apply filters' });
  for (const value of ['', '2027-02-29', '2027-01-15&available_from=2027-01-16']) {
    await page.goto('/listings?property_type=LAND&available_from=' + value);
    await expect(date).toBeVisible();
    await expect(date).toHaveAccessibleDescription(/YYYY-MM-DD/);
    await apply.click();
    await expect(date).toBeFocused();
    expect(requests).toHaveLength(0);
    await price.fill('1.5');
    await apply.click();
    await expect(price).toHaveAccessibleDescription(/whole/);
    await date.fill('2027-01-15');
    await expect(price).toHaveAccessibleDescription(/whole/);
    await apply.click();
    await expect(price).toBeFocused();
    expect(requests).toHaveLength(0);
  }
  await price.clear();
  await apply.click();
  await expect(page.locator('.searchChip').filter({ hasText: 'Available from: 2027-01-15' })).toBeVisible();
  await expect.poll(() => requests.length).toBe(1);
  expect(Object.fromEntries(requests[0]!.searchParams)).toEqual({ property_type: 'LAND', available_from: '2027-01-15' });
});

test('cursor restart keeps applied criteria and cards through failure, then replaces page one', async ({ page }) => {
  await marketplaceFixture(page);
  const filters = { property_type: 'LAND', min_size_sqm: '725.5', available_from: '2026-10-01', sort: 'price_desc' };
  const requests: Record<string, string>[] = [];
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/public/listings?**', async route => {
    expect(route.request().method()).toBe('GET');
    const params = Object.fromEntries(new URL(route.request().url()).searchParams);
    requests.push(params);
    if (params.cursor) return route.fulfill({ status: 400, json: { code: 'PUBLIC_CURSOR_INVALID' } });
    if (requests.length === 3) return route.fulfill({ status: 503, json: {} });
    const first = requests.length === 1;
    if (!first) await pending;
    return route.fulfill({ json: { items: [first ? testListing : testListings[1]], filters: {}, next_cursor: first ? 'old' : null, has_more: first } });
  });
  await page.goto('/listings?' + new URLSearchParams(filters));
  const cards = page.locator('a.listingCard');
  await expect(cards).toHaveCount(1);
  const draft = page.locator('[name=available_from]');
  await draft.fill('2027-02-01');
  await page.getByRole('button', { name: 'Load more listings' }).click();
  const restart = page.getByRole('button', { name: 'Restart results' });
  await restart.click();
  await expect(restart).toBeVisible();
  await expect(cards).toContainText(testListing.title);
  await restart.evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
  await expect(page.getByRole('button', { name: 'Restarting results…' })).toBeDisabled();
  await expect(cards).toContainText(testListing.title);
  release();
  await expect(cards).toContainText(testListings[1]!.title);
  await expect(cards).toHaveCount(1);
  await expect(draft).toHaveValue('2027-02-01');
  expect(requests).toEqual([filters, { ...filters, cursor: 'old' }, filters, filters]);
});

test('cursor restart is superseded by a changed search and Back restores the applied search', async ({ page }) => {
  await marketplaceFixture(page);
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  let count = 0;
  await page.route('**/api/public/listings?**', async route => {
    const params = new URL(route.request().url()).searchParams;
    if (params.has('cursor')) return route.fulfill({ status: 400, json: { code: 'PUBLIC_CURSOR_INVALID' } });
    const stale = ++count === 2;
    if (stale) await pending;
    const item = stale ? testListings[2] : params.has('city') ? testListing : testListings[1];
    await route.fulfill({ json: { items: [item], filters: {}, next_cursor: 'old', has_more: true } });
  });
  await page.goto('/listings?city=Douala');
  await page.getByRole('button', { name: 'Load more listings' }).click();
  await page.getByRole('button', { name: 'Restart results' }).click();
  await expect.poll(() => count).toBe(2);
  const aborted = page.waitForEvent('requestfailed', request => request.url().includes('/api/public/listings?city=Douala'));
  await page.getByRole('button', { name: 'Reset filters', exact: true }).click();
  await aborted;
  release();
  await expect(page.locator('a.listingCard')).toContainText(testListings[1]!.title);
  await page.goBack();
  await expect(page.locator('a.listingCard')).toContainText(testListing.title);
  await expect(page.locator('[name=city]')).toHaveValue('Douala');
});

test('generic and filter 400 responses keep the same cursor retry', async ({ page }) => {
  await marketplaceFixture(page);
  const cursors: (string | null)[] = [];
  await page.route('**/api/public/listings?**', route => {
    const cursor = new URL(route.request().url()).searchParams.get('cursor');
    cursors.push(cursor);
    if (cursor) return route.fulfill({ status: 400, json: cursors.length === 2 ? {} : { code: 'PUBLIC_FILTER_INVALID' } });
    return route.fulfill({ json: { items: [testListing], filters: {}, next_cursor: 'same', has_more: true } });
  });
  await page.goto('/listings?city=Douala');
  await page.getByRole('button', { name: 'Load more listings' }).click();
  const retry = page.getByRole('button', { name: 'Try loading more again' });
  await retry.click();
  await expect(retry).toBeVisible();
  expect(cursors).toEqual([null, 'same', 'same']);
});
