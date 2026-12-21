# Native seeker discovery (G3-I2)

Expo / React Native / Expo Router homepage, public search and listing details.
No native account, saved-listing, offline synchronization or provider mutations
are implemented in this slice. The server owns publication, freshness,
verification and media eligibility. Public requests omit credentials. Listing
details show the public provider name, narrow current claims and confirmation
date when supplied by the API; older responses remain supported.

Set `EXPO_PUBLIC_WEB_URL` to the trusted marketplace web origin to enable the
disclosed viewing/message handoff. HTTPS is required except for loopback HTTP;
credentials, paths, queries and fragments are rejected. The existing web flow
retains sign-in, phone, CSRF, idempotency and block checks; viewing requests start
from its conversation. No inquiry or viewing is submitted by the mobile card.
Without valid configuration, the controls are disabled with an explanation.

## Phone Home

Below 768 logical pixels the first screen shows a mixed public sample grouped
by city. All omits purpose. Rent, Buy and Short let request their respective
public feeds. A city opens the full results for that city and purpose. All
listings opens unfiltered results. Find a home edits a draft in a sheet. Close,
Escape or native back discards it. Only a validated search opens results.
The wider Home keeps its split search layout.

Use the proposed Pachi Mobile Discovery prototype and the
[design standard](../../docs/design/pachi-visual-identity.md#11-pachi-design-standard)
for review. Keep the private HTML and PDF outside the application. The synthetic
service honors Home’s six-item limit and defaults to two items for pagination.
The compact TEST cue on phone Home replaces the larger preview banner there.

## Interactive synthetic TEST review

From the repository root, with the pinned Node and pnpm versions installed:

```sh
pnpm install --frozen-lockfile
EXPO_PUBLIC_API_URL=http://localhost:8085/v1 EXPO_PUBLIC_REVIEW_MODE=synthetic-test \
  pnpm --filter @pachi/mobile exec expo export --clear --platform web --output-dir dist-test
PACHI_MOBILE_EXPORT_DIRECTORY=./dist-test pnpm --filter @pachi/mobile preview:test
```

Open <http://localhost:8085>, <http://localhost:8085/listings>, or
<http://localhost:8085/listings/00000000-0000-4000-8000-000000000151>.
Navigate normally; fixtures are served over HTTP without browser interception.
Every screen is labeled TEST and every invented listing title starts with TEST.
This loopback-only server is read-only, has no database or account adapter, and
serves only photographs assigned to the requested listing. Akwa keeps the
three approved shared views. Four original AI-generated TEST images under
`tests/fixtures/` depict the Molyko bedroom, Bokwango apartment, Bonamoussadi
house and Limbe balcony. They illustrate fictional properties only. The sale
fixture deliberately has no photographs. Fixture scripts and photographs stay
outside the app bundle. Stop this server before browser tests.

## Native development with the actual public API

```sh
EXPO_PUBLIC_API_URL=http://DEVICE_REACHABLE_HOST:3001/v1 \
  pnpm --filter @pachi/mobile start --lan
```

Replace `DEVICE_REACHABLE_HOST` with the development computer's reachable LAN
address. Open the CLI's QR connection using an Expo SDK 55 compatible client or
native development build. A physical device's `localhost` is the device itself.
Keep `EXPO_PUBLIC_REVIEW_MODE` unset for actual development inventory. Expo public
variables are bundled, so they must contain no secrets and require a rebuild
when changed. No localhost default or test-auth configuration is injected.

The live development API can legitimately return no eligible public listings.
Existing private drafts must stay private. Expo web connecting directly to an
API on another origin additionally requires that API's existing CORS policy;
the isolated same-origin TEST review above avoids changing that policy.

## Checks and evidence

```sh
pnpm --filter @pachi/mobile lint
pnpm --filter @pachi/mobile typecheck
pnpm --filter @pachi/mobile test
pnpm --filter @pachi/mobile build
PACHI_MOBILE_EXPORT_DIRECTORY=./dist-test pnpm --filter @pachi/mobile test:browser
```

The browser harness needs the Chromium shell installed through the web
workspace's existing Playwright dependency. It starts and stops its own TEST
server on 8085, opens fresh sessions, and saves screenshots plus its receipt in
`.local-dev/g3i2-native-browser/`. CI runs the same checks. Android/iOS exports
are bundle validation; Expo web browser checks do not establish physical-device,
VoiceOver or TalkBack acceptance. Owner visual approval and G3-wide acceptance
remain separate.
