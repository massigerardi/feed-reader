# Roadmap: feed-reader

## Overview

feed-reader goes from an empty repo to a free Google Play app in six phases.

- **Phase 1** lays down the foundations that cannot be retrofitted: a Capacitor 8 + Ionic React shell, a DOM-free `core` package, single-writer SQLite and native HTTP ingestion. It also makes the release build signable and 16 KB-compliant. There are no intermediate Play uploads: closed testing runs once, at launch in Phase 6.
- **Phase 2** turns the app into a complete RSS reader with no AI, so ingest bugs never get mixed up with classification bugs.
- **Phases 3 and 4** deliver the product's reason to exist. Phase 3 adds categorization through the user's own cloud API key. Phase 4 adds free-text exclusion filtering that the user can audit and correct, and it must pass a multilingual accuracy gate.
- **Phase 5** holds the two high-risk platform bonuses: background refresh and on-device Gemini Nano. They are isolated so that **Phase 6** (launch) depends only on Phase 4.

Dependency chain: 1 → 2 → 3 → 4 → 6 (launch). Phase 5 also depends on Phase 4 but is off the launch path.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [x] **Phase 1: Android Shell & First Feed** - Signed Android build where a user adds a feed and scrolls its articles, built on foundations that never need retrofitting (completed 2026-11-24)
- [x] **Phase 2: Complete Feed Reader** - Full non-AI RSS reader: feed management, OPML, reading-list triage and a sanitized reader mode that works offline (completed 2026-11-26)
- [ ] **Phase 3: Cloud AI Categorization** - The user's own API key sorts every article into the preset taxonomy, in any language, safely and within budget
- [ ] **Phase 4: Exclusion Filtering** - Free-text criteria reliably keep unwanted news out, with a Filtered section the user can review and correct (core value)
- [ ] **Phase 5: Background Refresh & On-Device AI** - Optional bonuses: the list is ready on open through background refresh, and capable phones analyze for free on-device
- [ ] **Phase 6: Play Store Launch** - Privacy compliance, closed testing and production release on Google Play

## Phase Details

### Phase 1: Android Shell & First Feed
**Goal**: A user installs a signed build on a real Android phone, adds an RSS/Atom feed by URL and scrolls its articles newest first. Underneath sit the foundations every later phase builds on: the Capacitor 8 + Ionic React shell, a DOM-free `core` package with injected fetch, a single-writer SQLite schema and CapacitorHttp ingestion.
**Mode:** mvp
**Depends on**: Nothing (first phase)
**Requirements**: DIST-01, DIST-02, SET-09, FEED-01, FEED-03, FEED-07, LIST-01
**Success Criteria** (what must be TRUE):
  1. The release AAB (target API 36, compliant with 16 KB page size) builds signed with an upload key, and the app installs and runs on a physical Android device (a debug build is enough). The real upload key, the release install on a phone and the Play closed-testing upload belong to Phase 6 (D-05: one release only, at the end).
  2. The user pastes an RSS or Atom URL. The app fetches it over native HTTP, rejects invalid feeds with a clear message, and saves valid ones with their title and favicon. Every feed in a fixture corpus of messy real-world feeds parses: RSS 2.0, RSS 1.0/RDF and Atom 1.0, including non-UTF-8 encodings, CDATA, relative URLs, missing dates and HTML entities.
  3. Re-fetching a feed adds only new articles. No duplicates ever appear (identity is guid, then link, then title + date), and known articles keep their stored state, including analysis status.
  4. The user sees the feed's articles in a reading list, newest first with an oldest-first option, that scrolls smoothly with thousands of articles.
  5. The app feels native (system back gesture, themed status bar, splash screen, edge-to-edge layout), and every UI string comes from an externalized English string catalog.
