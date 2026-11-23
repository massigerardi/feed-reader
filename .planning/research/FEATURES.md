# Feature Research

**Domain:** AI-filtered RSS/Atom feed reader, Android mobile app (web tech wrapped as native), local-only, free
**Researched:** 2026-11-23
**Confidence:** MEDIUM. Reader basics are HIGH because they are consistent across every app surveyed. AI-filtering UX is MEDIUM because no mainstream consumer app ships natural-language exclusion filters, so part of it is inferred from Feedly and Inoreader patterns and from first principles.

---

## Executive Take

1. **Traditional RSS readers** (Feeder, Read You, Capy Reader, NetNewsWire) already set what basic reader quality means: OPML import and export, read/unread, mark all read, offline reading, full-content extraction for feeds that only carry summaries, background sync, and dark mode. If we miss these, RSS users drop us right away, whatever the AI does.
2. **AI filtering is real but niche, sold to power users, and paywalled.**
   - Feedly's AI Mute Filters (topics, entities, keywords, plus "Less Like This") are Pro+ and above, with term caps. Muted articles disappear and there is no reviewable bin.
   - Inoreader's filters are rule/keyword based: content filters plus duplicate filters, 50 on Pro. Its AI is for summaries and reports, not exclusion. In Q2 2026 it added BYOK (OpenAI, Anthropic, Mistral), but only for Intelligence features, not filtering.
   - No mainstream app offers **free-text exclusion criteria ("no sport, no gossip") in a free mobile app with on-device or BYOK AI.** That gap is our niche.
3. **Our core differentiator is trust in the filter, not the filter itself.** The pieces are: a reviewable "Filtered" section, a per-article "why was this filtered" reason, one-tap correction, and fail-closed handling of articles not yet analyzed. Competitors hide muted items silently (Feedly) or need manual rule debugging (Inoreader, rss.app with its substring false positives such as "fire" matching "wildfire").
4. **Platform reality shapes the features.**
   - Google's on-device Gemini Nano (ML Kit GenAI Prompt API) **only runs when the app is the top foreground app.** Background calls fail, and only recent flagship devices are supported.
   - So "analyzed in the background, ready on open" cannot be guaranteed with the on-device backend. The feature set needs an explicit "analyzing..." state on open and a fail-closed pending bucket.

---

## Feature Landscape

Requirement-category prefixes, so this maps straight to REQUIREMENTS.md:
`FEED` (feed management), `LIST` (article list), `READ` (reader mode), `AI` (categorization engine and backends), `FILT` (natural-language filtering and review), `BG` (background refresh), `SET` (settings), `PRIV` (privacy and security), `DATA` (export, import, retention), `DIST` (Play Store packaging and compliance).

### Table Stakes (Users Expect These)

Missing any of these makes the app feel broken or amateurish next to free open-source readers.

#### FEED: Feed Management

| ID | Feature | Why Expected | Complexity | Notes |
|----|---------|--------------|------------|-------|
| FEED-a | Add feed by direct RSS/Atom URL | Core action in every reader | LOW | Validate by fetching and parsing before saving. Show the feed title and favicon on success. |
| FEED-b | **Autodiscovery from a website URL** (user pastes `nytimes.com`, app finds the feed) | Most people don't know feed URLs. Every major reader does this. | MEDIUM | Parse `<link rel="alternate" type="application/rss+xml\|atom+xml">` in the HTML head, then fall back to probing common paths (`/feed`, `/rss`, `/atom.xml`, `/feed.xml`, `/index.xml`, `/rss.xml`). If several feeds are found, show a picker. **This is not the "feed discovery based on user input" that PROJECT.md defers** (search/recommendations). Autodiscovery is URL resolution and should be in v1. |
| FEED-c | Support RSS 2.0, RSS 1.0/RDF, Atom 1.0 (JSON Feed nice-to-have) | Real-world feeds are messy | MEDIUM | Use a tolerant parser. Handle wrong encodings (non-UTF-8 such as ISO-8859-1 or windows-1251 is common in non-English feeds; multilingual is a project constraint), CDATA, relative URLs, missing dates, and HTML entities in titles. |
| FEED-d | Edit feed (rename, change URL) and remove feed | Basic hygiene | LOW | On removal, ask whether to keep or delete its articles. Default is delete. |
| FEED-e | Feed list with title, favicon, unread count | Universal | LOW | Favicon: feed `<image>`/`<icon>`, else site `/favicon.ico` or `<link rel=icon>`. Cache locally. |
| FEED-f | Per-feed error and health indicator (last fetch time, last error, "feed not updated in N days") | Feeds break silently: moved, 404, Cloudflare blocks. Users blame the app. | LOW | Store `lastFetchedAt`, `lastError`, `consecutiveFailures`. Show a badge. Cheap, and it prevents "app is broken" reviews. |
| FEED-g | Deduplicate articles within a feed (by guid, falling back to link, falling back to title+date) | Re-fetches must not duplicate items or re-trigger AI calls that cost the user money | LOW | Critical for BYOK cost. Never analyze the same article twice. |
| FEED-h | OPML import (see DATA) | Every RSS migrant arrives with an OPML file | LOW-MEDIUM | Covered under DATA. Flatten nested outlines into a feed list (folders are optional, see below). |

**Folders/user tags for feeds:** every traditional reader has them, but in this product the AI category axis replaces folders for browsing. **Recommendation:** no folders in v1. Offer browsing **by category** (AI) and **by feed** (source). This is defensible and keeps the UI simple. Revisit if users ask.

#### LIST: Article List UX

