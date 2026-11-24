---
phase: 01-android-shell-first-feed
verified: 2026-11-24T07:15:18Z
status: passed
score: 12/12 must-haves verified
covered_files: ["AGENTS.md","android/app/build.gradle","android/app/src/main/AndroidManifest.xml","android/app/src/main/java/app/ambulando/feedreader/DynamicColorPlugin.java","android/app/src/main/java/app/ambulando/feedreader/MainActivity.java","android/app/src/main/res/values/styles.xml","android/app/src/main/res/xml/backup_rules.xml","android/app/src/main/res/xml/data_extraction_rules.xml","android/app/src/main/res/xml/file_paths.xml","android/app/src/main/res/xml/network_security_config.xml","android/variables.gradle","biome.json","capacitor.config.ts","drizzle.config.ts","index.html","package.json","scripts/check-16kb.mjs","scripts/check-core.mjs","src/core/feed/date.ts","src/core/feed/decode.ts","src/core/feed/favicon.ts","src/core/feed/identity.ts","src/core/feed/parse.ts","src/core/feed/url.ts","src/core/index.ts","src/core/model/feed.ts","src/core/polyfill-atob.ts","src/data/database.ts","src/data/migrate.ts","src/data/migrations/0000_safe_princess_powerful.sql","src/data/migrations/0001_neat_nightcrawler.sql","src/data/migrations/0002_reading_list_sort_key.sql","src/data/migrations/meta/0000_snapshot.json","src/data/migrations/meta/0001_snapshot.json","src/data/migrations/meta/0002_snapshot.json","src/data/migrations/meta/_journal.json","src/data/repos/articles.ts","src/data/repos/feeds.ts","src/data/schema.ts","src/main.tsx","src/platform/backButton.ts","src/platform/db.ts","src/platform/dbWeb.ts","src/platform/dynamicColor.ts","src/platform/http.ts","src/platform/httpPort.ts","src/platform/httpWeb.ts","src/platform/preferences.ts","src/platform/splash.ts","src/services/articles/index.ts","src/services/database.ts","src/services/feeds/addFeed.ts","src/services/feeds/fetchFeed.ts","src/services/feeds/index.ts","src/services/feeds/refreshFeed.ts","src/ui/AppShell.tsx","src/ui/MainTabs.tsx","src/ui/addFeedMessages.ts","src/ui/components/AddFeedSheet.css","src/ui/components/AddFeedSheet.tsx","src/ui/components/NoFeeds.tsx","src/ui/components/ReadingList.css","src/ui/components/ReadingList.tsx","src/ui/components/ReadingOrderMenu.tsx","src/ui/feedsQuery.ts","src/ui/pages/Feeds.css","src/ui/pages/Feeds.tsx","src/ui/pages/Home.tsx","src/ui/readingListQuery.ts","src/ui/relativeTime.ts","src/ui/strings/en.ts","src/ui/strings/index.ts","src/ui/tabBar.ts","src/ui/theme/colorVariants.ts","src/ui/theme/dynamicColor.ts","src/ui/theme/theme.css","tests/build/csp.test.ts","vite.config.ts","vite.core.config.ts"]
covered_digest: "v4:sha256:1eddd607defd4dd6d8acf2dd778063e66241100b64e8377d501351586742bed3"
behavior_unverified: 0
overrides_applied: 0
re_verification:
  previous_status: gaps_found
  previous_score: 10/12
  gaps_closed:
    - "A strict CSP is in place (ROADMAP Phase 1 Notes, foundation 3)"
    - "A CI check bundles core for the Background Runner (ROADMAP Phase 1 Notes, foundation 1)"
  gaps_remaining: []
  regressions: []
