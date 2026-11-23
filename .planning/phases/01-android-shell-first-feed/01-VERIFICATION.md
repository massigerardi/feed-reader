---
phase: 01-android-shell-first-feed
verified: 2026-11-23T21:05:59Z
status: gaps_found
score: 10/12 must-haves verified
covered_files: ["android/app/build.gradle","android/app/src/main/AndroidManifest.xml","android/app/src/main/java/app/ambulando/feedreader/DynamicColorPlugin.java","android/app/src/main/java/app/ambulando/feedreader/MainActivity.java","android/app/src/main/res/values/styles.xml","android/app/src/main/res/xml/backup_rules.xml","android/app/src/main/res/xml/data_extraction_rules.xml","android/app/src/main/res/xml/file_paths.xml","android/app/src/main/res/xml/network_security_config.xml","android/variables.gradle","biome.json","capacitor.config.ts","drizzle.config.ts","index.html","package.json","scripts/check-16kb.mjs","scripts/check-core.mjs","src/core/feed/date.ts","src/core/feed/decode.ts","src/core/feed/favicon.ts","src/core/feed/identity.ts","src/core/feed/parse.ts","src/core/feed/url.ts","src/core/index.ts","src/core/model/feed.ts","src/core/polyfill-atob.ts","src/data/database.ts","src/data/migrate.ts","src/data/migrations/0000_safe_princess_powerful.sql","src/data/migrations/0001_neat_nightcrawler.sql","src/data/migrations/0002_reading_list_sort_key.sql","src/data/migrations/meta/0000_snapshot.json","src/data/migrations/meta/0001_snapshot.json","src/data/migrations/meta/0002_snapshot.json","src/data/migrations/meta/_journal.json","src/data/repos/articles.ts","src/data/repos/feeds.ts","src/data/schema.ts","src/main.tsx","src/platform/backButton.ts","src/platform/db.ts","src/platform/dbWeb.ts","src/platform/dynamicColor.ts","src/platform/http.ts","src/platform/httpPort.ts","src/platform/httpWeb.ts","src/platform/preferences.ts","src/platform/splash.ts","src/services/articles/index.ts","src/services/database.ts","src/services/feeds/addFeed.ts","src/services/feeds/fetchFeed.ts","src/services/feeds/index.ts","src/services/feeds/refreshFeed.ts","src/ui/AppShell.tsx","src/ui/MainTabs.tsx","src/ui/addFeedMessages.ts","src/ui/components/AddFeedSheet.css","src/ui/components/AddFeedSheet.tsx","src/ui/components/NoFeeds.tsx","src/ui/components/ReadingList.css","src/ui/components/ReadingList.tsx","src/ui/components/ReadingOrderMenu.tsx","src/ui/feedsQuery.ts","src/ui/pages/Feeds.css","src/ui/pages/Feeds.tsx","src/ui/pages/Home.tsx","src/ui/readingListQuery.ts","src/ui/relativeTime.ts","src/ui/strings/en.ts","src/ui/strings/index.ts","src/ui/tabBar.ts","src/ui/theme/colorVariants.ts","src/ui/theme/dynamicColor.ts","src/ui/theme/theme.css","vite.config.ts","vite.core.config.ts"]
covered_digest: "v4:sha256:e699b3e5e30dcffcd4c0b4a95477298b9099b70aa45f01aaa2b8ee4fbc9d5992"
behavior_unverified: 0
overrides_applied: 0
gaps:
  - truth: "A strict CSP is in place (ROADMAP Phase 1 Notes, foundation 3; CONTEXT phase boundary: 'a CSP and backup rules')"
    status: failed
    reason: "There is no Content-Security-Policy anywhere in the app. index.html has no CSP meta tag, and no other file outside node_modules contains 'Content-Security-Policy'. Security reviewers of jobs 001, 002 and 005 each flagged it as missing and pointed to a later job. No job was ever assigned to it, and no later ROADMAP phase lists CSP in its goal or success criteria (Phase 2 SC4 covers HTML sanitization only), so it cannot be deferred."
    artifacts:
      - path: "index.html"
        issue: "No <meta http-equiv=\"Content-Security-Policy\">. The WebView exposes the Capacitor native bridge with no script-src restriction."
    missing:
      - "Add a strict CSP to the production index.html: at least default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'self'; frame-src 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline' (Ionic and applyDynamicColor inject inline styles, per job 002's security review)."
      - "Keep the Vite dev server working. Dev mode injects an inline React-refresh preamble, and jeep-sqlite needs wasm, so emit the CSP for the production build only (for example a small Vite transformIndexHtml plugin with apply: 'build'), or add 'wasm-unsafe-eval' plus a dev-only relaxation."
      - "Add a regression check, for example a Playwright or build-output test that asserts the CSP meta tag is present in dist/index.html and that the app starts without CSP violations."
  - truth: "A CI check bundles core for the Background Runner (ROADMAP Phase 1 Notes, foundation 1)"
    status: partial
    reason: "The check exists and passes: npm run check:core bundles src/core as an IIFE and runs it in a bare node:vm context ('dist-core/core.js ran without DOM globals.'). But the repo has no CI (no .github/ or any other pipeline), and check:core is not part of the AGENTS.md 'done' gate (test, typecheck, build, lint). It runs only when a factory builder or reviewer chooses to run it. DIST-01's spec put 'CI pipelines' out of scope, and the user approved that job, but no formal override covers the ROADMAP wording. This can be closed with an override (see the report) or by wiring check:core into an automated gate."
    artifacts:
      - path: "scripts/check-core.mjs"
        issue: "Exists and works, but nothing runs it automatically"
      - path: "AGENTS.md"
        issue: "Its 'A change is done when...' sentence omits npm run check:core"
    missing:
      - "Either add check:core to an automated gate (a CI workflow, or the factory's done-gate / AGENTS.md 'done' sentence), or record an override accepting the npm script as Phase 1's 'CI check'."
