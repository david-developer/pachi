const listingId =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Only operator configuration can choose the web origin; listing data cannot. */
function trustedOrigin(origin: string | undefined): string | null {
  if (!origin || !/^https?:\/\//i.test(origin)) return null;
  try {
    const url = new URL(origin);
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (
      origin.trim() !== origin ||
      /[\u0000-\u0020\u007f\\]/.test(origin) ||
      (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname !== "/"
    )
      return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function webListingUrl(
  origin: string | undefined,
  id: string,
): string | null {
  const base = trustedOrigin(origin);
  return base && listingId.test(id) ? base + "/listings/" + id : null;
}

export function memberUrl(
  origin: string | undefined,
  section: "saved" | "messages" | "profile",
  listing?: unknown,
): string | null {
  const base = trustedOrigin(origin);
  if (!base) return null;
  if (listing !== undefined) {
    const url =
      section === "saved" &&
      typeof listing === "string" &&
      webListingUrl(base, listing);
    return url ? url + "#saved-control" : null;
  }
  return (
    base +
    { saved: "/saved", messages: "/conversations", profile: "/account" }[
      section
    ]
  );
}

// Sharing requires explicit release configuration separate from the preview or
// sign-in origin. Never forward listing text, route parameters or media URLs.
export function publicShareUrl(
  web: string | undefined,
  canonical: string | undefined,
  id: string,
  preview: boolean,
): string | null {
  if (
    preview ||
    !canonical ||
    canonical !== trustedOrigin(web) ||
    !/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(
      canonical,
    )
  )
    return null;
  const labels = new URL(canonical).hostname.split(".");
  if (
    labels.some((label) =>
      /(^|-)(localhost|test|local|internal|invalid|example|lan|home|private|staging|sandbox|preview|dev)(-|$)/.test(
        label,
      ),
    )
  )
    return null;
  return webListingUrl(canonical, id);
}