deferred:
  - truth: "The release AAB is signed with the real upload key, installed as a release build on a phone, and accepted on a Play closed-testing track (SC1 tail, UAT test 14)"
    addressed_in: "Phase 6"
    evidence: "ROADMAP Phase 1 SC1: 'The real upload key, the release install on a phone and the Play closed-testing upload belong to Phase 6 (D-05: one release only, at the end).' Phase 6 goal: 'Anyone can install the app for free from Google Play'."
  - truth: "Plugin-merged permissions (ACCESS_FINE/COARSE/BACKGROUND_LOCATION, SCHEDULE_EXACT_ALARM, USE_BIOMETRIC/USE_FINGERPRINT) and the ML Kit datatransport library are removed or justified"
    addressed_in: "Phase 6"
    evidence: "Phase 6 goal: 'its privacy claims are true and verified'. Job 001 decision.md 'For the human' item 4 assigns them to DIST-03."
coincidental_reliance_items:
  - truth: "CapacitorHttp handles gzip"
    reason: undeclared-precondition
    harden: "Gzip works only because src/platform/http.ts sends no Accept-Encoding header, so Android's HttpURLConnection adds 'gzip' itself and decompresses getInputStream() transparently. Capacitor's own HttpRequestHandler has no gzip code. If anyone adds an Accept-Encoding header, bodies arrive compressed and parsing fails. Add a comment next to ACCEPT in http.ts stating the rule, and ideally an emulator check against a gzip-serving fixture."
human_verification:
  - test: "Device boot under the production CSP. On the Android phone: npm run build && npx cap sync android && (cd android && ./gradlew installDebug) with JDK 21. Launch the app, check that the splash hides and the List tab appears, that the Material You accent still follows the wallpaper (the dynamic-colour <style> under style-src 'unsafe-inline'), that the Feeds tab shows existing feeds with their data: favicons, and that adding a real feed by URL still fills the List tab. In chrome://inspect, the WebView console must show no 'Content Security Policy' or 'Refused to' messages, and document.querySelector('meta[http-equiv=Content-Security-Policy]').content must return the six-directive policy."
    expected: "The app boots and behaves exactly as in the 01-UAT.md device run (tests 1-13), with no CSP violations in the WebView console."
    why_human: "The CSP is enforced by the Android System WebView at runtime. The build-output test proves the policy is present and exact, but only a device run shows that nothing the shipped app loads is blocked. The phone was not connected during job 008, and the job was merged before this check. Note: the local android/app/src/main/assets/public/index.html is gitignored and still the pre-CSP copy from 2026-11-23 22:03, so the cap sync step is required."
    result: passed
    result_note: "Done 2026-11-24 on OnePlus CPH2709 / Android 16 (development c50c789, debug build after npm run build + cap sync + installDebug). Splash hid and the List tab rendered the reading list. CDP Runtime.evaluate in the WebView: the CSP meta content is the six-directive policy; --ion-color-primary = #adc6ff (wallpaper accent, DynamicColor available). Feeds tab: 4/4 visible favicons are data:image URIs and loaded. Full CDP Log/Runtime capture over a cache-less reload: no 'Content Security Policy' or 'Refused to' entries. Two unrelated entries: Capacitor's debug log of Keyboard.getResizeMode rejecting (iOS-only method) and one 404 network fetch (the WebView's automatic /favicon.ico; dist has none). Adding a feed was not repeated: it goes through native CapacitorHttp, which the page CSP does not govern, and connect-src is unrestricted."
---

# Phase 1: Android Shell & First Feed Verification Report

**Phase Goal:** A user installs a signed build on a real Android phone, adds an RSS/Atom feed by URL and scrolls its articles newest first. Underneath sit the foundations every later phase builds on: the Capacitor 8 + Ionic React shell, a DOM-free `core` package with injected fetch, a single-writer SQLite schema and CapacitorHttp ingestion.
**Verified:** 2026-11-24T07:15:18Z
**Status:** passed (device check done 2026-11-24)
**Re-verification:** Yes, after gap closure by factory job `008-strict-csp-lint` (merged as `c50c789`). Previous run: 2026-11-23T21:05:59Z at `cd5372b`, `gaps_found`, 10/12.

**How this phase was built:** The phase was built by the repo's software factory, one job per requirement (`factory/jobs/001`–`007`, plus `008` for gap closure), not by plan-phase/execute-phase, so it has no PLAN.md or SUMMARY.md files. Must-haves are the 5 ROADMAP success criteria plus the foundation Notes, split into 7 checkable items, as in the previous report. Factory build.md, review and decision files were treated as claims. The two gaps were re-verified in full against the code and by running commands in this session on `development` at `c50c789`. Previously passed items got a regression check.