deferred:
  - truth: "The release AAB is signed with the real upload key, installed as a release build on a phone, and accepted on a Play closed-testing track (SC1 tail, UAT test 14)"
    addressed_in: "Phase 6"
    evidence: "ROADMAP Phase 1 SC1: 'The real upload key, the release install on a phone and the Play closed-testing upload belong to Phase 6 (D-05: one release only, at the end).' Phase 6 goal: 'Anyone can install the app for free from Google Play'."
  - truth: "Plugin-merged permissions (ACCESS_FINE/COARSE/BACKGROUND_LOCATION, SCHEDULE_EXACT_ALARM, USE_BIOMETRIC/USE_FINGERPRINT) and the ML Kit datatransport library are removed or justified"
    addressed_in: "Phase 6"
    evidence: "Phase 6 goal: 'its privacy claims are true and verified'. Job 001 decision.md 'For the human' item 4 assigns them to DIST-03. Confirmed present in this run's debug APK (aapt2 dump badging)."
coincidental_reliance_items:
  - truth: "CapacitorHttp handles gzip"
    reason: undeclared-precondition
    harden: "Gzip works only because src/platform/http.ts sends no Accept-Encoding header, so Android's HttpURLConnection adds 'gzip' itself and decompresses getInputStream() transparently. Capacitor's own HttpRequestHandler has no gzip code. If anyone adds an Accept-Encoding header, bodies arrive compressed and parsing fails. Add a comment next to ACCEPT in http.ts stating the rule, and ideally an emulator check against a gzip-serving fixture."
---

# Phase 1: Android Shell & First Feed Verification Report

**Phase Goal:** A user installs a signed build on a real Android phone, adds an RSS/Atom feed by URL and scrolls its articles newest first. Underneath sit the foundations every later phase builds on: the Capacitor 8 + Ionic React shell, a DOM-free `core` package with injected fetch, a single-writer SQLite schema and CapacitorHttp ingestion.
**Verified:** 2026-11-23T21:05:59Z
**Status:** gaps_found
**Re-verification:** No. This is the first verification.

**How this phase was built:** The phase was built by the repo's software factory, one job per requirement (`factory/jobs/001`–`007`), not by plan-phase/execute-phase, so it has no PLAN.md or SUMMARY.md files. Must-haves are the 5 ROADMAP success criteria plus the foundation Notes, which are split into 7 checkable items. Factory build.md, review and decision files were treated as claims; every verdict below is backed by code read or commands run in this session on `development` at `cd5372b`.

