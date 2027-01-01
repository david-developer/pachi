---
name: pachi-premium-ui
description: Design, implement and review Pachi housing marketplace interfaces, including Expo mobile discovery, search, listings, provider, account, messaging, brand assets and web layouts. Use for any Pachi UI change or visual review. Preserve marketplace safeguards and require rendered evidence.
---

# Pachi UI design

## Establish the scope

Read the root working agreement, the relevant product contracts, [the visual identity](../../../docs/design/pachi-visual-identity.md) and [the review checklist](references/visual-review-checklist.md). Check which route, platform and viewport the owner asked to change. Preserve unrelated work. A review request authorizes a review. A design reference supplies layout evidence and grants no new product capability, release authority or approval.

## Apply the Pachi design direction

The owner selected the Pachi Mobile Discovery prototype on 2026-12-21 for current and future Pachi design work. Use [section 11 of the visual identity](../../../docs/design/pachi-visual-identity.md#11-pachi-design-standard) first. It supersedes conflicting legacy surface and hero instructions. The same visual language applies across phone, tablet and web. Adapt the layout to the screen's primary task. An existing page stays unchanged until it is in scope.

In a design review, compare the working screen with the selected direction. The choice of design direction leaves each build, PR and release subject to its own checks and owner review. Preserve the selected wordmark and all marketplace safeguards. The actual application uses its native components, public data and business rules. The offline prototype illustrates appearance and interaction only.

- **Discover.** Give people immediate access to homes, a single search entry and useful filters. Use photography for visual emphasis.
- **Compare.** Keep active criteria, amount, period, broad location and key facts legible together. Use complete results and the actual pagination model.
- **Decide.** On details, lead with the gallery and price. Keep fees, terms, provider identity, safety, reporting and contact easy to find.
- **Complete a task.** In inquiries, account and provider views, start with the task or current state. Group labels and controls by purpose. Allow one clear primary next action and quiet secondary actions. Keep important safety actions visible.
- **Adapt.** On larger screens, use the extra width for useful columns, inline controls or side-by-side comparison. A city carousel belongs to discovery. A form, conversation or review table needs its own structure.

Before changing Home, inspect the approved views in `Pachi-Mobile-Discovery.html` and `Pachi-Home-Card-Comparison.html`. Compare actual reference screenshots with the previous build and candidate side by side. Keep private assets outside Git. If the pixels are unavailable, identify the missing reference and leave fidelity and owner acceptance open.

## Design for a person comparing homes

The first decision is whether a place is worth opening. Put the property, broad location, price and period together. Show an action only where it works end to end. Use a real content hierarchy, consistent alignment and strong type. Omit decorative panels, slogan blocks, fake popularity labels, stock trust badges, repeated icons and empty placeholders for future features. Let listing photography supply most of the color.

Before editing, examine the current render at the requested size. Record three observable problems, the layout change that addresses each, and the proof needed to verify it. Look for controls above the first property, repeated media, lost prices, clipped translations and hard-to-reach actions.

## Mobile Home on phones

Applies to Expo Home below the existing 768 logical pixel split, including its web preview. Use logical units. Preserve the current 768+ behavior until a wider layout is in scope.

Neutral Editorial A in `Pachi-Home-Card-Comparison.html` supersedes earlier phone Home treatments. Use a 99-unit wordmark, manual city or country and language controls, a left-aligned search pill and a separate 44-unit #242523 filter circle. Keep the 10-unit photo radius, 17-unit city headings, a functional plot shortcut when available and four equal destinations. A guest heart opens the protected handoff for that listing. With a secure account binding, a phone-verified member can save or remove directly. Confirm each change from the current account’s private Saved response. Never infer selection from a tap or expose a private session on the public feed.

Use the approved `Pachi-Immersive-Single-Listing-Concept.html` for phone detail. Compare the real reference, baseline and rendered screen. Lead with a full-width photo (303 units high at 390), accessible Back and heart, swipe, count and a full-screen viewer that restores focus. Follow the title and public location with regular 18-unit XAF pricing, the billing period or total and known facts. Show only plot area for land. Keep terms, provider evidence and reviews readable. Distinguish confirmed zero, loading and unavailable reviews. Explain that messaging and viewing continue in a protected web conversation. Opening a listing must never submit an inquiry.

1. **Start with search.** Use a compact header with the existing vector wordmark and a direct language switch or an equally accessible language action in navigation. Allow for system insets. Keep TEST disclosure visible in test mode only. The primary control is one white, rounded search button, inset 16–20, at least 52 high, with a magnifier and the localized “Find a home” label. Start the first row of properties immediately below the purpose choices. Remove the full-width promotional image, dark caption overlay, duplicate regional headline, always-open form and large search CTA from the resting phone screen.
2. **Make purpose visible.** Offer All, Rent, Buy and Short let, localized in English and French. Start a fresh mixed feed on All. Restore an existing selection when returning from another page. It omits the optional purpose parameter. Map the other choices to RENT, SALE and SHORT_LET. Retain the selected purpose for search and city navigation. Use quiet controls, a light #F0F0EE selection with a #D8D9D5 border and charcoal text, stronger text, an accessible selected state and a scrollable row when labels need room. Icons are optional and must be from one coherent family. Never encode selection by color alone.
3. **Keep Pachi search intact.** Open a bottom sheet in one action. Present purpose, city or municipality, property type and maximum whole XAF together with the appropriate period. Keep a draft while editing. Submitting Find a home validates input and opens the existing results route. Close, back or Escape discards draft changes and returns focus. Preserve existing routing, query validation, filters, sort, retry, cursor and stale-request protection. Clear resets the draft. Do not widen an empty search or silently discard filters.
4. **Browse by city.** Group only eligible public listings from the active response, retaining the service order within each city. A city heading leads to the real results query for that city and purpose. Use neutral city headings unless the full query supports the claim. Label mixed stock as properties where appropriate. Do not infer popularity, total counts, exhaustiveness or “near you” from a bounded sample. Keep access to all properties. If inventory is sparse, let one listing span the row. Omit empty rows and handle an empty feed explicitly. Never repeat one home or borrow its photo to fill another slot.
5. **Show the homes.** Use horizontally scrolling rows with 16–20 gutters and a 10–12 gap. At 390, aim for two complete photos about 168 × 127 using the latest compact Home comparison instead of the older Discovery crop, 10-unit corner radius and a small glimpse of the third when present. Confine horizontal scrolling to intentional controls and rows. Use bare captions on white. First line gives a recognizable property type and public area. Next line carries the localized full XAF amount and actual period or total. Let long text wrap. Keep authoritative titles accessible. Below the price show only known dwelling facts (beds, baths, area) or plot area for land. Use small white labels only to clarify an evidenced distinction such as a short let in mixed stock. No image darkening for decorative labels. Preserve missing-media and failure states and media ownership.
6. **Offer working destinations only.** Use Explore, Saved, Messages and Profile with an underline on the current destination. A language switch is an action, so it does not get a selected destination state. Keep system insets and scrolling content clear. Never add decorative hearts, star ratings, inert tabs or assumed native account, saved, booking or messaging flows.

### Color, type and spacing

Use the local Manrope and DM Sans families. Start city headings at 17 semibold, listing titles at 14 semibold and charcoal price lines at 13 regular. Let text grow and wrap before shrinking or truncating. Use a 4-unit rhythm. Use white #FFFFFF for the browsing surface, charcoal #222321 for primary text, #5E605C for readable secondary text, #F5F5F3 for quiet controls, #E1E3DF for secondary selections outside the purpose row and #E6E6E3 for decorative separators. Input boundaries and focus need stronger contrast than a decorative divider.

Keep the forest #0E3B2E wordmark. On phone Home use a white header without a gradient, charcoal controls and clearly visible focus. Keep copper #C47F56 in the approved logo. Avoid large green, copper, sage or cream areas on phone Home. Reserve a shallow neutral shadow for the floating search control. Use these neutral roles for new and redesigned surfaces. Leave unrelated routes and shared legacy constants intact.

## Other routes and product boundaries

- Keep the existing Next.js and Expo architectures. Reuse the query, localization, media, formatting and navigation logic. Prefer a compact Home-specific card or variant to changing comparison and detail pages. Do not add a new dependency, schema, endpoint, tracking or platform without scope.
- Preserve desktop comparison, accessible mobile filters, URL or router state, gallery order, exact prices, rental terms, deposits, advance, fees, public provider information, safety copy and the protected contact handoff. Keep public output coarse. Never expose private addresses, contact details or unpublished content.
- Keep launch-region taxonomy, authorization, Cognito PKCE, session and phone checks, CSRF, idempotency, block rules, publication controls, reputation moderation and media eligibility intact. Identity verification, authority declaration and confirmed availability are distinct facts.
- Use the existing approved vector assets unchanged. For an explicitly requested brand reconstruction only, inspect the three owner-selected JPEGs and BRAND-LOCK under ignored local references first. If they are unavailable, report the gap. Preserve lettering, the architectural A, light channels, side piers and sloped copper volume. Compare the actual references to primary, reversed and monochrome vectors and the icon at 16, 32, 48 and 160 px. Keep source references private.
- For web detail changes, retain the useful structure from the earlier owner-supplied detail references and apply the current visual language. Preserve the gallery, contact area and actual capability boundaries. Keep web-specific guidance separate from phone Home.

- Gate local-first recommendations on consent for approximate city only. Keep manual city entry and nationwide browsing available when supported. Never request precise location. Keep reviews visible on detail. Show zero only for a successful empty response and preserve loading, unavailable and error states.

## Verify before presenting

Use clearly labeled synthetic TEST inventory with distinct photos. Check English and French at 320 and 390, plus 768 and 1440 regressions. Use the same data, viewport, locale and scroll position for each before/after pair. Inspect the actual renders. Correct observed weaknesses and recapture. Do not call an unseen screen accepted.

On the reference 390 × 844 viewport at default text size, match four complete homes and prices when two populated rows have sufficient eligible media. Record any difference and its reason. Keep the first photo near the top quarter of the viewport. At 320, preserve readable, uncut XAF terms and one complete pair. Large text, translated labels and device insets take precedence over these density targets.

Check 44 × 44 minimum interactive areas, contrast, visible focus, label association, reduced motion, selected tabs, arrow wrap, Home, End, Enter, Space, sheet dismissal, focus return, keyboard reachability, independent row scrolling, back navigation and no page overflow. Test errors, missing media, empty data, stale searches and pagination. Keep existing tests effective and add coverage for changed behavior. Retain normal CI gates.

Deliver paired evidence, one concrete observation per visual criterion, known gaps and an owner-review recommendation. Separate local tests, exact-commit push and PR checks, physical devices, assistive technology and real accounts. Leave visual acceptance to the owner. Never merge, deploy or approve from a score or green checks.
