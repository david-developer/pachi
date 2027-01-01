import { createServer } from 'node:http';
import { readFile, realpath, stat } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// Explicitly invoked local review tooling. This module is never imported by
// Expo app code and never reads credentials, cookies, accounts or a database.
const mobileDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sharedPhotos = resolve(mobileDirectory, '../web/tests/fixtures');
const mobilePhotos = resolve(mobileDirectory, 'tests/fixtures');
export const privateAddressCanary = 'TEST_ONLY_PRIVATE_EXACT_ADDRESS';
export const firstListingId = '00000000-0000-4000-8000-000000000151';
const emptyTerms = { deposit_amount_minor: null, advance_months: null, minimum_lease_months: null, utilities_included: null, service_charge_amount_minor: null, weekly_amount_minor: null, minimum_nights: null, guest_limit: null, check_in_time: null, check_out_time: null, cleaning_fee_minor: null };
const snapshot = [
  { id: firstListingId, purpose: 'RENT', title: 'TEST · Bright apartment in Akwa', amount: 200000, city: 'Douala', neighborhood: 'Akwa', region: 'Littoral', bedrooms: 2, bathrooms: 2, size: '95', type: 'APARTMENT', furnishing: 'PARTLY_FURNISHED', photos: ['synthetic-apartment.jpg', 'synthetic-bedroom.jpg', 'synthetic-kitchen.jpg'].map(name => resolve(sharedPhotos, name)), terms: { deposit_amount_minor: 200000, advance_months: 3, minimum_lease_months: 12, utilities_included: false, service_charge_amount_minor: 10000 } },
  { id: '00000000-0000-4000-8000-000000000161', purpose: 'SHORT_LET', title: 'TEST · Furnished short stay in Molyko', amount: 35000, city: 'Buea', neighborhood: 'Molyko', region: 'Southwest', bedrooms: 1, bathrooms: 1, size: '60', type: 'APARTMENT', furnishing: 'FURNISHED', photos: [resolve(mobilePhotos, 'molyko-bedroom.jpg')], terms: { weekly_amount_minor: 210000, minimum_nights: 2, guest_limit: 2, check_in_time: '14:00', check_out_time: '11:00', cleaning_fee_minor: 5000 } },
  { id: '00000000-0000-4000-8000-000000000181', purpose: 'RENT', title: 'TEST · Calm apartment in Buea', amount: 125000, city: 'Buea', neighborhood: 'Bokwango', region: 'Southwest', bedrooms: 2, bathrooms: 1, size: '80', type: 'APARTMENT', furnishing: 'UNFURNISHED', photos: [resolve(mobilePhotos, 'bokwango-apartment.jpg')], terms: { deposit_amount_minor: 125000, advance_months: 6, minimum_lease_months: 12, utilities_included: false } },
  { id: '00000000-0000-4000-8000-000000000191', purpose: 'RENT', title: 'TEST · Spacious home in Douala', amount: 350000, city: 'Douala', neighborhood: 'Bonamoussadi', region: 'Littoral', bedrooms: 3, bathrooms: 2, size: '150', type: 'HOUSE', furnishing: 'PARTLY_FURNISHED', photos: [resolve(mobilePhotos, 'bonamoussadi-house.jpg')], terms: { deposit_amount_minor: 350000, advance_months: 3, minimum_lease_months: 12, utilities_included: true } },
  { id: '00000000-0000-4000-8000-000000000171', purpose: 'SALE', title: 'TEST · Family home for sale', amount: 65000000, city: 'Douala', neighborhood: 'Bonapriso', region: 'Littoral', bedrooms: 4, bathrooms: 3, size: '210', type: 'HOUSE', furnishing: 'UNFURNISHED', photos: [] },
  { id: '00000000-0000-4000-8000-000000000201', purpose: 'SHORT_LET', title: 'TEST · Quiet guest apartment', amount: 45000, city: 'Limbe', neighborhood: 'Mile 2', region: 'Southwest', bedrooms: 2, bathrooms: 2, size: '90', type: 'APARTMENT', furnishing: 'FURNISHED', photos: [resolve(mobilePhotos, 'limbe-balcony.jpg')], terms: { minimum_nights: 1, guest_limit: 4, check_in_time: '15:00', check_out_time: '10:00', cleaning_fee_minor: 8000 } },
];
export const testListings = snapshot.map((item) => ({
  id: item.id, purpose: item.purpose, title: item.title,
  description: 'Synthetic TEST inventory for isolated native browser review. This is not a real property or published marketplace inventory.\nA light-filled living area, comfortable bedrooms and a separate kitchen.',
  price: { amount_minor: item.amount, currency: 'XAF', pricing_period: item.purpose === 'RENT' ? 'MONTHLY' : item.purpose === 'SALE' ? 'TOTAL' : 'NIGHTLY', negotiable: item.purpose === 'SALE' },
  terms: { ...emptyTerms, ...item.terms },
  property: { property_type: item.type, bedrooms: item.bedrooms, bathrooms: item.bathrooms, size_sqm: item.size, furnishing: item.furnishing },
  location: { region: item.region, city: item.city, neighborhood: item.neighborhood },
  market_status: 'AVAILABLE', available_from: '2026-10-20', expires_at: '2026-11-20T00:00:00Z',
  media: item.photos.map((_, offset) => ({ id: `00000000-0000-4000-8000-${String(Number(item.id.slice(-3)) + 1 + offset).padStart(12, '0')}`, is_cover: offset === 0, widths: item.id === firstListingId ? [320, 640, 1280] : [320, 640] })),
}));
// Each media ID belongs to one listing and one photograph, including non-cover views.
const mediaFiles = new Map(testListings.flatMap((listing, index) =>
  listing.media.map((media, offset) => [media.id, snapshot[index].photos[offset]])));