**MVP-mode note:** ROADMAP marks this phase `Mode: mvp`, but the goal is not written as a user story. `user-story.validate` returns `valid: false` because it lacks "As a…, I want to…, so that…". The orchestrator explicitly asked for goal-backward verification against the ROADMAP, so the User Flow Coverage table below is built from the goal's own flow (install, add feed, scroll newest first). Informational only, not a gap.

## User Flow Coverage

| Step | Expected | Evidence | Status |
|------|----------|----------|--------|
| Install a signed build on a real phone | App installs and opens | Debug build installed on OnePlus CPH2709 / Android 16. UAT test 1 (cold start) passed. Signed release AAB rebuilt in this session with a throwaway key (see SC1) | VERIFIED |
| Add an RSS/Atom feed by URL | Fetched natively, validated, saved with title and favicon | UAT tests 2–5 (https, http-only, web page rejected, duplicate). e2e `add-feed.spec.ts` 7/7 | VERIFIED |
| Scroll its articles newest first | Virtualized list, newest first, oldest-first option | UAT tests 6–8. e2e `reading-list.spec.ts` (2,000-item virtualized test) | VERIFIED |

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| SC1 | Release AAB (target 36, 16 KB) builds signed with an upload key; the app installs and runs on a physical device (debug build enough) | VERIFIED | This session: `bundleRelease` with a throwaway upload key built (BUILD SUCCESSFUL). `jarsigner -verify` printed `jar verified.` / `Signed by "CN=verifier throwaway upload"`. `npm run check:16kb` on the AAB gave `10 of 10 64-bit libraries are 16 KB aligned.` `assembleDebug` (JDK 21) passed. `aapt2 dump badging` shows `targetSdkVersion:'36'`, `minSdkVersion:'26'`, package `app.ambulando.feedreader` (D-01, D-06). `checkUploadSigning` in `android/app/build.gradle` fails release builds that lack signing properties. Device install and run: UAT test 1 passed on the user's phone. The throwaway-signed AAB and keystore were deleted afterwards. Real key, release install and Play upload are deferred to Phase 6 by D-05 (see Deferred). |
| SC2 | User pastes an RSS/Atom URL; fetched over native HTTP; invalid feeds rejected with a clear message; valid ones saved with title and favicon; the messy fixture corpus parses | VERIFIED | `src/services/feeds/addFeed.ts` → `fetchFeed` → `HttpPort` → `src/platform/http.ts` (`CapacitorHttp.request`, `responseType: 'arraybuffer'`). The corpus test `tests/core/feed/corpus.test.ts` loops over the 17 `fixtures/feeds/*.xml` files (RSS 2.0, RDF, Atom; cp1252, windows-1251, Shift_JIS, UTF-16LE BOM, CDATA, relative links, missing dates, entities). `npm test` passed 256/256. e2e `add-feed.spec.ts` covers valid add with favicon, 4 invalid cases with their own messages, duplicate, unreachable favicon and markup title, all passing. Device UAT tests 2–5 passed (https, http-only, web-page message, duplicate normalization per D-15/D-16). |
| SC3 | Re-fetch adds only new articles; no duplicates (guid → link → title+date); known articles keep stored state incl. analysis status | VERIFIED | `src/core/feed/identity.ts` builds the `guid:` / `link:` / `title:…|date` key. `src/data/repos/feeds.ts` `insertArticles` filters known `(feed_id, identity_key)` and inserts with `onConflictDoNothing()`, with no update or replace path. A `UNIQUE(feed_id, identity_key)` constraint is in migration 0000. This is a state invariant, so I ran the single named tests: `feeds-repo.test.ts -t "adds only new articles and leaves known ones and their analysis state untouched"` → 1 passed (it snapshots all 4 analysis tables before and after), and `refreshFeed.test.ts -t "adds nothing when the same feed is fetched five times"` → 1 passed. Note: re-fetch has no UI trigger in Phase 1. `refreshFeedById` is exported with real adapters in `src/services/feeds/index.ts`, and pull-to-refresh is LIST-08 in Phase 2 per D-17. UAT test 9 (no duplicates after restart) passed. |
| SC4 | Reading list newest first, oldest-first option, smooth with thousands | VERIFIED | `src/data/repos/articles.ts` `listVisible` uses a keyset `WHERE` plus `LIMIT` with no OFFSET, ordered by `COALESCE(published_at, fetched_at), id`, backed by index `idx_articles_sort_key` (migration 0002). `ReadingList.tsx` uses `useVirtualizer` with 50-row infinite pages. The ⋮ sort is persisted through `src/platform/preferences.ts` (D-13). e2e: "keeps a 2,000-article list virtualized while paging to the oldest item" and "switches to oldest first … and remembers it" both passed. Device UAT 6 (rows), 7 (oldest-first persists across kill) and 8 (smooth fling on large feed) passed. |
| SC5 | Native feel (back gesture, themed status bar, splash, edge-to-edge) and every UI string from an English catalog | VERIFIED | `src/platform/backButton.ts` registers the `backButton` listener in `main.tsx`. `AppShell.tsx` minimizes on tab roots and on empty stacks. `MainActivity.java` has `EdgeToEdge.enable`, `followNightMode()` and `DynamicColorPlugin`. `capacitor.config.ts` sets SystemBars `insetsHandling: 'css'` and `SplashScreen.launchAutoHide: false`, and `hideSplash()` is called from AppShell. e2e `system-ui.spec.ts` passed. Device UAT 10–13 (back, bars/edge-to-edge/icon, dark-mode switch, Material You) passed. Strings: catalog `src/ui/strings/en.ts`, with `en.ts` imported only by `strings/index.ts` (grep empty). Biome `noJsxLiterals: error` for `src/**/*.tsx`. `tests/ui/strings-guard.test.ts` "finds no literal text props in src" passes. Accepted known case: the stale second configuration after a dark-mode switch (job 002) was accepted by the user, so it is Info here. |
| F1a | Feed parsing, normalization and dedupe key live in a DOM-free `core`; a lint rule enforces it; a bundle check exists | VERIFIED | `src/core/` holds decode, parse, url normalization, identity and favicon sniffing. It imports only `feedsmith` and `entities`, plus relative imports. `biome.json` override for `src/core/**` has `noRestrictedImports` (`@capacitor/*`) and `noRestrictedGlobals` (window, document, DOMParser, navigator, localStorage). `npm run check:core` exits 0: `dist-core/core.js ran without DOM globals.` (191.94 kB IIFE). The HTTP call itself is in `src/services/feeds/fetchFeed.ts` through the injected `HttpPort`. That matches ARCHITECTURE.md's component table for `core/feed` ("Nothing directly. Callers inject `fetch`"), so it is not a deviation. Limitation (Info): `check-core.mjs` only executes top-level code, so DOM use inside uncalled functions is caught by the lint rule, not the bundle check. |
| F1b | A CI check bundles `core` for the Background Runner | FAILED (partial) | The check exists and passes (above), but the repo has no CI at all (no `.github/`). DIST-01's spec listed "CI pipelines" as out of scope, and `check:core` is not in AGENTS.md's "done" gate. Nothing runs it automatically. See Gaps; this can be closed with an override. |
| F2 | Only the WebView writes to SQLite; the Drizzle schema and migrations already hold per-article analysis status, prompt/taxonomy/criteria version stamps, category results, per-criterion verdicts and override tables | VERIFIED | The only SQLite opener is `src/platform/db.ts`, used through `src/services/database.ts` (opened and migrated once). No Capacitor or SQLite imports exist outside `src/platform/` (grep empty), no Java code touches SQLite, and no runner script exists yet. `src/data/schema.ts` plus migrations 0000–0002: `article_classification` (category_key, confidence, provider_id, model_id, **prompt_version**, **taxonomy_version**), `criterion_matches` (per-criterion verdict with reason and prompt_version), `criteria` (enabled, deleted_at), `analysis_state` (attempts and backoff; pending is derived from a missing classification row, per ARCHITECTURE.md Pattern 2), and `article_override` (visibility, category_key). The criteria "version stamp" works by criterion identity: ARCHITECTURE.md says "Editing one counts as delete + add", so `criterion_id` carries it. `npx drizzle-kit check` gave "Everything's fine". `drizzle-kit generate` gave "No schema changes, nothing to migrate" (no drift). `tests/data/migrate.test.ts` passes. |
| F3 | CapacitorHttp handles cleartext, gzip and redirects; global fetch patching off | VERIFIED (coincidental-reliance on gzip) | `capacitor.config.ts`: `CapacitorHttp.enabled: false`. Cleartext: `network_security_config.xml` `<base-config cleartextTrafficPermitted="true" />`, referenced from the manifest, and device UAT 3 (http-only feed) passed. Redirects: Android follows same-scheme hops itself; `http.ts` follows cross-scheme 301/302/303/307/308 up to 5 hops, http/https targets only, and refuses https→http. `tests/platform/http.test.ts` passes. Gzip: there is no app code and no test. It works through `HttpURLConnection`'s transparent decompression, because no `Accept-Encoding` is set and Capacitor reads `getInputStream()`. Real-world https feeds added on the device (UAT 2) exercise this path. Advisory recorded in `coincidental_reliance_items`. |
| F4 | A strict CSP is in place | FAILED | `index.html` has no CSP meta tag. `grep -rli content-security-policy` over the whole repo (excluding node_modules, .git, .planning and factory) found nothing. No CSP is set natively either (`MainActivity.java`, `capacitor.config.ts`). See Gaps. |
| F5 | Article text is rendered as text, never through innerHTML | VERIFIED | `grep -rn "innerHTML\|dangerouslySetInnerHTML\|outerHTML\|insertAdjacentHTML\|document.write" src` found nothing. `ReadingList.tsx` renders `{row.title}` and `{row.feedTitle}` as React text children. The schema comments mark `summary` and `article_content.html` as untrusted raw HTML that must go through DOMPurify on any render path. e2e "renders a title containing markup as literal text" and "shows a newly added feed … and renders titles as text" passed. |
| F6 | Android backup rules exclude secrets from day one | VERIFIED | `backup_rules.xml` and `data_extraction_rules.xml` (cloud-backup and device-transfer) are allow-lists that include only `database "."` and `sharedpref CapacitorStorage.xml`. The manifest wires `fullBackupContent` and `dataExtractionRules`. Secrets are outside the allow-list: secure storage uses SharedPreferences `WSSecureStorageSharedPreferences` (`@aparajita/capacitor-secure-storage` SecureStorage.java:38) and the runner KV uses its own SharedPreferences label (`background-runner` KV.kt:11), so neither is a database or CapacitorStorage.xml. Info: `database "."` also backs up WorkManager's DB. The job 001 security review suggested narrowing it to the app DB file. |

