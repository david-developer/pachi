import { amenities, type Amenities } from './amenities.js';
import type postgres from 'postgres';
import { IdentityError } from './identity.js';
import { readPublicListingVisibilities, readPublicListingVisibility } from './listing-visibility.js';

type Sql = postgres.Sql | postgres.TransactionSql;
type NormalizedFilters = PublicListingFilters & { limit: number; sort: 'newest' | 'price_asc' | 'price_desc' };
type Candidate = { id: string; approved_at: string; amount_minor: number | string | null };
type PublicRow = {
  id: string; purpose: string; title: string; description: string;
  currency: string; amount_minor: number | string; pricing_period: string; negotiable: boolean;
  deposit_amount_minor: number | string | null; advance_months: number | null; minimum_lease_months: number | null;
  utilities_included: boolean | null; service_charge_amount_minor: number | string | null;
  weekly_amount_minor: number | string | null; minimum_nights: number | null; guest_limit: number | null;
  check_in_time: string | null; check_out_time: string | null; cleaning_fee_minor: number | string | null;
  available_from: string | null; property_type: string; region: string; city: string; neighborhood: string;
  amenities: unknown; bedrooms: number | null; bathrooms: number | null; size_sqm: string | null; furnishing: string | null;
  public_location_mode: string; market_status: string; expires_at: Date;
};
type MediaRow = { listing_id?: string; id: string; is_cover: boolean; derivative_manifest: Record<string, { width: number; height: number; bytes: number; mime: string }> };
type ProviderContextRow = { display_name: string; last_confirmed_at: Date | null };
export type PublicListingFilters = {
  purpose?: 'RENT' | 'SALE' | 'SHORT_LET'; region?: 'Southwest' | 'Littoral'; city?: string; neighborhood?: string;
  propertyType?: string; minPrice?: number; maxPrice?: number; minBedrooms?: number; minBathrooms?: number; minSizeSqm?: string;
  furnishing?: 'FURNISHED' | 'UNFURNISHED' | 'PARTLY_FURNISHED'; availableFrom?: string;
  sort?: 'newest' | 'price_asc' | 'price_desc'; limit?: number; cursor?: string;
};
export type PublicListingMedia = { id: string; is_cover: boolean; widths: number[] };
export type PublicListing = {
  id: string; purpose: string; title: string; description: string;
  price: { amount_minor: number; currency: 'XAF'; pricing_period: string; negotiable: boolean };
  terms: { deposit_amount_minor: number | null; advance_months: number | null; minimum_lease_months: number | null; utilities_included: boolean | null; service_charge_amount_minor: number | null; weekly_amount_minor: number | null; minimum_nights: number | null; guest_limit: number | null; check_in_time: string | null; check_out_time: string | null; cleaning_fee_minor: number | null };
  property: { amenities?: Amenities; property_type: string; bedrooms: number | null; bathrooms: number | null; size_sqm: string | null; furnishing: string | null };
  location: { region: string; city: string; neighborhood?: string };
  market_status: string; available_from: string | null; expires_at: string; media: PublicListingMedia[];
  provider?: { display_name: string; identity_verified: boolean; authority_declared: boolean };
  last_confirmed_at?: string | null;
};
export type PublicListingSearch = { items: PublicListing[]; filters: PublicListingFilters; next_cursor: string | null; has_more: boolean };
export type PublicMediaSource = { storageReference: string; mime: string };
const publicSnapshot = 'isolation level repeatable read read only';
const maxLimit = 20;
const propertyTypes = ['HOUSE', 'APARTMENT', 'ROOM', 'LAND', 'COMMERCIAL'] as const;

export class PublicListingStore {
  public constructor(private readonly client: postgres.Sql, private readonly allowSyntheticVerification = false, private readonly visibilityReader: typeof readPublicListingVisibilities = readPublicListingVisibilities) {}

  public async search(input: PublicListingFilters): Promise<PublicListingSearch> {
    const filters = normalize(input);
    const cursor = decodeCursor(filters);
    return this.client.begin(publicSnapshot, (tx) => this.searchPage(tx, filters, cursor));
  }

