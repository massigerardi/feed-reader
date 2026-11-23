# Phase 1: Android Shell & First Feed - Context

**Gathered:** 2026-11-23
**Status:** Ready for planning

<domain>
## Phase Boundary

This phase delivers a signed Android build (AAB, API 36, 16 KB-compliant) that installs and runs on a real phone. With it, the user can:

- add an RSS/Atom feed by its direct URL;
- have it fetched over native HTTP and parsed tolerantly;
- see its articles, without duplicates, in a smooth reading list sorted newest first, with an oldest-first option.

The same phase lays the foundations later phases cannot retrofit:

- the Capacitor 8 + Ionic React shell;
- a DOM-free `src/core`;
- a single-writer Drizzle SQLite schema that already includes analysis, version and override tables;
- the CapacitorHttp adapter;
- a CSP and backup rules;
- the English string catalog;
- native-feel basics.

Requirements: DIST-01, DIST-02, SET-09, FEED-01, FEED-03, FEED-07, LIST-01.

Not in this phase:

- autodiscovery, editing or removing feeds, OPML, pull-to-refresh, row extras such as read state, and reader mode (all Phase 2);
- any AI (Phase 3 onward).

</domain>

<decisions>
## Implementation Decisions

### App identity
- **D-01:** Android applicationId is `app.ambulando.feedreader`. — **Reversibility:** one-way. Play identifies the app by this ID forever after the first upload, so changing it means publishing a new app and losing installs and reviews.
- **D-02:** The display name stays "feed-reader" for now. The real store name is chosen in Phase 6, and the display name stays easy to change.
- **D-03:** Colors use Material You dynamic color on Android 12+, with a brand-color fallback on older devices and in the browser dev mode. Theme through Ionic CSS variables in md mode, with no hard-coded colors, as AGENTS.md requires.
- **D-04:** The launcher icon is a simple generated adaptive placeholder (an RSS/filter-style mark). Final art comes before launch, so keep it easy to swap.

### Play account, devices and release
- **D-05:** Publishing uses a personal Google Play developer account, so Google's closed test (12 testers opted in for 14 continuous days) applies before production. There is **one release only, at the end**: no intermediate release builds or Play uploads during development. *(Revised 2026-11-23; the original plan uploaded right after Phase 1 to start the 14-day clock early.)*
  - Until launch, phone testing uses debug builds (`./gradlew installDebug`), which need no upload key.
  - The upload key, the `installRelease` check on a real phone and the closed-testing upload all happen in Phase 6 (DIST-03/04). See `docs/runbooks/android-install-release.md`.
  - Phase 1 still keeps the release build signable: the release signing config and the 16 KB check stay in place and were verified with a throwaway key.
  - **Trade-off accepted:** the launch takes at least 14 days plus Google's production-access review after the closed-test upload.
- **D-06:** `minSdk` is 26 (Android 8). It already meets the Gemini Nano plugin minimum for Phase 5, so it never needs raising. Target and compile SDK are 36. — **Reversibility:** costly. Raising `minSdk` later strands users already on Play with older phones; lowering it is easy but pointless.
- **D-07:** Releases use Play App Signing. Google holds the app signing key; the developer keeps only an upload key. The upload keystore path and passwords live in `~/.gradle/gradle.properties` and never enter the repo, as AGENTS.md states. — **Reversibility:** one-way. Enrolling in Play App Signing can't be undone once enrolled.
- **D-08:** Testing hardware is one modern physical phone. Each device check in this phase, such as install, back gesture, splash and status bar, is verified on that phone. Builders list them under "Needs device check".

### Navigation skeleton
- **D-09:** Main navigation is bottom tabs, built now so later phases add to it rather than restructure it:
  - The final tab set is **List · Filtered · Saved · Feeds**.
  - **Settings** is a gear icon in the top bar.
  — **Reversibility:** costly. Every later screen and route hangs off this structure.
- **D-10:** Tabs stay hidden until their feature exists. In Phase 1 only **List** and **Feeds** are visible. Filtered appears in Phase 4 and Saved in Phase 2, each when its feature merges. No "coming soon" placeholders.
- **D-11:** Category browsing (Phase 3, LIST-06) will be a scrollable row of chips across the top of the reading list: All, then the 12 categories. Phase 1 needs no chips, but the list layout should leave room for that row.
- **D-12:** Reading-list rows use the comfortable density: two-line title, source and relative time, and a thumbnail slot on the right. About 6–7 rows fit per screen. Phase 1 shows a basic row of title, source and time. Phase 2 (LIST-02) fills in favicon, thumbnail and category chip in the same layout.
- **D-13:** The newest/oldest-first sort switch (LIST-01) is an item in the top-bar ⋮ overflow menu. The choice persists.