**Score:** 10/12 truths verified (0 present but behavior-unverified)

### Deferred Items

| # | Item | Addressed In | Evidence |
|---|------|-------------|----------|
| 1 | Real upload key, `installRelease` on a phone, Play closed-testing upload (UAT 14 skipped) | Phase 6 | SC1 text and D-05 (revised 2026-11-23) |
| 2 | Plugin-merged permissions (location ×3, exact alarm, biometric/fingerprint) and ML Kit datatransport | Phase 6 | Phase 6 goal "its privacy claims are true and verified". Job 001 decision item 4 |

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `android/` Capacitor project | API 36, minSdk 26, signing gate | VERIFIED | `variables.gradle` 26/36/36. `checkUploadSigning` gate. Builds debug and release |
| `capacitor.config.ts` | appId, http patching off, SystemBars, splash | VERIFIED | Read in full |
| `src/core/` | DOM-free parse/normalize/identity | VERIFIED | Lint override plus `check:core` |
| `src/data/schema.ts` + `migrations/0000–0002` | feeds, articles, content, analysis tables, sort index | VERIFIED | No drift (drizzle-kit) |
| `src/data/repos/feeds.ts`, `articles.ts` | insert-only dedupe; keyset paging with visibility rule | VERIFIED | Tests pass |
| `src/platform/http.ts` / `httpPort.ts` / `httpWeb.ts` | Native HTTP adapter plus web stand-in | VERIFIED | `tests/platform/*` pass |
| `src/ui/` (AppShell, MainTabs, Home, Feeds, AddFeedSheet, ReadingList, ReadingOrderMenu, strings) | Tab shell (List + Feeds per D-10), add sheet, virtualized list | VERIFIED | e2e 19/19 |
| `res/xml/backup_rules.xml`, `data_extraction_rules.xml` | Allow-list without secrets | VERIFIED | Read in full |
| `res/xml/network_security_config.xml` | Cleartext allowed | VERIFIED | Wired in manifest |
| `index.html` CSP | Strict CSP | MISSING | No CSP present |
| `scripts/check-core.mjs`, `scripts/check-16kb.mjs` | Core bundle and 16 KB checks | VERIFIED (not wired to CI) | Both ran green |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `AddFeedSheet.tsx` | `addFeedByUrl` | `src/services/feeds/index.ts` | WIRED | Service uses the real `http` and `appDatabase()` |
| `addFeed` / `refreshFeed` | `CapacitorHttp` | `fetchFeed(http)` → `platform/http.ts` `nativeGet` | WIRED | `Capacitor.isNativePlatform()` selects native or the web stand-in |
| `fetchFeed` | `core` parse | `parseFeedBody` / `articleIdentityKey` | WIRED | |
| services | SQLite | `appDatabase()` → `openDatabase()` → drizzle sqlite-proxy | WIRED | `migrate(db)` runs once before the first query |
| `ReadingList.tsx` | `listVisible` | `useReadingList` → `listReadingList` | WIRED | `useInfiniteQuery` pages |
| `ReadingOrderMenu` | Preferences | `src/platform/preferences.ts` | WIRED | Persistence confirmed by e2e and UAT 7 |
| `main.tsx` | back handling | `enableHardwareBackButton()` + AppShell `ionBackButton` | WIRED | UAT 10 |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
|----------|---------------|--------|--------------------|--------|
| `ReadingList.tsx` | `rows` | `listVisible` SQL over `articles ⋈ feeds` with the `notFiltered` predicate | Yes (e2e reads 2,000 fixture items; device shows real feeds) | FLOWING |
| `Feeds.tsx` | feeds list | `createFeedRepo(db).list()` | Yes | FLOWING |
| Feed title and favicon | `feeds.title`, `feeds.favicon` | Parsed feed and fetched favicon as a `data:` URI | Yes (e2e checks `data:image/`) | FLOWING |