  private async searchPage(tx: postgres.TransactionSql, filters: NormalizedFilters, cursor: Cursor | null): Promise<PublicListingSearch> {
    const items: PublicListing[] = [];
    let hasMore = false;
    let lastScanned: Candidate | undefined;
    let lastReturned: Candidate | undefined;
    while (items.length < filters.limit) {
      const candidates = await this.candidates(tx, filters, cursor);
      if (!candidates.length) break;
      const visibility = await this.visibilityReader(tx, candidates.map((candidate) => candidate.id), { allowSyntheticVerification: this.allowSyntheticVerification });
      const projections = await this.projections(tx, candidates.filter((candidate) => visibility.get(candidate.id)?.visible).map((candidate) => candidate.id));
      for (const candidate of candidates) {
        lastScanned = candidate;
        if (visibility.get(candidate.id)?.visible) {
          const projection = projections.get(candidate.id);
          if (!projection) continue;
          items.push(projection);
          lastReturned = candidate;
          if (items.length === filters.limit) {
            hasMore = await this.hasEligibleAfter(tx, filters, candidate);
            break;
          }
        }
      }
      if (items.length === filters.limit || candidates.length < 100) break;
      cursor = cursorFromCandidate(filters, lastScanned!);
    }
    const next = hasMore ? (lastReturned ?? lastScanned) : undefined;
    return { items, filters, next_cursor: next ? encodeCursor(filters, next) : null, has_more: hasMore };
  }

  public async detail(listingId: string): Promise<PublicListing> {
    const listing = await this.client.begin(publicSnapshot, async (tx): Promise<PublicListing> => {
      const visibility = await this.visibilityReader(tx, [listingId], { allowSyntheticVerification: this.allowSyntheticVerification });
      if (!visibility.get(listingId)?.visible) throw new IdentityError('PUBLIC_LISTING_NOT_FOUND', 'Listing is not available');
      const rows = await tx<PublicRow[]>`SELECT l.id,l.purpose,r.title,r.description,ov.currency,ov.amount_minor,ov.pricing_period,ov.negotiable,ov.deposit_amount_minor,ov.advance_months,ov.minimum_lease_months,ov.utilities_included,ov.service_charge_amount_minor,ov.weekly_amount_minor,ov.minimum_nights,ov.guest_limit,ov.check_in_time::text,ov.check_out_time::text,ov.cleaning_fee_minor, p.region,p.city,p.neighborhood,p.property_type,p.bedrooms,p.bathrooms,p.size_sqm::text,p.furnishing,p.amenities,l.public_location_mode,l.market_status,ov.available_from::text,l.expires_at FROM listings l JOIN listing_revisions r ON r.id=l.current_revision_id JOIN offerings o ON o.listing_id=l.id JOIN offering_versions ov ON ov.id=o.current_version_id JOIN properties p ON p.id=l.property_id WHERE l.id=${listingId}`;
      const row = rows[0];
      if (!row) throw new IdentityError('PUBLIC_LISTING_NOT_FOUND', 'Listing is not available');
      const media = await tx<MediaRow[]>`SELECT lm.id,lm.is_cover,ma.derivative_manifest FROM listing_media lm JOIN media_assets ma ON ma.id=lm.media_asset_id WHERE lm.listing_id=${listingId} AND lm.removed_at IS NULL AND ma.classification='PUBLIC_MARKETPLACE' AND ma.lifecycle='READY' AND lm.review_status='APPROVED' AND EXISTS (SELECT 1 FROM listing_submissions s,jsonb_array_elements(s.media_snapshot) snap WHERE s.id=(SELECT approved_submission_id FROM listings WHERE id=${listingId}) AND snap->>'listing_media_id'=lm.id::text AND snap->>'media_asset_id'=lm.media_asset_id::text) ORDER BY lm.display_order,lm.id`;
      const provider = await this.providerContext(tx, listingId);
      const displayName = provider.display_name.replace(/[\u0000-\u0020\u007f]+/g, ' ').trim();
      return {
      id: row.id, purpose: row.purpose, title: row.title, description: row.description,
      price: { amount_minor: Number(row.amount_minor), currency: 'XAF', pricing_period: row.pricing_period, negotiable: row.negotiable },
      terms: { deposit_amount_minor: numberOrNull(row.deposit_amount_minor), advance_months: row.advance_months, minimum_lease_months: row.minimum_lease_months, utilities_included: row.utilities_included, service_charge_amount_minor: numberOrNull(row.service_charge_amount_minor), weekly_amount_minor: numberOrNull(row.weekly_amount_minor), minimum_nights: row.minimum_nights, guest_limit: row.guest_limit, check_in_time: row.check_in_time, check_out_time: row.check_out_time, cleaning_fee_minor: numberOrNull(row.cleaning_fee_minor) },
      property: { amenities: amenities(row.amenities, row.property_type), property_type: row.property_type, bedrooms: row.bedrooms, bathrooms: row.bathrooms, size_sqm: row.size_sqm, furnishing: row.furnishing },
      location: row.public_location_mode === 'HIDDEN' ? { region: row.region, city: row.city } : { region: row.region, city: row.city, neighborhood: row.neighborhood },
      market_status: row.market_status, available_from: row.available_from, expires_at: new Date(row.expires_at).toISOString(),
      ...(displayName.length >= 2 && displayName.length <= 120 ? { provider: { display_name: displayName, identity_verified: true, authority_declared: true } } : {}),
      last_confirmed_at: provider.last_confirmed_at ? new Date(provider.last_confirmed_at).toISOString() : null,
      media: media.map((item) => ({ id: item.id, is_cover: item.is_cover, widths: Object.keys(item.derivative_manifest).map(Number).filter((width) => [320, 640, 1280, 1920].includes(width)).sort((a,b) => a-b) }))
      };
    });

    // Later checks can veto the response, never supply fields from another snapshot.
    // Release each connection before the next check, including on a single-client pool.
    const current = await this.client.begin(publicSnapshot, (tx) =>
      this.visibilityReader(tx, [listingId], { allowSyntheticVerification: this.allowSyntheticVerification }));
    if (!current.get(listingId)?.visible) throw new IdentityError('PUBLIC_LISTING_NOT_FOUND', 'Listing is not available');
    await this.providerContext(this.client, listingId);
    return listing;
  }