| ID | Feature | Why Expected | Complexity | Notes |
|----|---------|--------------|------------|-------|
| LIST-a | Unified reading list of surviving (non-filtered) articles, newest first | Core screen | MEDIUM | Must stay fast with thousands of rows. Use a virtualized list. |
| LIST-b | Article row: title, source name and favicon, relative time, category chip, thumbnail if present | Standard in Feeder, Read You, Capy | LOW | Thumbnail sources, in order: `media:thumbnail`, `media:content`, `enclosure`, first `<img>` in content. Lazy-load. |
| LIST-c | Read/unread state, auto-mark-read on open | Universal | LOW | Read items are visually dimmed. |
| LIST-d | **Mark all as read** (scoped to the current view: all, a category, or a feed) | Universal, the #1 inbox-zero action | LOW | Add a confirmation or an undo snackbar. Users fat-finger this. |
| LIST-e | Toggle: show unread only / show all | Universal | LOW | Persist per user. |
| LIST-f | Browse by category (preset taxonomy) with unread counts | Core per PROJECT.md | MEDIUM | Horizontal chips or a drawer. Include "All", the categories, and "Uncategorized/Other". |
| LIST-g | Browse by feed (source) | Universal in readers | LOW | Same list component, different query. |
| LIST-h | Sort: newest first (default), oldest first | Universal (NetNewsWire has a sort menu) | LOW | Sorting by "relevance" is an anti-feature (see below). |
| LIST-i | Pull-to-refresh | Universal mobile gesture | LOW | Triggers fetch plus analysis in the foreground. |
| LIST-j | Star/save for later (and a "Saved" view) | Every reader surveyed has it (NetNewsWire "Starred", Capy "starred", Feeder) | LOW | Not in PROJECT.md. **Recommend adding to v1.** It's cheap, users expect it, and saved articles must be exempt from retention cleanup. |
| LIST-k | Swipe actions on rows (mark read/unread, save) | Expected on Android readers (Read You, Capy) | LOW-MEDIUM | Gesture handling in a WebView needs care. Must not conflict with the system back gesture. |
| LIST-l | Empty states: no feeds yet, all caught up, everything filtered today | First-run and edge UX | LOW | The first-run empty state should offer "Add feed" and "Import OPML". |
| LIST-m | Search articles (title and content, local) | Common (Capy has it, NetNewsWire has it) | MEDIUM | **P2.** Local full-text search over SQLite FTS is straightforward if the storage layer supports it. Plan the schema for it even if UI ships later. |

#### READ: Reader Mode

| ID | Feature | Why Expected | Complexity | Notes |
|----|---------|--------------|------------|-------|
| READ-a | In-app reader view with clean typography, rendering feed HTML content | Core per PROJECT.md | MEDIUM | **Must sanitize HTML** (strip scripts, iframes except allowlisted video, inline event handlers, tracking pixels). Rewrite relative URLs. |
| READ-b | **Full-content extraction fallback** for summary-only feeds (Readability-style) | Every serious reader has it: Read You "full content parse", Capy "full content mode", NetNewsWire "Reader view" | MEDIUM-HIGH | Detect "summary only" (content length below a threshold or the same as the description) and auto-fetch. Expect extraction failures ("the chaos of the web", per the Capy issue tracker). **Fallback chain:** feed content → extracted page → feed summary plus an "extraction failed" notice. |
| READ-c | Per-feed setting: "always fetch full article" | Read You and Capy both expose it per feed | LOW | The auto-detect heuristic gets some feeds wrong, so let the user force it. |
| READ-d | Text size and theme in the reader (light/dark/system) | Accessibility and comfort | LOW | Follow the system dark mode by default. |
| READ-e | Swipe or button to go to the next/previous article | Read You's reviewer called this out as a strength over Feeder | LOW-MEDIUM | Navigates within the current list context (category, feed, unread). |
| READ-f | Article header: title, source, author, date, category chip, "filtered because..." if opened from Filtered | Context | LOW | Ties into the FILT explainability features. |
| READ-g | Share article link (Android share sheet) | Universal on Android, expected | LOW | PROJECT.md defers "open in external browser". **Share is a separate, near-zero-cost feature. Recommend v1.** Flag for requirement decision. |
| READ-h | Images in articles load lazily, with a "load images" behavior respecting metered data | Data-conscious users | LOW | Option P2: "don't load images on mobile data". |
| READ-i | Offline reading of already-fetched content | Users read on the subway. Feeder lists "offline reading" first. | LOW-MEDIUM | Store feed content plus extracted content in the DB. Images are online-only in v1. NetNewsWire's reader view fetches on demand, so it doesn't work offline. **Recommend pre-extracting full content during background refresh** for summary-only feeds, which also improves AI input. |

#### AI: Categorization Engine and Backends

| ID | Feature | Why Expected | Complexity | Notes |
|----|---------|--------------|------------|-------|
| AI-a | Assign exactly one preset category per article | Core per PROJECT.md | HIGH | Input: title, summary or first N chars of content, source name. Output: a category enum validated against the taxonomy. Invalid or garbled output maps to "Other". |
| AI-b | Multilingual input (any feed language) | Project constraint | HIGH | The prompt must instruct the model to classify regardless of language. Category labels stay in the UI language. Small on-device models are notably weaker on low-resource languages. Test with IT/DE/ES/FR/AR/JA/RU fixtures. |
| AI-c | Pluggable backend: on-device model / user's own API key (OpenAI-compatible, Anthropic, Gemini) | Core per PROJECT.md | HIGH | One `AnalysisProvider` interface. An "OpenAI-compatible base URL + key + model" option covers OpenAI, OpenRouter, Groq, Mistral, local Ollama/LM Studio on LAN, and more in one integration. |
| AI-d | Per-article analysis status: pending / analyzed / failed (with retry) | Users need to know why an article isn't categorized yet | MEDIUM | Persist status. Use exponential backoff on API errors (429, 5xx). Never block the UI. |
| AI-e | Batched analysis (several articles per LLM call) | BYOK cost and latency. On-device throughput is low. | MEDIUM | For cloud backends, batch 10–20 headlines per call with structured JSON output. On-device runs one at a time with a queue. |
| AI-f | Analysis result cache keyed by article ID plus criteria version | Never pay twice | LOW | Re-analysis happens only when filter criteria change (see FILT-h) or the user taps "re-analyze". |
| AI-g | Backend capability check and onboarding: "Is on-device AI available on this phone?"; "Test API key" button | Gemini Nano runs only on a short list of recent devices. API keys get mistyped. | MEDIUM | Without this, the app silently does nothing on unsupported phones. Show a clear message and route the user to the BYOK path. |