### Behavioral Spot-Checks and Command Runs

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Unit and integration tests | `npm test` | 23 files, 256/256 passed | PASS |
| Type-check | `npm run typecheck` | exit 0 | PASS |
| Web build | `npm run build` | exit 0 (chunk-size warning only) | PASS |
| Core bundle runs without DOM | `npm run check:core` | `dist-core/core.js ran without DOM globals.` exit 0 | PASS |
| Lint, full repo | `npm run lint` | **exit 1**: 100 errors, all formatter or lint findings in non-code files (`.planning/**`, `.claude/**`, `factory/**/*.md|json`, `factory/dashboard.html`, `AGENTS.md`, `docs/runbooks/*.md`) | WARN (see Anti-Patterns) |
| Lint, code | `npx biome check src tests scripts biome.json capacitor.config.ts vite*.ts playwright.config.ts drizzle.config.ts package.json tsconfig*.json index.html` | 92 files, no findings, exit 0 | PASS |
| E2E (Chromium) | `E2E_PORT=5190 npm run e2e` | 19 passed | PASS |
| Android debug | `npm run build && npx cap sync android && (cd android && ./gradlew assembleDebug)` (JDK 21) | BUILD SUCCESSFUL. APK target 36, min 26, 10/10 libs 16 KB-aligned | PASS |
| Android release signing | `./gradlew bundleRelease -P…` with a throwaway key, `jarsigner -verify`, `check:16kb` | `jar verified.`, 10/10 aligned | PASS |
| Schema/migration drift | `npx drizzle-kit check` and `drizzle-kit generate` | "Everything's fine" / "No schema changes" | PASS |
| Dedupe invariant (named) | `vitest run tests/data/feeds-repo.test.ts -t "adds only new articles and leaves known ones and their analysis state untouched"` | 1 passed | PASS |
| Idempotent refresh (named) | `vitest run tests/services/refreshFeed.test.ts -t "adds nothing when the same feed is fetched five times"` | 1 passed | PASS |