  private async providerContext(tx: Sql, listingId: string): Promise<ProviderContextRow> {
    const context = (await tx<ProviderContextRow[]>`SELECT pp.display_name,l.last_confirmed_at
      FROM listings l JOIN provider_accounts pa ON pa.id=l.provider_account_id
      JOIN provider_profiles pp ON pp.id=pa.provider_profile_id
      JOIN users u ON u.id=pp.user_id
      JOIN provider_property_relationships r ON r.id=l.provider_property_relationship_id AND r.provider_account_id=pa.id AND r.property_id=l.property_id
      JOIN verification_claims vc ON vc.provider_profile_id=pp.id
      JOIN verification_cases c ON c.id=vc.source_case_id AND c.provider_profile_id=pp.id AND c.applicant_user_id=u.id
      WHERE l.id=${listingId} AND l.publication_status='PUBLISHED' AND l.moderation_status='APPROVED'
        AND l.current_revision_id=l.approved_revision_id AND l.initial_provider_account_id=pa.id AND l.expires_at>statement_timestamp()
        AND u.account_state='ACTIVE' AND pp.state='ACTIVE' AND pa.state='ACTIVE'
        AND EXISTS (SELECT 1 FROM phone_contacts pc WHERE pc.user_id=u.id AND pc.verified_at IS NOT NULL AND pc.replaced_at IS NULL)
        AND r.authorization_status IN ('DECLARED','VERIFIED') AND (r.valid_from IS NULL OR r.valid_from<=statement_timestamp()) AND (r.valid_until IS NULL OR r.valid_until>statement_timestamp())
        AND vc.claim_type='PROVIDER_IDENTITY' AND vc.status='VERIFIED' AND vc.revoked_at IS NULL
        AND vc.valid_from<=statement_timestamp() AND vc.valid_until>statement_timestamp() AND c.state='VERIFIED'
        AND (c.policy_version<>'provider-identity-synthetic-v1' OR ${this.allowSyntheticVerification})`)[0];
    if (!context) throw new IdentityError('PUBLIC_LISTING_NOT_FOUND', 'Listing is not available');
    return context;
  }