#### FILT: Natural-Language Filtering and Review (core value)

| ID | Feature | Why Expected | Complexity | Notes |
|----|---------|--------------|------------|-------|
| FILT-a | Define exclusion criteria as free text, multiple entries (e.g. "no sport", "no celebrity gossip", "nothing about crypto prices") | Core per PROJECT.md | MEDIUM | Each criterion is a separate list item, so it can be toggled, edited, and attributed. |
| FILT-b | Articles matching any criterion are hidden from the reading list and moved to a **"Filtered" section** | Core per PROJECT.md. Feedly's silent removal is the cautionary contrast. | MEDIUM | The Filtered view uses the same list component. Show which criterion matched. |
| FILT-c | **"Why filtered" reason per article** (which criterion matched, plus a short model rationale) | Without it, users can't tell whether the AI got it wrong or their criterion was too broad | LOW-MEDIUM | Ask the model to return `{category, excluded, matched_criterion_id, reason≤15 words}`. Store it. Near-zero extra cost. **This is the single most important trust feature.** |
| FILT-d | **Restore / "Not a match" correction** on a filtered article (moves it back to the list) | PROJECT.md: "user can audit AI mistakes" | LOW | This is a per-article override that sticks and survives re-analysis. Record it as a correction. |
| FILT-e | **"Hide this" / "Should have been filtered"** on a visible article | The inverse error (false negative) is equally common | LOW | Moves the article to Filtered with reason "manually hidden". Record it as a correction. Optionally prompt: "Add a criterion?" |
| FILT-f | **Change category** on an article (correct a misclassification) | Category browsing breaks if the AI miscategorizes, and there's no way to fix it | LOW | A sticky override. Recorded as a correction. |
| FILT-g | Enable/disable individual criteria without deleting them | Feedly supports pause/resume on mute filters | LOW | Useful for "show me sport this weekend". |
| FILT-h | Re-evaluate existing articles when criteria change (scope: recent N days or unread only) | Without it, a new criterion only affects future articles, which users read as "filter doesn't work" | MEDIUM | **Cost-aware:** show the estimated article count before re-running on BYOK. Re-evaluating only the keep/exclude decision against the cached category plus title is cheaper than full re-analysis. |
| FILT-i | Filtered count indicator ("23 filtered today") | Reassures users the filter is working. Feedly has "how many articles have my mute filters muted". | LOW | A badge on the Filtered tab. |
| FILT-j | **Fail-closed handling of unanalyzed articles**: articles not yet analyzed go to a "Pending analysis" state, not the main list (configurable) | Core value is "*reliably* kept out". Showing unanalyzed items leaks exactly what users excluded. | MEDIUM | Default: hide pending items, with a visible "N articles awaiting analysis" banner and a tap to view. Setting: "Show unanalyzed articles" (fail-open) for users without a working AI backend. **This directly addresses the on-device foreground-only constraint.** |

#### BG: Background Refresh

| ID | Feature | Why Expected | Complexity | Notes |
|----|---------|--------------|------------|-------|
| BG-a | Periodic background feed fetch | Core per PROJECT.md. Feeder and Read You both do it. | HIGH | Android WorkManager minimum periodic interval is **15 minutes**, and Doze/App Standby buckets delay it further. In a WebView-wrapped app, the JS layer typically isn't alive in the background, so background work likely needs **native code** (a Kotlin worker) or a background-runner plugin with a restricted JS environment. A stack/architecture concern, but it caps what the feature can promise. |
| BG-b | Background AI analysis (BYOK backends) | "List ready on open" | HIGH | Feasible for cloud API backends from a native worker. **Not feasible for Gemini Nano** (foreground-only inference). Other on-device runtimes (llama.cpp, MediaPipe LLM) may run in a foreground service, but that needs a persistent notification and heavy battery use. **Recommend:** on-device mode analyzes when the app opens, with a visible progress indicator. BYOK mode can analyze in the background. Communicate this in the backend picker. |
| BG-c | Refresh interval setting (15m / 30m / 1h / 3h / 6h / manual only) | Standard in Android readers | LOW | Default 1h. That's a reasonable battery/freshness balance for news. |
| BG-d | Constraints: Wi-Fi only, only while charging (for AI analysis), respect battery saver | Battery-conscious users. Play Store reviews punish drain. | LOW | WorkManager constraints. "Analyze only on Wi-Fi/charging" matters for on-device or heavy batches. |
| BG-e | Refresh on app open if stale (e.g. older than 15 min) | Background work is unreliable on OEM-skinned Android (Xiaomi, Samsung, Huawei aggressive killers) | LOW | A safety net so the list is fresh even when background work was killed. |
| BG-f | Retention cleanup: auto-delete read, unsaved articles older than N days (default 30); keep filtered items N days (default 7) | A local DB grows without bound otherwise | LOW | Saved/starred items are exempt. Run in the same background job. |

#### SET / PRIV: Settings, AI Backend Configuration, Privacy

| ID | Feature | Why Expected | Complexity | Notes |
|----|---------|--------------|------------|-------|
| SET-a | AI backend picker: On-device / Own API key (provider, model, base URL) | Core per PROJECT.md | MEDIUM | Show privacy and cost implications inline for each option. |
| SET-b | API key stored encrypted (Android Keystore-backed secure storage), masked in UI, never logged, never exported in plaintext JSON by default | Users are pasting paid credentials | MEDIUM | **Exclude the API key from the JSON settings export** unless the user explicitly opts in, with a warning. |
| SET-c | Model choice per provider, with a recommended cheap default (small/fast model) | Cost control. Classification doesn't need frontier models. | LOW | Pre-fill a known-good cheap model per provider and allow override. |
| SET-d | Usage visibility for BYOK: articles analyzed today/this month, approximate tokens | Users fear surprise bills | LOW-MEDIUM | Count tokens from API responses (`usage` field). No price table needed in v1; tokens are enough. |
| SET-e | Theme (light/dark/system), reader text size | Table stakes | LOW | |
| PRIV-a | Local-only data. No account, no analytics/trackers by default. | Feeder's selling point is "no account registration of any kind" | LOW | If crash reporting is added, it must be opt-in. Required anyway for an honest Play Data Safety form. |
| PRIV-b | Clear disclosure: "With your own API key, article titles and text are sent to {provider}" | Play Data Safety and user trust | LOW | Show it once during backend setup and in Settings. |
| PRIV-c | Privacy policy (hosted URL) | **Mandatory for Play Store** when handling any user data or credentials | LOW | Simple static page. |

