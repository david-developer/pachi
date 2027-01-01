import { expect, test } from '@playwright/test';

test('property specifications preserve failed input, save, reload, and refresh readiness', async ({ page }) => {
  let property = { id: 'synthetic-property', version: 1, property_type: 'HOUSE', region: 'Littoral', city: 'Sample city', neighborhood: 'Sample area', relationship_type: 'OWNER', bedrooms: null as number | null, bathrooms: null, size_sqm: null, furnishing: null };
  let failNextSave = true;
  let successfulSaves = 0;
  const draft = { id: 'synthetic-draft', property_id: property.id, title: 'Synthetic Guest House', purpose: 'RENT', description: 'Sample draft', amount_minor: 1000, pricing_period: 'MONTHLY', currency: 'XAF', publication_status: 'DRAFT', moderation_status: 'NOT_REVIEWED', version: 1, utilities_included: null };
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') return route.fulfill({ json: { authenticated: true, participationAllowed: true, accountState: 'ACTIVE', csrfToken: 'synthetic-csrf' } });
    if (path === '/api/account/provider/verification') return route.fulfill({ json: { case: null, synthetic_intake_available: false } });
    if (path === '/api/account/properties' && route.request().method() === 'GET') return route.fulfill({ json: { properties: [property] } });
    if (path === `/api/account/properties/${property.id}/specifications` && route.request().method() === 'PATCH') {
      expect(route.request().headers()['x-csrf-token']).toBe('synthetic-csrf');
      const body = route.request().postDataJSON() as { expected_version: number; bedrooms: number; bathrooms: null; size_sqm: null; furnishing: null };
      expect(body).toEqual({ expected_version: property.version, bedrooms: 2, bathrooms: null, size_sqm: null, furnishing: null });
      if (failNextSave) { failNextSave = false; return route.fulfill({ status: 409, json: { message: 'Synthetic save failure' } }); }
      property = { ...property, version: property.version + 1, bedrooms: body.bedrooms };
      successfulSaves += 1;
      return route.fulfill({ json: property });
    }
    if (path === '/api/account/listing-drafts') return route.fulfill({ json: { drafts: [draft] } });
    if (path === `/api/account/listing-drafts/${draft.id}`) return route.fulfill({ json: draft });
    if (path === `/api/account/listing-drafts/${draft.id}/media`) return route.fulfill({ json: { media: [] } });
    if (path === `/api/account/listing-drafts/${draft.id}/readiness`) return route.fulfill({ json: { publication_status: 'DRAFT', moderation_status: 'NOT_REVIEWED', can_submit: false, checks: [
      { code: 'PROPERTY_SPECIFICATION_REQUIRED', label: 'Property specifications', status: property.bedrooms === null ? 'BLOCKED' : 'READY', message: property.bedrooms === null ? 'Add a physical specification.' : null },
      { code: 'PROVIDER_NOT_ACTIVE', label: 'Provider profile', status: 'BLOCKED', message: 'Provider not active.' },
      { code: 'PROVIDER_IDENTITY_VERIFICATION_UNAVAILABLE', label: 'Provider identity verification', status: 'BLOCKED', message: 'Verification unavailable.' },
      { code: 'PROPERTY_RISK_HOLD_EVALUATION_UNAVAILABLE', label: 'Authority risk-hold evaluation', status: 'BLOCKED', message: 'Risk hold unavailable.' },
    ] } });
    throw new Error(`Unexpected synthetic API route: ${path}`);
  });

  await page.goto('/provider');
  await page.getByRole('button', { name: /Synthetic Guest House/ }).click();
  const checks = page.locator('.readinessList li');
  await expect(checks.filter({ hasText: 'Property specifications' })).toHaveClass(/readinessBlocked/);
  await page.getByRole('button', { name: 'Edit specifications' }).click();
  const editor = page.getByRole('form', { name: 'Edit property specifications' });
  await editor.getByLabel('Bedrooms').fill('2');
  await editor.getByRole('button', { name: 'Save specifications' }).click();
  await expect(editor.getByRole('alert')).toContainText('Your entries are still here');
  await expect(editor.getByLabel('Bedrooms')).toHaveValue('2');
  await editor.getByRole('button', { name: 'Save specifications' }).click();
  await expect(page.getByText('Property specifications saved.')).toBeVisible();
  await expect(checks.filter({ hasText: 'Property specifications' })).toHaveClass(/readinessReady/);
  expect(successfulSaves).toBe(1);

  await page.reload();
  await page.getByRole('button', { name: 'Edit specifications' }).click();
  await expect(page.getByRole('form', { name: 'Edit property specifications' }).getByLabel('Bedrooms')).toHaveValue('2');
  await page.getByRole('button', { name: /Synthetic Guest House/ }).click();
  await expect(checks.filter({ hasText: 'Property specifications' })).toHaveClass(/readinessReady/);
  for (const label of ['Provider profile', 'Provider identity verification', 'Authority risk-hold evaluation']) await expect(checks.filter({ hasText: label })).toHaveClass(/readinessBlocked/);
  await expect(page.getByRole('button', { name: 'Submit for review' })).toBeDisabled();
});