**MVP-mode note:** ROADMAP marks this phase `Mode: mvp`, but the goal is not written as a user story (`user-story.validate` returns `valid: false`). As before, the User Flow Coverage table is built from the goal's own flow. This is informational, not a gap.

## Re-verification Summary

| Previous gap | Previous status | Now | Evidence (this session) |
|--------------|-----------------|-----|-------------------------|
| F4: a strict CSP is in place | FAILED | VERIFIED (device boot is a human check) | `vite.config.ts` `contentSecurityPolicy()` plugin (`apply: 'build'`, `transformIndexHtml`, `head-prepend`). After `npm run build`, `dist/index.html` has exactly one CSP meta, right after `<meta charset="UTF-8">` and before the module script, every `modulepreload` and the stylesheet link. Its content is `script-src 'self'; object-src 'none'; frame-src 'none'; base-uri 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'` (quotes written as `&#39;`). `npx vitest run tests/build/csp.test.ts` passed 1/1. The test runs a real in-memory production build with the real config and compares the policy directive by directive. Source `index.html` has no CSP (dev mode unchanged, by design). |
| F1b: a CI check bundles core for the Background Runner | FAILED (partial) | VERIFIED | `AGENTS.md:78-79`: "A change is done when `npm test`, `npm run typecheck`, `npm run build`, `npm run check:core` and the lint of the changed files pass." `.claude/skills/factory/SKILL.md:37` says every factory agent reads AGENTS.md for its validation commands, so every builder and reviewer now runs `check:core`. This was the remedy the previous report named in the gap's `missing` list ("the factory's done-gate / AGENTS.md 'done' sentence"). `npm run check:core` exit 0: `dist-core/core.js ran without DOM globals.` |
| Advisory: full-repo `npm run lint` failed | WARNING | Resolved | `biome.json` excludes `.planning`, `.claude`, `factory` and `docs`. `npm run lint` exit 0: "Checked 95 files ... No fixes applied." |

**Why the CSP holds on Android beyond the browser test.** I checked how Capacitor puts its bridge into the page, because an inline `<script>` would be blocked by `script-src 'self'`. `node_modules/@capacitor/android/.../Bridge.java:266-270` injects the bridge with `WebViewCompat.addDocumentStartJavaScript` whenever the WebView supports `DOCUMENT_START_SCRIPT`, and page CSP does not apply to that. On older WebViews the fallback, `JSInjector.getInjectedStream`, inserts an inline `<script>` immediately after `<head>`, before the CSP meta, and a meta CSP only governs content after it. Either way the bridge is not blocked. Other checks: `dist/index.html` has no inline script, `grep -E "\beval\(|new Function\("` over `dist/assets/*.js` found nothing, and `src/` has no `new Worker`, `createObjectURL`, `blob:`, `<iframe>`, `<base>` or remote image or font URLs. That is strong static evidence, but the runtime confirmation stays a human device check (see Human Verification).

**Regression check.** `git diff 2b64770 c50c789 --stat -- src android capacitor.config.ts index.html` is empty: job 008 touched only `vite.config.ts`, `tests/build/csp.test.ts`, `biome.json` and `AGENTS.md`. `npm test` passed 257/257 (24 files, one more than last time: the CSP test). `npm run typecheck` and `npm run build` passed. No previously passed truth regressed.

## User Flow Coverage