#### DATA: Export / Import

| ID | Feature | Why Expected | Complexity | Notes |
|----|---------|--------------|------------|-------|
| DATA-a | OPML import of feeds | Universal. It's how users migrate from Feedly, Inoreader, and others. | LOW-MEDIUM | Tolerate nested outlines, missing `type`, `xmlUrl` vs `xmlurl` casing, duplicates. Show a summary ("42 imported, 3 duplicates, 1 invalid"). Run validation fetches lazily, not all at once. |
| DATA-b | OPML export of feeds | Universal. Anti-lock-in, the user's backup. | LOW | Use the Android Storage Access Framework / share sheet to save the file. |
| DATA-c | JSON export/import of settings and filter criteria (and optionally corrections and overrides) | Per PROJECT.md. The only backup path since there is no cloud sync. | LOW-MEDIUM | Versioned schema (`{"version":1,...}`) so future versions can migrate. Exclude API keys by default (see SET-b). |
| DATA-d | Android Auto Backup compatibility (or explicit opt-out) | Users expect reinstall or new-phone restore | LOW | Decide deliberately. Exclude the secure key store from backup. |

#### DIST: Distribution (table stakes for *shipping*, not for users)

| ID | Feature | Why Expected | Complexity | Notes |
|----|---------|--------------|------------|-------|
| DIST-a | Signed AAB targeting the current Play target API level | Play requirement | MEDIUM | Covered in depth by STACK/PITFALLS. |
| DIST-b | Accurate Data Safety form, privacy policy, content rating | Play requirement | LOW | |
| DIST-c | Native-feel basics: system back gesture, status bar theming, splash, edge-to-edge, share target | WebView apps that feel like websites get 1–2 star reviews | MEDIUM | |
| DIST-d | **"Share to app" intent** (share a URL from the browser into the app → add feed via autodiscovery) | Very natural Android flow for adding sources | LOW-MEDIUM | P2, but cheap once FEED-b exists. |

---

### Differentiators (Competitive Advantage)

These align with the Core Value: *the user sees only the news they want, reliably.* Compete on **filter trust and freedom from paywalls/accounts**, not on reader features.

| ID | Feature | Value Proposition | Complexity | Notes |
|----|---------|-------------------|------------|-------|
| DIFF-1 | **Free-text exclusion criteria, free, no account** | Feedly's equivalent is Pro+/Business with term caps. Inoreader's is keyword-only, 50 filters on Pro. Nobody offers this free on mobile. | (in FILT) | The headline feature. Store copy: "Tell it what you don't want to read." |
| DIFF-2 | **Reviewable Filtered section with per-article reasons** | Feedly removes muted items with no review bin. Keyword filters (Inoreader, rss.app) produce substring false positives users can't diagnose. | (in FILT) | Trust is the product. |
| DIFF-3 | **One-tap corrections that improve future decisions** (restore, hide, recategorize) | Feedly's "Less Like This" exists but is opaque ("Something else" doesn't change results). We make corrections visible and effective. | MEDIUM | **Mechanism (v1.x):** inject the last N corrections as few-shot examples into the prompt ("Article 'X' was NOT sport-gossip per user"). Cheap, transparent, no training. v1 ships sticky overrides; the learning loop comes in v1.x. |
| DIFF-4 | **Criterion test/preview**: when adding "no sport", show which of the last 50 articles it would hide before saving | Instantly shows whether the criterion is too broad or too narrow. Nobody does this. | MEDIUM | Re-uses FILT-h machinery on a small sample. High value for trust and low cost on BYOK. **Strong v1.x candidate.** |
| DIFF-5 | **Privacy-first AI: on-device mode where supported** | "Your reading never leaves your phone." A real story for privacy-conscious users. | HIGH | Limited by device support (recent flagships for Gemini Nano) and the foreground-only constraint. Market it as an option, not the default promise. |
| DIFF-6 | **BYOK with any OpenAI-compatible endpoint** (including self-hosted Ollama/LM Studio on LAN) | Power users and r/selfhosted love this. Zero developer cost. Inoreader offers BYOK only on paid add-on tiers. | LOW-MEDIUM | One generic integration covers most providers. |
| DIFF-7 | **Category taxonomy designed for general news** (political, society, country/local, world, economy, tech, science, health, sport, culture/cinema, entertainment/gossip, other) | Ready-made browsing axes with no manual folder curation | LOW (design) | Taxonomy design is a product decision, not code. Keep it to about 10–14 categories with crisp definitions in the prompt. "Country" is ambiguous; define it as "domestic/national news for the source's country". |
| DIFF-8 | **Daily filter digest stats** ("Today: 140 articles, 38 filtered: 21 sport, 12 gossip, 5 crypto") | Makes the invisible work visible. Reinforces the value proposition. | LOW | Pure DB aggregation. |
| DIFF-9 | **Keyword/source hard rules as a deterministic complement** ("always hide feed X items containing 'horoscope'") | Deterministic, free, works with no AI backend. Covers cases where users want certainty. | LOW-MEDIUM | v1.x. Runs before AI, so matching articles skip the AI call (saves cost). Use whole-word matching to avoid substring traps. |
| DIFF-10 | **Allow ("only show") criteria** in addition to exclusion | Inoreader added "permit" filters after users asked. Some users want "only AI news from this tech feed". | MEDIUM | v2. Adds conceptual complexity (precedence rules). |

