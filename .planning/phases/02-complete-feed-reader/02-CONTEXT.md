# Phase 2: Complete Feed Reader - Context

**Gathered:** 2026-11-24
**Status:** Ready for planning

<domain>
## Phase Boundary

With no AI configured, the app becomes a reliable everyday RSS reader:

- **Feed management:** autodiscovery from a website URL; rename, change URL, remove; per-feed health; OPML import and export.
- **Reading-list triage:** full rows; read state with dimming; mark-all-read with undo; a persistent unread-only toggle; a Saved view; swipe actions; browsing by feed; first-run and "All caught up" empty states.
- **Refresh:** pull-to-refresh, plus an automatic refresh on open when data is more than 15 minutes old.
- **Reader:** a sanitized reader view with the fallback chain feed content → Readability extraction → summary plus notice; a per-feed "always fetch full article" option; theme and text size; next/prev; share; offline reading of previously fetched articles.

Requirements: FEED-02, FEED-04, FEED-05, FEED-06, LIST-02, LIST-03, LIST-04, LIST-05, LIST-07, LIST-08, LIST-09, LIST-10, LIST-11, READ-01, READ-02, READ-03, READ-04, READ-05, READ-07, READ-08, DATA-01, DATA-02, BG-03.

Not in this phase:
- Any AI: the category chip stays an empty reserved slot (LIST-02 note), and there is no category browsing (LIST-06 is Phase 3).
- The Filtered tab and reader filter reason (Phase 4).
- Retention pruning (BG-05, Phase 4).
- Background refresh (Phase 5).
- Opening links in an external browser (RDX-01, v2).
- Full-text search (RDX-02, v2).

</domain>

<decisions>
## Implementation Decisions

Phase 1 decisions still apply and are referenced as "P1 D-xx" (see `.planning/phases/01-android-shell-first-feed/01-CONTEXT.md`):
- Bottom tabs List · Filtered · Saved · Feeds, with Settings behind the gear icon (P1 D-09). The **Saved** tab appears in this phase when LIST-09 merges (P1 D-10).
- Comfortable row density with a thumbnail slot on the right (P1 D-12).
- The ⋮ overflow menu holds the sort order (P1 D-13).
- The + button on the Feeds tab opens the add sheet (P1 D-14).
- Material You theming through Ionic CSS variables (P1 D-03).
- One release only, at the end; debug builds on one physical phone (P1 D-05, D-08).

### Images & privacy
- **D-01:** Remote images are **tap-to-load** by default. Nothing contacts an image host unless the user opts in.
- **D-02:** A **"Load images"** setting, **off by default**, lives in Settings.
  - When it is off, list rows show no thumbnail (the slot stays empty or shows the feed favicon) and the reader shows image placeholders.
  - When it is on, thumbnails (LIST-02) and article images load automatically.
- **D-03:** Images are fetched through **native HTTP (CapacitorHttp)**, with no Referer sent. They are cached locally and rendered from local data (`data:` or `blob:` URLs).
  - The production CSP stays strict: `img-src 'self' data:`, plus `blob:` only if it is needed. It is **not** opened to `https:`.
  - Loaded images are available offline (READ-08).
  - The cache needs a size cap and cleanup; the planner picks the storage and limits.
  — **Reversibility:** costly — switching later to direct WebView loading means loosening the CSP and replacing the image pipeline across the list and the reader.
- **D-04:** In the reader, **one tap loads every image in that article**. It is triggered by a "Load images" bar at the top of the article or by tapping any placeholder.
- **D-05:** Tracking pixels are stripped during sanitization (1×1 or tiny images, known tracker patterns) so they never become placeholders.
- **D-06:** Embedded media (video, audio, iframes such as YouTube, forms, web fonts) is **removed**. An "Embedded media" link placeholder stays in its place, and tapping it opens the Share / Copy link sheet (D-11).
  - This satisfies the 01-SECURITY forward flag on restricting media, forms and fonts, through DOMPurify config or extra CSP directives (`media-src 'none'; form-action 'none'; font-src 'self'`).

### Reader experience
- **D-07:** Next/prev (READ-05) works **both ways**:
  - A bottom toolbar with **‹ Prev · Share · Aa · Save · Next ›**.
  - A horizontal swipe to page between articles, ignored when it starts near the screen edges so the system back gesture always wins.
  - "Current list context" means the list the reader was opened from (All, a single feed, Saved, unread-only, with the current sort order).
