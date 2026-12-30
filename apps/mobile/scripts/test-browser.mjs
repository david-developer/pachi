import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { firstListingId, privateAddressCanary, startPreview } from './preview-fixtures.mjs';

// Reuse the repository's installed Playwright. No production mobile dependency
// and no browser-context request interception is needed for the core journeys.
const mobileDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const requireWeb = createRequire(resolve(mobileDirectory, '../web/package.json'));
const { chromium, expect } = requireWeb('@playwright/test');
const evidenceDirectory = resolve(process.env.PACHI_MOBILE_EVIDENCE_DIR ?? resolve(mobileDirectory, '../../.local-dev/g3i2-native-browser'));
await mkdir(evidenceDirectory, { recursive: true });
const port = Number(process.env.PACHI_MOBILE_PREVIEW_PORT ?? 8085);
const preview = await startPreview({ port, fixturePort: null, directory: process.env.PACHI_MOBILE_EXPORT_DIRECTORY });
const base = `http://localhost:${preview.port}`;
let browser;
try { browser = await chromium.launch({ headless: true }); }
catch (error) { await preview.close(); throw error; }
const receipts = [];
const fixtureTitle = 'TEST · Bright apartment in Akwa';
const byCard = page => page.getByTestId(`listing-card-${firstListingId}`).and(page.getByRole('link', { name: new RegExp(fixtureTitle) }));
const cardLinks = page => page.getByRole('link', { name: /TEST ·/ });
const findHome = page => page.getByRole('button', { name: 'Find a home', exact: true });
const city = page => page.getByLabel('City or municipality', { exact: true });
const resultsHeading = page => page.getByRole('heading', { name: 'Find your next place.', exact: true });
const frenchToggle = page => page.getByRole('button', { name: 'Switch to French', exact: true });
const englishToggle = page => page.getByRole('button', { name: 'Passer en anglais', exact: true });
async function choose(page, label, option) {
  await page.getByRole('button', { name: new RegExp(`^${label}:`) }).click();
  await page.getByRole('radio', { name: option, exact: true }).click();
}
async function filters(page) { await page.getByRole('button', { name: /^Filters(?:\b|$)/ }).click(); }
async function capture(page, filename) {
  // Let the native-stack commit its resting frame before freezing screenshots.
  // This is visual capture settling; functional assertions do not depend on it.
  await page.waitForTimeout(500);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map(image => image.decode().catch(() => undefined)));
    await Promise.all(document.getAnimations().filter(animation => animation.playState === 'running' && animation.effect?.getTiming().iterations !== Infinity).map(animation => animation.finished.catch(() => undefined)));
    // Expo native-stack transitions can move an otherwise "visible" heading.
    // Wait for control geometry to settle before evaluating the composition.
    await new Promise(resolveStable => {
      const deadline = performance.now() + 2000;
      let previous = '', stableFrames = 0;
      const sample = () => {
        const signature = [...document.querySelectorAll('[role="button"], [role="heading"]')].map(element => {
          const rect = element.getBoundingClientRect();
          return `${rect.x.toFixed(1)},${rect.y.toFixed(1)},${rect.width.toFixed(1)},${rect.height.toFixed(1)}`;
        }).join(';');
        stableFrames = signature === previous ? stableFrames + 1 : 0;
        previous = signature;
        if (stableFrames >= 5 || performance.now() >= deadline) resolveStable();
        else requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
  });
  await page.screenshot({ path: resolve(evidenceDirectory, `${filename}.png`), fullPage: true, animations: 'disabled' });
  // React Native ScrollView can scroll within the viewport rather than expand
  // the document. Retain a second lower view instead of calling that one frame
  // a full-page mobile capture.
  const scrolled = await page.evaluate(() => {
    const container = [...document.querySelectorAll('*')].find(element => {
      const style = getComputedStyle(element);
      return ['auto', 'scroll'].includes(style.overflowY) && element.scrollHeight > element.clientHeight + 100;
    });
    if (!container) return false;
    container.scrollTop = container.scrollHeight;
    return true;
  });
  if (scrolled) {
    await page.screenshot({ path: resolve(evidenceDirectory, `${filename}-lower.png`), fullPage: true });
    await page.evaluate(() => { for (const element of document.querySelectorAll('*')) if (element.scrollTop) element.scrollTop = 0; });
  }
}

async function check(name, width, scenario, action, { requestInterception = false, locale = 'en-GB' } = {}) {
  preview.setScenario(scenario);
  const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 1000 }, reducedMotion: 'reduce', locale });
  const page = await context.newPage();
  const errors = [];
  const consoleErrors = [];
  const responseFailures = [];
  const accountRequests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('response', response => { if (response.status() >= 400) responseFailures.push({ path: new URL(response.url()).pathname, status: response.status() }); });
  page.on('request', request => {
    if (/\/(?:account|auth|session|inquir)/.test(new URL(request.url()).pathname)) accountRequests.push(request.url());
  });
  try {
    await action(page, context);
    assert.deepEqual(errors, [], 'No unhandled browser/hydration error');
    assert.deepEqual(consoleErrors.filter(message => !/^Failed to load resource:/.test(message)), [], 'No application console errors');
    if (scenario === 'normal' && !name.startsWith('unavailable detail')) assert.deepEqual(responseFailures, [], 'Normal navigation has no failing HTTP resources');
    assert.deepEqual(accountRequests, [], 'Public discovery must not call account/auth/mutation endpoints');
    await expect(page.getByText(privateAddressCanary, { exact: false })).toHaveCount(0);
    await expect(page.getByText('SYNTHETIC_INTERNAL_ERROR_DO_NOT_RENDER', { exact: false })).toHaveCount(0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'No horizontal overflow');
    receipts.push({ name, width, scenario, status: 'PASS', browser: 'Chromium / Expo web', context: 'fresh', request_interception: requestInterception, browser_errors: errors, application_console_errors: consoleErrors.filter(message => !/^Failed to load resource:/.test(message)) });
    process.stdout.write(`PASS ${width}px ${name}\n`);
  } catch (error) {
    const file = `${name.replace(/[^a-z0-9]+/gi, '-')}-${width}-failure.png`;
    await page.screenshot({ path: resolve(evidenceDirectory, file), fullPage: true }).catch(() => undefined);
    receipts.push({ name, width, scenario, status: 'FAIL', request_interception: requestInterception, error: String(error), browser_errors: errors, console_errors: consoleErrors, http_failures: responseFailures, screenshot: file });
    process.stderr.write(`FAIL ${width}px ${name}: ${error}\n`);
  } finally {
    await context.close();
  }
}

const inquiryCopy = {
  en: {
    provider: 'Fako Living', role: 'Property provider', unavailable: 'Provider details unavailable',
    identity: 'Provider identity verified', authority: 'Property authority declared',
    disclaimer: 'Identity verification is not proof of ownership.',
    viewing: 'Request a viewing', message: 'Message provider',
    safety: 'Meet first. Never send money before seeing a property and checking the details.',
    sample: 'Sample provider · Interactive design preview',
    handoff: 'Continue on Pachi web to sign in and contact this provider. Arrange a viewing from your conversation.',
    confirmed: 'Confirmed',
  },
  fr: {
    provider: 'Fako Living', role: 'Prestataire immobilier', unavailable: 'Informations du prestataire indisponibles',
    identity: 'Identité du prestataire vérifiée', authority: 'Autorité sur le bien déclarée',
    disclaimer: 'La vérification d’identité ne prouve pas la propriété du bien.',
    viewing: 'Demander une visite', message: 'Contacter le prestataire',
    safety: 'Rencontrez le prestataire. N’envoyez jamais d’argent avant d’avoir visité le bien et vérifié les détails.',
    sample: 'Prestataire fictif · Aperçu interactif du design',
    handoff: 'Continuez sur Pachi web pour vous connecter et contacter ce prestataire. Organisez une visite depuis votre conversation.',
    confirmed: 'Confirmé le',
  },
};

async function inquiryPanelFits(card) {
  await card.page().evaluate(() => document.fonts.ready);
  const presentation = await card.evaluate(element => {
    const box = element.getBoundingClientRect();
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const clippedText = [];
    let node;
    while ((node = walker.nextNode())) {
      if (!node.textContent.trim() || node.parentElement?.closest('svg')) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      if ([...range.getClientRects()].some(rect => rect.left < box.left - 1 || rect.right > box.right + 1 || rect.top < box.top - 1 || rect.bottom > box.bottom + 1)) clippedText.push(node.textContent);
    }
    return { clippedText, withinViewport: box.left >= 0 && box.right <= innerWidth };
  });
  assert.deepEqual(presentation.clippedText, [], 'Provider, trust, contact and safety text all fit inside the panel');
  assert.ok(presentation.withinViewport, 'The complete inquiry panel fits the viewport');
  for (const testID of ['listing-request-viewing', 'listing-message-provider']) {
    const button = card.getByTestId(testID);
    await expect(button).toBeVisible();
    const box = await button.boundingBox();
    assert.ok(box && box.width >= 44 && box.height >= 44, `${testID} meets the 44px touch target`);
  }
}