### Add-feed flow
- **D-14:** "Add feed" is a floating + button on the **Feeds** tab that opens an add-feed sheet with a URL field. The empty reading list links to the same flow. (The full first-run empty state is LIST-11 in Phase 2; Phase 1 needs only a minimal "No feeds yet — add one" link.)
- **D-15:** A URL that returns an HTML web page instead of a feed is rejected with a clear message: "This looks like a web page, not a feed. Paste the site's RSS/Atom feed URL." Other invalid results each get their own plain-language message: network error, 404, unparseable XML. Phase 2's autodiscovery (FEED-02) replaces the web-page message with discovery.
- **D-16:** Adding a feed that is already saved shows "You already follow this feed" and opens that feed. The comparison normalizes the URL: scheme (http vs https), trailing slash, host case.
- **D-17:** Articles appear right after adding. Validation already fetched and parsed the feed, so those articles are saved in the same operation and the user lands on a populated reading list. There is no pull-to-refresh in Phase 1; LIST-08 adds it in Phase 2.

### Claude's Discretion
- The brand fallback color and the placeholder icon design.
- The exact error wording beyond the web-page case in D-15, as long as it is plain-language and comes from the string catalog.
- Splash screen design: simple, using the brand color and icon.
- How the ⋮ menu and add sheet look and behave, within Ionic md conventions.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project rules and stack
- `AGENTS.md`: repo commands, browser dev mode (fixture corpus at `fixtures/feeds/` served for `https://fixtures.local/<file>`, `jeep-sqlite`, fake AI), and binding rules:
  - `src/core` stays DOM-free;
  - only `src/platform` imports Capacitor;
  - CapacitorHttp direct API, with fetch patching off;
  - forward-only Drizzle migrations;
  - DOMPurify, and no `innerHTML` for list text;
  - the string catalog and `Intl`;
  - Ionic md mode;
  - only STACK.md dependencies.

  It also lists what only a human can check on a device.
- `.planning/research/STACK.md`: pinned versions, which act as the dependency allow-list (Capacitor 8.6.x, Ionic React 9, React 19, Vite 8, TS ~6.0, react-router-dom ~6.30, @capacitor-community/sqlite + Drizzle sqlite-proxy, feedsmith). Includes the compatibility matrix and the minSdk notes.
- `.planning/research/ARCHITECTURE.md`: project structure, the full SQLite schema (feeds, articles, analysis/verdicts, overrides, version stamps, visibility view), component boundaries, the Background Runner constraints that motivate the DOM-free core, and its anti-patterns section, which is binding.
- `.planning/research/PITFALLS.md`: Phase 1 entries cover:
  - CapacitorHttp handling of cleartext, gzip, redirects and charset;
  - target SDK 36 and edge-to-edge;
  - 16 KB page-size checks for each native plugin;
  - backup rules that exclude secrets;
  - the messy-feed fixture corpus;
  - old WebView versions (M4).

### Planning
- `.planning/ROADMAP.md` § Phase 1: goal, success criteria, and notes on the foundations the verifier checks. A factory note says DIST-01 carries the scaffold, so queue the other requirements after it.
- `.planning/REQUIREMENTS.md`: DIST-01, DIST-02, SET-09, FEED-01, FEED-03, FEED-07, LIST-01.
- `.planning/PROJECT.md`: core value and constraints.

### Factory
- `.claude/skills/factory/SKILL.md` and `factory/bin/gsd`: the user runs phases through the factory, one requirement per job (`/factory from-gsd 1`). The spec-writer follows this CONTEXT.md.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- None yet. The repo holds only the GSD planning files, the software factory (`factory/`, `.claude/agents`, `.claude/skills/factory`) and `AGENTS.md`. DIST-01 creates the project scaffold with exactly the commands listed in AGENTS.md: `npm ci`, `dev`, `test`, `typecheck`, `lint`, `build`, `check:core`, `e2e`, and the Android debug build.

### Established Patterns
- These are set by AGENTS.md and ARCHITECTURE.md rather than by code:
  - ports and adapters, with `src/core` (pure TS), `src/platform` (Capacitor adapters plus web stand-ins) and the data layer as the single SQLite writer;
  - Vitest for core and data, with repositories tested against `better-sqlite3` using the same Drizzle schema;
  - Biome for lint.

### Integration Points
- `src/platform/http.ts` is the only place that does native HTTP. Its web stand-in serves `fixtures/feeds/` for the browser dev mode.
- The Drizzle schema and migrations in Phase 1 must already hold the columns and tables Phases 3–4 rely on: analysis status, version stamps, category results, per-criterion verdicts and overrides. Migrations are forward-only.

</code_context>

<specifics>
## Specific Ideas

- Navigation mock the user picked:
  ```
  ┌─ feed-reader ────── ⚙ ┐
  │ [All][Politics][Sport]… │
  │ ▸ Article title          │
  │ ▸ Article title          │
  ├─────────────────────────┤
  │ List  Filtered Saved Feeds│
  └─────────────────────────┘
  ```
  In Phase 1 it renders with the List and Feeds tabs only and no chips.
- The Play Console account setup, the closed-testing upload and recruiting the 12 testers happen once, at launch in Phase 6, not after Phase 1 (D-05, revised 2026-11-23).

</specifics>

<deferred>
## Deferred Ideas

- Choose the final app name and store listing, and replace the placeholder icon with final art (Phase 6).
- Trying common feed paths for website URLs belongs to autodiscovery (FEED-02, Phase 2). It was considered for Phase 1 and rejected in favor of a clear error.

</deferred>

---

*Phase: 01-android-shell-first-feed*
*Context gathered: 2026-11-23*