const saleHouse = testListings.find(item => item.property.property_type === 'HOUSE' && item.purpose === 'SALE');
const landInventory = [{
  ...saleHouse, id: '00000000-0000-4000-8000-000000000211', title: 'TEST · Akwa plot', description: 'Synthetic sale plot',
  price: { ...saleHouse.price, amount_minor: 12500000 },
  property: { property_type: 'LAND', bedrooms: null, bathrooms: null, size_sqm: '725.5', furnishing: null },
  location: { ...saleHouse.location, neighborhood: 'Akwa' },
}, saleHouse];
const legacyPlot = { ...landInventory[0].property, bedrooms: 3, bathrooms: 2, furnishing: 'FURNISHED' };
const legacyLandInventory = [
  { ...landInventory[0], property: legacyPlot },
  { ...landInventory[0], id: '00000000-0000-4000-8000-000000000212', title: 'TEST · Unknown plot', property: { ...legacyPlot, size_sqm: null } },
  { ...saleHouse, title: 'TEST · Zero home', property: { ...saleHouse.property, bedrooms: 0, bathrooms: 0, furnishing: 'FURNISHED' } },
];
const factInventory = [
  { bedrooms: null, bathrooms: null, size_sqm: null },
  { bedrooms: 0, bathrooms: 1, size_sqm: null },
  { bedrooms: 1, bathrooms: null, size_sqm: '84.5' },
  { bedrooms: 12, bathrooms: 10, size_sqm: '12345.5' },
].map((facts, index) => ({
  ...testListings[index],
  property: { ...testListings[index].property, ...facts },
}));
const scenarios = new Set(['amenities','plot-amenities','published-reviews','limited-reviews','normal', 'land', 'legacy-land', 'expired-page', 'restart-same', 'restart-changed', 'repeat-page', 'card-facts', 'empty', 'slow-rent', 'long-area', 'fail-once', 'page-fail-once', 'unavailable', 'slow-douala', 'broken-images', 'missing-photos', 'detail-fail-once', 'reviews-unavailable', 'no-provider', 'unverified-provider', 'long-provider']);