---

### Anti-Features (Commonly Requested, Often Problematic)

| Anti-Feature | Why Requested | Why Problematic | Alternative |
|--------------|---------------|-----------------|-------------|
| **Silent deletion of filtered articles** | "Cleaner", less storage | Destroys trust. Users can't detect AI false positives, which is exactly the Core Value failure mode. Feedly's mute removes with no review. | Filtered section with reasons plus short retention (7 days). |
| **Engagement/"relevance"-ranked algorithmic feed** | Feels smart, and Artifact did it | Artifact (Instagram co-founders) shut down in early 2024, saying the market opportunity was too small for continued investment. Opaque ranking undermines the RSS promise of "I chose my sources". It also requires behavioral tracking. | Chronological, filtered by explicit user criteria. Exclusion is user-controlled; ranking is not. |
| **AI summaries / TL;DR per article** | Particle, Inoreader Intelligence, and Readwise Ghostreader all have them | Out of scope per PROJECT.md. Multiplies token cost (output-heavy). Summaries on small on-device models hallucinate. Publishers dislike it. | v1 AI output is only category plus keep/filter plus a short reason. Revisit for the paid tier. |
| **Story clustering / duplicate-story grouping across sources** | Particle's "Stories", Feedly dedup | Out of scope per PROJECT.md. Needs embeddings or cross-article LLM passes, which is hard to do well and expensive on BYOK. | Within-feed guid dedup only (FEED-g). |
| **Bias/factuality ratings** (Ground News style) | Popular, differentiating for Ground News | Needs a maintained third-party ratings dataset, raises editorial and legal risk, and is far from the core value | Don't build. |
| **Auto-learning that silently changes filters** | "It should just learn what I like" | Unpredictable. Users can't tell why behavior changed, and it conflicts with explicit criteria as the source of truth. | Corrections are explicit, visible, and reversible (DIFF-3). Learning is limited to few-shot examples the user can see and clear. |
| **User accounts / cloud sync** | Multi-device | Out of scope per PROJECT.md. Needs a backend, GDPR exposure, cost. | OPML plus JSON export/import. |
| **Sync with Feedly/Inoreader/FreshRSS/Miniflux** | Capy and Read You support them | Big integration surface. Server-side read state conflicts with local AI filtering (filtered items would show as unread on other clients). | v2+ consideration at most. Import via OPML. |
| **Push notifications for articles** | Engagement | Deferred to v2 per PROJECT.md. Adds permission prompts, channel config, and spam risk. | Background refresh without notifications. |
| **Custom user-defined categories** | Flexibility | Deferred per PROJECT.md. Breaks the stable taxonomy that prompt quality and the category UI depend on. | Preset taxonomy plus free-text exclusion criteria (which covers most "custom" intent). |
| **Feed search/recommendation directory** | Onboarding help | Deferred per PROJECT.md. Needs a curated or hosted index. | Autodiscovery from any website URL, OPML import, "share URL to app". v1.x option: a small **static bundled list of starter feeds** per language. Zero infrastructure. |
| **Embedded web browser / tracking-laden original page view** | "Show the original" | Deferred per PROJECT.md. Brings back the ads and trackers that reader mode removes. | Reader mode plus share link. |
| **In-app ads / analytics SDKs** | Monetization | Contradicts the privacy positioning, complicates Data Safety, users of RSS apps are hostile to them | Future paid cloud-AI tier is the monetization path. |
| **Analyzing full article text by default** | "More accurate" | 5–20x the tokens for a marginal gain on categorization. Title plus summary is usually enough for topic classification. | Analyze title, summary, and source (truncated to about 500 chars). Option: "use full text for analysis" for accuracy-sensitive users. |
| **Per-feed filter scoping in v1** | Power-user flexibility | The Twine issue tracker shows global vs per-feed vs allow/block combinations make filter UX "messy and non-straightforward" | Global criteria in v1. Per-feed scope in v2 if requested. |

---

## Feature Dependencies

```
[FEED-a Add by URL] ──requires──> [FEED-c Tolerant parser] ──requires──> [native HTTP (no CORS)]
[FEED-b Autodiscovery] ──requires──> [FEED-a] + [HTML head parsing]
[DATA-a OPML import] ──requires──> [FEED-a] (validation/fetch pipeline)
[DIST-d Share-to-app] ──requires──> [FEED-b]

[LIST-a Reading list] ──requires──> [local DB schema: feeds, articles, analysis, overrides]
[LIST-f Category browsing] ──requires──> [AI-a Categorization] ──requires──> [AI-c Backend interface]
[AI-c Backend interface] ──requires──> [SET-a Backend picker] + [SET-b Secure key storage] + [AI-g Capability check]

[FILT-b Filtered section] ──requires──> [AI-a] (same analysis call returns category + exclude decision)
[FILT-c Why-filtered reason] ──requires──> [AI output schema includes matched_criterion_id + reason]
[FILT-d/e/f Corrections] ──requires──> [overrides table that survives re-analysis]
[FILT-h Re-evaluate on criteria change] ──requires──> [AI-f cache keyed by criteria version]
[FILT-j Fail-closed pending] ──requires──> [AI-d analysis status]
[DIFF-3 Learning from corrections] ──requires──> [FILT-d/e/f] (needs the correction history)
[DIFF-4 Criterion preview] ──requires──> [FILT-h machinery]
[DIFF-9 Keyword hard rules] ──enhances──> [FILT] (runs before AI, saves cost)

[READ-b Full-content extraction] ──requires──> [native HTTP] + [Readability-style extractor] + [READ-a HTML sanitizer]
[READ-i Offline reading] ──requires──> [READ-b results persisted]
[READ-b extracted text] ──enhances──> [AI-a] (better input for summary-only feeds)

[BG-a Background fetch] ──requires──> [native worker (WorkManager)] ──requires──> [fetch/parse logic callable outside WebView]
[BG-b Background analysis] ──requires──> [BG-a] + [BYOK backend]  (NOT on-device Gemini Nano: foreground-only)
[BG-f Retention] ──requires──> [LIST-j saved flag] (to exempt saved items)

[DATA-c JSON export] ──requires──> [stable versioned settings schema]
[SET-b Secure key storage] ──conflicts──> [DATA-c naive plaintext export]  (exclude keys by default)
[On-device AI] ──conflicts──> [BG-b "ready on open"]  (resolve via FILT-j + analyze-on-open UX)
[Engagement ranking] ──conflicts──> [chronological + explicit criteria]  (anti-feature)
```