  public async media(listingId: string, mediaId: string, width: number): Promise<PublicMediaSource> {
    if (![320, 640, 1280, 1920].includes(width)) throw new IdentityError('PUBLIC_LISTING_NOT_FOUND', 'Listing media is not available');
    return this.client.begin(publicSnapshot, async (tx) => {
      const visibility = await readPublicListingVisibility(tx, listingId, { allowSyntheticVerification: this.allowSyntheticVerification });
      if (!visibility.visible) throw new IdentityError('PUBLIC_LISTING_NOT_FOUND', 'Listing media is not available');
      const rows = await tx<(MediaRow & { storage_reference: string })[]>`SELECT lm.id, lm.is_cover,ma.derivative_manifest,ma.storage_reference FROM listing_media lm JOIN media_assets ma ON ma.id=lm.media_asset_id WHERE lm.id=${mediaId} AND lm.listing_id=${listingId} AND lm.removed_at IS NULL AND ma.classification='PUBLIC_MARKETPLACE' AND ma.lifecycle='READY' AND lm.review_status='APPROVED' AND EXISTS (SELECT 1 FROM listing_submissions s,jsonb_array_elements(s.media_snapshot) snap WHERE s.id=(SELECT approved_submission_id FROM listings WHERE id=${listingId}) AND snap->>'listing_media_id'=lm.id::text AND snap->>'media_asset_id'=lm.media_asset_id::text)`;
      const row = rows[0];
      const variant = row?.derivative_manifest[String(width)];
      if (!row || !variant) throw new IdentityError('PUBLIC_LISTING_NOT_FOUND', 'Listing media is not available');
      return { storageReference: row.storage_reference, mime: variant.mime };
    });
  }

  /** Call inside the saved-list snapshot. Never project a private membership directly. */
  public async visibleCards(tx: postgres.TransactionSql, ids: string[]): Promise<Map<string, PublicListing>> {
    const visibility = await this.visibilityReader(tx, ids, { allowSyntheticVerification: this.allowSyntheticVerification });
    return this.projections(tx, ids.filter(id => visibility.get(id)?.visible));
  }

  private async projections(sql: Sql, listingIds: string[]): Promise<Map<string, PublicListing>> {
    if (!listingIds.length) return new Map();
    const rows = await sql<PublicRow[]>`SELECT l.id,l.purpose,r.title,r.description,ov.currency,ov.amount_minor,ov.pricing_period,ov.negotiable,ov.deposit_amount_minor,ov.advance_months,ov.minimum_lease_months,ov.utilities_included,ov.service_charge_amount_minor,ov.weekly_amount_minor,ov.minimum_nights,ov.guest_limit,ov.check_in_time::text,ov.check_out_time::text,ov.cleaning_fee_minor,p.region,p.city,p.neighborhood,p.property_type,p.bedrooms,p.bathrooms,p.size_sqm::text,p.furnishing,p.amenities,l.public_location_mode,l.market_status,ov.available_from::text,l.expires_at FROM listings l JOIN listing_revisions r ON r.id=l.current_revision_id JOIN offerings o ON o.listing_id=l.id JOIN offering_versions ov ON ov.id=o.current_version_id JOIN properties p ON p.id=l.property_id WHERE l.id=ANY(${listingIds}::uuid[])`;
    const media = await sql<MediaRow[]>`SELECT lm.listing_id,lm.id,lm.is_cover,ma.derivative_manifest FROM listing_media lm JOIN media_assets ma ON ma.id=lm.media_asset_id WHERE lm.listing_id=ANY(${listingIds}::uuid[]) AND lm.removed_at IS NULL AND ma.classification='PUBLIC_MARKETPLACE' AND ma.lifecycle='READY' AND lm.review_status='APPROVED' AND EXISTS (SELECT 1 FROM listing_submissions s,jsonb_array_elements(s.media_snapshot) snap WHERE s.id=(SELECT approved_submission_id FROM listings WHERE id=lm.listing_id) AND snap->>'listing_media_id'=lm.id::text AND snap->>'media_asset_id'=lm.media_asset_id::text) ORDER BY lm.listing_id,lm.display_order,lm.id`;
    const result = new Map<string, PublicListing>();
    for (const row of rows) {
      const listingMedia = media.filter((item) => item.listing_id === row.id);
      result.set(row.id, { id:row.id,purpose:row.purpose,title:row.title,description:row.description,
        price:{amount_minor:Number(row.amount_minor),currency:'XAF',pricing_period:row.pricing_period,negotiable:row.negotiable},
        terms:{deposit_amount_minor:numberOrNull(row.deposit_amount_minor),advance_months:row.advance_months,minimum_lease_months:row.minimum_lease_months,utilities_included:row.utilities_included,service_charge_amount_minor:numberOrNull(row.service_charge_amount_minor),weekly_amount_minor:numberOrNull(row.weekly_amount_minor),minimum_nights:row.minimum_nights,guest_limit:row.guest_limit,check_in_time:row.check_in_time,check_out_time:row.check_out_time,cleaning_fee_minor:numberOrNull(row.cleaning_fee_minor)},
        property:{amenities:amenities(row.amenities,row.property_type),property_type:row.property_type,bedrooms:row.bedrooms,bathrooms:row.bathrooms,size_sqm:row.size_sqm,furnishing:row.furnishing},
        location:row.public_location_mode==='HIDDEN'?{region:row.region,city:row.city}:{region:row.region,city:row.city,neighborhood:row.neighborhood},
        market_status:row.market_status,available_from:row.available_from,expires_at:new Date(row.expires_at).toISOString(),
        media:listingMedia.map((item)=>({id:item.id,is_cover:item.is_cover,widths:Object.keys(item.derivative_manifest).map(Number).filter((width)=>[320,640,1280,1920].includes(width)).sort((a,b)=>a-b)})) });
    }
    return result;
  }