**Plans**: TBD
**UI hint**: yes
**Research**: Light. Confirm the Capacitor 8 minSdk, the WebView minimums and the 16 KB status of each native plugin. Everything else is standard patterns.
**Notes**: The verifier checks these foundations in this phase:
  - Feed fetching, parsing, normalization and dedupe live in a DOM-free `core` package with injected fetch. A lint rule enforces this, plus a CI check that bundles `core` for the Background Runner.
  - Only the WebView writes to SQLite. The Drizzle schema and its migrations already hold per-article analysis status, prompt, taxonomy and criteria version stamps, category results, per-criterion verdicts and user override tables.
  - CapacitorHttp handles cleartext, gzip and redirects, with global fetch patching turned off. A strict CSP is in place, and article text is rendered as text, never through innerHTML.
  - The Android backup rules exclude secrets from day one.
  - Factory: DIST-01 carries the project scaffold, including every native plugin, because 16 KB compliance is checked per plugin. Queue the other requirements of this phase after DIST-01.

### Phase 2: Complete Feed Reader
**Goal**: With no AI configured, the user can rely on the app as an everyday RSS reader: managing and importing feeds, triaging a full-featured reading list, and reading clean full articles, even offline.
**Mode:** mvp
**Depends on**: Phase 1
**Requirements**: FEED-02, FEED-04, FEED-05, FEED-06, LIST-02, LIST-03, LIST-04, LIST-05, LIST-07, LIST-08, LIST-09, LIST-10, LIST-11, READ-01, READ-02, READ-03, READ-04, READ-05, READ-07, READ-08, DATA-01, DATA-02, BG-03
**Success Criteria** (what must be TRUE):
  1. Feed management works end to end:
     - Add feeds from a website URL through autodiscovery, with a picker when several feeds are found.
     - Import feeds from an OPML file (nested outlines supported) and see a summary of imported, duplicate and invalid entries.
     - Export feeds as OPML.
     - Rename a feed, change its URL or remove it.
     - See each feed's title, favicon, unread count, last fetch time, last error and a "not updated in N days" indicator.
  2. The user can triage the reading list:
     - Rows show title, source name, favicon, relative time and a thumbnail when one is available.
     - Opening an article marks it read. Read state can also be toggled by hand, and read rows are dimmed.
     - Mark-all-read works in the current view and has an undo.
     - The unread-only toggle persists.
     - Starred articles appear in a Saved view.
     - Swipe actions mark read/unread or save without clashing with the system back gesture.
     - Articles can be browsed by feed.
     - First-run and "All caught up" empty states tell the user what to do next.
  3. Pull-to-refresh fetches all feeds, and opening the app when the data is more than 15 minutes old refreshes it automatically.
  4. Any article opens in a reader view that shows the full text, using this fallback chain: feed content, then a Readability extraction of the page, then the summary with an "extraction failed" notice. All HTML is sanitized (no scripts, event handlers or tracking pixels) and relative URLs are rewritten. A feed can be set to always fetch the full article.
  5. In the reader, the user can switch between light, dark and system theme, change the text size, move to the next or previous article in the current list, share the link through the Android share sheet, and reopen previously fetched articles offline.
**Plans**: 21 plans
Plans:
**Wave 1**
- [x] 02-01-PLAN.md — Reader tracer: list row opens the sanitized reader (DOMPurify into a ReaderNode tree, no innerHTML), gated dompurify/readability install (READ-01) *(factory job 010)*

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 02-02-PLAN.md — Link Share/Copy sheet, tracking-pixel and embedded-media hardening on a hostile fixture, stricter CSP (READ-01) *(factory job 010)*

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 02-03-PLAN.md — Read state: migration 0003, opening marks read, dimmed rows, Mark as unread (LIST-03) *(factory job 011)*

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 02-04-PLAN.md — All-feeds refresh: pull-to-refresh, auto refresh on open/resume after 15 min, per-feed health recording, scroll anchoring (LIST-08, BG-03, FEED-06) *(factory jobs 012–013, 022)*

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 02-05-PLAN.md — List triage menu: persistent Unread only, Mark all as read with Undo, shared EmptyState and ReadingListPage (LIST-04, LIST-05, LIST-11) *(factory jobs 014–016)*

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 02-06-PLAN.md — Saved tab, swipe actions with edge dead-zone and haptics, full row layout (LIST-09, LIST-10, LIST-02) *(factory jobs 017–018, 029)*