### Dependency Notes

- **AI-a and FILT-b should be a single analysis call.** One prompt returns `{category, excluded, matched_criterion_id, reason}` per article. Splitting categorization and filtering into separate calls doubles cost and latency for no benefit. That means categorization and filtering ship in the same phase, or filtering lands right after with the schema already in place.
- **The data model must exist before AI.** Article identity (guid/link hash), analysis status, analysis result, criteria version, and user overrides all need columns or tables from day one. Retrofitting overrides is painful.
- **Fetch/parse logic placement is a feature-level dependency.** If background refresh (BG-a) needs native code, then fetch, parse, and possibly BYOK analysis must be callable from outside the WebView. Either duplicate the logic in Kotlin or run a headless JS runtime. This decision gates BG and should be made in the architecture phase.
- **The on-device backend conflicts with background analysis.** Gemini Nano via the ML Kit Prompt API rejects background inference. With on-device selected, the product must lean on FILT-j (fail-closed pending), BG-e (refresh on open), and a visible "Analyzing 12 new articles..." progress UI.
- **READ-b enhances AI accuracy.** For summary-only feeds, extracted text is better classification input. That's a reason to extract during refresh rather than on open, but it costs bandwidth, so do it on Wi-Fi only or for summary-only feeds only.
- **The saved flag (LIST-j) must exist before retention (BG-f).** Otherwise cleanup deletes things users meant to keep.

---

## MVP Definition

### Launch With (v1)

Ruthless but complete. Without these, the Core Value can't be validated or the app gets one-star "broken reader" reviews.

**FEED**
- [ ] FEED-a/b/c Add feed by URL **with autodiscovery from a website URL**: most users only know site URLs
- [ ] FEED-d/e Edit/remove, feed list with unread counts
- [ ] FEED-f Feed error indicator: prevents "app is broken" perception
- [ ] FEED-g Article dedup: required so BYOK users aren't charged twice

**LIST**
- [ ] LIST-a/b/c/d/e Reading list, rows, read/unread, mark all read (with undo), unread-only toggle
- [ ] LIST-f/g Browse by category and by feed
- [ ] LIST-i Pull-to-refresh
- [ ] LIST-j Star/save: cheap, universally expected, needed by retention
- [ ] LIST-l Empty and first-run states