### Probe Execution

No `scripts/*/tests/probe-*.sh` exist, and none are declared. Step 7c: not applicable.

### Requirements Coverage

| Requirement | Source | Description | Status | Evidence |
|-------------|--------|-------------|--------|----------|
| DIST-01 | job 001 | Signed AAB, API 36, 16 KB | SATISFIED | SC1. Real-key upload deferred to Phase 6 (D-05) |
| DIST-02 | job 002 | Native-feel basics | SATISFIED | SC5, UAT 10–13 |
| SET-09 | job 003 | English UI with externalized strings | SATISFIED | SC5 (catalog, `noJsxLiterals`, guard test) |
| FEED-01 | job 005 | Add feed by URL, validated, title and favicon | SATISFIED | SC2, UAT 2–5 |
| FEED-03 | job 004 | Tolerant RSS/RDF/Atom parsing | SATISFIED | SC2 corpus test |
| FEED-07 | job 006 | No duplicates; no re-analysis of known articles | SATISFIED | SC3. Analysis tables untouched, by named test |
| LIST-01 | job 007 | Non-filtered list, newest/oldest, smooth with thousands | SATISFIED | SC4, UAT 6–8. `notFiltered` hides only positive verdicts and force_hide |

No orphaned requirements: REQUIREMENTS.md maps exactly these 7 IDs to Phase 1, and all are claimed by a factory job.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| `index.html` | n/a | No CSP meta tag (WebView with native bridge) | Blocker | Phase 1 foundation missing (Gap 1) |
| `biome.json` | `files.includes: ["**", …]` | Full-repo `npm run lint` fails (exit 1) on Markdown/JSON formatting in `.planning/`, `.claude/`, `factory/`, `docs/`, `AGENTS.md` and on lint rules in `factory/dashboard.html` | Warning | A future CI running `npm run lint` would be red from day one. AGENTS.md defines lint per changed file, so the factory gate is unaffected. Fix: exclude non-code paths (or `**/*.md`) in `biome.json` |
| `src/platform/http.ts` | `ACCEPT` / request headers | Gzip relies on not setting `Accept-Encoding` (undeclared precondition) | Info | See coincidental_reliance_items |
| `android/app/src/main/res/xml/*_rules.xml` | `<include domain="database" path="." />` | Backs up all databases, including WorkManager's | Info | No secrets today. Narrow to the app DB file when convenient |
| (no file) | n/a | `TBD/FIXME/XXX/TODO/HACK` | None | Debt-marker scan over `src`, `scripts`, `android/app/src/main`, configs found nothing |