**Wave 7** *(blocked on Wave 6 completion)*
- [x] 02-07-PLAN.md — Reader footer: Prev/Next over the list context, swipe paging, Share, Save (READ-05, READ-07) *(factory jobs 019–020)*

**Wave 8** *(blocked on Wave 7 completion)*
- [x] 02-08-PLAN.md — Feeds tab rows (unread counts, health hints) and per-feed article lists (FEED-05, FEED-06, LIST-07) *(factory jobs 021–023)*

**Wave 9** *(blocked on Wave 8 completion)*
- [x] 02-09-PLAN.md — Feed autodiscovery from a website URL with picker (FEED-02) *(factory job 009)*

**Wave 10** *(blocked on Wave 9 completion)*
- [x] 02-10-PLAN.md — Feed settings: rename, change URL, health details, remove while keeping saved articles; migration also adds the full-text columns (FEED-04) *(factory job 024)*

**Wave 11** *(blocked on Wave 10 completion)*
- [x] 02-11-PLAN.md — Full text on open: Readability extraction with the fallback chain, cached for offline reading, loading/failed/offline notices (READ-02, READ-08) *(factory jobs 025, 028)*

**Wave 12** *(blocked on Wave 11 completion)*
- [x] 02-12-PLAN.md — Extraction on real pages: page charset detection, HTML Accept header, content-quality and consent-wall checks (READ-02) *(factory job 025)*

**Wave 13** *(blocked on Wave 12 completion)*
- [x] 02-13-PLAN.md — Per-feed "Always fetch full article": immediate-save toggle and prefetch after refresh (READ-03) *(factory job 026)*

**Wave 14** *(blocked on Wave 13 completion)*
- [x] 02-14-PLAN.md — Appearance: app-wide light/dark/system theme, reader text size, Settings page, Aa sheet (READ-04) *(factory job 027)*

**Wave 15** *(blocked on Wave 14 completion)*
- [x] 02-15-PLAN.md — Tap-to-load reader images: native Accept-only fetch, magic-byte validation, data: URIs, placeholder states (READ-01) *(factory job 028)*

**Wave 16** *(blocked on Wave 15 completion)*
- [x] 02-16-PLAN.md — Image cache: SQLite data: URI cache with a 50 MB LRU cap, loaded images available offline (READ-08) *(factory job 028)*

**Wave 17** *(blocked on Wave 16 completion)*
- [x] 02-17-PLAN.md — "Load images automatically" setting: Settings Images section, reader auto-load, independent persistence (READ-01) *(factory job 028)*

**Wave 18** *(blocked on Wave 17 completion)*
- [x] 02-18-PLAN.md — List thumbnails: item image URL at ingest, downscaled cached thumbnails, 72x72 slot states (LIST-02) *(factory job 029)*

**Wave 19** *(blocked on Wave 18 completion)*
- [x] 02-19-PLAN.md — OPML import from the Feeds ⋮ menu with summary, hostile-file hardening, atomic insert (DATA-01) *(factory job 030)*

**Wave 20** *(blocked on Wave 19 completion)*
- [x] 02-20-PLAN.md — Import OPML in the first-run state, favicon fill on first refresh, import error alerts (DATA-01) *(factory job 030)*

**Wave 21** *(blocked on Wave 20 completion)*
- [x] 02-21-PLAN.md — OPML export through the share sheet, FileProvider narrowed to exports/ (DATA-02) *(factory job 031)*
**UI hint**: yes
**Research**: Standard patterns. Skip research.
**Notes**:
  - Built by the software factory, one requirement per job, reusing these plans. A plan is ticked once every part of it is merged. All 23 requirements merged (factory jobs 009–031).
  - LIST-02 reserves a slot for the category chip, which fills once Phase 3 assigns categories.
  - The "analyzes new articles" part of LIST-08 needs no extra work later. Phase 3 derives analysis work from article state, so everything pull-to-refresh fetches gets analyzed.
  - BG-03 is a foreground check when the app opens. It is deliberately kept out of the high-risk background phase.