try {
  const lastSearch = () => new URLSearchParams(preview.requests.findLast(r => r.path === '/v1/public/listings')?.query);
  const homeTab = (page, name) => page.getByRole('tab', { name, exact: true });
  const screenshot = async (page, name) => {
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map(image => image.decode().catch(() => undefined)));
    });
    await page.screenshot({ path: resolve(evidenceDirectory, name + '.png'), animations: 'disabled' });
  };
  const checkTargets = async root => {
    const small = await root.locator('[role="button"],[role="tab"],[role="radio"],[role="link"],input').evaluateAll(nodes => nodes.filter(node => {
      const box = node.getBoundingClientRect();
      return box.width && box.height && (box.width < 44 || box.height < 44);
    }).map(node => node.getAttribute('aria-label')));
    assert.deepEqual(small, [], 'All interactive areas measure at least 44 × 44');
  };
  for (const width of [320, 390]) {
    for (const locale of ['en', 'fr']) {
      await check(`city rows, complete prices and city search (${locale})`, width, 'normal', async page => {
        const fr = locale === 'fr';
        const key = locale + '-' + width;
        await page.setViewportSize({ width, height: width === 320 ? 760 : 844 });
        await page.goto(base);
        await expect(cardLinks(page)).toHaveCount(6);
        assert.deepEqual(Object.fromEntries(lastSearch()), { limit: '6' });
        if (fr) await frenchToggle(page).click();
        await expect(homeTab(page, fr ? 'Tout' : 'All')).toHaveAttribute('aria-selected', 'true');
        await checkTargets(page);
        const nav = page.getByTestId('home-navigation');
        await expect(nav.getByRole('button').first()).toHaveAttribute('aria-current', 'page');
        await expect(nav.getByRole('button').last()).not.toHaveAttribute('aria-current', 'page');
        const douala = page.getByTestId('city-row-Douala');
        const buea = page.getByTestId('city-row-Buea');
        const limbe = page.getByTestId('city-row-Limbe');
        await expect(douala.getByRole('link')).toHaveCount(3);
        const flat = douala.getByRole('link').first();
        for (const fact of fr ? ['2 chambres', '2 salles de bain', '95 m²'] : ['2 beds', '2 baths', '95 m²']) {
          await expect(flat).toContainText(fact);
        }
        await expect(buea.getByRole('link')).toHaveCount(2);
        await expect(limbe.getByRole('link')).toHaveCount(1);
        await expect(douala.getByRole('link').nth(1)).toHaveAccessibleName(/Spacious home/);
        await expect(douala.getByRole('link').last()).toHaveAccessibleName(/Family home for sale/);
        await screenshot(page, 'discovery-' + key);
        const top = (await nav.boundingBox()).y;
        const boxes = await cardLinks(page).evaluateAll(nodes => nodes.map(node => {
          const { x, y, right, bottom } = node.getBoundingClientRect();
          return { x, y, right, bottom, text: node.innerText };
        }));
        assert.ok(Math.abs(boxes[0].y - (width === 390 ? 218 : 213)) <= 5);
        const complete = boxes.filter(box => box.x >= 0 && box.right <= width && box.bottom < top);
        assert.ok(complete.length >= (width === 390 ? 4 : 2));
        for (const box of complete) assert.match(box.text.replace(/\s+/g, ' '), fr ? /XAF par (mois|nuit)/ : /XAF per (month|night)/);
        await douala.getByRole('link').nth(1).focus();
        await page.keyboard.press('Tab');
        await expect(douala.getByRole('link').last()).toBeFocused();
        await expect(douala.getByRole('link').last()).toBeInViewport({ ratio: 0.99 });
        assert.ok(await douala.evaluate(el => el.scrollLeft > 0));
        assert.equal(await buea.evaluate(el => el.scrollLeft), 0);
        await expect(douala.getByRole('link').last()).toContainText(fr ? 'XAF prix total' : 'XAF total price');
        await screenshot(page, 'discovery-sale-' + key);
        await limbe.getByRole('link').first().scrollIntoViewIfNeeded();
        const single = await limbe.getByRole('link').first().boundingBox();
        assert.ok(single.width >= width - 40 && single.y + single.height <= top);
        await nav.getByRole('button').first().click();
        await homeTab(page, fr ? 'Louer' : 'Rent').click();
        await expect(cardLinks(page)).toHaveCount(3);
        assert.equal(lastSearch().get('purpose'), 'RENT');
        await expect(limbe).toHaveCount(0);
        await screenshot(page, 'discovery-rent-' + key);
        await page.getByRole('button', { name: /Douala$/ }).click();
        await expect(page).toHaveURL(url => url.pathname === '/listings' && url.searchParams.get('purpose') === 'RENT' && url.searchParams.get('city') === 'Douala' && !url.searchParams.has('limit'));
        await expect(cardLinks(page)).toHaveCount(2);
        await page.goBack();
        await expect(homeTab(page, fr ? 'Louer' : 'Rent')).toHaveAttribute('aria-selected', 'true');
        await byCard(page).click();
        await expect(page.getByRole('heading', { name: fixtureTitle })).toBeVisible();
        await page.getByRole('button', { name: fr ? 'Retour' : 'Back', exact: true }).click();
        await expect(homeTab(page, fr ? 'Louer' : 'Rent')).toHaveAttribute('aria-selected', 'true');
        await homeTab(page, fr ? 'Acheter' : 'Buy').click();
        await expect(cardLinks(page)).toHaveCount(1);
        assert.equal(lastSearch().get('purpose'), 'SALE');
        await screenshot(page, 'discovery-buy-' + key);
        await homeTab(page, fr ? 'Court séjour' : 'Short let').click();
        await expect(cardLinks(page)).toHaveCount(2);
        assert.equal(lastSearch().get('purpose'), 'SHORT_LET');
        await nav.getByRole('button').nth(1).click();
        await expect(page).toHaveURL(base + '/listings');
        await expect(cardLinks(page)).toHaveCount(2);
        assert.equal(lastSearch().has('purpose'), false);
      });
    }
  }
  for (const locale of ['en', 'fr']) {
    for (const width of [320, 390, 960]) {
      await check(`legacy land facts (${locale})`, width, 'legacy-land', async page => {
        const fr = locale === 'fr';
        const area = fr ? '725,5 m²' : '725.5 m²';
        const rooms = /\b(?:beds?|baths?|bedrooms?|bathrooms?|chambres?|salles? de bains?|furnishing|furnished|ameublement|meublé)/iu;
        const observed = {};
        for (const path of ['/', '/listings?limit=3']) {
          await page.goto(base + path);
          await expect(cardLinks(page)).toHaveCount(3);
          for (const title of ['Akwa plot', 'Unknown plot', 'Zero home']) {
            const link = page.getByRole('link', { name: new RegExp(title) });
            observed[path + title] = [await link.innerText(), await link.getAttribute('aria-label')];
          }
        }
        for (const title of ['Akwa plot', 'Unknown plot', 'Zero home']) {
          await page.getByRole('link', { name: new RegExp(title) }).click();
          await expect(page.getByTestId('listing-price-amount')).toBeVisible();
          const text = await page.locator('body').innerText();
          observed['detail ' + title] = [text];
          await page.goBack();
          await expect(cardLinks(page)).toHaveCount(3);
        }
        for (const [surface, values] of Object.entries(observed)) {
          for (const value of values) {
            assert.ok(value, surface);
            if (surface.endsWith('Zero home')) {
              if (surface.startsWith('detail')) {
                assert.match(value, fr ? /0\s+Chambres/i : /0\s+Bedrooms/i);
                assert.match(value, fr ? /0\s+Salles de bains/i : /0\s+Bathrooms/i);
                assert.match(value, fr ? /Meublé/ : /Furnished/);
              } else {
                assert.match(value, fr ? /0 chambre/ : /0 beds/);
                assert.match(value, fr ? /0 salle de bain/ : /0 baths/);
              }
            } else {
              assert.doesNotMatch(value, rooms, surface);
              if (surface.endsWith('Akwa plot')) assert.ok(value.includes(area), surface);
              else assert.doesNotMatch(value, /m²/, surface);
            }
          }
        }
        const explicit = { property_type: 'LAND', min_bedrooms: '2', min_bathrooms: '1', furnishing: 'FURNISHED' };
        await page.goto(base + '/listings?' + new URLSearchParams(explicit));
        await expect(cardLinks(page)).toHaveCount(2);
        assert.deepEqual(Object.fromEntries(lastSearch()), explicit);
      }, { locale: locale === 'fr' ? 'fr-CM' : 'en-GB' });
    }
  }
  for (const locale of ['en', 'fr']) {
    for (const width of [320, 390, 768, 1440]) {
      await check(`Home shows only reported property facts (${locale})`, width, 'card-facts', async page => {
        const fr = locale === 'fr';
        await page.goto(base);
        const cards = page.getByTestId(/^listing-card-/).and(page.getByRole('link'));
        await expect(cards).toHaveCount(4);
        const facts = text => text.replace(/\s+/g, ' ').match(/\d+ (?:beds?|baths?|chambres?|salles? de bain)|\d[\d,. ]* m²/g) ?? [];
        const verify = async (title, expected) => {
          const card = cards.and(page.getByRole('link', { name: title }));
          await expect(card).toBeVisible();
          assert.deepEqual(facts(await card.innerText()), expected);
          assert.deepEqual(facts(await card.getAttribute('aria-label')), expected);
        };
        await verify(/Bright apartment/, []);
        await verify(/Furnished short stay/, fr ? ['0 chambre', '1 salle de bain'] : ['0 beds', '1 bath']);
        await verify(/Calm apartment/, fr ? ['1 chambre', '84,5 m²'] : ['1 bed', '84.5 m²']);
        await verify(/Spacious home/, fr
          ? ['12 chambres', '10 salles de bain', '12 345,5 m²']
          : ['12 beds', '10 baths', '12,345.5 m²']);
      }, { locale: locale === 'fr' ? 'fr-CM' : 'en-GB' });
    }
    for (const width of [320, 390]) {
      await check(`land discovery and plot area (${locale})`, width, 'land', async page => {
        const fr = locale === 'fr';
        const area = fr ? '725,5 m²' : '725.5 m²';
        const areaPattern = fr ? /^[^²]*725,5 m²[^²]*$/ : /^[^²]*725\.5 m²[^²]*$/;
        const plot = page.getByRole('link', { name: /TEST · Akwa plot/ });
        const search = page.getByRole('button', { name: fr ? 'Trouver un logement' : 'Find a home', exact: true });
        await page.goto(base);
        await expect(cardLinks(page)).toHaveCount(2);
        await expect(plot).toContainText(area);
        await expect(plot).toHaveAccessibleName(areaPattern);
        await search.click();
        await page.getByRole('radio', { name: fr ? 'Acheter' : 'Buy', exact: true }).click();
        await choose(page, fr ? 'Type de bien' : 'Property type', fr ? 'Terrain' : 'Land');
        const minimum = page.getByLabel(fr ? 'Superficie minimale du terrain (m²)' : 'Minimum plot size (m²)', { exact: true });
        await minimum.fill('0');
        await search.click();
        await expect(page.getByText(fr ? /Choisissez Terrain/ : /Select Land/)).toBeVisible();
        await minimum.fill(fr ? '725,5' : '725.50');
        await search.click();
        await expect(page.getByTestId('results-count')).toHaveText(/^1 /);
        assert.deepEqual(Object.fromEntries(lastSearch()), { purpose: 'SALE', property_type: 'LAND', min_size_sqm: '725.5' });
        await expect(cardLinks(page)).toHaveCount(1);
        await expect(plot).toContainText(area);
        await expect(plot).toHaveAccessibleName(areaPattern);
        await expect(plot).toContainText(fr ? 'prix total' : 'total price');
        await plot.press('Enter');
        await expect(page.getByTestId('listing-price-amount')).toContainText(/12\s?500\s?000|12,500,000/);
        const label = page.getByText(fr ? 'Superficie du terrain' : 'Plot area', { exact: true });
        await expect(label).toBeVisible();
        await expect(label.locator('..').getByText(area, { exact: true })).toBeVisible();
        await page.goBack();
        await expect(plot).toBeVisible();
        await page.getByTestId('filters-open').click();
        for (const name of fr ? ['Localisation', 'Bien et prix'] : ['Location', 'Property and price']) {
          await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
        }
        await expect(minimum).toHaveValue(fr ? '725,5' : '725.5');
        await minimum.fill('1000');
        await page.getByTestId('filters-apply').click();
        await expect(page.getByTestId('results-count')).toHaveText(/^0 /);
        assert.equal(lastSearch().get('min_size_sqm'), '1000');
        await expect(cardLinks(page)).toHaveCount(0);
      }, { locale: locale === 'fr' ? 'fr-CM' : 'en-GB' });
    }
    for (const width of [390, 960]) {
      await check(`plot type preserves budget validation (${locale})`, width, 'land', async page => {
        const fr = locale === 'fr';
        const search = page.getByRole('button', { name: fr ? 'Trouver un logement' : 'Find a home', exact: true });
        await page.goto(base);
        await expect(cardLinks(page)).toHaveCount(2);
        if (width === 390) await search.click();
        const budget = page.getByLabel(/^Budget/);
        await budget.fill('1.5');
        await search.click();
        await choose(page, fr ? 'Type de bien' : 'Property type', fr ? 'Terrain' : 'Land');
        await expect(budget).toHaveAttribute('aria-invalid', 'true');
        await expect(budget).toHaveAccessibleDescription(fr ? /nombre entier/ : /whole/);
        await budget.fill('15000000');
        await expect(budget).not.toHaveAttribute('aria-invalid', 'true');
        await search.click();
        await expect(page.getByTestId('results-count')).toHaveText(/^1 /);
      }, { locale: locale === 'fr' ? 'fr-CM' : 'en-GB' });
    }
    await check(`invalid plot links and price feedback (${locale})`, 390, 'land', async page => {
      const fr = locale === 'fr';
      const start = preview.requests.length;
      const size = page.getByLabel(fr ? 'Superficie minimale du terrain (m²)' : 'Minimum plot size (m²)', { exact: true });
      for (const query of ['LAND&min_size_sqm=NaN', 'HOUSE&min_size_sqm=0']) {
        await page.goto(`${base}/listings?property_type=${query}`);
        await expect(page.getByText(fr ? /Choisissez Terrain/ : /Select Land/)).toBeVisible();
        await expect(page.getByRole('button', { name: /^(Remove filter|Supprimer le filtre)/ })).toHaveCount(0);
        await page.getByTestId('filters-open').click();
        await expect(size).toHaveAccessibleDescription(fr ? /Choisissez Terrain/ : /Select Land/);
      }
      const price = page.getByLabel(fr ? 'Prix minimum (XAF)' : 'Minimum price (XAF)', { exact: true });
      await price.fill('1.5');
      await page.getByTestId('filters-apply').click();
      await choose(page, fr ? 'Type de bien' : 'Property type', fr ? 'Terrain' : 'Land');
      await expect(price).toHaveAccessibleDescription(fr ? /nombre entier/ : /whole/);
      await size.fill(fr ? '725,5' : '725.5');
      await price.fill('1');
      assert.equal(preview.requests.slice(start).filter(r => r.path === '/v1/public/listings').length, 0);
      await page.getByTestId('filters-apply').click();
      await expect(page.getByTestId('results-count')).toHaveText(/^1 /);
      assert.equal(lastSearch().get('min_size_sqm'), '725.5');
    }, { locale: locale === 'fr' ? 'fr-CM' : 'en-GB' });
    await check(`wide minimum plot size validation (${locale})`, 960, 'land', async page => {
      const fr = locale === 'fr';
      await page.goto(`${base}/?purpose=SALE`);
      await expect(cardLinks(page)).toHaveCount(2);
      await choose(page, fr ? 'Type de bien' : 'Property type', fr ? 'Terrain' : 'Land');
      const size = page.getByLabel(fr ? 'Superficie minimale du terrain (m²)' : 'Minimum plot size (m²)', { exact: true });
      const search = page.getByRole('button', { name: fr ? 'Trouver un logement' : 'Find a home', exact: true });
      const error = page.getByText(fr ? /Choisissez Terrain/ : /Select Land/);
      await size.fill('0');
      await search.click();
      await expect(error).toBeVisible();
      await size.fill(fr ? '725,5' : '725.5');
      await expect(error).toHaveCount(0);
      await search.click();
      await expect(page.getByTestId('results-count')).toHaveText(/^1 /);
      assert.deepEqual(Object.fromEntries(lastSearch()), { purpose: 'SALE', property_type: 'LAND', min_size_sqm: '725.5' });
    }, { locale: locale === 'fr' ? 'fr-CM' : 'en-GB' });
    await check(`search dismissal respects immediate listing focus (${locale})`, 390, 'normal', async page => {
      const fr = locale === 'fr';
      await page.goto(base);
      await expect(byCard(page)).toBeVisible();
      if (fr) await frenchToggle(page).click();
      const search = page.getByRole('button', { name: fr ? 'Trouver un logement' : 'Find a home', exact: true });
      const close = page.getByRole('button', { name: fr ? 'Fermer' : 'Close', exact: true });
      for (const dismiss of ['Escape', 'Close']) {
        const trigger = await search.elementHandle();
        await search.click();
        await expect(close).toBeFocused();
        // Move focus just after the modal restores it, before the next paint.
        // A separate Playwright focus command can miss this ordering.
        await page.getByTestId(`listing-card-${firstListingId}`).evaluate((link, opener) => {
          opener.addEventListener('focus', () => queueMicrotask(() => link.focus()), { once: true });
        }, trigger);
        if (dismiss === 'Escape') await page.keyboard.press('Escape');
        else await close.click();
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        await expect(byCard(page)).toBeFocused();
      }
    });
    await check(`search sheet draft, focus, validation and route (${locale})`, 390, 'normal', async page => {
      const fr = locale === 'fr';
      await page.goto(base);
      await expect(cardLinks(page)).toHaveCount(6);
      if (fr) await frenchToggle(page).click();
      const name = fr ? 'Trouver un logement' : 'Find a home';
      const search = page.getByRole('button', { name, exact: true });
      const dialog = page.getByRole('dialog', { name });
      const close = dialog.getByRole('button', { name: fr ? 'Fermer' : 'Close', exact: true });
      const rent = dialog.getByRole('radio', { name: fr ? 'Louer' : 'Rent' });
      const cityInput = dialog.getByRole('textbox').first();
      const budget = dialog.getByRole('textbox').last();
      await search.press('Enter');
      await expect(close).toBeFocused();
      await checkTargets(dialog);
      await screenshot(page, 'discovery-sheet-' + locale);
      await dialog.getByRole('radio').first().press('ArrowRight');
      await expect(rent).toHaveAttribute('aria-checked', 'true');
      await cityInput.fill('Buea');
      await page.keyboard.press('Escape');
      await expect(search).toBeFocused();
      await search.click();
      await expect(cityInput).toHaveValue('');
      await expect(dialog.getByRole('radio').first()).toHaveAttribute('aria-checked', 'true');
      await rent.click();
      await budget.fill('500');
      await dialog.getByRole('button', { name: fr ? 'Effacer' : 'Clear all' }).click();
      await expect(budget).toHaveValue('');
      await expect(dialog.getByRole('radio').first()).toHaveAttribute('aria-checked', 'true');
      await close.click();
      await expect(search).toBeFocused();
      await search.click();
      await rent.click();
      await dialog.getByRole('button', { name: 'Douala' }).click();
      await expect(cityInput).toHaveValue('Douala');
      await expect(budget).toHaveAccessibleName(fr ? /mensuel/ : /Monthly/);
      const before = preview.requests.length;
      await budget.fill('350000.5');
      await search.click();
      await expect(dialog.getByRole('alert')).toHaveText(fr ? /entier/ : /whole/);
      assert.equal(preview.requests.slice(before).filter(r => r.path === '/v1/public/listings').length, 0);
      await screenshot(page, 'discovery-invalid-' + locale);
      await budget.fill('350000');
      await screenshot(page, 'discovery-budget-' + locale);
      await choose(page, fr ? 'Type de bien' : 'Property type', fr ? 'Appartement' : 'Apartment');
      await expect(dialog).toBeVisible();
      await search.click();
      await expect(page).toHaveURL(url => url.pathname === '/listings' && url.searchParams.get('max_price') === '350000');
      await expect(cardLinks(page)).toHaveCount(1);
      assert.deepEqual(Object.fromEntries(lastSearch()), { city: 'Douala', purpose: 'RENT', property_type: 'APARTMENT', max_price: '350000' });
      await screenshot(page, 'discovery-filtered-' + locale);
      await page.goBack();
      await search.click();
      await expect(budget).toHaveValue('350000');
      await expect(page).toHaveURL(url => url.pathname === '/' && url.searchParams.get('purpose') === 'RENT');
      await expect(cityInput).toHaveValue('Douala');
      await expect(rent).toHaveAttribute('aria-checked', 'true');
      await budget.fill('0');
      await search.click();
      await expect(page.getByText(fr ? /Aucun bien ne correspond/ : /No places match/)).toBeVisible();
      await expect(cardLinks(page)).toHaveCount(0);
      assert.equal(lastSearch().get('max_price'), '0');
      await screenshot(page, 'discovery-none-' + locale);
    });
  }
  for (const scenario of ['fail-once', 'empty', 'broken-images']) {
    await check('phone feed handles ' + scenario, 390, scenario, async page => {
      await page.goto(base);
      if (scenario === 'broken-images') {
        await expect(byCard(page).getByText('Photo unavailable')).toBeVisible();
        await expect(byCard(page)).toContainText('200,000 XAF per month');
      } else {
        await expect(page.getByText(scenario === 'empty' ? /on its way/ : /load the latest/)).toBeVisible();
        await expect(cardLinks(page)).toHaveCount(0);
      }
      await screenshot(page, 'discovery-' + scenario);
      if (scenario === 'fail-once') {
        await page.getByRole('button', { name: 'Try again' }).click();
        await expect(cardLinks(page)).toHaveCount(6);
        await screenshot(page, 'discovery-recovered');
      }
    });
  }
  await check('older purpose response cannot replace the new selection', 390, 'slow-rent', async page => {
    await page.goto(base + '/?purpose=RENT');
    await expect.poll(() => lastSearch().get('purpose')).toBe('RENT');
    await homeTab(page, 'Buy').click();
    await expect(cardLinks(page)).toHaveCount(1);
    await page.waitForTimeout(1300);
    await expect(cardLinks(page)).toHaveCount(1);
    await expect(cardLinks(page)).toHaveAccessibleName(/Family home for sale/);
    await homeTab(page, 'All').click();
    await expect(cardLinks(page)).toHaveCount(6);
    assert.equal(lastSearch().has('purpose'), false);
  });
  await check('long French public areas and short keyboard viewport', 320, 'long-area', async page => {
    await page.goto(base);
    await expect(cardLinks(page)).toHaveCount(6);
    await frenchToggle(page).click();
    await expect(byCard(page)).toContainText('bibliothèque municipale');
    await page.addStyleTag({ content: '[dir="auto"] { font-size: 150% !important; line-height: 1.4 !important }' });
    await screenshot(page, 'discovery-large-fr');
    await page.getByRole('button', { name: 'Trouver un logement' }).click();
    await page.setViewportSize({ width: 320, height: 420 });
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox').last().fill('1234567');
    await dialog.getByRole('button', { name: 'Trouver un logement' }).scrollIntoViewIfNeeded();
    await screenshot(page, 'discovery-short-fr');
    await dialog.getByRole('button', { name: 'Trouver un logement' }).click();
    await expect(page).toHaveURL(/max_price=1234567/);
  });

  for (const locale of ['en', 'fr']) {
    const fr = locale === 'fr';
    const options = { locale: fr ? 'fr-CM' : 'en-GB' };
    const buy = fr ? 'Acheter' : 'Buy';
    const search = page => page.getByRole('button', { name: fr ? 'Trouver un logement' : 'Find a home', exact: true });
    const sale = page => page.getByRole('link', { name: /Family home for sale/ });
    const back = page => page.getByRole('button', { name: fr ? 'Retour' : 'Back', exact: true });

    await check(`responsive purpose, rotation and All (${locale})`, 390, 'normal', async page => {
      await page.goto(base + '/?purpose=SALE');
      for (const width of [390, 844, 390, 768, 1440, 320]) {
        await page.setViewportSize({ width, height: width === 844 ? 390 : 844 });
        await expect(page.getByTestId('home-navigation')).toHaveCount(width < 768 ? 1 : 0);
        await expect(homeTab(page, buy)).toHaveAttribute('aria-selected', 'true');
        await expect(cardLinks(page)).toHaveCount(1);
        await expect(sale(page)).toBeVisible();
        assert.deepEqual(Object.fromEntries(lastSearch()), { purpose: 'SALE', limit: '6' });
        assert.equal(new URL(page.url()).searchParams.get('purpose'), 'SALE');
      }
      await homeTab(page, fr ? 'Tout' : 'All').click();
      await expect(cardLinks(page)).toHaveCount(6);
      await expect(page).toHaveURL(url => !url.searchParams.has('purpose'));
      assert.deepEqual(Object.fromEntries(lastSearch()), { limit: '6' });
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await (fr ? englishToggle(page) : frenchToggle(page)).click();
      await expect(page.locator('html')).toHaveAttribute('lang', fr ? 'en' : 'fr');
    }, options);

    await check(`responsive keyboard tab focus follows purpose without changing history (${locale})`, 390, 'normal', async page => {
      await page.goto(base);
      await expect(cardLinks(page)).toHaveCount(6);
      await search(page).press('Tab');
      const history = () => page.evaluate(() => [location.href, window.history.length]);
      const resize = async width => {
        await page.setViewportSize({ width, height: width === 844 ? 390 : 844 });
        await expect(page.getByTestId('home-navigation')).toHaveCount(width < 768 ? 1 : 0);
      };
      for (const name of [fr ? 'Tout' : 'All', buy]) {
        if (name === buy) {
          await page.keyboard.press('ArrowRight');
          await page.keyboard.press('ArrowRight');
          await expect(sale(page)).toBeVisible();
          await expect(page).toHaveURL(url => url.searchParams.get('purpose') === 'SALE');
        }
        const tab = homeTab(page, name);
        await expect(tab).toBeFocused();
        const before = await history();
        for (const width of [844, 390]) {
          await resize(width);
          await expect(tab).toBeFocused();
          await expect(tab).toHaveAttribute('aria-selected', 'true');
          assert.deepEqual(await history(), before);
        }
      }

      // A new focus choice between layout replacement and the return frame wins.
      await page.evaluate(() => {
        const observer = new MutationObserver(() => {
          const city = document.querySelector('[data-testid="city-input"]');
          if (!city) return;
          observer.disconnect();
          city.focus();
        });
        observer.observe(document.body, { childList: true, subtree: true });
      });
      await resize(844);
      const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await settle();
      await expect(page.getByTestId('city-input')).toBeFocused();
      await homeTab(page, buy).focus();
      await page.evaluate(() => document.activeElement.blur());
      await resize(390);
      await settle();
      assert.ok(await page.evaluate(() => document.activeElement === document.body), 'A deliberately blurred tab stays blurred');
    }, options);

    await check(`responsive keyboard return after layout replacement (${locale})`, 390, 'normal', async page => {
      await page.goto(base + '/?purpose=SALE');
      await sale(page).press('Enter');
      await expect(page.getByTestId('listing-price-card')).toBeVisible();
      await page.setViewportSize({ width: 844, height: 390 });
      await back(page).press('Enter');
      await expect(sale(page)).toBeFocused();
      await expect(homeTab(page, buy)).toHaveAttribute('aria-selected', 'true');
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(page.getByTestId('home-navigation')).toBeVisible();
      await search(page).press('Enter');
      const cityInput = page.getByRole('dialog').getByRole('textbox').first();
      await cityInput.focus();
      await page.setViewportSize({ width: 844, height: 390 });
      await expect(page.getByRole('dialog')).toBeVisible();
      await expect(cityInput).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('textbox').first()).toBeVisible();
      await expect(search(page)).toBeFocused();
    }, options);

    await check(`responsive deep link, remove filter and reject invalid search (${locale})`, 768, 'normal', async page => {
      const start = preview.requests.length;
      await page.goto(base + '/?purpose=SALE&city=Buea');
      await expect(page.getByTestId('results-count')).toHaveText(/^0 /);
      await expect(page).toHaveURL(url => url.pathname === '/listings' && url.searchParams.get('city') === 'Buea' && url.searchParams.get('purpose') === 'SALE');
      for (const width of [768, 320, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await expect(page.getByText(fr ? /Aucun bien ne correspond/ : /No places match/)).toBeVisible();
        await expect(cardLinks(page)).toHaveCount(0);
      }
      const requests = preview.requests.slice(start).filter(r => r.path === '/v1/public/listings');
      assert.ok(requests.length);
      for (const request of requests) assert.deepEqual(Object.fromEntries(new URLSearchParams(request.query)), { city: 'Buea', purpose: 'SALE' });
      await page.getByRole('button', { name: /: Buea$/ }).click();
      await expect(sale(page)).toBeVisible();
      assert.deepEqual(Object.fromEntries(lastSearch()), { purpose: 'SALE' });
      const beforeInvalid = preview.requests.length;
      await page.goto(base + '/?purpose=SALE&max_price=1.5');
      await expect(page.getByText(fr ? 'Vérifiez vos filtres' : 'Check your filters')).toBeVisible();
      assert.equal(preview.requests.slice(beforeInvalid).some(r => r.path === '/v1/public/listings'), false);
      await page.getByRole('button', { name: fr ? 'Effacer les filtres' : 'Clear filters' }).click();
      await expect(byCard(page)).toBeVisible();
      assert.deepEqual(Object.fromEntries(lastSearch()), {});
    }, options);

    await check(`responsive search draft, apply and history (${locale})`, 768, 'normal', async page => {
      await page.goto(base);
      await homeTab(page, buy).click();
      await page.getByRole('textbox').first().fill('Douala');
      await page.getByRole('textbox').last().fill('70000000');
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(page.getByTestId('home-navigation')).toBeVisible();
      await search(page).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByRole('radio', { name: buy })).toHaveAttribute('aria-checked', 'true');
      await expect(dialog.getByRole('textbox').first()).toHaveValue('Douala');
      await expect(dialog.getByRole('textbox').last()).toHaveValue('70000000');
      await dialog.getByRole('textbox').last().fill('65000000');
      await page.setViewportSize({ width: 844, height: 390 });
      await expect(dialog.getByRole('textbox').last()).toHaveValue('65000000');
      await search(page).click();
      await expect(sale(page)).toBeVisible();
      await expect(page.getByTestId('results-count')).toHaveText(/^1 /);
      assert.deepEqual(Object.fromEntries(lastSearch()), { city: 'Douala', purpose: 'SALE', max_price: '65000000' });
      const url = page.url();
      await page.goBack();
      await expect(homeTab(page, buy)).toHaveAttribute('aria-selected', 'true');
      await expect(page.getByRole('textbox').last()).toHaveValue('65000000');
      await page.goForward();
      await expect(page).toHaveURL(url);
      await expect(sale(page)).toBeVisible();
    }, options);

    await check(`responsive keyboard Back restores the listing (${locale})`, 320, 'normal', async page => {
      await page.goto(base + '/listings?purpose=SALE');
      await sale(page).press('Enter');
      await expect(page.getByTestId('listing-price-card')).toBeVisible();
      await back(page).press('Enter');
      await expect(sale(page)).toBeFocused();
      await expect(page).toHaveURL(base + '/listings?purpose=SALE');
      await page.getByTestId('filters-open').focus();
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await expect(page.getByTestId('filters-open')).toBeFocused();
    }, options);
  }

  await check('responsive enlarged French Apply clearance', 320, 'normal', async page => {
    await page.goto(base + '/listings');
    await page.getByTestId('filters-open').click();
    await page.addStyleTag({ content: '[dir="auto"] { font-size: 150% !important; line-height: 1.4 !important }' });
    const apply = page.getByTestId('filters-apply');
    await expect(apply).toBeInViewport({ ratio: 0.99 });
    const clearance = await apply.evaluate(button => {
      const range = document.createRange();
      range.selectNodeContents(button.querySelector('[dir="auto"]'));
      const box = button.getBoundingClientRect();
      return [...range.getClientRects()].map(rect => Math.min(rect.left - box.left, box.right - rect.right));
    });
    assert.ok(clearance.length && clearance.every(px => px >= 8), `Apply text needs horizontal padding, got ${clearance}`);
    await screenshot(page, 'discovery-apply-fr-enlarged');
    await apply.press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }, { locale: 'fr-CM' });

  for (const width of [320, 390, 768, 1440]) {
    for (const locale of ['en', 'fr']) {
      await check(`purpose selection and discovery prices (${locale})`, width, 'normal', async page => {
        const fr = locale === 'fr';
        const phone = width < 768;
        const labels = fr ? ['Louer', 'Acheter', 'Court séjour'] : ['Rent', 'Buy', 'Short let'];
        labels.unshift(fr ? 'Tout' : 'All');
        const search = page.getByRole('button', { name: fr ? 'Trouver un logement' : 'Find a home', exact: true });
        await page.goto(base);
        await expect(findHome(page)).toBeVisible();
        if (fr) await frenchToggle(page).click();
        const list = page.getByRole('tablist', { name: fr ? 'Type d’offre' : 'Purpose' });
        const tabs = list.getByRole('tab');
        const field = page.getByRole('textbox', { name: fr ? 'Ville ou commune' : 'City or municipality' });
        async function selected(index) {
          const tab = tabs.nth(index);
          await expect(list.getByRole('tab', { selected: true })).toHaveCount(1);
          await expect(tab).toHaveAccessibleName(labels[index]);
          await expect(tab).toHaveAttribute('aria-selected', 'true');
          assert.ok((await list.ariaSnapshot()).includes(`tab "${labels[index]}" [selected]`));
          assert.deepEqual(await tabs.evaluateAll(nodes => nodes.map(node => node.tabIndex)),
            labels.map((_, i) => i === index ? 0 : -1));
          const panel = page.getByRole('tabpanel');
          await expect(panel).toBeVisible();
          await expect(panel).toHaveAccessibleName(labels[index]);
          const ids = await tabs.or(panel).evaluateAll(nodes => nodes.map(node => node.id));
          const documentIds = await page.locator('[id]').evaluateAll(nodes => nodes.map(node => node.id));
          for (const id of ids) {
            assert.ok(id, 'Each purpose tab and panel needs an ID');
            assert.equal(documentIds.filter(value => value === id).length, 1, `Unique purpose ID: ${id}`);
          }
          const panelId = await panel.getAttribute('id');
          assert.deepEqual(await tabs.evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-controls'))),
            labels.map(() => panelId));
          await expect(panel).toHaveAttribute('aria-labelledby', await tab.getAttribute('id'));
        }
        await selected(0);
        await expect(byCard(page)).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        if (!phone) assert.equal((await list.boundingBox()).height, 50, 'The localized purpose row retains its original height');
        const cards = page.locator('[data-testid^="listing-card-"]');
        const periods = fr ? ['par mois', 'par nuit'] : ['per month', 'per night'];
        for (const [index, period] of periods.entries()) {
          const card = phone ? (index === 0 ? byCard(page) : page.getByRole('link', { name: /Furnished short stay/ })) : cards.nth(index);
          if (phone) {
            const line = card.getByText(new RegExp((index === 0 ? '200\\D?000' : '35\\D?000') + ' XAF ' + period.replace(' ', '\\s')));
            await expect(line).toBeInViewport({ ratio: 0.99 });
            continue;
          }
          const amount = card.getByText(index === 0 ? /^200\D?000$/ : /^35\D?000$/);
          if (width !== 768) await amount.scrollIntoViewIfNeeded();
          for (const text of [amount, card.getByText('XAF', { exact: true }), card.getByText(period, { exact: true })]) {
            await expect(text).toBeInViewport({ ratio: 0.99 });
          }
        }
        if (phone) {
          await search.focus();
          await page.keyboard.press('Tab');
        } else {
          await field.focus();
          await page.keyboard.press('Shift+Tab');
        }
        await expect(tabs.first()).toBeFocused();
        for (const [key, index] of [
          ['ArrowLeft', labels.length - 1], ['ArrowRight', 0],
          ['End', labels.length - 1], ['Home', 0],
          ['ArrowRight', 1], ['ArrowRight', 2], ['ArrowLeft', 1],
        ]) {
          await page.keyboard.press(key);
          await expect(tabs.nth(index)).toBeFocused();
          await selected(index);
          await expect(tabs.nth(index)).toBeInViewport({ ratio: 0.99 });
        }
        if (phone) await expect(byCard(page)).toBeVisible();
        await page.keyboard.press('Tab');
        if (phone) await expect(page.getByRole('button', { name: /Douala$/ }).first()).toBeFocused();
        else await expect(field).toBeFocused();
        await tabs.first().click();
        await selected(0);
        await tabs.nth(1).press('Enter');
        await selected(1);
        await tabs.last().press('Space');
        await selected(labels.length - 1);
        if (phone) {
          await search.click();
          await expect(page.getByRole('radio', { name: labels.at(-1), checked: true })).toBeInViewport({ ratio: 0.99 });
        }
        await search.click();
        await expect(page).toHaveURL(url => url.pathname === '/listings' && url.searchParams.get('purpose') === 'SHORT_LET');
      });
    }
  }

  for (const width of [390, 768, 1440]) {
    await check('connected home results details and browser history', width, 'normal', async page => {
      await page.goto(base);
      await expect(findHome(page)).toBeVisible();
      await expect(page.getByText(width < 768 ? /TEST · Sample listings/ : /synthetic TEST/i).first()).toBeVisible();
      await expect(byCard(page)).toBeVisible();
      const featured = width < 768 ? byCard(page) : page.getByTestId('featured-listing');
      if (width < 768) await expect(page.getByTestId('featured-listing')).toHaveCount(0);
      await expect(featured).toHaveAccessibleName(/TEST · Bright apartment in Akwa, 200,000 XAF per month/);
      await expect(byCard(page)).toHaveAccessibleName(/TEST · Bright apartment in Akwa, 200,000 XAF per month, Apartment, Akwa, Douala/);
      await capture(page, `homepage-${width}`);
      await featured.focus();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(new RegExp(`/listings/${firstListingId}`));
      await expect(page.getByRole('heading', { name: fixtureTitle, exact: true })).toBeVisible();
      await page.goBack();
      await expect(findHome(page)).toBeVisible();
      await expect(featured).toBeFocused();
      await byCard(page).click();
      await expect(page).toHaveURL(new RegExp(`/listings/${firstListingId}`));
      await expect(page.getByRole('heading', { name: fixtureTitle, exact: true })).toBeVisible();
      await page.goBack();
      await expect(findHome(page)).toBeVisible();
      if (width < 768) {
        await findHome(page).click();
        await page.getByRole('radio', { name: 'Rent', exact: true }).click();
      }
      await city(page).fill('Douala');
      await findHome(page).click();
      await expect(resultsHeading(page)).toBeVisible();
      await expect(page).toHaveURL(/city=Douala/);
      await expect(byCard(page)).toBeVisible();
      await capture(page, `results-${width}`);
      const searchURL = page.url();
      await byCard(page).click();
      await expect(page.getByRole('heading', { name: fixtureTitle, exact: true })).toBeVisible();
      await capture(page, `detail-${width}`);
      await page.goBack();
      await expect(page).toHaveURL(searchURL);
      await expect(byCard(page)).toBeVisible();
      await page.goForward();
      await expect(page.getByRole('heading', { name: fixtureTitle, exact: true })).toBeVisible();
      const back = page.getByRole('button', { name: /Back to results|Back to search|Back/, exact: false }).first();
      await back.click();
      await expect(resultsHeading(page)).toBeVisible();
      await expect(page).toHaveURL(/city=Douala/);
    });
    await check('pagination keeps applied search state', width, 'normal', async page => {
      await page.goto(`${base}/listings`);
      await expect(cardLinks(page)).toHaveCount(2);
      await page.getByRole('button', { name: 'Load more listings', exact: true }).click();
      await expect(cardLinks(page)).toHaveCount(4);
      await page.getByRole('button', { name: 'Load more listings', exact: true }).click();
      await expect(cardLinks(page)).toHaveCount(6);
      await expect(page.getByRole('button', { name: 'Load more listings', exact: true })).toHaveCount(0);
      const ids = await cardLinks(page).allTextContents();
      assert.equal(new Set(ids).size, 6, 'Pagination never duplicates cards');
    });
    await check('structured filters and sorting use public contract values', width, 'normal', async page => {
      await page.goto(`${base}/listings`);
      await expect(cardLinks(page)).toHaveCount(2);
      await choose(page, 'Sort by', 'Price: low to high');
      await expect(cardLinks(page).first()).toHaveAccessibleName(/Furnished short stay/);
      await expect(page).toHaveURL(/sort=price_asc/);
      await filters(page);
      await choose(page, 'Purpose', 'Rent');
      await choose(page, 'Region', 'Southwest');
      await choose(page, 'Property type', 'Apartment');
      await city(page).fill('Buea');
      await page.getByLabel('Neighborhood or area', { exact: true }).fill('Bokwango');
      await page.getByLabel('Minimum price (XAF)', { exact: true }).fill('100000');
      await page.getByLabel('Maximum price (XAF)', { exact: true }).fill('150000');
      await page.getByLabel('Minimum bedrooms', { exact: true }).fill('2');
      await page.getByLabel('Minimum bathrooms', { exact: true }).fill('1');
      await choose(page, 'Furnishing', 'Unfurnished');
      await page.getByLabel('Available from', { exact: true }).fill('2026-10-20');
      await page.getByRole('button', { name: 'Apply filters', exact: true }).click();
      await expect(cardLinks(page)).toHaveCount(1);
      await expect(cardLinks(page).first()).toHaveAccessibleName(/Calm apartment in Buea/);
      const current = new URL(page.url());
      for (const [key, value] of Object.entries({ city: 'Buea', neighborhood: 'Bokwango', purpose: 'RENT', region: 'Southwest', property_type: 'APARTMENT', min_price: '100000', max_price: '150000', min_bedrooms: '2', min_bathrooms: '1', furnishing: 'UNFURNISHED', available_from: '2026-10-20', sort: 'price_asc' })) assert.equal(current.searchParams.get(key), value, `Applied ${key} persists in navigation`);
      await cardLinks(page).first().click();
      await expect(page.getByRole('heading', { name: 'TEST · Calm apartment in Buea', exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Back', exact: true }).click();
      await expect(page).toHaveURL(current.toString());
      await expect(cardLinks(page)).toHaveCount(1);
      await capture(page, `results-filtered-${width}`);
    });
    await check('localized French navigation and controls', width, 'normal', async page => {
      await page.goto(base);
      await expect(findHome(page)).toBeVisible();
      await frenchToggle(page).click();
      await expect(page.getByRole('button', { name: 'Find a home', exact: true })).toHaveCount(0);
      await expect(englishToggle(page)).toBeVisible();
      await expect(cardLinks(page).first()).toBeVisible();
      if (width < 768) {
        await expect(byCard(page)).toHaveAccessibleName(/XAF par mois/);
        await expect(page.getByRole('link', { name: /Furnished short stay/ })).toHaveAccessibleName(/1 chambre, 1 salle de bain/);
      } else {
        await expect(page.getByTestId('featured-listing')).toHaveAccessibleName(/XAF par mois/);
        const molyko = page.getByRole('link', { name: /Furnished short stay/ });
        await expect(molyko.getByText('1 chambre', { exact: true })).toBeVisible();
        await expect(molyko.getByText('1 salle de bain', { exact: true })).toBeVisible();
      }
      await capture(page, `homepage-fr-${width}`);
      await byCard(page).click();
      await expect(page.getByRole('heading', { name: fixtureTitle, exact: true })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Caractéristiques du bien', exact: true })).toBeVisible();
      await expect(englishToggle(page)).toBeVisible();
      await capture(page, `detail-fr-${width}`);
      await page.getByRole('button', { name: 'Retour', exact: true }).click();
      await englishToggle(page).click();
      await expect(frenchToggle(page)).toBeVisible();
    });
  }
  for (const width of [320, 390, 768, 899, 900, 1440]) {
    for (const locale of ['en', 'fr']) {
      await check(`pricing card preserves localized rent sale and short-let terms (${locale})`, width, 'normal', async page => {
        const examples = [
          { id: firstListingId, purpose: 'rent', amount: 200000, period: ['per month', 'par mois'], negotiable: false },
          { id: '00000000-0000-4000-8000-000000000171', purpose: 'sale', amount: 65000000, period: ['total price', 'prix total'], negotiable: true },
          { id: '00000000-0000-4000-8000-000000000161', purpose: 'short-let', amount: 35000, period: ['per night', 'par nuit'], negotiable: false },
        ];
        for (const example of examples) {
          await page.goto(`${base}/listings/${example.id}`);
          if (locale === 'fr') await frenchToggle(page).click();
          const card = page.getByTestId('listing-price-card');
          await expect(card).toHaveCount(1);
          await expect(card.getByText(locale === 'fr' ? 'Prix demandé' : 'Asking price', { exact: true })).toBeVisible();
          const amount = card.getByTestId('listing-price-amount');
          const formatted = new Intl.NumberFormat(locale === 'fr' ? 'fr-CM' : 'en-CM', { maximumFractionDigits: 0 }).format(example.amount);
          await expect(amount).toHaveText(`${formatted} XAF`);
          const period = card.getByText(example.period[locale === 'fr' ? 1 : 0], { exact: true });
          await expect(period).toBeVisible();
          // On the reference phone the first photo, amount and billing term
          // should be visible together before any scrolling or focus movement.
          if (width === 390 && example.id === firstListingId) {
            await page.evaluate(() => document.fonts.ready);
            await expect(page.getByRole('button', { name: /Photo 1 (of|sur) 3/ })).toBeInViewport({ ratio: 1 });
            await expect(amount).toBeInViewport({ ratio: 1 });
            await expect(period).toBeInViewport({ ratio: 1 });
          }
          await expect(card.getByText(locale === 'fr' ? 'Prix négociable' : 'Price negotiable', { exact: true })).toHaveCount(example.negotiable ? 1 : 0);
          await expect(card.getByText(locale === 'fr' ? 'Disponible' : 'Available', { exact: true })).toBeVisible();
          const inquiry = inquiryCopy[locale];
          await expect(card.getByTestId('listing-provider-name')).toHaveText(inquiry.provider);
          await expect(card.getByText(inquiry.role, { exact: true })).toBeVisible();
          await expect(card.getByTestId('listing-provider-identity')).toHaveText(inquiry.identity);
          await expect(card.getByTestId('listing-provider-authority')).toHaveText(inquiry.authority);
          await expect(card.getByText(inquiry.disclaimer, { exact: true })).toBeVisible();
          const confirmedDate = new Intl.DateTimeFormat(locale === 'fr' ? 'fr-CM' : 'en-CM', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date('2026-10-25T12:00:00.000Z'));
          await expect(card.getByTestId('listing-card-availability')).toContainText(`${inquiry.confirmed} ${confirmedDate}`);
          await expect(card.getByRole('button', { name: inquiry.viewing, exact: true })).toBeEnabled();
          await expect(card.getByRole('button', { name: inquiry.message, exact: true })).toBeEnabled();
          await expect(card.getByText(inquiry.handoff, { exact: true })).toBeVisible();
          await expect(card.getByText(inquiry.safety, { exact: true })).toBeVisible();
          await expect(card.getByText(inquiry.sample, { exact: true })).toBeVisible();
          await inquiryPanelFits(card);
          await page.evaluate(() => document.fonts.ready);
          await card.scrollIntoViewIfNeeded();
          const presentation = await card.evaluate(element => {
            const amountElement = element.querySelector('[data-testid="listing-price-amount"]');
            const currency = element.querySelector('[data-testid="listing-price-currency"]');
            const cardBox = element.getBoundingClientRect();
            const amountStyle = getComputedStyle(amountElement), currencyStyle = getComputedStyle(currency);
            const range = document.createRange(); range.selectNodeContents(amountElement);
            return {
              background: getComputedStyle(element).backgroundColor,
              amountSize: parseFloat(amountStyle.fontSize), currencySize: parseFloat(currencyStyle.fontSize),
              currencyText: currency.textContent, currencyColor: currencyStyle.color,
              unclipped: amountElement.scrollWidth <= amountElement.clientWidth + 1 && [...range.getClientRects()].every(rect => rect.left >= cardBox.left && rect.right <= cardBox.right),
              withinViewport: cardBox.left >= 0 && cardBox.right <= innerWidth,
            };
          });
          assert.equal(presentation.background, 'rgb(255, 255, 255)', 'Reference pricing card has a light surface');
          assert.ok(presentation.currencySize < presentation.amountSize / 2, 'Currency is secondary to the amount');
          assert.equal(presentation.currencyText.trim(), 'XAF');
          assert.equal(presentation.currencyColor, 'rgb(14, 59, 46)', 'Currency remains readable on the light surface');
          assert.ok(presentation.unclipped && presentation.withinViewport, 'Complete localized amount fits without clipping or horizontal overflow');
          const periodSize = await period.evaluate(element => parseFloat(getComputedStyle(element).fontSize));
          assert.ok(periodSize < presentation.amountSize, 'Billing period is visually secondary');
          const cardBox = await card.boundingBox();
          const headingBox = await page.getByRole('heading', { name: locale === 'fr' ? 'Découvrez ce bien' : 'A closer look', exact: true }).boundingBox();
          assert.ok(cardBox && headingBox);
          assert.ok(width >= 900 ? cardBox.x > headingBox.x + 100 : Math.abs(cardBox.x - headingBox.x) < 2, 'Pricing retains the mobile column and wide sidebar placement');
          await card.screenshot({ path: resolve(evidenceDirectory, `pricing-${example.purpose}-${width}-${locale}.png`), animations: 'disabled' });
          await page.screenshot({ path: resolve(evidenceDirectory, `detail-pricing-${example.purpose}-${width}-${locale}.png`), animations: 'disabled' });
        }
      });
    }
  }
  for (const { width, locale } of [{ width: 390, locale: 'en' }, { width: 320, locale: 'fr' }]) {
    for (const scenario of ['no-provider', 'unverified-provider']) {
      await check(`provider panel keeps missing or unverified information honest (${locale}; ${scenario})`, width, scenario, async page => {
        await page.goto(`${base}/listings/${firstListingId}`);
        if (locale === 'fr') await frenchToggle(page).click();
        const card = page.getByTestId('listing-price-card');
        const inquiry = inquiryCopy[locale];
        await expect(card.getByTestId('listing-provider-name')).toHaveText(scenario === 'no-provider' ? inquiry.unavailable : inquiry.provider);
        await expect(card.getByTestId('listing-provider-identity')).toHaveCount(0);
        await expect(card.getByTestId('listing-provider-authority')).toHaveCount(0);
        await expect(card.getByText(inquiry.disclaimer, { exact: true })).toHaveCount(0);
        if (scenario === 'no-provider') await expect(card.getByTestId('listing-card-availability')).not.toContainText(inquiry.confirmed);
        await expect(card.getByText(locale === 'fr' ? 'Disponible' : 'Available', { exact: true })).toBeVisible();
        await expect(card.getByTestId('listing-price-amount')).toHaveText(`${new Intl.NumberFormat(locale === 'fr' ? 'fr-CM' : 'en-CM', { maximumFractionDigits: 0 }).format(200000)} XAF`);
        await expect(card.getByText(inquiry.safety, { exact: true })).toBeVisible();
        await expect(card.getByText(inquiry.handoff, { exact: true })).toBeVisible();
        await inquiryPanelFits(card);
        await card.screenshot({ path: resolve(evidenceDirectory, `inquiry-${scenario}-${width}-${locale}.png`), animations: 'disabled' });
      });
    }
  }
  for (const locale of ['en', 'fr']) {
    await check(`long public provider name wraps without losing contact controls (${locale})`, 320, 'long-provider', async page => {
      await page.goto(`${base}/listings/${firstListingId}`);
      if (locale === 'fr') await frenchToggle(page).click();
      const card = page.getByTestId('listing-price-card');
      const name = card.getByTestId('listing-provider-name');
      await expect(name).toContainText('TEST');
      const fullName = await name.textContent();
      assert.ok(fullName.length >= 100, 'The fixture exercises an expanded public provider name');
      const namePresentation = await name.evaluate(element => ({ height: element.getBoundingClientRect().height, lineHeight: parseFloat(getComputedStyle(element).lineHeight), clipped: element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1 }));
      assert.ok(namePresentation.height > namePresentation.lineHeight * 1.5, 'The long name wraps onto multiple lines');
      assert.equal(namePresentation.clipped, false, 'The complete name is readable without an ellipsis or clipping');
      const inquiry = inquiryCopy[locale];
      await expect(card.getByRole('button', { name: inquiry.viewing, exact: true })).toBeEnabled();
      await expect(card.getByRole('button', { name: inquiry.message, exact: true })).toBeEnabled();
      await expect(card.getByText(inquiry.safety, { exact: true })).toBeVisible();
      await inquiryPanelFits(card);
      await card.screenshot({ path: resolve(evidenceDirectory, `inquiry-long-provider-320-${locale}.png`), animations: 'disabled' });
    });
  }
  for (const { width, locale } of [{ width: 390, locale: 'en' }, { width: 320, locale: 'fr' }]) {
    await check(`viewing and message continue to the exact web listing without submitting (${locale})`, width, 'normal', async (page, context) => {
      const destination = `https://pachi-web.example.test/listings/${firstListingId}`;
      const webReads = [], forbidden = [];
      context.on('request', request => {
        const url = new URL(request.url());
        if (/\/(?:account|auth|session|inquir)/.test(url.pathname) || !['GET', 'HEAD'].includes(request.method())) forbidden.push({ origin: url.origin, path: url.pathname, method: request.method() });
      });
      // This reserved TEST origin stands in for the existing authenticated web
      // application. The native public API and every core journey remain live.
      await context.route('https://pachi-web.example.test/**', async route => {
        const request = route.request();
        webReads.push({ url: request.url(), method: request.method() });
        await route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><html lang="en"><meta charset="utf-8"><title>TEST handoff</title><h1>TEST · Pachi web handoff</h1><p>Synthetic destination only. No account or inquiry action.</p></html>' });
      });
      await page.goto(`${base}/listings/${firstListingId}`);
      if (locale === 'fr') await frenchToggle(page).click();
      const original = page.url();
      const card = page.getByTestId('listing-price-card');
      const inquiry = inquiryCopy[locale];
      await expect(card.getByText(inquiry.handoff, { exact: true })).toBeVisible();
      for (const [index, label] of [inquiry.viewing, inquiry.message].entries()) {
        const button = card.getByRole('button', { name: label, exact: true });
        await expect(button).toBeEnabled();
        await button.focus();
        await expect(button).toBeFocused();
        await expect.poll(() => button.evaluate(element => ({ width: parseFloat(getComputedStyle(element).outlineWidth), color: getComputedStyle(element).outlineColor }))).toEqual({ width: 2, color: 'rgb(14, 59, 46)' });
        const newPage = context.waitForEvent('page');
        if (index === 0) await page.keyboard.press('Enter');
        else await button.click();
        const popup = await newPage;
        await expect(popup).toHaveURL(destination);
        await expect(popup.getByRole('heading', { name: 'TEST · Pachi web handoff', exact: true })).toBeVisible();
        await expect(page).toHaveURL(original);
        await expect(card.getByTestId('listing-provider-name')).toHaveText(inquiry.provider);
        await popup.close();
      }
      assert.deepEqual(webReads, [{ url: destination, method: 'GET' }, { url: destination, method: 'GET' }], 'Both contact choices open only the configured safe web listing');
      assert.deepEqual(forbidden, [], 'A handoff never submits a contact/viewing request or calls account/session endpoints');
      await inquiryPanelFits(card);
      await card.screenshot({ path: resolve(evidenceDirectory, `inquiry-web-handoff-${width}-${locale}.png`), animations: 'disabled' });
    }, { requestInterception: true });
  }
  await check('search network failure recovers without leaking server error', 390, 'fail-once', async page => {
    await page.goto(`${base}/listings`);
    await expect(page.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
    await expect(cardLinks(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'Try again', exact: true }).click();
    await expect(cardLinks(page)).toHaveCount(2);
  });
  for (const width of [320, 390, 768, 1440]) for (const locale of ['en', 'fr']) {
    const fr = locale === 'fr';
    await check(`pagination restart with applied plot filters (${locale})`, width, 'expired-page', async page => {
      const start = preview.requests.length;
      const filters = { property_type: 'LAND', min_size_sqm: '725.5', available_from: '2026-10-01', sort: 'price_desc' };
      await page.goto(`${base}/listings?${new URLSearchParams(filters)}`);
      await expect(cardLinks(page)).toHaveCount(1);
      const more = page.getByRole('button', { name: fr ? 'Voir plus d’annonces' : 'Load more listings', exact: true });
      await more.click();
      const restart = page.getByRole('button', { name: fr ? 'Recharger les résultats' : 'Restart results', exact: true });
      await expect(page.getByRole('alert')).toContainText(fr ? 'les filtres appliqués' : 'applied filters');
      await expect(cardLinks(page)).toHaveCount(1);
      await restart.scrollIntoViewIfNeeded();
      await page.screenshot({ path: resolve(evidenceDirectory, `restart-${locale}-${width}.png`) });
      await restart.press('Enter');
      await expect(restart).toBeVisible();
      await expect(cardLinks(page)).toHaveCount(1);
      await restart.evaluate(button => { button.click(); button.click(); });
      await expect(cardLinks(page)).toHaveAccessibleName(/Updated plot/);
      await expect(restart).toHaveCount(0);
      await expect(more).toHaveCount(0);
      const reads = preview.requests.slice(start).filter(request => request.path === '/v1/public/listings');
      assert.deepEqual(reads.map(request => Object.fromEntries(new URLSearchParams(request.query))),
        [filters, { ...filters, cursor: 'expired' }, filters, filters]);
    }, { locale: fr ? 'fr-CM' : 'en-GB' });
  }
  for (const locale of ['en', 'fr']) for (const scenario of ['restart-same', 'restart-changed', 'repeat-page']) {
    await check(`pagination anchor ${scenario} (${locale})`, 390, scenario, async page => {
      const fr = locale === 'fr';
      const start = preview.requests.length;
      const filters = { purpose: 'RENT', available_from: '2026-10-01', sort: 'price_asc' };
      const more = page.getByRole('button', { name: fr ? 'Voir plus d’annonces' : 'Load more listings', exact: true });
      const restart = page.getByRole('button', { name: fr ? 'Recharger les résultats' : 'Restart results', exact: true });
      const retry = page.getByRole('button', { name: fr ? 'Réessayer' : 'Try again', exact: true });
      await page.goto(`${base}/listings?${new URLSearchParams(filters)}`);
      const ids = () => cardLinks(page).evaluateAll(cards => cards.map(card => card.getAttribute('data-testid')));
      await expect(cardLinks(page)).toHaveCount(2);
      const first = await ids();
      await more.click();
      await expect(page.getByRole('alert')).toBeVisible();
      assert.deepEqual(await ids(), first);
      const expected = [filters, { ...filters, cursor: scenario === 'restart-changed' ? 'old' : 'test-offset-2' }];
      if (scenario === 'repeat-page') {
        await expect(restart).toHaveCount(0);
        await retry.click();
      } else {
        await expect(retry).toHaveCount(0);
        await restart.click();
        await expect(more).toBeEnabled();
        assert.deepEqual(await ids(), first);
        expected.push(filters);
        await more.click();
      }
      await expect(cardLinks(page)).toHaveCount(3);
      const final = await ids();
      assert.deepEqual(final.slice(0, 2), first);
      assert.equal(new Set(final).size, 3);
      await expect(cardLinks(page).last()).toHaveAccessibleName(/Spacious home/);
      await expect(more).toHaveCount(0);
      expected.push({ ...filters, cursor: 'test-offset-2' });
      const reads = preview.requests.slice(start).filter(request => request.path === '/v1/public/listings');
      assert.deepEqual(reads.map(request => Object.fromEntries(new URLSearchParams(request.query))), expected);
    }, { locale: locale === 'fr' ? 'fr-CM' : 'en-GB' });
  }
  await check('pagination failure preserves cards and retries the same cursor once', 390, 'page-fail-once', async page => {
    await page.goto(`${base}/listings?purpose=RENT`);
    await expect(cardLinks(page)).toHaveCount(2);
    const before = preview.requests.length;
    await page.getByRole('button', { name: 'Load more listings', exact: true }).evaluate(button => { button.click(); button.click(); });
    await expect(page.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
    await expect(cardLinks(page)).toHaveCount(2);
    assert.equal(preview.requests.slice(before).filter(request => new URLSearchParams(request.query).has('cursor')).length, 1, 'Duplicate taps send one page request');
    await page.getByRole('button', { name: 'Try again', exact: true }).click();
    await expect(cardLinks(page)).toHaveCount(3);
    const pageReads = preview.requests.slice(before).filter(request => new URLSearchParams(request.query).has('cursor'));
    assert.equal(pageReads.length, 2);
    assert.ok(pageReads.every(request => new URLSearchParams(request.query).get('cursor') === 'test-offset-2' && new URLSearchParams(request.query).get('purpose') === 'RENT'));
  });
  await check('invalid direct query renders correction without a failing request', 390, 'normal', async page => {
    const before = preview.requests.length;
    await page.goto(`${base}/listings?max_price=1.5`);
    await expect(page.getByRole('heading', { name: 'Check your filters', exact: true })).toBeVisible();
    await expect(cardLinks(page)).toHaveCount(0);
    assert.equal(preview.requests.slice(before).filter(request => request.path === '/v1/public/listings').length, 0, 'Invalid query is rejected before sending public discovery');
    await capture(page, 'results-invalid-query-390');
    await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
    await expect(page).not.toHaveURL(/max_price=/);
    await expect(cardLinks(page)).toHaveCount(2);
  });
  await check('sort and chip actions safely retain invalid filter correction', 390, 'normal', async page => {
    const before = preview.requests.length;
    await page.goto(`${base}/listings?city=Douala&max_price=1.5`);
    await expect(page.getByRole('heading', { name: 'Check your filters', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Remove filter:/ })).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Remove filter: Douala', exact: true })).toBeVisible();
    await choose(page, 'Sort by', 'Price: high to low');
    await expect(page.getByRole('heading', { name: 'Make room for your needs.', exact: true })).toBeVisible();
    await expect(page.getByLabel('Maximum price (XAF)', { exact: true })).toHaveValue('1.5');
    await page.getByRole('button', { name: 'Apply filters', exact: true }).click();
    await expect(page.getByText('Enter a whole, non-negative number.', { exact: true }).last()).toBeVisible();
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    // Modal dismissal commits asynchronously; await removal before using page controls.
    await expect(page.getByRole('dialog', { includeHidden: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Remove filter: Douala', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Make room for your needs.', exact: true })).toBeVisible();
    await expect(page.getByLabel('Maximum price (XAF)', { exact: true })).toHaveValue('1.5');
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(page.getByRole('dialog', { includeHidden: true })).toHaveCount(0);
    assert.equal(preview.requests.slice(before).filter(request => request.path === '/v1/public/listings').length, 0, 'Invalid sort/chip actions do not issue discovery');
    await expect(page.getByRole('heading', { name: 'Check your filters', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
    await expect(page).toHaveURL(`${base}/listings`);
    await expect(cardLinks(page)).toHaveCount(2);
  });
  await check('narrow 320px screens retain connected touch navigation', 320, 'normal', async page => {
    await page.goto(base);
    await expect(findHome(page)).toBeVisible();
    // Keep the lower Home frame at a phone height even with the compact feed.
    await page.setViewportSize({ width: 320, height: 760 });
    await expect(cardLinks(page)).toHaveCount(6);
    await capture(page, 'homepage-320');
    await page.setViewportSize({ width: 320, height: 1000 });
    await findHome(page).click();
    await page.getByRole('radio', { name: 'Rent', exact: true }).click();
    await city(page).fill('Douala');
    await findHome(page).click();
    await expect(byCard(page)).toBeVisible();
    await capture(page, 'results-320');
    await byCard(page).click();
    await expect(page.getByRole('heading', { name: fixtureTitle, exact: true })).toBeVisible();
    await capture(page, 'detail-320');
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page).toHaveURL(/city=Douala/);
  });
  await check('a superseded slow search cannot overwrite a newer search', 390, 'slow-douala', async page => {
    await page.goto(`${base}/listings`);
    await expect(cardLinks(page)).toHaveCount(2);
    await filters(page);
    await city(page).fill('Douala');
    const oldRequest = page.waitForRequest(request => request.url().includes('/public/listings?') && new URL(request.url()).searchParams.get('city') === 'Douala');
    await page.getByRole('button', { name: 'Apply filters', exact: true }).click();
    await oldRequest;
    await filters(page);
    await city(page).fill('Buea');
    await page.getByRole('button', { name: 'Apply filters', exact: true }).click();
    await expect(cardLinks(page)).toHaveCount(2);
    await expect(cardLinks(page).first()).toHaveAccessibleName(/Furnished short stay/);
    // Wait for the fixture's controlled older response, then assert final state.
    await page.waitForTimeout(2000);
    await expect(page).toHaveURL(/city=Buea/);
    await expect(byCard(page)).toHaveCount(0);
    await expect(cardLinks(page).last()).toHaveAccessibleName(/Calm apartment in Buea/);
  });
  await check('detail network failure can be retried', 390, 'detail-fail-once', async page => {
    await page.goto(`${base}/listings/${firstListingId}`);
    await expect(page.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Try again', exact: true }).click();
    await expect(page.getByRole('heading', { name: fixtureTitle, exact: true })).toBeVisible();
  });
  await check('sale detail renders total XAF terms without rental or booking fields', 390, 'normal', async page => {
    await page.goto(`${base}/listings/00000000-0000-4000-8000-000000000171`);
    await expect(page.getByRole('heading', { name: 'TEST · Family home for sale', exact: true })).toBeVisible();
    await expect(page.getByText('65,000,000 XAF', { exact: true })).toBeVisible();
    await expect(page.getByText('total price', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Offering details', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Rental terms', exact: true })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Stay details', exact: true })).toHaveCount(0);
  });
  await check('short let detail renders nightly price and commercial terms', 390, 'normal', async page => {
    await page.goto(`${base}/listings/00000000-0000-4000-8000-000000000161`);
    await expect(page.getByRole('heading', { name: 'TEST · Furnished short stay in Molyko', exact: true })).toBeVisible();
    await expect(page.getByText('35,000 XAF', { exact: true })).toBeVisible();
    await expect(page.getByText('per night', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Stay details', exact: true })).toBeVisible();
    await expect(page.getByText('2 nights', { exact: true })).toBeVisible();
    await expect(page.getByText('14:00', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Rental terms', exact: true })).toHaveCount(0);
  });
  await check('reputation failure leaves detail available and never fabricates an aggregate', 390, 'reviews-unavailable', async page => {
    await page.goto(`${base}/listings/${firstListingId}`);
    await expect(page.getByRole('heading', { name: fixtureTitle, exact: true })).toBeVisible();
    await expect(page.getByText('Published reputation is temporarily unavailable.', { exact: true })).toBeVisible();
    await expect(page.getByText('0 eligible published reviews', { exact: true })).toHaveCount(0);
    preview.setScenario('normal');
    await page.getByRole('button', { name: 'Try again', exact: true }).click();
    await expect(page.getByText('0 eligible published reviews', { exact: true })).toBeVisible();
    await expect(page.getByText('An average appears after 3 eligible published reviews.', { exact: true })).toBeVisible();
  });
  await check('gallery supports distinct photographs and full-screen navigation', 390, 'normal', async page => {
    await page.goto(`${base}/listings/${firstListingId}`);
    await expect(page.getByText('Photo 1 of 3', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Next photo', exact: true }).click();
    await expect(page.getByText('Photo 2 of 3', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Select photo 3', exact: true }).click();
    await expect(page.getByText('Photo 3 of 3', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Open full-screen photo gallery', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Close photo gallery', exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Previous photo', exact: true }).click();
    await expect(dialog.getByText('Photo 2 of 3', { exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Close photo gallery', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Close photo gallery', exact: true })).toHaveCount(0);
    await expect(page.getByText('Photo 2 of 3', { exact: true })).toBeVisible();
  });
  await check('empty inventory remains distinct from network failure', 390, 'empty', async page => {
    await page.goto(`${base}/listings`);
    await expect(page.getByText(/No (?:listings|places|homes)|no (?:listings|places|homes)/).first()).toBeVisible();
    await expect(cardLinks(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Try again', exact: true })).toHaveCount(0);
    await page.screenshot({ path: resolve(evidenceDirectory, 'results-empty-390.png'), fullPage: true });
  });
  await check('unavailable detail is not presented as a connection failure', 390, 'normal', async page => {
    await page.goto(`${base}/listings/00000000-0000-4000-8000-000000000999`);
    await expect(page.getByText(/no longer available|not available|unavailable/i).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try again', exact: true })).toHaveCount(0);
  });
  await check('failed derivative retains useful gallery feedback', 390, 'broken-images', async page => {
    await page.goto(`${base}/listings/${firstListingId}`);
    await expect(page.getByRole('heading', { name: fixtureTitle, exact: true })).toBeVisible();
    await expect(page.getByText(/photo.*(?:load|unavailable)|(?:load|unavailable).*photo/i).first()).toBeVisible();
    await page.screenshot({ path: resolve(evidenceDirectory, 'detail-image-failure-390.png'), fullPage: true });
  });
  await check('no photo listing has a deliberate empty gallery', 390, 'missing-photos', async page => {
    await page.goto(base);
    await expect(byCard(page).getByText('No photo available', { exact: true })).toBeVisible();
    await expect(page.getByTestId('featured-listing')).toHaveCount(0);
    await page.getByRole('button', { name: 'All listings', exact: true }).click();
    await expect(resultsHeading(page)).toBeVisible();
    await page.goto(`${base}/listings/${firstListingId}`);
    await expect(page.getByRole('heading', { name: fixtureTitle, exact: true })).toBeVisible();
    await expect(page.getByText(/No photo|Photos.*not available/i).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Next photo/i })).toHaveCount(0);
  });
  await check('keyboard controls are labelled and touch targets meet 44px', 390, 'normal', async page => {
    await page.goto(base);
    await expect(findHome(page)).toBeVisible();
    await findHome(page).click();
    await city(page).focus();
    await expect(city(page)).toBeFocused();
    const box = await findHome(page).boundingBox();
    assert.ok(box && box.width >= 44 && box.height >= 44, 'Primary action meets 44px touch target');
    const unlabeled = await page.getByRole('button').evaluateAll(elements => elements.filter(element => !element.getAttribute('aria-label') && !element.textContent?.trim()).length);
    assert.equal(unlabeled, 0, 'No unlabeled buttons');
    await page.keyboard.press('Tab');
    const focusVisible = await page.evaluate(() => document.activeElement && document.activeElement !== document.body);
    assert.ok(focusVisible, 'Keyboard focus remains in labelled controls');
    await page.keyboard.press('Escape');
    await expect(findHome(page)).toBeFocused();
    await byCard(page).focus();
    await expect(byCard(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/listings/${firstListingId}`));
    await expect(page.getByRole('heading', { name: fixtureTitle, exact: true })).toBeVisible();
  });
} finally {
  await browser.close();
  await preview.close();
  const receipt = { provenance: 'isolated synthetic TEST inventory; Expo web exported React Native screens', native_device_acceptance: 'NOT RUN', database: 'not connected', browser_request_interception: receipts.some(item => item.request_interception), request_interception_scope: 'Only the reserved pachi-web.example.test handoff destination; public discovery and the other checks are not intercepted.', checks: receipts, passed: receipts.filter(item => item.status === 'PASS').length, failed: receipts.filter(item => item.status === 'FAIL').length };
  await writeFile(resolve(evidenceDirectory, 'browser-receipt.json'), `${JSON.stringify(receipt, null, 2)}\n`);
}
if (receipts.some(item => item.status === 'FAIL')) process.exitCode = 1;
