# T-Agent appearance

`/leads` and `/agent` share one Light/Dark preference. The top-bar switch writes the `tagent-theme` cookie; the server reads it before rendering. Dark is the default. Local storage synchronizes open tabs, and blocked local storage does not prevent cookie persistence.

The theme boundary owns the palette, forms, focus indicators, maps, charts and embedded tool styles. Public Bob and other products stay outside that boundary. Shared components use fallback colors when rendered outside T-Agent.

Existing Tailwind color utilities are mapped by `scripts/tagent-theme-colors.mjs`. Run it after adding color classes to T-Agent components. The build checks that the generated stylesheet is current. Layout utilities remain in the components; the compatibility stylesheet changes colors only.

## Verification

- `node tests/tagent-theme-palette.mjs`: checks normal text and filled-control contrast at 4.5:1 and input boundaries at 3:1.
- `node tests/property-intelligence/theme.mjs`: checks the route inventory in both themes at 390px and 1440px, with synthetic private lead, dossier, MLS capture, snap, scan and claim records. Also checks the research page and command menu at 320px, keyboard switching, reload persistence, cross-tab sync, public pricing/calculator and Bob isolation.
- `node tests/property-intelligence/native.mjs`: exercises native private research, owner/MFA gates, portfolio persistence, imports and conflicting edits.

Browser tests are deliberately fixed to the isolated databases on ports 55491 and 55492 and the local server on port 3094. They do not authenticate against production or acquire MLS records. The local server uses the synthetic `bob-test-only` auth secret and `owner-research-test@example.invalid` admin allowlist. Start it with the production build before running browser verification.

The unpublished `/agent/billma` share returns an expected 404 in the isolated database. The test records that state rather than treating it as a populated study. Real signed-in production records require a separate live session; the local fixtures verify the same compiled page components.

## Release verification — 2026-12-11

The local production build and TypeScript check passed. The route matrix completed 308 checks: 304 rendered-page checks across 77 route patterns/two themes/two widths, plus four expected unpublished-share 404 checks. No remaining page overflow or browser errors were recorded. The shifted-browser-clock hydration check and the native research/portfolio/access regression suite passed.

The final top-bar wrapping CSS was additionally applied to compiled screens for 16 focused checks at 768px and 1024px, all passing. `THEME_WIDTHS` and `THEME_PATHS` select those checks; `THEME_TABLET_CSS=1` is an explicit development-only option for applying that small pending stylesheet patch. Normal runs use only compiled assets. The production deployment recompiles the final stylesheet.

New theme modules and the top-bar/layout changes pass lint. A broader lint run also found pre-existing issues in older changed files (including explicit `any`, plain internal anchors and legacy React-hook rules); those were not represented as a clean repository-wide lint result.