### Phase 3: Cloud AI Categorization
**Goal**: When the user connects their own LLM API key, every article is sorted into the preset taxonomy, in any language, safely and within a budget the user controls. Users without a key keep a fully working plain reader.
**Mode:** mvp
**Depends on**: Phase 2
**Requirements**: AI-01, AI-02, AI-03, AI-05, AI-06, AI-07, SET-01, SET-02, SET-03, SET-04, SET-05, SET-06, SET-07, LIST-06, DIST-05
**Success Criteria** (what must be TRUE):
  1. API key setup works end to end:
     - The user picks "Own API key" in a backend picker. The picker explains the privacy and cost implications of each option and discloses that article titles, links and feed country codes are sent to the chosen provider.
     - The user connects an Anthropic, OpenAI or OpenAI-compatible key and picks a model. A cheap model is pre-filled as the default.
     - One tap confirms that the key and model work.
     - The key is masked in the UI, encrypted with the Keystore, never logged and absent from Android backups.
  2. Every newly fetched article, in any language, gets exactly one preset category: Politics, World, Country, Society, Economy, Tech, Science, Health, Sport, Culture/Cinema, Entertainment/Gossip or Other. Each article shows a pending, analyzed or failed status. Failures retry with backoff, and the UI stays responsive throughout.
  3. The user can browse the list by category, with an unread count per category.
  4. Analysis is cost-safe and robust:
     - Articles that were already analyzed are never sent again, across re-fetches and restarts.
     - New articles are sent in batches.
     - Article text that tries to give the model instructions cannot change the result.
     - Schema validation rejects invalid model output, and such articles get the category Other.
  5. The user sees the number of articles analyzed and tokens used today and this month. A daily token cap pauses analysis with a clear message when it is reached. With no backend configured, the app works as a plain reader that shows unanalyzed articles and points the user to AI setup.
**Plans**: 25 plans
Plans:
**Wave 1**
- [x] 03-01-PLAN.md — Tracer: stored articles are sent once through the whole pipeline and results saved, with a dev fake provider and this phone's consent record (AI-01, AI-05) *(factory jobs 033, 034)*

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 03-02-PLAN.md — The category tag on reading-list rows (AI-01, AI-05) *(factory jobs 033, 034)*

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 03-03-PLAN.md — Validated replies, wire schema, payload and queue tests (AI-01) *(factory job 033)*

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 03-04-PLAN.md — Connect your key, consent first: disclosure, Keystore storage, test, restored connections ask again (SET-07, SET-02, SET-01, SET-03, SET-04) *(factory jobs 037, 038, 043, 044, 045)*
- [ ] 03-05-PLAN.md — Safe payload, aligned category prompt, bounded and judged batches (AI-07, AI-02, AI-01, AI-06)

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 03-06-PLAN.md — AI analysis page: backend picker, connection, What is sent, remove key (SET-01, SET-02, SET-07) *(factory jobs 037, 038, 045)*

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 03-07-PLAN.md — Secrecy guards: backup, logging and dependency tests (SET-02, SET-07) *(factory jobs 038, 045)*

**Wave 7** *(blocked on Wave 6 completion)*
- [x] 03-08-PLAN.md — Usage ledger and daily token cap, migration 0013 (SET-06, SET-05) *(factory jobs 040, 041)*

**Wave 8** *(blocked on Wave 7 completion)*
- [x] 03-09-PLAN.md — Budgeted key test and country stamp on results (SET-06, AI-06) *(factory jobs 035, 041)*

**Wave 9** *(blocked on Wave 8 completion)*
- [x] 03-10-PLAN.md — Attempts, refunds, backoff, rejected-article isolation and one send per link (AI-05, AI-06) *(factory jobs 034, 035)*

**Wave 10** *(blocked on Wave 9 completion)*
- [x] 03-11-PLAN.md — Run controller: gates, persisted pauses and settings changes (AI-05, SET-06) *(factory jobs 034, 041)*

**Wave 11** *(blocked on Wave 10 completion)*
- [x] 03-12-PLAN.md — Triggers, retry timers and status derivation (AI-05, SET-06) *(factory jobs 034, 041)*

**Wave 12** *(blocked on Wave 11 completion)*
- [x] 03-13-PLAN.md — Gated AI SDK install and the pinned native POST transport (AI-03, SET-02) *(factory jobs 038, 039)*