- **D-08:** An **Aa** button in the reader opens a sheet with the theme (light / dark / system) and a text-size slider, applied live. The same options also appear in **Settings**, which gets its first screen in this phase behind the gear icon, together with "Load images" (D-02).
- **D-09:** The theme applies to the **whole app**, with Material You dynamic color in both light and dark. Text size applies to the **reader only**. Both persist in Preferences.
- **D-10:** Full-text extraction (READ-02) runs **when an article is opened**.
  - The reader first shows what it has (the summary), with a loading indicator, then swaps in the extracted text.
  - For feeds set to **"always fetch full article"** (READ-03), new articles are **prefetched and extracted during refresh**, so they are ready and readable offline.
  - The extracted text is cached, with source `extracted` or `failed`, so it is never fetched twice and is available offline (READ-08).
  - Fallback chain: complete feed content → Readability extraction → summary plus an "extraction failed" notice.
- **D-11:** Tapping a link inside an article opens an action sheet with **Share link** (the Android share sheet, the same mechanism as READ-07) and **Copy link**. The WebView never navigates away. Opening in an external browser stays deferred to v2 (RDX-01).

### List triage & refresh
- **D-12:** Swipe actions (LIST-10) use `IonItemSliding`:
  - **swipe left** (revealing the right side) toggles **read/unread**;
  - **swipe right** (revealing the left side) toggles **saved**;
  - there is an edge dead-zone, so swipes that start at the screen edge go to the system back gesture.
- **D-13:** With **unread-only** on, an article marked read (opened, swiped or mark-all) **stays in place, dimmed**. It disappears only on the next refresh, a view switch, or a return to the list. Nothing reflows under the user's finger, and the scroll position survives a trip to the reader.
- **D-14:** **Unread only** (persisted, LIST-05) and **Mark all as read** both go in the reading list's **⋮ overflow menu**, next to the sort order. Mark-all-read applies to the current view (All, or one feed) and shows a toast with **Undo** (LIST-04). The top bar stays clean for the Phase 3 category chips (P1 D-11).
- **D-15:** Refresh feedback is quiet:
  - Pull-to-refresh shows the standard `IonRefresher` spinner.
  - The automatic refresh on open shows a thin progress bar under the header.
  - Afterwards a toast appears only when there is something to say: "N new articles", or "N feeds failed — View", which links to the Feeds tab where per-feed errors are shown (FEED-06).
- **D-16:** The automatic refresh (BG-03) triggers on **cold start and on resume** (`@capacitor/app` `resume`) whenever the last successful refresh is more than 15 minutes old.