**READ**
- [ ] READ-a Sanitized reader view
- [ ] READ-b/c Full-content extraction with fallback chain plus per-feed "always full text"
- [ ] READ-d/e/f Theme and text size, next/prev, header with category and filter reason
- [ ] READ-g Share link (flag: confirm it's not covered by the "external browser" deferral)
- [ ] READ-i Offline reading of stored content

**AI / SET / PRIV**
- [ ] AI-a/b Single-call categorization plus exclusion, multilingual
- [ ] AI-c BYOK via OpenAI-compatible endpoint (covers most providers), plus on-device where supported
- [ ] AI-d/e/f Status, batching, caching
- [ ] AI-g Capability check plus "Test key"
- [ ] SET-a/b/c Backend picker, secure key storage, model choice
- [ ] SET-d Basic usage counter (articles analyzed and tokens): cheap insurance against bill fear
- [ ] PRIV-a/b/c Local-only, disclosures, privacy policy

**FILT**
- [ ] FILT-a/b Free-text criteria, Filtered section
- [ ] FILT-c Why-filtered reason (the trust feature)
- [ ] FILT-d/e/f Restore, hide, recategorize (sticky overrides)
- [ ] FILT-g Toggle criteria on and off
- [ ] FILT-h Re-evaluate recent articles on criteria change (with count confirmation for BYOK)
- [ ] FILT-i Filtered count badge
- [ ] FILT-j Fail-closed pending-analysis bucket (configurable)

**BG / DATA / DIST**
- [ ] BG-a/b/c/d/e Periodic refresh (native worker), BYOK background analysis, interval setting, Wi-Fi/charging constraints, refresh-on-open
- [ ] BG-f Retention cleanup
- [ ] DATA-a/b OPML import and export
- [ ] DATA-c Versioned JSON settings and criteria export/import (keys excluded by default)
- [ ] DIST-a/b/c Signed AAB, Data Safety, native-feel basics

### Add After Validation (v1.x)

- [ ] DIFF-4 Criterion preview ("this would hide 7 of the last 50"): add once FILT-h is stable. Biggest trust win per unit of effort.
- [ ] DIFF-3 Corrections as few-shot examples: add when correction-rate telemetry (local stats) or user feedback shows repeated misclassification patterns
- [ ] DIFF-8 Daily filter stats: cheap delight once data exists
- [ ] DIFF-9 Deterministic keyword/source rules: add if users report AI inconsistency on obvious cases, or for no-AI users
- [ ] LIST-m Local full-text search
- [ ] LIST-k Swipe actions (if not in v1)
- [ ] DIST-d Share-URL-into-app to add a feed
- [ ] READ-h Don't load images on mobile data
- [ ] Bundled static starter-feed packs per language (no backend): addresses empty-state onboarding without the deferred discovery feature
- [ ] UI localization (Italian, Spanish, and others): the app is multilingual in content; UI i18n follows

### Future Consideration (v2+)

- [ ] Notifications for matching/interesting articles (deferred per PROJECT.md)
- [ ] DIFF-10 Allow/"only show" criteria and per-feed criteria scoping
- [ ] Paid hosted cloud-LLM tier (monetization). The pluggable backend from AI-c makes it a third provider.
- [ ] AI summaries, story clustering (deferred per PROJECT.md)
- [ ] Custom categories
- [ ] Sync-service integrations (FreshRSS/Miniflux/Feedbin)
- [ ] Feed discovery/search
- [ ] Open in external browser (deferred per PROJECT.md)
- [ ] iOS build

---

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| Add feed by URL + autodiscovery (FEED-a/b/c) | HIGH | MEDIUM | P1 |
| OPML import/export (DATA-a/b) | HIGH | LOW | P1 |
| Reading list + read/unread + mark all read (LIST-a..e) | HIGH | MEDIUM | P1 |
| Category browsing (LIST-f) | HIGH | MEDIUM | P1 |
| Reader view + sanitization (READ-a) | HIGH | MEDIUM | P1 |
| Full-content extraction + fallback (READ-b/c) | HIGH | MEDIUM-HIGH | P1 |
| Single-call categorize + filter, multilingual (AI-a/b) | HIGH | HIGH | P1 |
| BYOK OpenAI-compatible backend (AI-c) | HIGH | MEDIUM | P1 |
| On-device backend (AI-c) | MEDIUM (device-limited) | HIGH | P1 (per PROJECT.md; scope tightly) |
| Free-text criteria + Filtered section (FILT-a/b) | HIGH | MEDIUM | P1 |
| Why-filtered reason (FILT-c) | HIGH | LOW | P1 |
| Corrections: restore/hide/recategorize (FILT-d/e/f) | HIGH | LOW | P1 |
| Fail-closed pending bucket (FILT-j) | HIGH | MEDIUM | P1 |
| Re-evaluate on criteria change (FILT-h) | MEDIUM-HIGH | MEDIUM | P1 |
| Background refresh, native worker (BG-a/c/d/e) | HIGH | HIGH | P1 |
| Background BYOK analysis (BG-b) | HIGH | MEDIUM (after BG-a) | P1 |
| Secure API key storage (SET-b) | HIGH | MEDIUM | P1 |
| Star/save (LIST-j) | MEDIUM | LOW | P1 |
| Share link (READ-g) | MEDIUM | LOW | P1 (confirm) |
| Retention cleanup (BG-f) | MEDIUM | LOW | P1 |
| JSON settings export/import (DATA-c) | MEDIUM | LOW | P1 |
| Usage counter for BYOK (SET-d) | MEDIUM | LOW | P1 |
| Feed error indicator (FEED-f) | MEDIUM | LOW | P1 |
| Criterion preview (DIFF-4) | HIGH | MEDIUM | P2 |
| Learning from corrections (DIFF-3) | MEDIUM-HIGH | MEDIUM | P2 |
| Local search (LIST-m) | MEDIUM | MEDIUM | P2 |
| Keyword hard rules (DIFF-9) | MEDIUM | LOW-MEDIUM | P2 |
| Daily filter stats (DIFF-8) | LOW-MEDIUM | LOW | P2 |
| Share-to-app add feed (DIST-d) | MEDIUM | LOW-MEDIUM | P2 |
| Starter feed packs (static) | MEDIUM | LOW | P2 |
| Notifications | MEDIUM | MEDIUM | P3 |
| Allow-criteria / per-feed scoping (DIFF-10) | MEDIUM | MEDIUM | P3 |
| Summaries, clustering, bias ratings | LOW for core value | HIGH | P3 / never |

**Priority key:**
- P1: Must have for launch
- P2: Should have, add when possible
- P3: Nice to have, future consideration

---

## Competitor Feature Analysis

| Feature | Feedly (+ Feedly AI / Leo) | Inoreader | Readwise Reader | Feeder / Read You / Capy (Android FOSS) | NetNewsWire (Apple) | Particle / Ground News / Artifact (AI news apps) | **Our Approach** |
|---------|-----------------|-----------|-----------------|------------------------|-------------|-------------------|------------------|
| Source model | User feeds + AI Feeds | User feeds | User feeds + read-later | User feeds | User feeds | Publisher-curated firehose, no user RSS | User feeds (RSS purity) |
| Filtering | AI Mute Filters by topic/entity/keyword, "Less Like This"; Pro+ and above, 25 terms/feed on Pro+ | Rule/keyword content filters + duplicate filters (50 on Pro); "permit" filters | Query-based views, no NL filtering found | Mostly none; some readers (FeedFlow) have blocked words | Smart feeds (Today/Unread/Starred), no content filters | Topic follow; Ground News has bias-based views | **Free-text NL exclusion criteria, free** |
| Review of filtered items | Not found: muted items are removed; only a count of muted articles | Not clearly documented | n/a | n/a | n/a | n/a | **Filtered section + per-article reason** |
| Correcting AI | "Less Like This" (opaque; "Something else" doesn't change results) | n/a (rules are manual) | n/a | n/a | n/a | Ground News: user can suggest a bias rating | **Restore / hide / recategorize, sticky, visible** |
| Categorization | ~1,000 pre-trained topics (Feedly AI) | Manual folders/tags; AI tag suggestions (2025) | Tags, folders | Folders/groups | Folders | Topic sections | **AI preset taxonomy (~12 categories)** |
| AI backend | Feedly-hosted, paid | Hosted; BYOK (OpenAI/Anthropic/Mistral) only on Intelligence add-ons, for summaries/reports | Hosted Ghostreader, custom prompts | None | None | Hosted | **On-device or BYOK, free; paid hosted later** |
| Full-content extraction | Yes | Yes | Yes (core) | Yes (Read You hidden long-press, Capy "full content mode", per-feed) | Reader view, on demand, not offline | n/a (summaries) | **Auto-detect + per-feed force + offline persisted** |
| OPML | Yes | Yes | Yes | Yes | Yes | No | **Yes, plus versioned JSON for criteria** |
| Account required | Yes | Yes | Yes | No (Feeder: "no account registration of any kind") | No (local) | Yes / optional | **No** |
| Background sync | Server-side | Server-side | Server-side | Device background sync (WorkManager) | Device | Server | **Device WorkManager; AI in background only for BYOK** |
| AI summaries | Yes (paid) | Yes (Intelligence) | Yes (Ghostreader) | No | No | Yes (core of Particle) | **No (anti-feature for v1)** |
| Price for AI filtering | Pro+ (paid) | Pro/Pro+ (paid) | Paid | n/a | n/a | Freemium | **Free** |

**Lesson from Artifact (shut down early 2024, assets acquired by Yahoo):** a polished AI-personalized news app with strong ranking tech couldn't sustain itself as a standalone hosted product. Our approach (local-only, user-owned AI cost, user-chosen sources, no ranking engine) keeps operating cost near zero. That's the structural reason the free model can work.

---

## Open Questions for Requirements

1. **Share link (READ-g):** does "opening in external browser is deferred" also exclude the Android share sheet? Recommendation: include share. It's a different, near-free feature.
2. **Star/save (LIST-j):** not in PROJECT.md. Recommend adding to v1.
3. **Default for unanalyzed articles (FILT-j):** fail-closed (recommended, aligns with "reliably kept out") vs fail-open. Needs an explicit decision.
4. **On-device scope:** given Gemini Nano is foreground-only and on few devices, is on-device a v1 must or a "where available" bonus? The answer changes BG phase scope substantially. Flag for STACK/ARCHITECTURE synthesis.
5. **Exact preset taxonomy:** list and definitions are a product decision needed before prompt engineering. "Country" needs a precise definition.
6. **UI language(s) at launch:** content is multilingual, but which UI locales ship in v1?

---

## Sources

Tags: HIGH = official or primary docs, MEDIUM = secondary or aggregated sources, LOW = single unverified source.

- Feedly AI and Mute Filters (official): https://feedly.com/new-features/posts/feedly-ai-and-mute-filters (MEDIUM: official but undated, and the naming has drifted from Leo to Feedly AI)
- Feedly docs, mute filter count, "Less Like This", refining AI Feeds: https://docs.feedly.com/article/650-how-many-articles-have-my-mute-filters-muted, https://docs.feedly.com/article/574-what-happens-when-i-choose-something-else-while-training-feedly-ai-via-less-like-this, https://docs.feedly.com/article/549-refining-feedly-ai-feeds, https://docs.feedly.com/article/218-how-does-deduplication-work (MEDIUM)
- Inoreader filters/rules and permit filters: https://www.inoreader.com/blog/2017/05/filters-can-now-permit-articles-too-not.html, https://www.inoreader.com/blog/2020/06/rules-and-filters-are-now-available-on-inoreader-for-android-and-ios.html (MEDIUM)
- Inoreader Q2 2026 highlights (BYOK for Intelligence, 50 combined filters, no NL filtering announced): https://www.inoreader.com/blog/2026/07/inoreader-q2-highlights-more-control-less-friction.html (HIGH, fetched directly)
- Readwise Reader updates: https://readwise.io/reader/update-april2024, https://readwise.io/reader/update-june2025 (MEDIUM)
- Feeder (F-Droid listing: offline reading, background sync, OPML, no account): https://f-droid.org/en/packages/com.nononsenseapps.feeder/ (HIGH)
- Read You (OPML, full content parse, Material You): https://github.com/Ashinch/ReadYou, https://f-droid.org/es/packages/me.ash.reader/ (MEDIUM)
- Capy Reader (full content mode, search, widget, local or Feedbin/FreshRSS): https://alternativeto.net/software/capy-reader/about, https://awesome.ecosyste.ms/projects/github.com%2Fjocmp%2Fcapyreader (MEDIUM, secondhand)
- Android RSS reader overview: https://androidauthority.com/feedly-alternatives-android-app-replacements-3695670, https://theprivacydad.com/ten-open-source-rss-news-readers-for-smartphones/ (MEDIUM)
- NetNewsWire smart feeds and reader view: https://netnewswire.com/help/ios/6.0/en/smart-feeds, https://9to5mac.com/2020/09/20/netnewswire-5-1-for-mac-brings-feedly-syncing-reader-view-and-more/ (MEDIUM-HIGH)
- ML Kit GenAI Prompt API (Gemini Nano, foreground-only inference, device list, BUSY quota): https://developers.google.com/ml-kit/genai, https://android-developers.googleblog.com/2025/10/ml-kit-genai-prompt-api-alpha-release.html (HIGH for the constraint. Device lists differ between doc snapshots, so verify the live page in the STACK phase.)
- Keyword filter false positives and filter UX complexity: https://help.rss.app/en/articles/11155653-how-to-filter-rss-feeds-by-keyword, https://www.github.com/msasikanth/twine/issues/408, https://www.Github.com/martinrotter/rssguard/discussions/1402 (MEDIUM)
- BYOK/self-hosted AI readers (Newscope relevance scoring with feedback, Zenfeed): https://github.com/joinserve/newscope, https://dev.co/ai/mcp/zenfeed (LOW-MEDIUM)
- Particle (story clustering, summaries, Opposite Sides): https://techcrunch.com/2024/11/12/particle-launches-an-ai-news-app-to-help-publishers-instead-of-just-stealing-their-work (MEDIUM)
- Ground News (Blindspot, bias ratings, My News Bias): https://en.wikipedia.org/wiki/Ground_News, https://apps.apple.com/us/app/-/id1324203419 (MEDIUM)
- Artifact shutdown and Yahoo acquisition: https://www.twipemobile.com/particle-a-user-focused-ai-news-experience plus widely reported January 2024 coverage (MEDIUM; the shutdown rationale is from memory of public statements and was not re-fetched)
- Android WorkManager 15-minute minimum periodic interval: well-established platform constraint (HIGH, training knowledge, not re-fetched this session)

---
*Feature research for: AI-filtered RSS/Atom feed reader (Android, local-only, on-device/BYOK AI)*
*Researched: 2026-11-23*