**Wave 13** *(blocked on Wave 12 completion)*
- [x] 03-14-PLAN.md — Anthropic and OpenAI providers over native HTTP, key leak tests (AI-03, AI-07, SET-02, SET-03) *(factory jobs 036, 038, 039, 043)*

**Wave 14** *(blocked on Wave 13 completion)*
- [x] 03-15-PLAN.md — OpenAI-compatible connection, base URL policy and JSON mode test (AI-03, SET-03, SET-04) *(factory jobs 039, 043, 044)*

**Wave 15** *(blocked on Wave 14 completion)*
- [x] 03-16-PLAN.md — Analysis status: list message and AI page status (AI-05, SET-06) *(factory jobs 034, 041)*

**Wave 16** *(blocked on Wave 15 completion)*
- [x] 03-17-PLAN.md — Reader category line, updated in place (AI-05) *(factory job 034)*

**Wave 17** *(blocked on Wave 16 completion)*
- [x] 03-18-PLAN.md — Usage figures and the daily limit setting (SET-05, SET-06) *(factory jobs 040, 041)*

**Wave 18** *(blocked on Wave 17 completion)*
- [x] 03-19-PLAN.md — Source country per feed: suggestion, storage and backfill (AI-01, AI-06) *(factory jobs 033, 035)*

**Wave 19** *(blocked on Wave 18 completion)*
- [x] 03-20-PLAN.md — Source country in Feed settings with the picker, and the other feed writers (AI-01) *(factory job 033)*

**Wave 20** *(blocked on Wave 19 completion)*
- [x] 03-21-PLAN.md — Browse by category: chip row, category view and reader (LIST-06) *(factory job 046)*

**Wave 21** *(blocked on Wave 20 completion)*
- [x] 03-22-PLAN.md — Category chip unread counts and empty states (LIST-06) *(factory job 046)*

**Wave 22** *(blocked on Wave 21 completion)*
- [x] 03-23-PLAN.md — Plain reader without a key: setup card and no AI traffic (DIST-05) *(factory job 047)*

**Wave 23** *(blocked on Wave 22 completion)*
- [ ] 03-24-PLAN.md — Evaluation harness and repository guards (AI-02, AI-07)

**Wave 24** *(blocked on Wave 23 completion)*
- [ ] 03-25-PLAN.md — Multilingual and attack fixtures, device runbook (AI-02, AI-07, SET-02, SET-07)
**UI hint**: yes
**Research**: Needed. Run the AI-SPEC flow (`/gsd-ai-integration-phase`). It should cover:
  - Taxonomy definitions, including what "Country" means.
  - A single analysis call whose output schema already reserves per-criterion filter verdicts for Phase 4.
  - Batching.
  - AI SDK provider adapters that run over native fetch.
  - The usage ledger.
- **Notes** (status 2026-12-04):
  - Built by the software factory, one requirement per job (033–047), reusing these plans. A plan is ticked once every requirement it names is merged. 14 of 15 requirements are merged and ticked.
  - AI-02 stays unticked on purpose: its text says "categorization and filtering", and filtering arrives in Phase 4. Its categorization half is merged (job 042: offline proof plus the gated live evaluation harness). Plans 03-05, 03-24 and 03-25 stay unticked because they name AI-02.
  - UAT (`03-UAT.md`): 12 passed, 1 skipped (test 6, local OpenAI-compatible server). Security (`03-SECURITY.md`): 62/62 threats closed. Validation (`03-VALIDATION.md`): partial. Verification (`03-VERIFICATION.md`): `human_needed`.
  - Still open: the live per-language accuracy run (needs the labeled `evals/data/`), the live prompt-injection measurement, and the device-only checks.
  - The code has 13 category keys: `music` was added in job 033's rework. The success criterion above and AI-01 in REQUIREMENTS.md still list 12.