  private async hasEligibleAfter(tx: postgres.TransactionSql, filters: NormalizedFilters, candidate: Candidate): Promise<boolean> {
    let cursor: Cursor | null = cursorFromCandidate(filters, candidate);
    while (cursor) {
      const candidates = await this.candidates(tx, filters, cursor);
      if (!candidates.length) return false;
      const visibility = await readPublicListingVisibilities(tx, candidates.map((item) => item.id), { allowSyntheticVerification: this.allowSyntheticVerification });
      if (candidates.some((item) => visibility.get(item.id)?.visible)) return true;
      if (candidates.length < 100) return false;
      cursor = cursorFromCandidate(filters, candidates[candidates.length - 1]!);
    }
    return false;
  }

  private async candidates(tx: postgres.TransactionSql, filters: PublicListingFilters, cursor: Cursor | null): Promise<Candidate[]> {
    const order = filters.sort === 'price_asc' ? 'ov.amount_minor ASC,l.id ASC' : filters.sort === 'price_desc' ? 'ov.amount_minor DESC,l.id DESC' : 'l.approved_at DESC,l.id DESC';
    const cursorClause = !cursor ? tx`` : filters.sort === 'newest'
      ? tx`AND (l.approved_at < ${cursor.value}::timestamptz OR (l.approved_at = ${cursor.value}::timestamptz AND l.id < ${cursor.id}))`
      : filters.sort === 'price_asc'
        ? tx`AND (ov.amount_minor > ${cursor.value} OR (ov.amount_minor = ${cursor.value} AND l.id > ${cursor.id}))`
        : tx`AND (ov.amount_minor < ${cursor.value} OR (ov.amount_minor = ${cursor.value} AND l.id < ${cursor.id}))`;
    const plotSize = filters.minSizeSqm === undefined ? tx``
      : tx`AND p.size_sqm >= ${filters.minSizeSqm}::numeric AND p.size_sqm < 'Infinity'::numeric`;
    const rows = await tx<Candidate[]>`SELECT l.id,
      to_char(l.approved_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS approved_at,
      ov.amount_minor FROM listings l JOIN listing_revisions r ON r.id=l.current_revision_id JOIN offerings o ON o.listing_id=l.id JOIN offering_versions ov ON ov.id=o.current_version_id JOIN properties p ON p.id=l.property_id WHERE l.publication_status='PUBLISHED' AND l.moderation_status='APPROVED' ${filters.purpose ? tx`AND l.purpose=${filters.purpose}` : tx``} ${filters.region ? tx`AND p.region=${filters.region}` : tx``} ${filters.city ? tx`AND lower(p.city)=lower(${filters.city})` : tx``} ${filters.neighborhood ? tx`AND l.public_location_mode <> 'HIDDEN' AND lower(p.neighborhood)=lower(${filters.neighborhood})` : tx``} ${filters.propertyType ? tx`AND p.property_type=${filters.propertyType}` : tx``} ${plotSize} ${filters.minPrice !== undefined ? tx`AND ov.amount_minor>=${filters.minPrice}` : tx``} ${filters.maxPrice !== undefined ? tx`AND ov.amount_minor<=${filters.maxPrice}` : tx``} ${filters.minBedrooms !== undefined ? tx`AND p.bedrooms>=${filters.minBedrooms}` : tx``} ${filters.minBathrooms !== undefined ? tx`AND p.bathrooms>=${filters.minBathrooms}` : tx``} ${filters.furnishing ? tx`AND p.furnishing=${filters.furnishing}` : tx``} ${filters.availableFrom ? tx`AND ov.available_from>=${filters.availableFrom}` : tx``} ${cursorClause} ORDER BY ${tx.unsafe(order)} LIMIT 100`;
    return rows;
  }
}

