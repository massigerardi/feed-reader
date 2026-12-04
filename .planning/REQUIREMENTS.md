# Requirements: feed-reader

**Defined:** 2026-11-23
**Core Value:** The user sees only the news they want: articles from their feeds are correctly categorized and anything matching their free-text exclusion criteria is reliably kept out of the reading list.

## v1 Requirements

Requirements for initial release. Each maps to roadmap phases. Each is sized to be built as one software-factory job.

### Feed Management

- [x] **FEED-01**: User can add a feed by direct RSS/Atom URL; the app validates it by fetching and parsing before saving and shows the feed title and favicon
- [x] **FEED-02**: User can enter a website URL and the app autodiscovers its feed(s) (`<link rel="alternate">` then common paths), with a picker when several are found
- [x] **FEED-03**: App parses RSS 2.0, RSS 1.0/RDF and Atom 1.0 feeds tolerantly (non-UTF-8 encodings, CDATA, relative URLs, missing dates, HTML entities in titles)
- [x] **FEED-04**: User can rename a feed, change its URL, or remove it
- [x] **FEED-05**: User sees a feed list with title, favicon and unread count per feed
- [x] **FEED-06**: User sees per-feed health: last fetch time, last error, and a "not updated in N days" indicator
- [x] **FEED-07**: Re-fetching a feed never creates duplicate articles and never re-triggers AI analysis for already-known articles (identity by guid → link → title+date)

### Reading List

- [x] **LIST-01**: User sees a reading list of non-filtered articles, newest first (oldest-first option), that scrolls smoothly with thousands of articles
- [x] **LIST-02**: Each article row shows title, source name and favicon, relative time, category chip, and thumbnail when available
- [x] **LIST-03**: Opening an article marks it read; user can toggle read/unread manually; read rows are visually dimmed
- [x] **LIST-04**: User can mark all articles in the current view (all / category / feed) as read, with an undo
- [x] **LIST-05**: User can toggle "unread only" and the choice persists
- [x] **LIST-06**: User can browse articles by category, with unread counts per category
- [x] **LIST-07**: User can browse articles by feed (source)
- [x] **LIST-08**: User can pull to refresh, which fetches all feeds and analyzes new articles in the foreground
- [x] **LIST-09**: User can star/save an article and see all saved articles in a Saved view
- [x] **LIST-10**: User can swipe an article row to mark read/unread or save it, without conflicting with the system back gesture
- [x] **LIST-11**: First-run and empty states guide the user ("Add feed" / "Import OPML" when no feeds, "All caught up" when nothing unread)

### Reader Mode

- [x] **READ-01**: User can open an article in a reader view with clean typography; all feed and page HTML is sanitized (no scripts, event handlers or tracking pixels) and relative URLs are rewritten
- [x] **READ-02**: For summary-only articles the app extracts the full text from the web page (Readability-style), falling back feed content → extracted page → summary plus an "extraction failed" notice
- [x] **READ-03**: User can set a feed to "always fetch full article"
- [x] **READ-04**: User can choose light/dark/system theme and reader text size
- [x] **READ-05**: User can move to the next/previous article within the current list context
- [ ] **READ-06**: Reader header shows title, source, author, date and category, plus the filter reason when the article was filtered
- [x] **READ-07**: User can share an article's link via the Android share sheet
- [x] **READ-08**: User can read previously fetched articles (feed content and extracted text) while offline

### AI Analysis

