import type { PublicListing } from './public-listing.js';

export type SavedListingChange = { listing_id: string; saved: boolean; expected_version: number };
export type SavedListingResult = { listing_id: string; saved: boolean; version: number };
export type SavedListingPage = {
  items: { listing_id: string; saved_at: string; listing: PublicListing | null }[];
  next_cursor: string | null;
  version: number;
};