type Cursor = { sort: string; value: string; id: string; signature: string };
function normalize(input: PublicListingFilters): NormalizedFilters {
  const limit = input.limit ?? 12;
  if (!Number.isInteger(limit) || limit < 1 || limit > maxLimit) throw new IdentityError('PUBLIC_FILTER_INVALID', 'Listing filters are invalid');
  if (input.minPrice !== undefined && (!Number.isSafeInteger(input.minPrice) || input.minPrice < 0) || input.maxPrice !== undefined && (!Number.isSafeInteger(input.maxPrice) || input.maxPrice < 0) || input.minPrice !== undefined && input.maxPrice !== undefined && input.minPrice > input.maxPrice) throw new IdentityError('PUBLIC_FILTER_INVALID', 'Listing price filters are invalid');
  for (const value of [input.minBedrooms,input.minBathrooms]) if (value !== undefined && (!Number.isSafeInteger(value) || value < 0)) throw new IdentityError('PUBLIC_FILTER_INVALID', 'Listing specification filters are invalid');
  if (input.purpose && !['RENT','SALE','SHORT_LET'].includes(input.purpose) || input.region && !['Southwest','Littoral'].includes(input.region) || input.propertyType && !propertyTypes.includes(input.propertyType as typeof propertyTypes[number]) || input.furnishing && !['FURNISHED','UNFURNISHED','PARTLY_FURNISHED'].includes(input.furnishing) || input.sort && !['newest','price_asc','price_desc'].includes(input.sort)) throw new IdentityError('PUBLIC_FILTER_INVALID', 'Listing filters are invalid');
  if (input.city !== undefined && (!input.city.trim() || input.city.trim().length > 120) || input.neighborhood !== undefined && (!input.neighborhood.trim() || input.neighborhood.trim().length > 160)) throw new IdentityError('PUBLIC_FILTER_INVALID', 'Listing location filters are invalid');
  if (input.availableFrom !== undefined && !validIsoDate(input.availableFrom)) throw new IdentityError('PUBLIC_FILTER_INVALID', 'Availability filter is invalid');
  const result = { ...input, limit, sort: input.sort ?? 'newest' } as NormalizedFilters;
  if (input.minSizeSqm !== undefined) {
    const size = input.minSizeSqm;
    if (input.propertyType !== 'LAND' || typeof size !== 'string' ||
        !/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(size) || Number(size) === 0) {
      throw new IdentityError('PUBLIC_FILTER_INVALID', 'Minimum plot size is invalid');
    }
    // Keep decimal text exact and bind equivalent spellings to the same cursor.
    result.minSizeSqm = size.includes('.') ? size.replace(/0+$/, '').replace(/\.$/, '') : size;
  }
  if (input.city !== undefined) result.city = input.city.trim();
  if (input.neighborhood !== undefined) result.neighborhood = input.neighborhood.trim();
  return result;
}
function signature(filters: PublicListingFilters): string { return JSON.stringify({ ...filters, cursor: undefined }); }
function encodeCursor(filters: NormalizedFilters, candidate: Candidate): string {
  return Buffer.from(JSON.stringify(cursorFromCandidate(filters, candidate))).toString('base64url');
}
function cursorFromCandidate(filters: NormalizedFilters, candidate: Candidate): Cursor {
  // Keep PostgreSQL microseconds for both public pages and internal eligibility scans.
  const value = filters.sort === 'newest' ? candidate.approved_at : String(candidate.amount_minor);
  return { sort: filters.sort, value, id: candidate.id, signature: signature(filters) };
}
function decodeCursor(filters: PublicListingFilters): Cursor | null {
  if (!filters.cursor) return null;
  try {
    const cursor = JSON.parse(Buffer.from(filters.cursor, 'base64url').toString('utf8')) as Cursor;
    if (cursor.signature !== signature(filters) || cursor.sort !== filters.sort) throw new Error();
    // Legacy millisecond anchors are ambiguous. Restart with the same filters instead.
    if (cursor.sort === 'newest' && (typeof cursor.value !== 'string'
      || !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d\.\d{6}Z$/.test(cursor.value)
      || !validIsoDate(cursor.value.slice(0, 10)))) throw new Error();
    return cursor;
  } catch { throw new IdentityError('PUBLIC_CURSOR_INVALID', 'Listing pagination cursor is invalid'); }
}
function numberOrNull(value: number | string | null): number | null { return value === null ? null : Number(value); }
function validIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