test('create a plot, preserve declarations on conflict, edit and explicitly clear', async ({ page }) => {
  const evidence = process.env.PACHI_MOBILE_EVIDENCE_DIR;
  let version = 0;
  let attempts = 0;
  let entries = [{ id: 'FENCED', state: 'PRESENT' }, { id: 'WATER_CONNECTION', state: 'ABSENT' }];
  const plot = () => ({ id: 'synthetic-plot', version, property_type: 'LAND', region: 'Littoral', city: 'Douala',
    neighborhood: 'Synthetic area', relationship_type: 'OWNER', bedrooms: null, bathrooms: null, size_sqm: '725.5',
    furnishing: null, amenities: entries });
  await page.route('**/api/**', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === '/api/session') return route.fulfill({ json: { authenticated: true, participationAllowed: true, accountState: 'ACTIVE', csrfToken: 'synthetic-csrf' } });
    if (path === '/api/account/provider/verification') return route.fulfill({ json: { case: null, synthetic_intake_available: false } });
    if (path === '/api/account/listing-drafts') return route.fulfill({ json: { drafts: [] } });
    if (path === '/api/account/properties' && request.method() === 'GET') return route.fulfill({ json: { properties: version ? [plot()] : [] } });
    expect(request.headers()['x-csrf-token']).toBe('synthetic-csrf');
    const body = request.postDataJSON();
    if (path === '/api/account/properties' && request.method() === 'POST') {
      expect(body).toMatchObject({ property_type: 'LAND', amenities: entries });
    } else {
      expect(path).toBe('/api/account/properties/synthetic-plot/specifications');
      expect(request.method()).toBe('PATCH');
      expect(body.expected_version).toBe(version);
      for (const field of ['bedrooms', 'bathrooms', 'furnishing']) expect(body).not.toHaveProperty(field);
      expect(body.amenities).toEqual(version === 1 ? [{ id: 'FENCED', state: 'ABSENT' }] : []);
      if (!attempts++) return route.fulfill({ status: 409, json: { code: 'STALE_VERSION' } });
      entries = body.amenities;
    }
    version++;
    return route.fulfill({ json: plot() });
  });
  await page.goto('/provider');
  const create = page.locator('form').filter({ hasText: 'Save property' });
  await create.getByLabel('Air conditioning').selectOption('PRESENT');
  await create.getByLabel('Property type').selectOption('LAND');
  await expect(create.getByLabel('Air conditioning')).toHaveCount(0);
  await create.getByLabel('Neighborhood').fill('Synthetic area');
  await create.getByLabel('Fencing').selectOption('PRESENT');
  await create.getByLabel('Water connection').selectOption('ABSENT');
  if (evidence) await create.screenshot({ path: evidence + '/create.png' });
  await create.getByText('Save property').click();
  await page.getByText('Edit specifications').click();
  const edit = page.getByRole('form', { name: 'Edit property specifications' });
  await expect(edit.getByLabel(/Bedrooms|Bathrooms|Furnishing/)).toHaveCount(0);
  await expect(edit.getByLabel('Fencing')).toHaveValue('PRESENT');
  await expect(edit.getByLabel('Water connection')).toHaveValue('ABSENT');
  await edit.getByLabel('Water connection').selectOption('');
  await edit.getByLabel('Fencing').selectOption('ABSENT');
  await edit.getByText('Save specifications').click();
  await expect(edit.getByRole('alert')).toContainText('changed elsewhere');
  await expect(edit.getByLabel('Fencing')).toHaveValue('ABSENT');
  if (evidence) await edit.screenshot({ path: evidence + '/edit.png' });
  await edit.getByText('Save specifications').click();
  await expect(page.getByText('Property specifications saved.')).toBeVisible();
  await edit.getByLabel('Fencing').selectOption('');
  await edit.getByText('Save specifications').click();
  await expect.poll(() => version).toBe(3);
  await page.reload();
  await page.getByText('Edit specifications').click();
  await expect(edit.getByLabel('Fencing')).toHaveValue('');
});
