import { createHash } from 'node:crypto';
import type postgres from 'postgres';
import { isUuid } from './conversation-access.js';
import { IdentityError } from './identity.js';
import { readPublicListingVisibility } from './listing-visibility.js';
import type { OrganizationActor } from './organization-lifecycle.js';
import { requireOrganizationResourceSession } from './organization-resource-actor.js';
import { PublicListingStore, type PublicListing } from './public-listing.js';

type SavedRow = { listing_id: string; saved_at: Date | string };
export type SavedListingPage = {
  items: { listing_id: string; saved_at: string; listing: PublicListing | null }[];
  version: number;
  next_cursor: string | null;
};
export type SavedListingChange = { listing_id: string; saved: boolean; expected_version: number };

async function currentVersion(tx: postgres.TransactionSql, userId: string): Promise<number> {
  const [row] = await tx<{version: number}[]>`SELECT version
    FROM saved_listing_revisions WHERE user_id=${userId}`;
  return row?.version ?? 0;
}

export class SavedListingStore {
  private readonly listings: PublicListingStore;

  public constructor(private readonly client: postgres.Sql, private readonly allowSyntheticVerification = false) {
    this.listings = new PublicListingStore(client, allowSyntheticVerification);
  }

  public async list(actor: OrganizationActor, listingId?: string, cursor?: string): Promise<SavedListingPage> {
    if ((listingId !== undefined && !isUuid(listingId)) || (cursor !== undefined && !isUuid(cursor)) ||
        (listingId !== undefined && cursor !== undefined)) throw new IdentityError('INVALID_INPUT', 'Invalid filter');
    // Membership, public eligibility, projection and version must describe one snapshot.
    return this.client.begin('isolation level repeatable read', async tx => {
      await requireOrganizationResourceSession(tx, actor);
      const rows = await tx<SavedRow[]>`SELECT listing_id, saved_at FROM saved_listings
        WHERE user_id=${actor.userId}
          AND (${listingId ?? null}::uuid IS NULL OR listing_id=${listingId ?? null})
          AND (${cursor ?? null}::uuid IS NULL OR listing_id>${cursor ?? null})
        ORDER BY listing_id LIMIT 21`;
      const page = rows.slice(0, 20);
      const cards = await this.listings.visibleCards(tx, page.map(row => row.listing_id));
      const version = await currentVersion(tx, actor.userId);
      // Membership and projection reads may have waited past session expiry.
      await requireOrganizationResourceSession(tx, actor);
      return {
        items: page.map(row => ({
          listing_id: row.listing_id, saved_at: new Date(row.saved_at).toISOString(),
          listing: cards.get(row.listing_id) ?? null,
        })),
        next_cursor: rows.length > page.length ? page.at(-1)!.listing_id : null,
        version,
      };
    });
  }

  public async change(actor: OrganizationActor, key: string, command: SavedListingChange) {
    if (!isUuid(key) || !isUuid(command.listing_id) || typeof command.saved !== 'boolean' ||
        !Number.isSafeInteger(command.expected_version) || command.expected_version < 0) {
      throw new IdentityError('INVALID_INPUT', 'Invalid change');
    }
    const id = command.listing_id.toLowerCase();
    const hash = createHash('sha256').update(JSON.stringify([id, command.saved, command.expected_version])).digest('hex');
    return this.client.begin(async tx => {
      // Serialize the account's set, including an initially absent membership.
      await tx`SELECT pg_advisory_xact_lock(hashtextextended(${'saved:' + actor.userId.toLowerCase()}, 0))`;
      await requireOrganizationResourceSession(tx, actor);
      const [receipt] = await tx<{request_hash: string}[]>`SELECT request_hash FROM saved_listing_receipts
        WHERE user_id=${actor.userId} AND operation_id=${key}`;
      if (receipt && receipt.request_hash !== hash) throw new IdentityError('IDEMPOTENCY_CONFLICT', 'Operation already used');
      const [membership] = await tx`SELECT 1 FROM saved_listings WHERE user_id=${actor.userId} AND listing_id=${id}`;
      const version = await currentVersion(tx, actor.userId);
      // Only a save depends on public access. Removing one's own stale reference
      // must work even if the listing has since become private or unavailable.
      if (command.saved) {
        await tx`SELECT id FROM listings WHERE id=${id} FOR SHARE`;
        // The session can expire while waiting for the listing, including on replay.
        await requireOrganizationResourceSession(tx, actor);
        if (!(await readPublicListingVisibility(tx, id, {allowSyntheticVerification: this.allowSyntheticVerification})).visible) {
          throw new IdentityError('PUBLIC_LISTING_NOT_FOUND', 'Listing unavailable');
        }
      }
      // A retry returns current membership, never a historic card or a new write.
      if (receipt) {
        await requireOrganizationResourceSession(tx, actor);
        return { listing_id: id, saved: Boolean(membership), version };
      }
      const changed = Boolean(membership) !== command.saved;
      // A future no-op could become a write if retried after its receipt expires.
      if (command.expected_version > version || (changed && command.expected_version !== version)) {
        throw new IdentityError('STALE_VERSION', 'Reload saved listings');
      }
      if (changed && command.saved) {
        await tx`INSERT INTO saved_listings (user_id, listing_id) VALUES (${actor.userId}, ${id})`;
      } else if (changed) {
        await tx`DELETE FROM saved_listings WHERE user_id=${actor.userId} AND listing_id=${id}`;
      }
      const next = changed ? version + 1 : version;
      if (changed) {
        await tx`INSERT INTO saved_listing_revisions (user_id, version) VALUES (${actor.userId}, ${next})
          ON CONFLICT (user_id) DO UPDATE SET version=EXCLUDED.version`;
      }
      await tx`INSERT INTO saved_listing_receipts (user_id, operation_id, request_hash, saved, version)
        VALUES (${actor.userId}, ${key}, ${hash}, ${command.saved}, ${next})`;
      // Any lock wait, including DELETE or receipt insertion, can outlive
      // authorization. Throw before commit to roll back all three tables.
      await requireOrganizationResourceSession(tx, actor);
      return { listing_id: id, saved: command.saved, version: next };
    });
  }
}
