# Pachi — Visual identity and marketplace UI direction

**Current direction** — The owner selected the [Pachi design standard](#11-pachi-design-standard) on 2026-12-21. Apply it to current and future design work. Keep existing safeguards and review the rendered implementation separately. Earlier layout and surface choices remain historical references where they differ from section 11.

## 1. The design thesis

**Architectural confidence, everyday accessibility.** Pachi should feel like a serious place where people confidently compare homes, rentals, land and commercial opportunities—not a luxury-hotel brochure, a finance dashboard, a generic WordPress template or a global stock-photo property portal.

Use an **editorial architectural composition**: distinctive large typography, disciplined grid, actual listing photography, sharply organized facts, and responsive search. The interface should be aspirational **without inventing inventory or trust signals**. Cameroon relevance should appear through verified listing content, XAF prices, supported locations and practical terms (deposit, advance months, short-let nights), not stereotyped decoration.

**Brand attributes:** clear · assured · welcoming · precise · locally grounded. **Not:** childish, flashy, generic SaaS, faux-luxury, monochrome developer prototype. The signature device is the architectural letter **A** in the wordmark and complementary architectural framing in photo crops—not repeated house clip art.

## 2. Owner-selected wordmark and icon

The actual images in the supplied `pachi-approved-logo-references.zip`, not earlier concept SVGs or the exploration collage, are the visual authority. Their unchanged copies and BRAND-LOCK are retained only under ignored `.local-dev/pachi-approved-logo-references/`:

- `01-primary-wordmark-reference.jpeg`: authoritative horizontal uppercase PACHI on ivory.
- `02-app-icon-reference.jpeg`: authoritative standalone architectural A on an ivory rounded tile.
- `03-reversed-wordmark-reference.jpeg`: authoritative ivory wordmark on forest green.

The A is a dominant solid triangular architectural mass extending above the other capitals, with open light building channels, two narrow side piers and a prominent copper central volume whose top slopes upward to the right. It has no conventional horizontal crossbar or small pentagonal doorway. Preserve the selected P/C curves, heavy H/I stems, spacing and baseline relationship. Do not substitute font text, older concept paths or a generic house icon.

Reconstruct flat vector geometry only. Paper texture, relief, bevels, cast shadows and photographic lighting belong to the JPEG presentation and must not enter production SVGs. Primary/reversed/monochrome wordmarks use identical paths; standalone icon variants, favicon and app-icon source use identical icon paths. The actual standalone reference has a taller, centered inner aperture than the primary/reversed wordmarks; retain that supplied optical adaptation while preserving the same triangular mass, open channels, side piers and copper-building proportions. Do not pretend the reference apertures are mathematically identical. At small sizes retain these features rather than inventing another simplified symbol.

Production SVGs are transparent paths, except the standalone app-icon tile. Light channels are negative space, appearing ivory on the primary ivory surface and forest on the reversed forest surface. No embedded bitmap, runtime font dependency, filters or presentation textures. Old `assets/*-concept.svg` and `pachi-brand-exploration.png` are historical explorations, not current logo authorities.

## 3. Brand colors and legacy interface tokens

Preserve these brand values for the existing artwork. Section 11 assigns interface roles for current and future design work. The table below documents the earlier mappings.

| Token | Hex | Use |
|---|---|---|
| `--p-forest` | `#0E3B2E` | Primary typography, wordmark, actions, tabs and focus |
| `--p-copper` | `#C47F56` | Architectural building volume and sparse decorative accents |
| `--p-ivory` | `#F8F6EE` | Canvas, header, cards, forms, gallery controls and reversed lettering |
| `--p-sage` | `#D6DECF` | Secondary surfaces, footer, soft state and nonessential dividers |
| `--p-forest-hover` | `#092B21` | Darkened forest interaction state |
| `--p-muted` | `#4D6257` | Accessible secondary text |
| `--p-input-border` | `#718073` | Essential input/control boundary |
| `--p-error` / `--p-error-surface` | `#9D352D` / `#F8EAE3` | Distinct semantic error text/background |

Semantic aliases `--p-ink`, `--p-canvas`, `--p-surface`, `--p-mist` and `--p-border` resolve to forest, ivory, ivory, sage and sage. Marketplace legacy aliases resolve to the same system; unrelated account/staff styling is not redesigned by this task. Update existing declarations rather than layering new route overrides.

Forest/ivory contrast is 11.53:1. Muted text has 6.06:1 on ivory and 4.75:1 on sage. Essential control borders use the neutral above, with 3.85:1 on ivory and 3.02:1 on sage. Sage/ivory alone is 1.28:1 and cannot identify an essential control boundary. Copper/ivory is 2.98:1 and copper/forest 3.87:1: copper is a logo/decorative accent, never the primary CTA or normal body/link text. Forest remains the primary action color, with ivory text. Keep semantic errors distinct, disabled controls readable, and photo-control focus visible through paired forest/ivory rings. Do not restrict all rendered pixels to four colors at the expense of accessibility.

**Type:** preserve locally bundled Manrope headings/numbers and DM Sans body/controls, robust fallbacks and French diacritics. Logo lettering is vector geometry from the supplied references, not these fonts.

**Existing layout scale retained:** 4/8 px rhythm, 1320 px container, current desktop/mobile gutters, card/control geometry, responsive breakpoints and reduced motion. For new layout work, apply section 11.

## 4. Information architecture and page compositions

### Earlier G3-I1 web homepage composition

- Full-width photographic/editorial hero with asymmetric two-column composition. The image must be derived from a **real publishable listing's authorized media**; if inventory/media is empty, use an elegant typography/architectural pattern fallback—never a decorative stock listing masquerading as inventory.
- Left: brand proposition, direct supporting copy, tight Rent / Buy / Short let segmentation and focused location search. Right: immersive real photography or fallback. Search should be usable quickly without scrolling on 768–1440 px where feasible.
- Compact trust narrative **only when backed by actual features**, e.g., explain phone verification or report controls; do **not** invent verification badges, reviewed-property counts, testimonials or nationwide inventory.
- Curated-looking latest listings using actual results (not invented recommendations), complete image crops, price/term emphasis, meaningful location and property descriptors. Avoid repetitive demo-photo compositions in the review fixtures.
- Provider CTA has a distinct, finished editorial section rather than a large generic green rectangle.

### Search/results: compare quickly

- Desktop: search toolbar + left filter rail + visual cards in a spacious results field. Filtering should feel intentional, not like an admin form; show applied chips with proper actions where supported. Keep current URL state, validation, browser back/forward behavior and cursor pagination intact.
- Cards have well-judged 4:3 or 3:2 photo crops, crisp price hierarchy (`XAF` and rental period), 1–2 line title, location, meaningful relevant facts. Do not stretch a `No photo` panel to become visually dominant over all actual inventory.
- At 1280–1440 px aim for compact two/three cards per row as density allows; at 390 px use one card per row with thumb-friendly filter sheet/disclosure. Use type/space, not oversized blank margins, to create luxury.
- Use robust loading, empty, image-failure and pagination states. No fabricated result totals. Distinct images in **synthetic testing** should remain visibly labeled TEST.

### Listing detail: sell the property; protect the user

- Large immersive gallery with a coherent thumbnail pattern, keyboard nav, error fallbacks and correct authorized derivatives. No three identical thumbnails in visual evidence unless intentionally testing duplicates (then test a richer fixture as well).
- Strong title/location/price grouping. Main content: property specifications, useful terms and readable description. Desktop: a compact **sticky inquiry/contact panel** near the gallery with price and next step. Mobile: restrained accessible sticky contact action, respecting safe area; avoid hiding content or masking the report/block controls.
- Include provider reputation only according to current published-data rules (no fictional star average under minimum review count). Surface block/report/privacy controls without overwhelming the page.
- Location stays coarse; **never display private addresses or security instructions** in public UI. Missing fields should be gracefully omitted or explained—not thirty identical “Not specified” boxes.
- The detail page must feel like a high-quality property presentation, not a lengthy stack of form tables.

### Other routes and cross-platform path

- Keep `/account`, `/provider`, `/organizations` and messaging workflows functionally intact in G3-I1. Their complete redesign belongs to later bounded tasks, using the same tokens and logo.
- Native Android/iOS is **not** redesigned by this skill's first invocation. Later Expo work reuses palette, naming and hierarchy but implements native navigation, gestures, safe areas and performance independently—**not** copied web markup.

## 5. Honest content and behavior

- No invented property photography, listings, reviews, badges, agent faces, location claims, analytics counts or success stories.
- Use actual Cameroon place names only within supported launch region/filter rules. Label TEST fixtures; never ship them as inventory.
- Preserve user flows: PKCE/session/logout, phone gate, CSRF, idempotency, blocks, listing visibility, review suppression, safe media proxy, private address, provider authority.
- Price display in XAF: formatting must respect actual amounts, pricing period, deposit/advance semantics and backend contract; do not silently alter pricing units.
- Review both English and French on localized surfaces, including long labels, accents, XAF amounts and legal notices. Report any untranslated surface accurately.

## 6. Historical G3-I1 screenshot feedback

The owner rejected the first rendering, despite passing CI:

1. Flat monochrome hero and generic house symbol lacked a distinct product signature. **Replace with typographically and photographically composed hero + architectural A brand system.**
2. Search looked like default stacked form fields, especially mobile. **Create a cohesive search surface, intentional emphasis and filter interaction.**
3. Cards were readable but ordinary; duplicated photo and one large no-photo slab dominated visual comparison. **Refine imagery, data density, hierarchy and varied synthetic preview inventory.**
4. Detail view was very long, with repeated boxed data points and small standalone CTA. **Design a deliberate content rhythm and sticky desktop/mobile inquiry zone.**
5. All sections had near-identical white/cream treatment. **Use controlled editorial transitions and varied section geometry without gratuitous decoration.**
6. Mobile technically stacked but felt like a shrunken desktop page. **Design mobile navigation, filtering, card density and contact action as first-class flows.**

## 7. Visual sign-off gates

Before announcing success, inspect **rendered actual screenshots** at 390, 768 and 1440 px for `/`, `/listings`, `/listings/[id]`. Also inspect 320 px and zoom/keyboard states if the tooling supports it. Use a realistic **synthetic TEST fixture with at least three visually distinct property media scenarios**: home/rent, short stay, and missing media; plus empty/error cases. No production data mutation.

For each route measure: **brand distinctiveness, visual hierarchy, photography, information density, trust clarity, and mobile polish** (1–5 each). Target **at least 4/5 in every category**, with no accessibility or behavioral regression. Ratings are editorial judgment, not a substitute for actual screenshots or user approval. Capture paired before/after screenshots to support review and call out unresolved tradeoffs plainly.

Any critical failure—privacy leakage, nonfunctional CTA, broken navigation, clipped content, overlapping controls, unintended page-level horizontal scroll, inaccessible search, low-contrast text, false trust claim, or manipulated price—**blocks acceptance regardless of visual score**.

**Owner visual review remains required for each implementation.** The chosen design direction and a passing CI report do not approve a build.

## 8. References and skill use

The owner-selected references and four-color palette above are authoritative; the reconstructed vectors and rendered integration require final visual approval. The repo-local skill `.agents/skills/pachi-premium-ui/SKILL.md` turns it into a repeatable implementation and critique workflow. Refer to `references/visual-review-checklist.md` inside that skill for review evidence. External inspiration (Sahibinden, Property Finder, Zillow and contemporary architectural portfolios) is for **interaction patterns only**, never copied branding, assets or layouts.

## 9. Reviewable implementation assets

The following flat vector reconstructions implement the selected JPEG references; their fidelity and rendered integration await final owner inspection:

- `apps/web/public/brand/pachi-wordmark.svg`: PACHI letterforms reconstructed from the authoritative primary JPEG, with the triangular architectural A and prominent copper building volume.
- `apps/web/public/brand/pachi-wordmark-monochrome.svg` and `pachi-wordmark-reversed.svg`: forest monochrome and ivory reversed variants, sharing the exact primary path geometry.
- `apps/web/public/brand/pachi-mark.svg` and `pachi-mark-light.svg`: primary ivory-tile and reversed forest-tile icon treatments; `pachi-mark-monochrome.svg` is the one-color treatment. `pachi-symbol.svg` supplies the same bare architectural A for interface fallbacks. `apps/web/app/icon.svg` supplies the primary favicon.
- `docs/design/assets/pachi-app-icon.svg`: scalable app-icon design source for review; no native app change is implied.

Manrope and DM Sans are self-hosted using local variable fonts. Their unmodified sources, immutable upstream revision, hashes and SIL Open Font Licenses are recorded in `apps/web/app/fonts/`. The old concept assets remain historical and unchanged; they are not the selected logo references. Do not declare the vector implementation final until the actual supplied-JPEG comparisons and interface captures are visually approved.

## 10. Historical G3-I1 web detail reference

The owner's supplied Lovable listing-detail screenshots informed the G3-I1 web detail composition. Section 11 guides current and future visual work. This does not approve the existing implementation or fictional prototype content. The six references and their supplied DESIGN-BRIEF remain local evidence outside Git. Compare them against the latest prior G3-I1 candidate (`4813fd8`) and each new actual render, rather than the original rejected baseline.

Lead detail with a responsive photographic mosaic, then a tightly grouped property title, coarse location and essential facts alongside the price/contact panel. Show only distinct media identities belonging to that listing, degrade deliberately with fewer images, and provide a working accessible full-gallery interaction. Keep the mobile photo and property/inquiry hierarchy prominent. Present description, supplied specifications, rental terms and published reputation with a compact reading rhythm. Cards should form cohesive photo-led comparison surfaces; homepage featured media, real listing title/price and functional search should read as one discovery composition.

Public detail now supplies a bounded provider display name, current identity verification, current authority declaration and actual confirmation timestamp. Initials may represent that public name; a declaration must not appear as verified property authority. Amenities, saved-state and recommendation ranking remain absent. Missing fields must not be filled with prototype facts or inert controls. Native contact hands off explicitly to the configured authenticated web flow. Preserve account eligibility/contact, media delivery, block, private-location and review boundaries. Report element-by-element matches and remaining differences for all six references; numeric rubric scores alone are insufficient.

The earlier concept-derived runtime SVGs are superseded for branding by the three exact owner-selected JPEGs and locked palette in sections 2–3. Retain the useful detail structure and apply section 11 to new work. Compare actual supplied JPEGs against the reconstructed wordmark at equivalent scale, the standalone icon at 16/32/48/160 px, and the reversed asset on forest. Retain desktop/tablet/mobile interface evidence and run focused visual checks plus normal exact-head CI. Reference JPEGs/archives remain ignored, and PR #51 remains draft and unmerged pending final owner visual approval.

## 11. Pachi design standard

The owner selected the Pachi Mobile Discovery design on 2026-12-21 for Pachi's current and future designs. Follow this section for the visual direction of each new screen or redesign, including Expo and web. It takes precedence over conflicting color assignments, hero layouts and phone density rules in earlier sections. Keep the established PACHI artwork, product requirements, safety rules and review gates. Redesign only the surfaces covered by the active task.

### What makes a screen feel like Pachi

Show the content that helps a person decide what to do next. On discovery, it is the property and its cost. On an inquiry, it is the property context, the message and the safe next step. On a provider screen, it is the listing status and what needs attention. Use alignment and space to distinguish groups. Reserve cards, borders, badges and shadows for a specific interaction or useful distinction.

| Role | Default | Use |
| --- | --- | --- |
| Canvas and content | `#FFFFFF` | White background with open spacing |
| Primary ink | `#222321` | Titles, labels and primary information |
| Secondary ink | `#5E605C` | Metadata and complete price terms |
| Quiet surface | `#F5F5F3` | Secondary controls and media fallback |
| Selected surface | `#E1E3DF` | Selected choices with stronger text and semantic state |
| Divider | `#E6E6E3` | Decorative separation only |
| Field boundary | `#858982` | Boundary against white, with stronger focus treatment |
| Forest | `#0E3B2E` | Wordmark, focus and existing actions outside phone Home |
| Copper | `#C47F56` | Existing architectural detail inside the mark |

Keep the logo artwork unchanged. Let the photography supply most of the color. Retain semantic feedback colors and accessible focus rings. Ivory and sage stay available for existing brand assets and legacy surfaces. Migrate a shared token only after checking all affected screens. Maintain at least 4.5 to 1 for regular text and 3 to 1 for essential control boundaries and indicators. Never rely on color alone.

Use the bundled Manrope for headings and DM Sans for controls and supporting text. Start phone section headings at 18–19, titles at 14 and amounts with their periods at 13 logical units. Preserve scaling, French accents, legible wrapping and a minimum 44 × 44 touch area. Use a 4-unit rhythm and 16–20 phone gutters.

### How the design adapts

| Surface | Primary content | Interaction |
| --- | --- | --- |
| Phone Home | Properties by public city and full XAF terms | Compact search, purpose choices, scrolling city rows |
| Results | Comparable property photos, prices and useful facts | Visible applied criteria, accessible filters, real sort and pagination |
| Property details | Gallery, complete price, fees, terms and public provider information | Reachable safe inquiry, reporting and gallery controls |
| Inquiries and messages | Property context, conversation and status | Clear actions, eligibility and error recovery |
| Account and provider workflows | Task, current state and next step | Labeled fields, inline errors and explicit confirmation |
| Wider layouts | The same information hierarchy with more context visible | Add columns or inline filtering when useful, preserve keyboard navigation |

These examples guide future work when the feature is in scope. They create no new routes or capabilities. Keep useful page structure on existing routes and leave unrelated surfaces alone.

### Reference for mobile discovery

Use the proposed view in `Pachi-Mobile-Discovery.html` for discovery and the approved `Pachi-Home-Card-Comparison.html` for the latest Home hierarchy. Compare screenshots of those views, the baseline and the candidate. Keep references private. Missing pixels leave visual fidelity pending owner review even when measurements pass.

Neutral Editorial A in `Pachi-Home-Card-Comparison.html` supersedes earlier phone Home treatments. Use a 99-unit wordmark, manual city or country and language controls, a left-aligned search pill and a separate 44-unit #242523 filter circle. Keep the 10-unit photo radius, 17-unit city headings, a functional plot shortcut when available and four equal destinations. A guest heart opens the protected handoff for that listing. With a secure account binding, a phone-verified member can save or remove directly. Confirm each change from the current account’s private Saved response. Never infer selection from a tap or expose a private session on the public feed.

Use the approved `Pachi-Immersive-Single-Listing-Concept.html` for phone detail. Compare the real reference, baseline and rendered screen. Lead with a full-width photo (303 units high at 390), accessible Back and heart, swipe, count and a full-screen viewer that restores focus. Follow the title and public location with regular 18-unit XAF pricing, the billing period or total and known facts. Show only plot area for land. Keep terms, provider evidence and reviews readable. Distinguish confirmed zero, loading and unavailable reviews. Explain that messaging and viewing continue in a protected web conversation. Opening a listing must never submit an inquiry.

Phone Home uses a white canvas through the top inset, a floating 52–54 unit search control and restrained charcoal actions. The selected purpose uses charcoal semibold text on #F0F0EE with a #D8D9D5 border and exposes its selected state. Keep the green logo. For paired cards at 390, use the compact 168 × 127 crop from the later Home comparison (Neutral Editorial A). The original Discovery archive shows taller photos. Follow each photo with a 14-unit semibold type and public area, a charcoal regular 13-unit amount with XAF and billing period or total, then quieter known facts. Show only plot area for land. Preserve text scaling and let long terms wrap.

- Start with a compact existing logo, a single white search control about 52–54 high and a purpose row. Use All, Rent, Buy and Short let with localized labels. Start fresh browsing on All by omitting the purpose parameter. Respect explicit deep links and previously applied filters.
- Open the Pachi search sheet in one tap. Keep purpose, city or municipality, property type and maximum XAF budget. Preserve validation, cancel, focus return, keyboard access and the existing results route.
- Use one heading per populated public city. Show two complete properties when space allows, with 10–12 between images, rounded corners of 10 and the compact crop scaled to the available width. Reveal the edge of a third only when one exists. A single listing may span the row.
- Group by the public city returned by the service. Preserve service order within a group, never pad a sparse group, and never replace a missing photo with a photo of another property. Keep the city link and access to all results. Avoid unsupported rankings, hearts, ratings and badges.
- Keep the full localized amount, XAF and the actual month, night or total together. Preserve long labels and periods. Keep real destinations only. Keep All listings accessible from Explore and move the language action to the mast.
- At 390 × 844 with default text, the prototype starts its first listing row at roughly 218 and shows four complete homes with prices in both languages. Compare using equivalent data, viewport and scroll position. Respect safe areas, text scaling and sparse inventory above pixel targets.

When local suggestions are enabled, ask permission for approximate city only. Offer manual city entry and a nationwide fallback without silently dropping explicit criteria. Never collect, log, transmit or retain precise coordinates. Keep public reviews visible on detail and distinguish confirmed zero from loading, unavailable and failed requests. Count only genuine eligible reviews from completed viewings.

The [Pachi UI skill](../../.agents/skills/pachi-premium-ui/SKILL.md) describes implementation and review. Approval covers the direction. Present the implemented screens separately for owner review.
