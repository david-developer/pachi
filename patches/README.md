# Reviewed dependency patches

These pnpm patches preserve the installed parent versions. The lockfile pins their
hashes; `pnpm-workspace.yaml` records each dependency edge removed or updated.
Removing an edge is valid only together with its source backport and regressions.
No package version or advisory metadata is falsified.

| Patch | Upstream source | Adaptation |
| --- | --- | --- |
| `@expo/config@12.0.14` and `@expo/config@55.0.21` | [Expo #52602](https://github.com/expo/expo/pull/52602), commit `1e2f968cc38fb9535017e303d675bf14bab3231f` | Complete `mergeConfig.ts` compiled with existing TypeScript 5.9.2 to CommonJS/ES2022; replace all three deepmerge call sites in each installed version, protect inherited plugin lookup and null-prototype inputs, apply all four serializer protections. |
| `@expo/fingerprint@0.16.5` | [Expo #53091](https://github.com/expo/expo/pull/53091), commit `3262acd70f4614edf6c6a23ef7927802bf6bc172` | Backport filesystem `.gitignore` discovery and deterministic parent-first sorting; remove the only glob import. A separate local adapter in `build/utils/Path.js` preserves the tested v10 ignore cases on minimatch 11.0.25. |
| `@expo/cli@55.0.11` | [Published CLI](https://registry.npmjs.org/@expo%2fcli/55.0.11) | Local change to `anyMatchAsync`. Iterate until the first result using glob 15, preserving empty results, errors and caller cancellation. |
| `test-exclude@6.0.0` | [Published test-exclude](https://registry.npmjs.org/test-exclude/6.0.0) | Use glob's promise API and its sync method directly. |
| `rimraf@3.0.2` | [Published rimraf](https://registry.npmjs.org/rimraf/3.0.2) | Bridge glob's promise to the original callback and retain brace detection for both methods. |
| `query-string@7.1.3` | [Original query-string consumer](https://github.com/sindresorhus/query-string/blob/v7.1.3/index.js) and authenticated decode-uri-component 0.5.1 | Adapt only callable/default export selection for CommonJS/ESM interoperability. No decoding algorithm change. |
| `css-select@5.2.2` | [Published css-select](https://registry.npmjs.org/css-select/5.2.2), [domutils 3 re-export](https://github.com/fb55/domutils/blob/v3.2.2/src/index.ts) and [domhandler predicate](https://github.com/fb55/domhandler/blob/v5.0.3/src/node.ts) | Local adaptation for both CommonJS and ESM. Restore only `isTag` from the existing domhandler dependency on the default adapter. Keep traversal on domutils 4.1.2 outside the declared ^3.0.1 range. Preserve the SVG custom adapter. Remove with an upstream compatible chain after running `scripts/security-css-select.test.mjs`, SVG rendering and Expo regressions. |

The installed config versions predate upstream's separate updates-array deduping
behavior. Their existing array concatenation semantics remain unchanged; the new
merger includes upstream's optional array-merger support without introducing new
call sites. Unrelated SDK58/platform/import changes are not backported.

Modified emitted files drop their stale source-map reference. Original map payloads
are unchanged package contents and are not executable dependency paths. The new
merger source is traceable to the immutable upstream commit above.

## Glob 15.0.14 and YAML patch updates

Glob 15.0.14 requires minimatch ^11.0.26 and path-scurry ^4.1.5.
Only glob gets matcher 11.0.26. Fingerprint and TypeScript-ESLint stay on
11.0.25 with the existing adapters. The Expo toolchain tests cover these paths.
Redocly openapi-core 1.34.20 pins js-yaml 4.3.2 exactly. The 4.3.3 patch
therefore exceeds its declaration. Verify parsing and contract generation
before changing this resolution.

## December 17 security maintenance

The [glob ignore advisory](https://github.com/isaacs/node-glob/security/advisories/GHSA-ph72-6qx5-m2gq)
requires glob 15.0.5. The scoped Expo, React Native, codegen, test-exclude and
rimraf resolutions use that release with path-scurry 4.1.2. The fingerprint
filesystem backport still removes its glob dependency entirely.

The SDK 55 release still requests minimatch 10. The reviewed fingerprint,
TypeScript-ESLint and glob paths now use [minimatch 11.0.25](https://github.com/isaacs/minimatch/tree/055bd26ce7b7492db6f2280928607100df60e3df).
The local fallback runs only after an extglob misses on an empty, trailing-slash
or dot-segment path. It uses the maintained matcher for alternatives and preserves
ordered negation. No old regular-expression engine is retained. The removed
`makeRe` API has no call site in fingerprint. Tests exercise the SDK's actual
matcher, plugin inclusion, ignore rules, directory pruning and repeatability.
The comparison corpus covers project patterns and selected edge cases. Arbitrary
third-party patterns and native Windows execution are outside that evidence.

Before removing a patch, require an official compatible parent release containing
the complete change, actual resolution verification, config/plugin/prototype,
glob/cancellation, fingerprint, SDK export and relevant application regressions.
The security tests in `scripts/security-{decode,deepmerge,expo-toolchain,smithy}-*.mjs`
exercise the installed consumers; the engineering handoff identifies current
verification evidence and remaining blockers.