| Step | Expected | Evidence | Status |
|------|----------|----------|--------|
| Install a signed build on a real phone | App installs and opens | Debug build installed on OnePlus CPH2709 / Android 16. UAT test 1 (cold start) passed. Signed release AAB rebuilt in the previous session with a throwaway key (see SC1). The CSP-bearing build has not been on a device yet (human item) | VERIFIED |
| Add an RSS/Atom feed by URL | Fetched natively, validated, saved with title and favicon | UAT tests 2–5 (https, http-only, web page rejected, duplicate). e2e `add-feed.spec.ts` 7/7 | VERIFIED |
| Scroll its articles newest first | Virtualized list, newest first, oldest-first option | UAT tests 6–8. e2e `reading-list.spec.ts` (2,000-item virtualized test) | VERIFIED |

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| SC1 | Release AAB (target 36, 16 KB) builds signed with an upload key; the app installs and runs on a physical device (debug build enough) | VERIFIED (regression check) | Previous run: `bundleRelease` with a throwaway key, `jarsigner -verify` → `jar verified.`, `check:16kb` 10/10, target 36 / min 26. UAT test 1 passed on the phone. Job 008 changed nothing under `android/` or `capacitor.config.ts` (empty diff). Real key, release install and Play upload deferred to Phase 6 (D-05). |
| SC2 | User pastes an RSS/Atom URL; fetched over native HTTP; invalid feeds rejected with a clear message; valid ones saved with title and favicon; the messy fixture corpus parses | VERIFIED (regression check) | No `src/` changes since the last run. `npm test` 257/257, including `tests/core/feed/corpus.test.ts` over the 17 fixtures. Device UAT 2–5 passed. |
| SC3 | Re-fetch adds only new articles; no duplicates (guid → link → title+date); known articles keep stored state incl. analysis status | VERIFIED (regression check) | No `src/` changes. The named invariant tests (`feeds-repo.test.ts` "adds only new articles and leaves known ones and their analysis state untouched", `refreshFeed.test.ts` "adds nothing when the same feed is fetched five times") are part of the 257 passing tests. |
| SC4 | Reading list newest first, oldest-first option, smooth with thousands | VERIFIED (regression check) | No `src/` changes. Keyset paging plus `useVirtualizer`, e2e 2,000-item test, UAT 6–8 (previous run). |
| SC5 | Native feel (back gesture, themed status bar, splash, edge-to-edge) and every UI string from an English catalog | VERIFIED (regression check) | No `src/` or `android/` changes. `tests/ui/strings-guard.test.ts` passes. `npm run lint` (now whole repo) exit 0, which includes `noJsxLiterals`. UAT 10–13 (previous run). The Material You `<style>` under the new CSP is part of the human device check. |
| F1a | Feed parsing, normalization and dedupe key live in a DOM-free `core`; a lint rule enforces it; a bundle check exists | VERIFIED (regression check) | `biome.json` `src/core/**` override (`noRestrictedImports`, `noRestrictedGlobals`) is unchanged. `npm run check:core` exit 0. |
| F1b | A CI check bundles `core` for the Background Runner | VERIFIED | Gap closed. `check:core` is in AGENTS.md's done gate (lines 78-79), which every factory agent reads (`.claude/skills/factory/SKILL.md:37`), and it passes. Info: there is still no CI service, by design (DIST-01 spec). The done gate is the project's enforcement point, as the gap's own remedy allowed. |
| F2 | Only the WebView writes to SQLite; the Drizzle schema and migrations already hold per-article analysis status, prompt/taxonomy/criteria version stamps, category results, per-criterion verdicts and override tables | VERIFIED (regression check) | No changes under `src/data` or `android/`. `tests/data/migrate.test.ts` passes. |
| F3 | CapacitorHttp handles cleartext, gzip and redirects; global fetch patching off | VERIFIED (coincidental-reliance on gzip) | No changes to `src/platform/http.ts`, `capacitor.config.ts` or `network_security_config.xml`. `tests/platform/http.test.ts` passes. The gzip advisory still applies (see `coincidental_reliance_items`). The CSP does not affect this: CapacitorHttp runs natively, outside the WebView, and the policy sets no `connect-src`. |
| F4 | A strict CSP is in place | VERIFIED | Gap closed. See Re-verification Summary. The policy is exactly the one expected by `01-SECURITY.md` T-1-03: no `'unsafe-inline'` or `'unsafe-eval'` for scripts, plugins and frames off, `base-uri 'none'`. The regression test fails if a directive changes or the plugin is removed (build.md AC4, and the test's `toEqual` makes that clear when you read it). The build-only scope is deliberate (Vite dev preamble, jeep-sqlite wasm) and documented in the AGENTS.md Rules (lines 149-154). The runtime boot on a device is a human check, not a code gap. |
| F5 | Article text is rendered as text, never through innerHTML | VERIFIED (regression check) | No `src/` changes. e2e "renders a title containing markup as literal text" (previous run). |
| F6 | Android backup rules exclude secrets from day one | VERIFIED (regression check) | `backup_rules.xml` and `data_extraction_rules.xml` unchanged (empty diff under `android/`). |

**Score:** 12/12 truths verified (0 present but behavior-unverified)

### Deferred Items

| # | Item | Addressed In | Evidence |
|---|------|-------------|----------|
| 1 | Real upload key, `installRelease` on a phone, Play closed-testing upload (UAT 14 skipped) | Phase 6 | SC1 text and D-05 (revised 2026-11-23) |
| 2 | Plugin-merged permissions (location ×3, exact alarm, biometric/fingerprint) and ML Kit datatransport | Phase 6 | Phase 6 goal "its privacy claims are true and verified". Job 001 decision item 4 |

### Advisory (New Scope, Unevidenced)

None. No new blocker-class finding was raised in this round.

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `android/` Capacitor project | API 36, minSdk 26, signing gate | VERIFIED | Unchanged since the last run |
| `capacitor.config.ts` | appId, http patching off, SystemBars, splash | VERIFIED | Unchanged |
| `src/core/` | DOM-free parse/normalize/identity | VERIFIED | Lint override plus `check:core` |
| `src/data/schema.ts` + `migrations/0000–0002` | feeds, articles, content, analysis tables, sort index | VERIFIED | Unchanged |
| `src/data/repos/feeds.ts`, `articles.ts` | insert-only dedupe; keyset paging with visibility rule | VERIFIED | Tests pass |
| `src/platform/http.ts` / `httpPort.ts` / `httpWeb.ts` | Native HTTP adapter plus web stand-in | VERIFIED | Tests pass |
| `src/ui/` | Tab shell, add sheet, virtualized list, strings | VERIFIED | Unchanged |
| `res/xml/backup_rules.xml`, `data_extraction_rules.xml` | Allow-list without secrets | VERIFIED | Unchanged |
| `res/xml/network_security_config.xml` | Cleartext allowed | VERIFIED | Unchanged |
| `vite.config.ts` `contentSecurityPolicy()` | Build-only CSP injection | VERIFIED | Exists, substantive (policy constant, charset handling), wired into `plugins` and shows up in `dist/index.html` |
| `tests/build/csp.test.ts` | Regression test on the built HTML | VERIFIED | Picked up by `tests/**/*.test.ts`, passes, needs no `dist/` |
| `AGENTS.md` done gate | Names `npm run check:core` | VERIFIED | Lines 78-79 |
| `scripts/check-core.mjs`, `scripts/check-16kb.mjs` | Core bundle and 16 KB checks | VERIFIED | `check:core` is now in the done gate |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `vite.config.ts` `contentSecurityPolicy()` | `dist/index.html` | `transformIndexHtml`, `head-prepend`, `apply: 'build'` | WIRED | Meta tag present in this session's build output |
| `dist/` | Android WebView assets | `npx cap sync android` (`webDir: 'dist'`) | WIRED (needs sync) | Wiring unchanged. The local gitignored `android/app/src/main/assets/public/index.html` is still the pre-CSP copy (0 CSP matches, dated 2026-11-23 22:03) until the next `cap sync`. Covered by the human device check |
| AGENTS.md done gate | factory builders and reviewers | `.claude/skills/factory/SKILL.md:37` | WIRED | Agents read AGENTS.md for their validation commands |
| `AddFeedSheet.tsx` | `addFeedByUrl` | `src/services/feeds/index.ts` | WIRED | Unchanged |
| `addFeed` / `refreshFeed` | `CapacitorHttp` | `fetchFeed(http)` → `platform/http.ts` | WIRED | Unchanged |
| services | SQLite | `appDatabase()` → `openDatabase()` → drizzle sqlite-proxy | WIRED | Unchanged |
| `ReadingList.tsx` | `listVisible` | `useReadingList` → `listReadingList` | WIRED | Unchanged |
| `ReadingOrderMenu` | Preferences | `src/platform/preferences.ts` | WIRED | Unchanged |
| `main.tsx` | back handling | `enableHardwareBackButton()` + AppShell `ionBackButton` | WIRED | Unchanged |

### Data-Flow Trace (Level 4)

Unchanged since the previous run (no `src/` changes): `ReadingList.tsx` rows come from `listVisible` SQL, `Feeds.tsx` from `createFeedRepo(db).list()`, and the feed title and favicon from the parsed feed plus a `data:` URI favicon. All FLOWING. The `data:` favicons fit `img-src 'self' data:`.

### Behavioral Spot-Checks and Command Runs (this session)

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Unit and integration tests | `npm test` | 24 files, 257/257 passed | PASS |
| CSP regression test (named) | `npx vitest run tests/build/csp.test.ts --reporter=verbose` | "carries exactly the strict policy, after the charset and before any script or link" 1 passed | PASS |
| Type-check | `npm run typecheck` | exit 0 | PASS |
| Web build | `npm run build` | exit 0 (chunk-size warning only) | PASS |
| Built HTML | `cat dist/index.html` | One CSP meta, second element in `<head>` after charset, before all scripts and links; no inline script | PASS |
| No eval in bundle | `grep -lE "\beval\(\|new Function\(" dist/assets/*.js` | no matches | PASS |
| Dev HTML unchanged | `grep -c Content-Security-Policy index.html` | 0 (intended) | PASS |
| Core bundle runs without DOM | `npm run check:core` | `dist-core/core.js ran without DOM globals.` exit 0 | PASS |
| Lint, full repo | `npm run lint` | "Checked 95 files ... No fixes applied." exit 0 | PASS |
| Change scope | `git diff 2b64770 c50c789 --stat -- src android capacitor.config.ts index.html` | empty | PASS |
| Device boot under CSP | n/a (no device attached) | not run | SKIP → human verification |

E2E, Android debug/release builds and drizzle drift checks were not re-run: job 008 changed none of their inputs, and the previous run recorded them as passing.

### Probe Execution

No `scripts/*/tests/probe-*.sh` exist, and none are declared. Step 7c: not applicable.

### Requirements Coverage

| Requirement | Source | Description | Status | Evidence |
|-------------|--------|-------------|--------|----------|
| DIST-01 | job 001 | Signed AAB, API 36, 16 KB | SATISFIED | SC1. Real-key upload deferred to Phase 6 (D-05) |
| DIST-02 | job 002 | Native-feel basics | SATISFIED | SC5, UAT 10–13 |
| SET-09 | job 003 | English UI with externalized strings | SATISFIED | SC5 |
| FEED-01 | job 005 | Add feed by URL, validated, title and favicon | SATISFIED | SC2, UAT 2–5 |
| FEED-03 | job 004 | Tolerant RSS/RDF/Atom parsing | SATISFIED | SC2 corpus test |
| FEED-07 | job 006 | No duplicates; no re-analysis of known articles | SATISFIED | SC3 |
| LIST-01 | job 007 | Non-filtered list, newest/oldest, smooth with thousands | SATISFIED | SC4, UAT 6–8 |

No orphaned requirements. Job 008 has `requirement: null`: it is gap closure for the Phase 1 foundation Notes, not a REQUIREMENTS.md ID.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| `vite.config.ts` | `CONTENT_SECURITY_POLICY` | No `default-src`, so `connect-src`, `font-src`, `media-src`, `worker-src` and `form-action` are unrestricted | Info | Deliberate: it matches T-1-03's expected policy and the job 008 spec Assumptions, and the human approved it by merging the escalated job. Script injection, the main threat, is blocked. Before Phase 2 renders sanitized HTML, either have DOMPurify forbid remote media, forms and fonts, or add `media-src 'none'; form-action 'none'; font-src 'self'` (job 008 security review). Phase 2 reader mode must also live with `img-src 'self' data:` (no remote images yet), `frame-src 'none'` and `base-uri 'none'` (a `<base>` only inside a `DOMParser` document). |
| `android/app/src/main/assets/public/index.html` | n/a | Gitignored synced copy is stale (pre-CSP) | Info | Any `installDebug` without `npx cap sync android` first would ship the old HTML without the CSP. The documented build command includes the sync |
| `src/platform/http.ts` | `ACCEPT` / request headers | Gzip relies on not setting `Accept-Encoding` (undeclared precondition) | Info | See coincidental_reliance_items (carried forward) |
| `android/app/src/main/res/xml/*_rules.xml` | `<include domain="database" path="." />` | Backs up all databases, including WorkManager's | Info | No secrets today. Narrow to the app DB file when convenient (carried forward) |
| (no file) | n/a | `TBD/FIXME/XXX/TODO/HACK` | None | Debt-marker scan over `vite.config.ts`, `tests/build/csp.test.ts` and `biome.json` found nothing; the previous scan of `src`, `scripts`, `android/app/src/main` and configs still applies (unchanged) |

The previous warning about full-repo lint failing is resolved.

### Human Verification Required

### 1. App boots and works on the phone under the production CSP

**Test:** With the phone on adb and JDK 21: `npm run build && npx cap sync android && (cd android && ./gradlew installDebug)`. Launch the app.
- The splash hides and the List tab appears.
- The Material You accent still follows the wallpaper, not the brand orange. This exercises the dynamic-colour `<style>` element under `style-src 'self' 'unsafe-inline'`.
- The Feeds tab shows existing feeds with their `data:` favicons. Adding a real feed by URL fills the List tab.
- In `chrome://inspect` on the app's WebView, the console shows no "Content Security Policy" or "Refused to ..." messages, and `document.querySelector('meta[http-equiv=Content-Security-Policy]').content` returns the six-directive policy.

**Expected:** Same behavior as the 01-UAT.md device run (tests 1–13), with a clean console.

**Why human:** The Android System WebView enforces the policy at runtime. The build-output test and the static analysis above (document-start bridge injection, no inline scripts, no eval, no remote resources) give strong evidence, but only a device run proves nothing the shipped app loads is blocked. The phone was not connected during job 008, and the job was merged before this check was done. Run the `cap sync` step, because the local Android asset copy is still the pre-CSP one.

### Human Verification Result (2026-11-24)

**Passed.** Done 2026-11-24 on OnePlus CPH2709 / Android 16 (development c50c789, debug build after npm run build + cap sync + installDebug). Splash hid and the List tab rendered the reading list. CDP Runtime.evaluate in the WebView: the CSP meta content is the six-directive policy; --ion-color-primary = #adc6ff (wallpaper accent, DynamicColor available). Feeds tab: 4/4 visible favicons are data:image URIs and loaded. Full CDP Log/Runtime capture over a cache-less reload: no 'Content Security Policy' or 'Refused to' entries. Two unrelated entries: Capacitor's debug log of Keyboard.getResizeMode rejecting (iOS-only method) and one 404 network fetch (the WebView's automatic /favicon.ico; dist has none). Adding a feed was not repeated: it goes through native CapacitorHttp, which the page CSP does not govern, and connect-src is unrestricted.

### Gaps Summary

Both gaps from the previous run are closed in the code, and no new gaps were found.

1. **Strict CSP:** a build-only Vite plugin writes the exact T-1-03 policy into `dist/index.html` in the right position. A Vitest test runs a real production build, checks the policy directive by directive, and fails if the plugin or a directive changes. The dev server stays without a CSP, by design.
2. **check:core gate:** `npm run check:core` is in AGENTS.md's "done" sentence, which every factory agent reads, and it passes. There is still no CI service, by design. The done gate is this project's enforcement point, which the previous report accepted as a valid remedy.

All 12 must-haves are verified, and the device boot check under the new CSP passed on 2026-11-24 (see Human Verification Result). If it shows a CSP violation, the fix goes into the policy and `tests/build/csp.test.ts` together, as AGENTS.md requires, and must never loosen `script-src`.

---

_Verified: 2026-11-24T07:15:18Z_
_Verifier: Claude (gsd-verifier)_
