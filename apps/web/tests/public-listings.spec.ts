import { test, expect } from '@playwright/test';

// Injected only into the synthetic response to verify private data is never rendered.
const privateAddressCanary = 'TEST_ONLY_PRIVATE_PROPERTY_ADDRESS';
const listing = {
  id: '00000000-0000-4000-8000-000000000051', purpose: 'RENT', title: 'Synthetic public flat', description: 'A safe public listing description.',
  price: { amount_minor: 200000, currency: 'XAF', pricing_period: 'MONTHLY', negotiable: false },
  terms: { deposit_amount_minor: 100000, advance_months: 1, minimum_lease_months: 12, utilities_included: null, service_charge_amount_minor: null, weekly_amount_minor: null, minimum_nights: null, guest_limit: null, check_in_time: null, check_out_time: null, cleaning_fee_minor: null },
  property: { property_type: 'APARTMENT', bedrooms: 2, bathrooms: 1, size_sqm: null, furnishing: 'FURNISHED' },
  location: { region: 'Littoral', city: 'Douala', neighborhood: 'Akwa', private_address: privateAddressCanary }, market_status: 'AVAILABLE', available_from: '2026-10-01', expires_at: '2026-11-01T00:00:00.000Z',
  media: [{ id: '00000000-0000-4000-8000-000000000052', is_cover: true, widths: [320, 640] }],
};

test('anonymous user filters, opens public detail, and sees no contact/private controls', async ({ page }) => {
  let visible = true;
  const writes: string[] = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname.startsWith('/api/') && !['GET', 'HEAD'].includes(request.method())) writes.push(request.method());
  });
  const reads: string[] = [];
  await page.route('**/api/account/saved-listings**', async route => {
    expect(route.request().method()).toBe('GET');
    const url = new URL(route.request().url());
    reads.push(url.pathname + url.search);
    const response = await route.fetch({ maxRedirects: 0 });
    expect(response.status()).toBe(401);
    expect(response.headers()['cache-control']).toContain('private, no-store');
    expect(await response.body()).toHaveLength(0);
    return route.fulfill({ response });
  });
  await page.route('**/api/session', route => route.fulfill({json:{authenticated:false,participationAllowed:false}}));
  await page.route('**/api/public/listings**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/reviews')) return route.fulfill({ json: { items: [], next_cursor: null, reputation: { count: 0, average: null } } });
    if (url.pathname.endsWith(`/listings/${listing.id}`)) return route.fulfill({ json: visible ? listing : { message: 'Listing is not available' }, status: visible ? 200 : 404 });
    return route.fulfill({ json: { items: visible ? [listing] : [], filters: Object.fromEntries(url.searchParams), next_cursor: null, has_more: false } });
  });
  await page.route('**/api/public/listings/*/media/*/variants/640', route => route.fulfill({ contentType: 'image/png', body: Buffer.from('synthetic-public-derivative') }));
  await page.goto('/listings');
  await expect(page.getByText('Synthetic public flat')).toBeVisible();
  await page.getByLabel('City').fill('Douala');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(page.getByText('Synthetic public flat')).toBeVisible();
  await page.getByRole('link', { name: /Synthetic public flat/ }).click();
  await expect(page.getByRole('heading', { name: 'Synthetic public flat' })).toBeVisible();
  await expect(page.getByText('Akwa', { exact: true })).toBeVisible();
  await expect(page.getByText('Structured neighborhood location. No exact address is shown.')).toBeVisible();
  await expect(page.getByText(privateAddressCanary)).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Sign in to save', exact: true })).toHaveAttribute('href', '/api/auth/login?returnTo=' + encodeURIComponent('/listings/' + listing.id));
  await expect(page.locator('main').getByText(/save/i)).toHaveText(['Sign in to save']);
  await expect(page.getByRole('button', { name: /save/i })).toHaveCount(0);
  await expect(page.getByText(/message|phone|email|viewing/i)).toHaveCount(0);
  await expect(page.getByRole('link', {name:'Manage your blocks',exact:true})).toHaveCount(0);
  const saved = page.getByRole('link', { name: 'Saved', exact: true });
  await expect(saved).toHaveAttribute('href', '/saved');
  await saved.click();
  await expect(page).toHaveURL(/\/saved$/);
  await expect(page.getByRole('link', { name: 'Sign in to see saved listings' })).toHaveAttribute('href', '/api/auth/login?returnTo=%2Fsaved');
  await expect(page.locator('main button, main img, main a[href^="/listings/"]')).toHaveCount(0);
  await expect(page.getByText(listing.title)).toHaveCount(0);
  expect(reads).toEqual(['/api/account/saved-listings?listing_id=' + listing.id, '/api/account/saved-listings']);
  visible = false;
  await page.goto('/listings');
  await expect(page.getByText('No listings match those filters.')).toBeVisible();
  expect(writes).toEqual([]);
});

for (const intent of ['viewing', 'message']) {
  test(`mobile ${intent} handoff explains the next step without submitting`, async ({page}) => {
    const writes: string[] = [];
    page.on('request', request => {
      if (!['GET','HEAD'].includes(request.method())) writes.push(request.method());
    });
    await page.setViewportSize({width:390,height:844});
    await page.route('**/api/session', route => route.fulfill({json:{authenticated:false,participationAllowed:false}}));
    await page.route('**/api/public/listings/**', route => route.fulfill({json:route.request().url().endsWith('/reviews')
      ? {items:[],next_cursor:null,reputation:{count:0,average:null}} : {...listing,media:[]}}));
    await page.goto(`/listings/${listing.id}#${intent}`);
    const help = page.getByText(intent === 'viewing' ? /choose Request a viewing/ : /write your message/);
    await expect(help).toBeFocused();
    await expect(help).toBeInViewport();
    await expect(page.getByRole('button',{name:'Ask about this property'}).first()).toBeEnabled();
    expect(writes).toEqual([]);
  });
}
