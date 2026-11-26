# Backlog

`/factory next` builds the first unchecked item whose `(after ...)` requirements
are ticked in `.planning/REQUIREMENTS.md`, and checks it off with its job id.
`/factory from-gsd <phase>` adds a phase's requirements here.
- [x] DIST-01: The web codebase is packaged into a signed Android App Bundle targeting the current Play API level (36) and compliant with 16 KB page size [phase 1] → 001-android-app-bundle
- [x] DIST-02: The app has native-feel basics: system back gesture, themed status bar, splash screen, edge-to-edge layout [phase 1] (after DIST-01) → 002-native-feel-basics
- [x] SET-09: The UI is in English with all strings externalized for future translation [phase 1] (after DIST-01) → 003-externalized-ui-strings
- [x] FEED-01: User can add a feed by direct RSS/Atom URL; the app validates it by fetching and parsing before saving and shows the feed title and favicon [phase 1] (after DIST-01, FEED-03, SET-09) → 005-add-feed-by-url
- [x] FEED-03: App parses RSS 2.0, RSS 1.0/RDF and Atom 1.0 feeds tolerantly (non-UTF-8 encodings, CDATA, relative URLs, missing dates, HTML entities in titles) [phase 1] (after DIST-01) → 004-tolerant-feed-parsing
- [x] FEED-07: Re-fetching a feed never creates duplicate articles and never re-triggers AI analysis for already-known articles (identity by guid → link → title+date) [phase 1] (after FEED-01) → 006-no-duplicate-articles
- [x] LIST-01: User sees a reading list of non-filtered articles, newest first (oldest-first option), that scrolls smoothly with thousands of articles [phase 1] (after FEED-01, SET-09) → 007-reading-list
- [x] FEED-02: User can enter a website URL and the app autodiscovers its feed(s) (`<link rel="alternate">` then common paths), with a picker when several are found [phase 2] → 009-feed-autodiscovery
- [x] FEED-04: User can rename a feed, change its URL, or remove it [phase 2] (after LIST-07, FEED-02) → 024-feed-settings
- [x] FEED-05: User sees a feed list with title, favicon and unread count per feed [phase 2] (after READ-07) → 021-feed-list-counts
- [x] FEED-06: User sees per-feed health: last fetch time, last error, and a "not updated in N days" indicator [phase 2] (after FEED-05) → 022-feed-health
- [x] LIST-02: Each article row shows title, source name and favicon, relative time, category chip, and thumbnail when available [phase 2] (after READ-08) → 029-full-article-row
- [x] LIST-03: Opening an article marks it read; user can toggle read/unread manually; read rows are visually dimmed [phase 2] (after READ-01) → 011-read-state
- [x] LIST-04: User can mark all articles in the current view (all / category / feed) as read, with an undo [phase 2] (after BG-03) → 014-mark-all-read
- [x] LIST-05: User can toggle "unread only" and the choice persists [phase 2] (after LIST-04) → 015-unread-only-toggle
- [x] LIST-07: User can browse articles by feed (source) [phase 2] (after FEED-06) → 023-browse-by-feed
- [x] LIST-08: User can pull to refresh, which fetches all feeds and analyzes new articles in the foreground [phase 2] (after LIST-03) → 012-pull-to-refresh
- [x] LIST-09: User can star/save an article and see all saved articles in a Saved view [phase 2] (after LIST-11) → 017-saved-articles
- [x] LIST-10: User can swipe an article row to mark read/unread or save it, without conflicting with the system back gesture [phase 2] (after LIST-09) → 018-swipe-row-actions
- [x] LIST-11: First-run and empty states guide the user ("Add feed" / "Import OPML" when no feeds, "All caught up" when nothing unread) [phase 2] (after LIST-05) → 016-empty-states
- [x] READ-01: User can open an article in a reader view with clean typography; all feed and page HTML is sanitized (no scripts, event handlers or tracking pixels) and relative URLs are rewritten [phase 2] → 010-article-reader-view
- [x] READ-02: For summary-only articles the app extracts the full text from the web page (Readability-style), falling back feed content → extracted page → summary plus an "extraction failed" notice [phase 2] (after FEED-04) → 025-full-text-extraction
- [x] READ-03: User can set a feed to "always fetch full article" [phase 2] (after READ-02) → 026-always-fetch-full-article
- [x] READ-04: User can choose light/dark/system theme and reader text size [phase 2] (after READ-03) → 027-theme-and-text-size
- [x] READ-05: User can move to the next/previous article within the current list context [phase 2] (after LIST-10) → 019-reader-prev-next
- [x] READ-07: User can share an article's link via the Android share sheet [phase 2] (after READ-05) → 020-share-article-link
- [x] READ-08: User can read previously fetched articles (feed content and extracted text) while offline [phase 2] (after READ-04) → 028-offline-reading
- [x] DATA-01: User can import feeds from an OPML file (nested outlines, duplicates tolerated) and sees a summary (imported / duplicates / invalid) [phase 2] (after LIST-02) → 030-opml-import
- [x] DATA-02: User can export feeds as an OPML file [phase 2] (after DATA-01) → 031-opml-export
- [x] BG-03: When opened, the app refreshes automatically if data is older than 15 minutes [phase 2] (after LIST-08) → 013-auto-refresh-on-open
- [ ] Fix the flaky e2e test "Unread only is shared with the List tab, and a read feed is All caught up" (`tests/e2e/feeds.spec.ts:542`): the popover can stay open after Escape, failing about 8 runs in 15 on development
