import type { SavedListingChange, SavedListingPage } from "@pachi/contracts";
import { identifier, projectListing } from "./marketplace";

// One immutable, expiring session per sign-in. The auth owner supplies scoped HTTP
// and secure UUID generation. It must revoke the binding on logout or replacement.
export type SavedSession = {
  generation: string;
  expiresAt: number;
  revoked: AbortSignal;
  uuid: () => string;
  request: (path: string, init: RequestInit) => Promise<Response>;
};

export class SavedFailure extends Error {
  constructor(readonly status: number) {
    super("Saved unavailable");
  }
}
export type SavedPage = SavedListingPage;
export type Change = { command: SavedListingChange; key: string };
export function pageOf(raw: unknown): SavedPage {
  const page = raw as SavedPage;
  if (
    !Number.isSafeInteger(page.version) ||
    page.version < 0 ||
    !Array.isArray(page.items) ||
    page.items.length > 20
  )
    throw new SavedFailure(502);
  const items = page.items.map((row) => {
    const id = identifier(row.listing_id);
    const listing = row.listing === null ? null : projectListing(row.listing);
    if ((listing && listing.id !== id) || typeof row.saved_at !== "string")
      throw new SavedFailure(502);
    return { listing_id: id, listing, saved_at: row.saved_at };
  });
  const next = page.next_cursor === null ? null : identifier(page.next_cursor);
  if (
    new Set(items.map((i) => i.listing_id)).size !== items.length ||
    (next && items.at(-1)?.listing_id !== next)
  )
    throw new SavedFailure(502);
  return { items, version: page.version, next_cursor: next };
}

export async function savedRequest(
  session: SavedSession,
  signal: AbortSignal,
  query: { cursor?: string | undefined; listing?: string; write?: Change } = {},
) {
  if (session.revoked.aborted || session.expiresAt <= Date.now())
    throw new SavedFailure(401);
  const { cursor, listing, write } = query;
  const suffix = cursor
    ? "?cursor=" + identifier(cursor)
    : listing
      ? "?listing_id=" + identifier(listing)
      : "";
  const response = await session.request(
    "/v1/account/saved-listings" + suffix,
    {
      signal,
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      ...(write
        ? {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": identifier(write.key),
            },
            body: JSON.stringify(write.command),
          }
        : { method: "GET" }),
    },
  );
  if (!response.ok) throw new SavedFailure(response.status);
  if (write) return null; // Always reread, even for an idempotent replay.
  const page = pageOf(await response.json());
  if (
    listing &&
    (page.next_cursor || page.items.some((item) => item.listing_id !== listing))
  )
    throw new SavedFailure(502);
  return page;
}