- [x] **AI-01**: Each article is assigned exactly one category from the preset taxonomy — Politics, World, Country (domestic/national news for the source's country), Society, Economy, Tech, Science, Health, Sport, Culture/Cinema, Entertainment/Gossip, Other — with invalid model output mapped to Other
- [x] **AI-02**: Categorization and filtering work for articles in any language
- [x] **AI-03**: User can connect their own API key for Anthropic, OpenAI, or any OpenAI-compatible base URL (OpenRouter, Groq, LAN Ollama, …). Google Gemini is deferred pending a terms review (DIST-03)
- [ ] **AI-04**: On supported devices user can select on-device AI (Gemini Nano); the app probes device capability, explains when it is unavailable, and analyzes while the app is open with visible progress
- [x] **AI-05**: Each article has an analysis status (pending / analyzed / failed); failures retry automatically with backoff and analysis never blocks the UI
- [x] **AI-06**: Each article is analyzed at most once per criteria/prompt/taxonomy version — results are cached and articles are sent to the model in batches
- [x] **AI-07**: Article text cannot alter analysis instructions (prompt-injection safe); model output is validated against a strict schema before use
- [ ] **AI-08**: Categorization and filter accuracy is measured against a multilingual labeled test set (including prompt-injection fixtures) and meets an agreed threshold before release

### Filtering (core value)

- [ ] **FILT-01**: User can add, edit and delete multiple free-text exclusion criteria (e.g. "no sport", "no celebrity gossip")
- [ ] **FILT-02**: Articles matching any enabled criterion are hidden from the reading list and shown in a "Filtered" section
- [ ] **FILT-03**: Each filtered article shows which criterion matched and a short reason
- [ ] **FILT-04**: User can restore a filtered article ("not a match"); the override survives re-analysis
- [ ] **FILT-05**: User can manually hide a visible article; it moves to Filtered with reason "manually hidden"
- [ ] **FILT-06**: User can change an article's category; the override survives re-analysis
- [ ] **FILT-07**: User can enable/disable a criterion without deleting it
- [ ] **FILT-08**: When criteria change, recent articles are re-evaluated; with a user API key the app shows the article count and asks for confirmation first
- [ ] **FILT-09**: Before saving a criterion, user can preview which of the last 50 articles it would hide
- [ ] **FILT-10**: User sees a count of articles filtered today (badge on the Filtered section)
- [ ] **FILT-11**: Articles not yet analyzed are held out of the reading list in a "Pending" state with an "N awaiting analysis" banner that can be opened; a setting can show them in the list instead
- [ ] **FILT-12**: User can define keyword rules (whole-word, optionally scoped to one feed) that hide matching articles deterministically before any AI call

### Background Refresh

- [ ] **BG-01**: Feeds refresh periodically in the background, even when the app is closed
- [ ] **BG-02**: User can set the refresh interval (15m / 30m / 1h default / 3h / 6h / manual only) and restrict refresh to Wi-Fi and/or charging
- [x] **BG-03**: When opened, the app refreshes automatically if data is older than 15 minutes
- [ ] **BG-04**: User can opt in to background AI analysis with their own API key so the list is ready on open, with a clear disclosure of what that implies
- [ ] **BG-05**: Read unsaved articles older than 30 days and filtered articles older than 7 days are removed automatically; saved articles are never removed

### Settings & Privacy

- [x] **SET-01**: User can choose the AI backend (on-device / own API key), with privacy and cost implications explained inline for each
- [x] **SET-02**: The API key is stored encrypted (Keystore-backed), masked in the UI, never logged, and excluded from Android backup and from exports
- [x] **SET-03**: User can test the API key and model with one tap
- [x] **SET-04**: User can choose the model per provider, with a cheap recommended default pre-filled
- [x] **SET-05**: User sees articles analyzed and tokens used today and this month
- [x] **SET-06**: User can set a daily token cap; analysis pauses when reached and the app says so
- [x] **SET-07**: The app discloses that article titles, links and feed country codes are sent to the chosen provider, during setup and in Settings
- [ ] **SET-08**: The app requires no account and contains no analytics or trackers; all data stays on the device
- [x] **SET-09**: The UI is in English with all strings externalized for future translation

### Export / Import

- [x] **DATA-01**: User can import feeds from an OPML file (nested outlines, duplicates tolerated) and sees a summary (imported / duplicates / invalid)
- [x] **DATA-02**: User can export feeds as an OPML file
- [ ] **DATA-03**: User can export and import a versioned JSON file of settings, criteria, keyword rules and overrides; API keys are excluded

### Distribution

- [x] **DIST-01**: The web codebase is packaged into a signed Android App Bundle targeting the current Play API level (36) and compliant with 16 KB page size
- [x] **DIST-02**: The app has native-feel basics: system back gesture, themed status bar, splash screen, edge-to-edge layout
- [ ] **DIST-03**: A hosted privacy policy, an accurate Data Safety form, content rating and the News app declaration are in place
- [ ] **DIST-04**: The app completes Play closed testing (12 testers, 14 days) and is published to production
- [x] **DIST-05**: With no AI backend configured, the app works as a plain feed reader (unanalyzed articles shown) and guides the user to AI setup

## v2 Requirements

Deferred to future release. Tracked but not in current roadmap.

### Notifications

- **NOTF-01**: User receives notifications for new articles matching chosen interests

### Discovery & Onboarding

- **DISC-01**: User can discover feeds by describing their interests
- **DISC-02**: User can pick from bundled starter feed packs per language
- **DISC-03**: User can share a website URL from the browser into the app to add its feed

### Reading

- **RDX-01**: User can open an article in the external browser
- **RDX-02**: User can search stored articles by full text
- **RDX-03**: User can disable image loading on mobile data

### AI & Filtering

- **AIX-01**: Paid hosted cloud-LLM analysis tier (no own key needed)
- **AIX-02**: User corrections are fed back as few-shot examples to improve future decisions
- **AIX-03**: User sees daily filter statistics (per category / criterion)
- **AIX-04**: User can define "only show" (allow) criteria and per-feed criteria scope

### Platform

- **PLAT-01**: UI localized into additional languages (Italian first)
- **PLAT-02**: iOS build from the same codebase

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
|---------|--------|
| User accounts / cloud sync | Needs a backend, cost and GDPR exposure; OPML + JSON export/import covers backup |
| Sync with Feedly/Inoreader/FreshRSS/Miniflux | Large integration surface; server read-state conflicts with local AI filtering |
| AI summaries / TL;DR | Multiplies token cost; small on-device models hallucinate; v1 AI output is category + keep/filter + reason only |
| Duplicate-story clustering across sources | Needs embeddings or cross-article passes; expensive on user keys |
| Custom user-defined categories | Breaks the stable taxonomy prompt quality depends on |
| Relevance/engagement-ranked feed | Opaque, needs tracking, contradicts "user chooses sources" (Artifact lesson) |
| Silent deletion of filtered articles | Destroys trust; filtered items stay reviewable |
| Ads / analytics SDKs | Contradicts privacy positioning; monetization is the future paid AI tier |
| Bias/factuality ratings | Needs a maintained third-party dataset; editorial/legal risk |
| Desktop browser / PWA target | Android only (iOS later); avoids CORS proxy needs |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| FEED-01 | Phase 1 | Complete |
| FEED-02 | Phase 2 | Complete |
| FEED-03 | Phase 1 | Complete |
| FEED-04 | Phase 2 | Complete |
| FEED-05 | Phase 2 | Complete |
| FEED-06 | Phase 2 | Complete |
| FEED-07 | Phase 1 | Complete |
| LIST-01 | Phase 1 | Complete |
| LIST-02 | Phase 2 | Complete |
| LIST-03 | Phase 2 | Complete |
| LIST-04 | Phase 2 | Complete |
| LIST-05 | Phase 2 | Complete |
| LIST-06 | Phase 3 | Complete |
| LIST-07 | Phase 2 | Complete |
| LIST-08 | Phase 2 | Complete |
| LIST-09 | Phase 2 | Complete |
| LIST-10 | Phase 2 | Complete |
| LIST-11 | Phase 2 | Complete |
| READ-01 | Phase 2 | Complete |
| READ-02 | Phase 2 | Complete |
| READ-03 | Phase 2 | Complete |
| READ-04 | Phase 2 | Complete |
| READ-05 | Phase 2 | Complete |
| READ-06 | Phase 4 | Pending |
| READ-07 | Phase 2 | Complete |
| READ-08 | Phase 2 | Complete |
| AI-01 | Phase 3 | Complete |
| AI-02 | Phase 3 | Complete |
| AI-03 | Phase 3 | Complete |
| AI-04 | Phase 5 | Pending |
| AI-05 | Phase 3 | Complete |
| AI-06 | Phase 3 | Complete |
| AI-07 | Phase 3 | Complete |
| AI-08 | Phase 4 | Pending |
| FILT-01 | Phase 4 | Pending |
| FILT-02 | Phase 4 | Pending |
| FILT-03 | Phase 4 | Pending |
| FILT-04 | Phase 4 | Pending |
| FILT-05 | Phase 4 | Pending |
| FILT-06 | Phase 4 | Pending |
| FILT-07 | Phase 4 | Pending |
| FILT-08 | Phase 4 | Pending |
| FILT-09 | Phase 4 | Pending |
| FILT-10 | Phase 4 | Pending |
| FILT-11 | Phase 4 | Pending |
| FILT-12 | Phase 4 | Pending |
| BG-01 | Phase 5 | Pending |
| BG-02 | Phase 5 | Pending |
| BG-03 | Phase 2 | Complete |
| BG-04 | Phase 5 | Pending |
| BG-05 | Phase 4 | Pending |
| SET-01 | Phase 3 | Complete |
| SET-02 | Phase 3 | Complete |
| SET-03 | Phase 3 | Complete |
| SET-04 | Phase 3 | Complete |
| SET-05 | Phase 3 | Complete |
| SET-06 | Phase 3 | Complete |
| SET-07 | Phase 3 | Complete |
| SET-08 | Phase 6 | Pending |
| SET-09 | Phase 1 | Complete |
| DATA-01 | Phase 2 | Complete |
| DATA-02 | Phase 2 | Complete |
| DATA-03 | Phase 4 | Pending |
| DIST-01 | Phase 1 | Complete |
| DIST-02 | Phase 1 | Complete |
| DIST-03 | Phase 6 | Pending |
| DIST-04 | Phase 6 | Pending |
| DIST-05 | Phase 3 | Complete |

**Coverage:**
- v1 requirements: 68 total
- Mapped to phases: 68
- Unmapped: 0 ✓

---
*Requirements defined: 2026-11-23*
*Last updated: 2026-11-23 after initial definition*