export function searchFixture(parameters, items = testListings) {
  let matches = items.filter(item => ['purpose', 'property_type', 'furnishing', 'region'].every(key => {
    const value = parameters.get(key);
    return !value || (key === 'region' ? item.location.region : key === 'purpose' ? item.purpose : item.property[key]) === value;
  }));
  for (const key of ['city', 'neighborhood']) {
    const value = parameters.get(key)?.trim().toLocaleLowerCase();
    if (value) matches = matches.filter(item => item.location[key]?.toLocaleLowerCase() === value);
  }
  for (const [key, compare] of [['min_price', (item, value) => item.price.amount_minor >= value], ['max_price', (item, value) => item.price.amount_minor <= value], ['min_size_sqm', (item, value) => item.property.property_type === 'LAND' && item.property.size_sqm != null && item.property.size_sqm >= value], ['min_bedrooms', (item, value) => (item.property.bedrooms ?? -1) >= value], ['min_bathrooms', (item, value) => (item.property.bathrooms ?? -1) >= value]]) {
    if (parameters.has(key)) matches = matches.filter(item => compare(item, Number(parameters.get(key))));
  }
  if (parameters.has('available_from')) matches = matches.filter(item => item.available_from && item.available_from >= parameters.get('available_from'));
  const sort = parameters.get('sort');
  if (sort === 'price_asc') matches = [...matches].sort((a, b) => a.price.amount_minor - b.price.amount_minor);
  if (sort === 'price_desc') matches = [...matches].sort((a, b) => b.price.amount_minor - a.price.amount_minor);
  // Home explicitly requests six. Keep the two-item default for results pagination.
  const offset = Number(parameters.get('cursor')?.replace(/^test-offset-/, '') ?? 0);
  if (!Number.isSafeInteger(offset) || offset < 0) return null;
  const limit = Math.min(Math.max(Number(parameters.get('limit') ?? 2) || 2, 1), 20);
  const page = matches.slice(offset, offset + limit);
  const more = offset + page.length < matches.length;
  return { items: page, filters: Object.fromEntries(parameters), next_cursor: more ? `test-offset-${offset + page.length}` : null, has_more: more };
}