### Phase 4: Exclusion Filtering
**Goal**: The user describes in plain words what they never want to see, and the reading list reliably excludes it. Every hidden article stays reviewable, explained and correctable, and filter accuracy is proven on a multilingual test set before release.
**Mode:** mvp
**Depends on**: Phase 3
**Requirements**: FILT-01, FILT-02, FILT-03, FILT-04, FILT-05, FILT-06, FILT-07, FILT-08, FILT-09, FILT-10, FILT-11, FILT-12, AI-08, READ-06, DATA-03, BG-05
**Success Criteria** (what must be TRUE):
  1. The user can add, edit, delete and toggle free-text criteria such as "no sport" or "no celebrity gossip". Before saving a criterion, they can preview which of the last 50 articles it would hide. They can also add whole-word keyword rules, optionally scoped to one feed, that hide matches before any AI call.
  2. Articles that match an enabled criterion leave the reading list and move to a Filtered section, whose badge shows how many were filtered today. Each filtered article shows the criterion it matched and a short reason. The reason also appears in the reader header, which shows the title, source, author, date and category. Filtered articles stay reviewable for 7 days and read, unsaved articles for 30 days. Saved articles are never removed.
  3. The user can restore a filtered article ("not a match"), hide a visible article by hand, or change an article's category. These overrides survive re-analysis and a round trip through the JSON export/import. That export/import is versioned and covers settings, criteria, keyword rules and overrides; API keys are never exported.
  4. Changing criteria re-evaluates recent articles. When the user's own API key is in use, the app first shows how many articles that affects and asks for confirmation. When a backend is configured, unanalyzed articles never slip into the reading list. They wait in a Pending state behind an "N awaiting analysis" banner, unless a setting shows them in the list instead.
  5. A multilingual labeled test set that includes prompt-injection fixtures measures categorization and filter accuracy. The set, the scoring, the accuracy gate and the live evaluation suite are built and proven offline in this phase. Meeting the agreed release threshold on a live run blocks the Play launch (Phase 6), not the completion of this phase.
**Plans**: 39 plans
Plans:
**Wave 1**
- [ ] 04-01-PLAN.md — Validate source country codes at every write and send boundary (DATA-03)
- [ ] 04-02-PLAN.md — Move the list predicates and the shared test helpers out of their crowded files (FILT-05)
- [ ] 04-35-PLAN.md — Move the reading row and three reader parts into their own files (FILT-05)
- [ ] 04-36-PLAN.md — Split the existing UI strings by feature (FILT-05)

**Wave 2** *(blocked on Wave 1 completion)*
- [ ] 04-03-PLAN.md — Migration 0016 and the criteria repository (FILT-01)
- [ ] 04-04-PLAN.md — Consent version 2 and the new disclosure (FILT-01)
- [ ] 04-37-PLAN.md — Empty Phase 4 string catalogs so parallel jobs never edit one file (FILT-05)

**Wave 3** *(blocked on Wave 2 completion)*
- [ ] 04-05-PLAN.md — Criteria in the single analysis call, core half: request shape, verdict validation and output budget (FILT-02)
- [ ] 04-07-PLAN.md — Hide an article by hand, with Undo (FILT-05)
- [ ] 04-08-PLAN.md — Filters page: add, edit and delete criteria (FILT-01)
- [ ] 04-26-PLAN.md — Filter evaluation fixtures: schemas, loader, validator and the first-pass data (AI-08)

**Wave 4** *(blocked on Wave 3 completion)*
- [ ] 04-09-PLAN.md — The single hidden predicate, the Filtered view, its chip and menu (FILT-02)
- [ ] 04-27-PLAN.md — Scoring and the accuracy gate (AI-08)
- [ ] 04-29-PLAN.md — Full fixtures for Italian, English and Spanish (AI-08)
- [ ] 04-38-PLAN.md — Criteria through the provider seam: callModel, analyze with criteria and fake verdicts (FILT-02)

**Wave 5** *(blocked on Wave 4 completion)*
- [ ] 04-06-PLAN.md — Main call end to end: verdicts stored with the category (FILT-02)
- [ ] 04-10-PLAN.md — Change an article's category and keep it (FILT-06)
- [ ] 04-11-PLAN.md — Filtered badge with today's count (FILT-10)
- [ ] 04-30-PLAN.md — Full fixtures for Arabic and Hindi (AI-08)
- [ ] 04-33-PLAN.md — Criterion-only pass request, estimate and validation (FILT-09)