### Feeds & OPML
- **D-17:** On the Feeds tab, **tapping a feed opens its article list** (LIST-07): the same reading-list component, filtered to that feed, with its own ⋮ menu.
  - A **⋮ on each feed row** (and in that feed's list header) opens a **Feed settings** page with:
    - the name (rename);
    - the URL (change, re-validated by fetching);
    - "Always fetch full article" (READ-03);
    - health details (last fetch time, last error);
    - **Remove**.
- **D-18:** Each feed row on the Feeds tab shows the title, favicon and unread count (FEED-05), plus compact health hints: last fetch time, an error icon when the last fetch failed, and a "not updated in N days" badge (FEED-06).
- **D-19:** Removing a feed asks for confirmation ("Remove <feed>? Its articles will be deleted; saved articles are kept."). It deletes the feed's articles **except saved ones**, which stay in the Saved view with their source name kept.
  - Today `articles.feed_id` is `NOT NULL ... ON DELETE CASCADE`, so this needs a forward-only migration. Options include a nullable `feed_id` with a denormalized source name, or a soft-deleted feed row; the planner chooses.
  — **Reversibility:** costly — this changes the article/feed ownership model that every list query and Phase 4 retention (BG-05) build on.
- **D-20:** The "not updated" indicator appears when a feed has had **no new articles for 30 days**. The threshold is fixed, not adaptive.
- **D-21:** OPML import (DATA-01):
  - Parse the file and **flatten nested folders**, since the app has no folders and no folder metadata is stored.
  - **Save every new feed URL immediately**, without fetching each one first.
  - Show the summary: imported / duplicates (P1 D-16 URL normalization) / invalid (malformed or non-http(s) URLs).
  - Then run one refresh with the usual progress. Feeds that fail surface through the normal per-feed health errors.
  - Validate imported favicons as `data:image/` only (01-SECURITY T-1-12).
- **D-22:** **Import OPML** and **Export OPML** go in the **Feeds tab ⋮ menu**. Import OPML also appears in the first-run empty state (LIST-11), next to "Add feed". Import uses `@capawesome/capacitor-file-picker`. Export (DATA-02) writes the file to the cache directory and opens the **Android share sheet** (`@capacitor/filesystem` + `@capacitor/share`).
  - Recheck `file_paths.xml` `external-path "."` when share grants URIs (01-SECURITY T-1-22).
- **D-23:** Autodiscovery (FEED-02) checks `<link rel="alternate">` first, then common paths.
  - If **one feed** is found, it is added directly, exactly like a direct feed URL.
  - If **several** are found, a single-choice picker lists each feed's title, type and URL, with the first `<link rel="alternate">` preselected.
  - This replaces P1 D-15's "this looks like a web page" error. That message remains only when discovery finds nothing.

### Claude's Discretion
- The image cache storage (SQLite blob vs Filesystem), its size cap and eviction policy.
- The exact tracking-pixel heuristics and the DOMPurify allow-list.
- The heuristic that decides when feed content is "complete" enough to skip extraction.
- How the reader opens: a pushed page within the tab stack is expected.
- The reader header layout: title, source, author and date. The category and filter reason come in Phases 3 and 4.
- The swipe-to-page component, as long as edge swipes are excluded (D-07).
- Fetch concurrency during refresh and OPML import (research suggests 4–6).
- Empty-state wording and illustrations (LIST-11), and the Saved view's sort order (follows the list sort).
- The Settings screen layout: a first section for Appearance (theme, text size) and Images (Load images).
- Exact toast and error copy, which must come from the string catalog.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project rules and stack
- `AGENTS.md`: binding repo rules:
  - `src/core` stays DOM-free;
  - only `src/platform` imports Capacitor;
  - the CapacitorHttp direct API, with fetch patching off;
  - forward-only Drizzle migrations;
  - DOMPurify, and no `innerHTML` for list text;
  - the string catalog and `Intl`;
  - Ionic md mode;
  - the dependency allow-list;
  - the browser dev mode with `fixtures/feeds/`.
- `.planning/research/STACK.md`: pinned versions and the dependency allow-list, which covers `@mozilla/readability` 0.6.0, `dompurify` 3.5.x, `feedsmith` (OPML parse and generate), `@capacitor/filesystem`, `@capacitor/share`, `@capawesome/capacitor-file-picker`, `@capacitor/app` and `@tanstack/react-virtual`.
- `.planning/research/ARCHITECTURE.md`: target schema (`is_read`, `is_starred`, `article_content.source` `'feed' | 'extracted' | 'failed'`, `extracted_at`), the reader pipeline (HttpPort.get → DOMParser → Readability → DOMPurify → cache), the scale guidance (concurrency 4–6) and the binding anti-patterns.
- `.planning/research/PITFALLS.md`:
  - Pitfall 2: unsanitized HTML in a privileged WebView;
  - Pitfall 4: native HTTP and CORS;
  - Pitfall 9: unreliable reader extraction;
  - Pitfall 12: large lists and storage;
  - the UX Pitfalls and "Looks Done But Isn't" checklists.
- `.planning/research/FEATURES.md`: feature expectations for a standard reader.

### Security forward flags
- `.planning/phases/01-android-shell-first-feed/01-SECURITY.md` § "Forward flags for later phases": favicon `data:image/` validation on import (T-1-12), `file_paths.xml` recheck when share grants URIs (T-1-22), and narrowing the backup `database "."` (T-1-15).
- `.planning/STATE.md` § Blockers/Concerns [Phase 2]: before rendering feed/reader HTML, restrict media, forms and fonts. Reader mode must live with `img-src 'self' data:` (resolved by D-01..D-05), `frame-src 'none'` and `base-uri 'none'` (`<base>` only inside a DOMParser document).

### Planning
- `.planning/ROADMAP.md` § Phase 2: goal, the 5 success criteria and notes (the LIST-02 category slot, LIST-08 analysis derived from article state in Phase 3, and BG-03 as a foreground check).
- `.planning/REQUIREMENTS.md`: FEED-02, FEED-04, FEED-05, FEED-06, LIST-02..05, LIST-07..11, READ-01..05, READ-07, READ-08, DATA-01, DATA-02, BG-03.
- `.planning/phases/01-android-shell-first-feed/01-CONTEXT.md`: Phase 1 decisions P1 D-01..D-17 (navigation, row layout, add-feed flow, URL normalization).

### Factory
- `.claude/skills/factory/SKILL.md`, `factory/backlog.md`: phases are built through the factory, one requirement per job (`/factory from-gsd 2`). The spec-writer follows this CONTEXT.md.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `src/ui/components/ReadingList.tsx` (+ `readingListQuery.ts`): the virtualized list. Reuse it for the per-feed list (D-17) and the Saved view, parameterized by view.
- `src/ui/components/ReadingOrderMenu.tsx`: the existing ⋮ menu. Extend it with Unread only and Mark all as read (D-14).
- `src/ui/components/AddFeedSheet.tsx` + `src/services/feeds/addFeed.ts`: the add flow. Autodiscovery and the picker (D-23) plug in where the "web page, not a feed" error is raised today (`src/ui/addFeedMessages.ts`).
- `src/services/feeds/refreshFeed.ts`, `fetchFeed.ts`: single-feed refresh. Pull-to-refresh, the refresh on open and the post-OPML refresh build an all-feeds refresh on top of these.
- `src/core/feed/url.ts` (normalization), `favicon.ts`, `parse.ts` (feedsmith): reuse for OPML duplicate detection and autodiscovery URL resolution. Autodiscovery HTML parsing needs DOMParser, so it belongs outside `src/core`, or in core using a DOM-free approach.
- `src/platform/preferences.ts`: the pattern for persisted settings (unread-only, theme, text size, load images).
- `src/platform/http.ts` / `httpPort.ts` / `httpWeb.ts`: the only native HTTP path. Image fetching (D-03) and page extraction go through it, and the web stand-in serves fixtures.
- `src/ui/relativeTime.ts`, `src/ui/strings/en.ts`: relative time and the string catalog.
- `src/platform/dynamicColor.ts`, `src/ui/theme/colorVariants.ts`: Material You. The app-wide dark/light/system theme (D-09) hooks in here.

### Established Patterns
- Ports and adapters: `src/core` is pure TS, `src/platform` holds the Capacitor adapters plus web stand-ins, `src/data` is the single SQLite writer through repos, `src/services` handles orchestration and `src/ui` is React/Ionic with TanStack Query.
- Forward-only Drizzle migrations in `src/data/migrations/`. Expression indexes are hand-written (0002).
- Untrusted HTML columns (`articles.summary`, `article_content.html`) must be sanitized with DOMPurify before any render.

### Integration Points
- Schema changes needed (new forward-only migrations):
  - read and saved state on `articles` (no columns yet);
  - `article_content.source` enum extended with `extracted` / `failed` plus `extracted_at`;
  - feed fields for custom title, "always fetch full article", last fetch time, last error and last new-article time;
  - the image cache;
  - the feed-removal ownership change (D-19).
- `src/ui/MainTabs.tsx` / `tabBar.ts`: add the Saved tab and routes for the per-feed list, Feed settings, the reader and Settings. `isTabRoot` governs the back button.
- `@capacitor/app` resume listener: the refresh-on-open trigger (D-16).
- `capacitor.config.ts` / `index.html` CSP: possibly add `blob:` to `img-src`, plus `media-src 'none'; form-action 'none'; font-src 'self'`.

</code_context>

<specifics>
## Specific Ideas

- Reader bottom toolbar: `‹ Prev · Share · Aa · Save · Next ›`.
- Feed-removal confirmation copy: "Remove <feed>? Its articles will be deleted; saved articles are kept."
- Refresh failure toast: "N feeds failed — View" → Feeds tab.
- Privacy stance: by default, the app never contacts third-party image hosts. Images are opt-in, fetched natively with no Referer, and cached for offline use.

</specifics>

<deferred>
## Deferred Ideas

- Opening article links or the article in the external browser or a Custom Tab: v2 (RDX-01). Links use Share / Copy for now (D-11).
- An "always load images for this feed" per-feed option: considered and not chosen (D-04). It could return later if users ask for it.
- Keeping OPML folder names as metadata for round-trip export: considered and not chosen (D-21).
- An adaptive staleness threshold based on each feed's posting rhythm: considered and not chosen (D-20).
- A Settings → Data section grouping OPML with the Phase 4 JSON export (DATA-03): Phase 4 may add it. OPML stays in the Feeds ⋮ menu for now.

</deferred>

---

*Phase: 02-complete-feed-reader*
*Context gathered: 2026-11-24*