const contentTypes = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
export async function startPreview({ port = 8085, fixturePort = 8086, directory = resolve(mobileDirectory, 'dist-test'), scenario = 'normal' } = {}) {
  const root = await realpath(directory);
  await stat(resolve(root, 'index.html'));
  let currentScenario;
  let failures = 0;
  const requests = [];
  const setScenario = value => {
    if (!scenarios.has(value)) throw new Error(`Unknown synthetic fixture scenario: ${value}`);
    currentScenario = value;
    failures = 0;
  };
  setScenario(scenario);
  const reply = (request, response, status, body = '', type = 'application/json') => {
    response.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Pachi-Inventory': 'synthetic-test-only', 'X-Content-Type-Options': 'nosniff', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS' });
    response.end(request.method === 'HEAD' ? undefined : typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
  };
  const handler = apiOnly => async (request, response) => {
    try {
      const url = new URL(request.url ?? '/', 'http://localhost');
      if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method ?? '')) return reply(request, response, 405, { code: 'SYNTHETIC_READ_ONLY' });
      if (request.method === 'OPTIONS') return reply(request, response, 204);
      requests.push({ path: url.pathname, query: url.search, method: request.method });
      if (url.pathname === '/__test/status') return reply(request, response, 200, { inventory: 'SYNTHETIC TEST ONLY', read_only: true, scenario: currentScenario });
      const publicPath = url.pathname.replace(/^\/v1/, '');
      const inventory = currentScenario === 'land' ? landInventory
        : ['legacy-land','plot-amenities'].includes(currentScenario) ? legacyLandInventory
        : currentScenario === 'card-facts' ? factInventory : testListings;
      if (publicPath === '/public/listings') {
        if (['restart-same', 'restart-changed', 'repeat-page'].includes(currentScenario)) {
          const attempt = failures++;
          if (attempt === 1 && currentScenario !== 'repeat-page')
            return reply(request, response, 400, { code: 'PUBLIC_CURSOR_INVALID' });
          const result = searchFixture(url.searchParams);
          if (!result) return reply(request, response, 400, { code: 'INVALID_TEST_CURSOR' });
          if (attempt === 0 && currentScenario === 'restart-changed') result.next_cursor = 'old';
          if (attempt === 1 && currentScenario === 'repeat-page') {
            result.has_more = true;
            result.next_cursor = url.searchParams.get('cursor');
          }
          return reply(request, response, 200, result);
        }
        if (currentScenario === 'expired-page') {
          if (url.searchParams.has('cursor')) return reply(request, response, 400, { code: 'PUBLIC_CURSOR_INVALID' });
          const attempt = failures++;
          if (attempt === 1) return reply(request, response, 503);
          const result = searchFixture(url.searchParams, landInventory);
          if (attempt === 0) return reply(request, response, 200, { ...result, has_more: true, next_cursor: 'expired' });
          return reply(request, response, 200, { ...result, items: result.items.map(item => ({ ...item, title: 'TEST · Updated plot' })) });
        }
        if (currentScenario === 'unavailable' || currentScenario === 'fail-once' && failures++ === 0 || currentScenario === 'page-fail-once' && url.searchParams.has('cursor') && failures++ === 0) return reply(request, response, 503, { code: 'SYNTHETIC_INTERNAL_ERROR_DO_NOT_RENDER' });
        if (currentScenario === 'slow-douala' && url.searchParams.get('city') === 'Douala') await new Promise(resolveDelay => setTimeout(resolveDelay, 1800));
        if (currentScenario === 'slow-rent' && url.searchParams.get('purpose') === 'RENT') await new Promise(resolveDelay => setTimeout(resolveDelay, 1200));
        const items = currentScenario === 'long-area'
          ? testListings.map(item => ({ ...item, location: { ...item.location, neighborhood: 'Quartier du marché et de la nouvelle bibliothèque municipale' } }))
          : currentScenario === 'empty' ? [] : currentScenario === 'missing-photos' ? testListings.map(item => ({ ...item, media: [] })) : inventory;
        const result = searchFixture(url.searchParams, items);
        return reply(request, response, result ? 200 : 400, result ?? { code: 'INVALID_TEST_CURSOR' });
      }
      const match = publicPath.match(/^\/public\/listings\/([^/]+)(.*)$/);
      if (match) {
        const listing = inventory.find(item => item.id === match[1]);
        if (!listing || currentScenario === 'empty') return reply(request, response, 404, { code: 'LISTING_UNAVAILABLE' });
        if (match[2] === '/reviews' && ['published-reviews','limited-reviews'].includes(currentScenario)) {
          const limited=currentScenario==='limited-reviews';
          const review=n=>({id:'00000000-0000-4000-8000-00000000000'+n,direction:'SEEKER_TO_PROVIDER',rating:n===2?3:5,text:null,criteria:{},date:'2026-10-0'+n,author_display_name:n===2?'TEST · Visiteur du quartier de la nouvelle bibliothèque municipale':'TEST · Seeker '+n,author_role:'SEEKER',event_label:'VALIDATED_COMPLETED_VIEWING',provider_identity_verified:true});
          const cursor=url.searchParams.get('cursor');
          if(cursor && cursor!==review(2).id)return reply(request,response,400,{});
          return reply(request,response,200,{items:(limited?[2,1]:cursor?[1]:[3,2]).map(review),next_cursor:limited||cursor?null:review(2).id,reputation:limited?{count:2,average:null}:{count:3,average:13/3}});
        }
        if (match[2] === '/reviews') return reply(request, response, currentScenario === 'reviews-unavailable' ? 503 : 200, currentScenario === 'reviews-unavailable' ? { code: 'SYNTHETIC_INTERNAL_ERROR_DO_NOT_RENDER' } : { items: [], next_cursor: null, reputation: { count: 0, average: null } });
        if (match[2] === '') {
          if (currentScenario === 'detail-fail-once' && failures++ === 0) return reply(request, response, 503, { code: 'SYNTHETIC_INTERNAL_ERROR_DO_NOT_RENDER' });
          const provider = currentScenario === 'no-provider' ? {} : {
            provider: { display_name: currentScenario === 'long-provider' ? 'TEST · Prestataire immobilier du Littoral et du Sud-Ouest avec un nom public particulièrement long à Buea' : 'Fako Living', identity_verified: currentScenario !== 'unverified-provider', authority_declared: currentScenario !== 'unverified-provider', phone_number: privateAddressCanary, verification_case_id: privateAddressCanary },
            last_confirmed_at: '2026-10-25T12:00:00Z',
          };
          const declared = [
            { id: 'WATER_CONNECTION', state: 'PRESENT' }, { id: 'ELECTRICITY_CONNECTION', state: 'PRESENT' },
            { id: 'FENCED', state: 'ABSENT' }, { id: 'PARKING', state: 'ABSENT' },
            { id: 'BACKUP_POWER', state: 'PRESENT' }, { id: 'AIR_CONDITIONING', state: 'PRESENT' },
          ];
          const property = ['amenities','plot-amenities'].includes(currentScenario)
            ? { ...listing.property, amenities: listing.property.property_type === 'LAND' ? declared.slice(0,3) : declared }
            : listing.property;
          return reply(request, response, 200, { ...listing, ...provider, property, ...(currentScenario==="limited-reviews"?{available_from:null,property:{...listing.property,furnishing:null}}:{}), ...(currentScenario === 'missing-photos' ? { media: [] } : {}), location: { ...listing.location, private_address: privateAddressCanary } });
        }
        const media = match[2].match(/^\/media\/([^/]+)\/variants\/(320|640|1280|1920)$/);
        const variant = media && listing.media.find(item => item.id === media[1] && item.widths.includes(Number(media[2])));
        const photograph = variant && mediaFiles.get(variant.id);
        if (photograph && currentScenario !== 'broken-images') return reply(request, response, 200, await readFile(photograph), 'image/jpeg');
        return reply(request, response, 404, { code: 'MEDIA_UNAVAILABLE' });
      }
      // There is no session, account, contact or mutation adapter in this server.
      if (url.pathname.startsWith('/v1/') || url.pathname.startsWith('/api/') || apiOnly) return reply(request, response, 404, { code: 'SYNTHETIC_PUBLIC_ROUTES_ONLY' });
      let requested;
      try { requested = resolve(root, `.${decodeURIComponent(url.pathname)}`); } catch { return reply(request, response, 400); }
      if (requested !== root && !requested.startsWith(`${root}${sep}`)) return reply(request, response, 403);
      let selected;
      for (const candidate of [requested, `${requested}.html`, resolve(requested, 'index.html')]) {
        try {
          const actual = await realpath(candidate);
          if (!actual.startsWith(`${root}${sep}`)) continue;
          if ((await stat(actual)).isFile()) { selected = actual; break; }
        } catch { /* Expo single-page export routes use the index fallback. */ }
      }
      selected ??= resolve(root, 'index.html');
      return reply(request, response, 200, await readFile(selected), contentTypes[extname(selected)] ?? 'application/octet-stream');
    } catch {
      return reply(request, response, 500, { code: 'SYNTHETIC_PREVIEW_ERROR' });
    }
  };
  const servers = [];
  try {
    for (const [listenPort, apiOnly] of [[port, false], ...(fixturePort === null ? [] : [[fixturePort, true]])]) {
      const server = createServer(handler(apiOnly));
      await new Promise((resolveListen, rejectListen) => { server.once('error', rejectListen); server.listen(listenPort, '127.0.0.1', resolveListen); });
      servers.push(server);
    }
  } catch (error) {
    await Promise.all(servers.map(server => new Promise(resolveClose => server.close(resolveClose))));
    throw error;
  }
  return { setScenario, requests, port: servers[0].address().port, fixturePort: servers[1]?.address().port, close: async () => { await Promise.all(servers.map(server => new Promise(resolveClose => { server.closeAllConnections(); server.close(resolveClose); }))); } };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const preview = await startPreview({ port: Number(process.env.PACHI_MOBILE_PREVIEW_PORT ?? 8085), fixturePort: Number(process.env.PACHI_MOBILE_FIXTURE_PORT ?? 8086), directory: process.env.PACHI_MOBILE_EXPORT_DIRECTORY, scenario: process.env.PACHI_MOBILE_FIXTURE_SCENARIO ?? 'normal' });
  process.stdout.write(`SYNTHETIC TEST inventory only; read-only; no database or accounts.\nNative Expo web review: http://localhost:${preview.port}\nLoopback fixture API: http://localhost:${preview.fixturePort}/v1\n`);
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { void preview.close().then(() => process.exit(0)); });
}