### Human Verification Required

None outstanding for the success criteria. The user's device UAT (`01-UAT.md`) already covers every device-only check (13/14 passed, 1 skipped by design via D-05), and I accepted it as the device evidence. One human **decision** is requested for Gap 2 (override or wiring; see below).

### Gaps Summary

There are two gaps, both in the Phase 1 foundation Notes rather than in the user-facing success criteria. All 5 success criteria and all 7 requirements are met. The user flow works on a real phone.

1. **No CSP (blocker).** The ROADMAP says "A strict CSP is in place". There is none. Every security reviewer noticed it and pushed it to "the first job that renders feed content", but no job owned it, and no later roadmap phase lists it. Today the risk is low, because nothing renders feed HTML yet and titles are text-only. It becomes real in Phase 2, when the reader view renders sanitized HTML in a WebView holding the Capacitor bridge, and later Keystore-backed API keys. It is small to close: a production-only CSP meta tag (Vite build-time injection keeps dev mode and jeep-sqlite working) plus a test that asserts it.

2. **"CI check" for core has no CI (partial).** `check:core` exists and works, but nothing runs it automatically, and the repo has no CI by deliberate DIST-01 scoping. Either wire it into a gate (adding it to AGENTS.md's "done" sentence is the cheapest way) or accept the deviation with an override:

```yaml
overrides:
  - must_have: "A CI check bundles core for the Background Runner"
    reason: "The project has no CI by design (DIST-01 spec excluded CI pipelines). npm run check:core is the check, and the factory runs it on every job."
    accepted_by: "<name>"
    accepted_at: "<ISO timestamp>"
```

The rest is not a gap: the real upload key and Play upload are deferred to Phase 6 by D-05, as are the plugin-merged permissions and datatransport (job 001 decision). The rare dark-mode stale-configuration case is user-accepted (job 002). The full-repo lint failure on non-code files is a warning for whenever CI is introduced.

---

_Verified: 2026-11-23T21:05:59Z_
_Verifier: Claude (gsd-verifier)_