**Wave 6** *(blocked on Wave 5 completion)*
- [ ] 04-13-PLAN.md — Not a match: restore a filtered article (FILT-04)
- [ ] 04-15-PLAN.md — Keyword rule matcher, repository and ingest hook (FILT-12)
- [ ] 04-17-PLAN.md — Pending predicate, list scope and hold policy (FILT-11)
- [ ] 04-28-PLAN.md — Evaluation harness, live suite and runbook (AI-08)
- [ ] 04-31-PLAN.md — Full fixtures for Chinese and Japanese (AI-08)

**Wave 7** *(blocked on Wave 6 completion)*
- [ ] 04-18-PLAN.md — Awaiting banner, awaiting list and the hold-back setting (FILT-11)
- [ ] 04-19-PLAN.md — Preview a criterion on stored articles at a stated cost (FILT-09)
- [ ] 04-22-PLAN.md — Daily cleanup of old articles with a tombstone (BG-05)
- [ ] 04-24-PLAN.md — Backup file: strict reading, confirmed layout and secret-free export (DATA-03)
- [ ] 04-32-PLAN.md — Prompt-injection set and the evaluation exit (AI-08)

**Wave 8** *(blocked on Wave 7 completion)*
- [ ] 04-12-PLAN.md — Reason line on every hidden article (FILT-03)
- [ ] 04-14-PLAN.md — Switch a criterion on and off (FILT-07)
- [ ] 04-16-PLAN.md — Keyword rules on the Filters page (FILT-12)
- [ ] 04-34-PLAN.md — Merge an imported backup, all or nothing (DATA-03)

**Wave 9** *(blocked on Wave 8 completion)*
- [ ] 04-20-PLAN.md — Backfill pass over stored articles within the daily cap (FILT-08)
- [ ] 04-23-PLAN.md — Reader notice for a hidden article and correction there (READ-06)
- [ ] 04-25-PLAN.md — Backup screens: export, import, review and summary (DATA-03)
- [ ] 04-39-PLAN.md — Filtered with AI off, its empty states and the count parity test (FILT-02)

**Wave 10** *(blocked on Wave 9 completion)*
- [ ] 04-21-PLAN.md — Re-evaluation confirmation, Check now and status lines (FILT-08)
**UI hint**: yes
**Research**: Needed. Run the AI-SPEC flow (`/gsd-ai-integration-phase`). It should cover:
  - Criteria prompt design inside the single analysis call.
  - Verdict storage per article and criterion, so that adding a criterion evaluates only that criterion.
  - The eval methodology.
  - Agreeing the AI-08 accuracy threshold.
- **Notes** (status 2026-12-04):
  - Planned as 39 plans in 10 waves for the software factory, one requirement per job. Plans 04-35 to 04-37 were split out of 04-02 so that no job touches 15 or more files for the behaviour-neutral split; all four carry the FILT-05 tag as precursors. Plan 04-38 (the services half of the criteria path) was split out of 04-05 and plan 04-39 (the AI-off chip row, the Filtered empty states and the count parity) out of 04-09 for the same reason; 04-05, 04-38 and 04-09 are FILT-02 precursors and 04-39 is its final plan. A plan is ticked once every requirement it names is merged. Foundation plans carry a requirement tag so that job-level dependencies stay acyclic, and plans that edit the same file declare an edge between them. The requirements complete in this order, by the wave of each one's final plan: FILT-05 and FILT-01, FILT-06 and FILT-10, FILT-04, AI-08, FILT-09, FILT-11 and BG-05, FILT-03, FILT-07 and FILT-12, FILT-02, DATA-03 and READ-06, then FILT-08.
  - Plan 04-24 pauses at a `checkpoint:decision` (D-19): the owner confirms the exact backup file layout before the export writes anything, because a shipped backup format cannot be changed.
  - AI-02 is not in this phase's requirement list and no Phase 4 plan names it, so the Phase 3 plans that name it stay unticked. Phase 4 delivers the filtering half of its text; ticking it is a separate decision.
  - Per D-22 no plan requires a passing live run. The live accuracy and injection runs, the reader labeling session (F2) and the four device checks are owed to Phase 6 and are listed in `docs/runbooks/ai-evaluation.md` by plan 04-32.

