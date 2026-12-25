# Pachi — Visual acceptance checklist

Use this for **every** Pachi UI feature PR. It is brief on purpose: visuals are accepted by observation and judgment, not by a long form.

## Before implementation

- Name the primary user, route and one decision/action the screen enables.
- Identify three deficiencies in the *previous rendered page* and how the redesign corrects them.
- Describe the desktop and phone composition and the content priority for each.
- Identify the real API fields, privacy boundaries and unsupported features; don't fabricate content.

## Current and future screens

- Compare the render to [the chosen Pachi design standard](../../../../docs/design/pachi-visual-identity.md#11-pachi-design-standard). Identify the first task a person can complete and the content visible before scrolling.
- Check white surfaces, legible charcoal text, restrained forest actions and the existing PACHI mark. Explain every large color block or decorative overlay. Preserve clearly differentiated success, caution and error states.
- Inspect the layout in context. Can a seeker compare prices, see fees, inspect a provider and find the safe action? Can a provider understand a status, recover from an error and continue without losing input? Test only workflows in scope.
- Match the platform. Treat a horizontal city row as an intentional interaction and a horizontally scrolling page as a defect. Check the screen with long localized copy, larger text, missing data and a visible keyboard.
- Distinguish approval of the design direction from evidence for this implementation. Record any departure, its reason and the screen capture that shows it.

## Phone discovery review

For Expo Home below 768 logical pixels, use the phone guidance in the UI skill and section 11 of the visual identity in place of the homepage hero check below. Keep the rest of the regression coverage. Compare the same listings at the same scroll positions in English and French.

- At 390 × 844, record where the first photo starts and count complete properties with prices visible above navigation. The reference shows four with adequate inventory at default text size. Compare like for like and explain any difference. At 320, inspect all price periods and long translations. Do not meet a density goal by reducing system text size.
- Capture resting Home, the selected purpose, search sheet, invalid budget, filtered results, no matches, single-property city, no photo, failed photo and recovery. Include a city with at least three distinct test properties to exercise horizontal scrolling.
- Verify All omits purpose, each other choice sends its actual value, and the city action preserves the intended query. Check opening and closing the sheet, keyboard focus, draft cancellation, reset, return from details, inventory changes and the language switch.
- Confirm the approved mark, white browsing background, charcoal captions and restrained use of forest. Explain anything that still resembles the old always-open form.
- Confirm only intentional rows scroll horizontally. Keep every caption and the last listing reachable above the bottom bar. Distinguish emulator and browser checks from device and screen-reader testing.

## Capture set

Use synthetic TEST data, label it accordingly, and capture these scenarios:

| Route | 1440 px | 768 px | 390 px | Exceptions |
|---|---|---|---|---|
| `/` | Navigation, listings, search | Search and first row | Search, purpose, cards | No inventory, API error |
| `/listings` | Filter rail, cards, sort | Reflow filters and grid | Filter control, listing card, applied state | No photo, invalid filter, zero results, cursor retry |
| `/listings/[id]` | Hero gallery, details, contact | Gallery and detail reflow | Gallery, metadata, sticky contact | Missing image, anonymous/blocked/phone-ineligible |

After meaningful visual changes, capture **a second set**; compare before and after rather than declaring success from a single screenshot.

## Check the visual details

- Is PACHI memorable and the custom architectural A recognizable at header and app-icon size?
- Can users identify **price, property type, location and action** in three seconds?
- Does the real photograph dominate appropriately, without stretched crops or fake photography?
- Does the page feel like a real estate product, not a form-builder template or admin panel?
- Are large empty spaces intentional, or simply unfinished layout?
- Does the desktop listing detail have a compact price/contact panel rather than a tiny detached button?
- Does mobile have first-class navigation/filtering/contact with no overlap or horizontal overflow?
- Are loading, no media, no results, errors and pending states visually deliberate?
- Are fonts, contrast, density and control shape consistent between pages?
- Are 'verified', reputation and urgency claims strictly supported by backend data?

## Functional hard stops

No merge if protected data leaks, private location appears, session/logout/phone checks break, blocked contact succeeds, reviews leak, pricing is inaccurate, pagination loses data, keyboard controls trap focus, touch targets are unusable, or synthetic TEST photos become public production inventory.

## Scoring and reporting

Record six simple scores (1–5) with one precise observation each: **Brand / Hierarchy / Photography / Density / Trust / Mobile**. Target >=4 each. Then list functional tests, exact screenshot paths, visual iteration count, unresolved gaps and a clear recommendation: **ready for owner review** or **revise again**. Only the owner can accept the aesthetic direction; the agent must not self-approve the PR solely from CI.