### Phase 5: Background Refresh & On-Device AI
**Goal**: Where the platform allows, the list is ready when the user opens the app. Feeds refresh in the background, articles are also analyzed there for own-key users who opt in, and capable phones can analyze for free on-device.
**Mode:** mvp
**Depends on**: Phase 4
**Requirements**: BG-01, BG-02, BG-04, AI-04
**Success Criteria** (what must be TRUE):
  1. With the app closed, feeds refresh at the chosen interval (15m, 30m, 1h by default, 3h, 6h or manual only) and respect the Wi-Fi and charging restrictions. New articles are in the list the next time the app opens. This is verified by leaving Samsung and Xiaomi devices idle overnight.
  2. An own-key user who opts in after a clear disclosure finds newly fetched articles already categorized and filtered when they open the app, within their daily token cap.
  3. On a supported device, the user can select on-device AI (Gemini Nano) and watch articles get categorized and filtered while the app is open, with visible progress.
  4. On an unsupported device, the app explains why on-device AI is unavailable and offers the own-key or plain-reader path instead.
**Plans**: TBD
**UI hint**: yes
**Research**: Needed, and spikes come first. The questions to settle:
  - Background Runner 3.0.0 versus a native Kotlin WorkManager worker: engine globals, running feedsmith in the runner, KV inbox size limits and OEM throttling.
  - ML Kit GenAI prompt plugin: maturity, supported devices, blocking of background use, the 256-token output cap and the embeddings fallback.
  - Hardware: this phase needs a physical Gemini Nano device plus Samsung and Xiaomi phones.
**Notes**:
  - These are optional "where available" bonuses, isolated so they cannot block the launch. Phase 6 does not depend on this phase.
  - A throwaway background spike can run any time after Phase 1 to settle the mechanism choice early.
  - Anything not ready when closed testing ends moves to a post-launch update instead of holding the release.

### Phase 6: Play Store Launch
**Goal**: Anyone can install the app for free from Google Play, and its privacy claims are true and verified.
**Mode:** mvp
**Depends on**: Phase 4
**Requirements**: SET-08, DIST-03, DIST-04
**Success Criteria** (what must be TRUE):
  1. The release build never asks for an account and contains no analytics or tracker SDKs. Its only network traffic goes to feed hosts and the AI provider the user chose. A dependency and network audit confirms this.
  2. A hosted privacy policy, an accurate Data Safety declaration (including that article text goes to the user's own AI provider), a content rating and the News app declaration are submitted and accepted in Play Console.
  3. Closed testing completes (12 testers opted in for 14 continuous days), and the app is published to production and can be installed from the Play Store.
**Plans**: TBD
**Research**: Needed. How Data Safety treats transfers to the user's own AI provider, the scope of the AI-Generated Content policy, and the background-work declaration if Phase 5 ships.
**Notes**:
  - The launch builds on Phase 4 alone, so the risky Phase 5 work never holds the release.
  - If Phase 5 items merge before submission, the Data Safety declaration and the background-work declaration must cover them.
  - This is the only release (D-05). Create the upload key, check the release install on a phone, then upload to closed testing (see `docs/runbooks/android-install-release.md`). Plan for at least 14 days of closed testing plus Google's production-access review before the app can be published.
  - Recruit the 12 testers before the upload, so the 14 days start as soon as the build is live.

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 2 → 3 → 4 → 5 → 6. Phases 5 and 6 both build on Phase 4 alone, so they can run in parallel and the launch never waits on Phase 5.

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Android Shell & First Feed | 0/0 | Complete    | 2026-11-24 |
| 2. Complete Feed Reader | 21/21 | Complete    | 2026-11-26 |
| 3. Cloud AI Categorization | 22/25 | In verification | - |
| 4. Exclusion Filtering | 0/39 | Planned | - |
| 5. Background Refresh & On-Device AI | 0/TBD | Not started | - |
| 6. Play Store Launch | 0/TBD | Not started | - |
