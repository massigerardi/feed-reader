# Project Research Summary

**Project:** feed-reader
**Domain:** AI-filtered RSS/Atom reader. Web tech wrapped as a native Android app (iOS later), local-only data, pluggable AI (on-device or BYOK cloud LLM), free on Google Play.
**Researched:** 2026-11-23
**Confidence:** MEDIUM-HIGH. Stack and architecture are solid. On-device AI and background refresh are MEDIUM/LOW and need spikes.

## Executive Summary

feed-reader is a local-first mobile RSS reader whose selling point is free-text exclusion filtering ("no sport, no gossip"), done by AI and offered free. Competitors either put AI muting behind a paywall and hide muted items without a trace (Feedly), or rely on keyword rules (Inoreader). The opening is a free app where users can trust the filter. That trust comes from a reviewable Filtered section, a "why was this filtered" reason on each article, one-tap correction, and fail-closed handling of articles the AI hasn't analyzed yet. The basic reader features (OPML, read/unread, offline reading, full-text extraction, background sync, dark mode) are required. Without them, RSS users leave no matter how good the AI is.

Recommended build: Capacitor 8.6.x with Ionic React 9, React 19, Vite 8 and TypeScript 6. Pin react-router-dom 6.30.x. Storage is SQLite through `@capacitor-community/sqlite` with Drizzle (sqlite-proxy). Use CapacitorHttp for CORS-free fetching, `feedsmith` for parsing feeds and OPML, and Readability plus DOMPurify for reader mode. Cloud BYOK goes through the Vercel AI SDK 7 with Zod structured output. Gemini Nano via ML Kit GenAI is an optional on-device backend where the device supports it. Two architecture rules come first because they are very hard to add later. First, keep a DOM-free `core` package with an injected fetch, so the same logic runs in the WebView and in the Background Runner. Second, only the WebView writes to SQLite; background work drops results into a KV inbox.

The biggest risk is on-device AI. Gemini Nano runs only in the foreground, on a limited set of flagship devices, and its plugins are beta. So the plan should be cloud BYOK as the main path. On-device is a "where available" bonus, and its users get "fetched in background, analyzed on open." The other main risks:
- **XSS through feed HTML:** it would reach the native bridge and the API key. Sanitize everything, set a CSP, never use innerHTML.
- **Inconsistent or injected LLM classification:** validate output against an enum and test against a multilingual golden set that includes injection fixtures.
- **Token-cost blowups on the user's key:** dedupe, batch, cache, version-stamp results, keep a usage counter, and budget OPML-import calls.
- **Android background limits and OEM throttling:** run a spike first.
- **Play launch gating:** the 12-tester, 14-day closed test, target SDK 36 and 16 KB page alignment all take lead time. Start them in Phase 1.

## Key Findings

### Recommended Stack

Capacitor is the only wrapper that fits every constraint: web UI, native HTTP, SQLite, background runner, ML Kit plugins and an iOS path. TWA, Tauri, RN/Expo, Flutter and Cordova were all rejected. Stay on Capacitor 8 until Capacitor 9 is GA and the plugin ecosystem has caught up. Because Background Runner 4.0 requires Capacitor 9, pin Background Runner at 3.0.0.

**Core technologies:**
- **Capacitor 8.6.x:** native wrapper. CORS-free `CapacitorHttp` (leave global fetch patching off) and first-party plugins.
- **Ionic React 9 + React 19 + Vite 8 + TS 6:** gives native navigation, pull-to-refresh, segments and sliding items out of the box. Requires React Router 6.
- **@capacitor-community/sqlite 8.1.x + Drizzle 0.45.x:** typed local database with migrations.
- **feedsmith 3.1.x:** pure-JS parser for RSS, Atom, RDF, JSON Feed and OPML. It runs in the background runner.
- **@mozilla/readability 0.6.0 + dompurify 3.5.x:** reader-mode extraction and sanitization. WebView only, because it needs DOMParser.
- **Vercel AI SDK `ai` 7.0.x + Zod 4:** BYOK across Anthropic, OpenAI, Google, OpenRouter and OpenAI-compatible endpoints. Use structured output through a native-fetch adapter.
- **@capacitor-mlkit/genai-prompt 8.2.x:** Gemini Nano on-device. Beta, foreground only, limited devices, output capped at 256 tokens. Fallback is transformers.js multilingual embeddings.
- **@capacitor/background-runner 3.0.0:** periodic fetch-only pre-loading. Needs a spike.
- **@aparajita/capacitor-secure-storage 8.0.x:** API keys in Keystore/Keychain, never in Preferences or SQLite.

### Expected Features

**Must have (table stakes):**
- Add a feed by URL with autodiscovery from a site URL. Edit and remove feeds, show unread counts and a feed-error indicator, and dedupe articles.
- Reading list with read/unread, mark all read with undo, an unread-only toggle, browsing by category and by feed, pull-to-refresh, star/save, and empty and first-run states.
- Sanitized reader view with a full-content fallback chain and a per-feed "always full text" option. Theme and text size, next/prev, share, and offline reading.
- OPML import and export. JSON settings export (keys excluded).
- Background refresh with interval and Wi-Fi/charging constraints, plus refresh on open and retention cleanup.

**Should have (differentiators, all in v1):**
- Free-text exclusion criteria, a reviewable Filtered section and a filtered-count badge.
- A "why filtered" reason on each article, which is the trust feature. Restore, hide and recategorize with sticky overrides.
- Criteria toggles. Re-evaluate on criteria change, with a cost confirmation for BYOK.
- Fail-closed pending-analysis bucket.
- Backend picker with "Test key", model choice and a usage/token counter.
- Multilingual categorization and filtering in a single AI call.

**v1.x after validation:** criterion preview ("would hide 7 of 50"), corrections used as few-shot examples, keyword/source rules, local search, starter-feed packs, UI localization.

**Defer (v2+):** notifications, "only show" criteria, paid hosted tier, summaries and clustering, custom categories, sync services, feed discovery, external browser, iOS.

### Architecture Approach

Use ports and adapters with a portable core.

`core` is pure TypeScript with no DOM or Capacitor imports. It holds feed parsing and normalization, prompt building, response parsing and the cloud LLM clients, and gets fetch injected. `app` is the WebView UI and owns SQLite.

AI work is derived from state rather than a job queue. An article counts as pending when it is in the analysis window and has no result for the current version. A prompt, taxonomy or criteria change becomes a version bump.

Category and filter verdicts are stored separately:
- The category is stored per article, prompt version and taxonomy version.
- Verdicts are stored per (article, criterion).
- Adding a criterion evaluates only that criterion. Removing one costs nothing.

**Major components:**
1. **Core (DOM-free):** feed fetch and parse, normalization, dedupe identity, prompts, LLM clients, output validation.
2. **Data layer (WebView-only writer):** SQLite schema and migrations, retention, drains the background inbox.
3. **AnalysisOrchestrator:** lifecycle-aware, resumable and priority-ordered (visible items first). Handles batching, backoff and the usage ledger.
4. **AI provider port:** cloud BYOK adapter and on-device adapter (device-gated, compact prompts).
5. **Background runner:** fetches and parses into a KV inbox. Optional cloud analysis.
6. **UI:** reading list (virtualized), Filtered section, reader mode, settings and criteria.

### Critical Pitfalls

1. **Assuming on-device AI is broadly available or works in the background.** Treat it as an optional backend with a capability probe. Make cloud BYOK the default path, and decide what a "basic mode" means for unsupported devices.
2. **Feed and article HTML XSS in a privileged WebView.** Run DOMPurify on all content, set a strict CSP, never use innerHTML, and keep keys away from JS-visible storage.
3. **Inconsistent classification and prompt injection.** Validate output against an enum, keep a stable taxonomy with clear definitions, and gate changes on a multilingual golden-set eval that includes injection fixtures.
4. **Token and cost blowups on the user's key.** Apply dedupe identity before any AI call, then batch, cache and version-stamp. Budget OPML imports and show a usage counter.
5. **Designing background refresh as if the WebView keeps running.** The runner has no DOM and no SQLite, and the OS applies quotas and OEM throttling. Build the DOM-free core early, use the inbox handoff, and test idle overnight on Samsung and Xiaomi.
6. **Play launch gating.** The 12-tester, 14-day closed test, SDK 36, 16 KB alignment, the Data Safety form and the background-work justification have to start early.
7. Also: naive feed parsing (build a fixture corpus), wrongly assuming native HTTP has no CORS issues (cleartext, gzip, redirects), unreliable reader extraction (fallback UX), and 20k-article list performance (virtualization and retention).

## Implications for Roadmap

### Phase 1: Foundation and Native Shell
**Rationale:** Riskiest platform assumptions and irreversible structure first.
**Delivers:** Capacitor and Ionic shell, the DOM-free `core` with a lint rule and a CI check for the runner bundle, SQLite with migrations, CapacitorHttp ingestion, and a signed release AAB tested on a real device.
**Addresses:** Groundwork for the FEED features. Also starts the Play account and the closed-test clock.
**Avoids:** Pitfall 4 (CORS, cleartext, gzip), Pitfall 10 (SDK 36, 16 KB), Pitfall 7 (backup rules), and a costly core retrofit later.

### Phase 2: Feeds and Reading List (no AI)
**Rationale:** Validates ingest, dedupe, pagination and the reader basics before AI.
**Delivers:** Add feeds with autodiscovery, edit and remove, error indicator, dedupe, a virtualized list, read/unread, star, category/feed browsing, pull-to-refresh and retention.
**Avoids:** Pitfall 3 (fixture corpus), Pitfall 2 (sanitization), Pitfall 12 (schema, virtualization).

### Phase 3: AI Pipeline with Cloud BYOK (categorization)
**Rationale:** Cloud works on the emulator and sets the accuracy bar. It is the default backend.
**Delivers:** The provider port, AI SDK adapter, secure key storage with "Test key", structured output, batching, version stamps, the usage ledger, the AnalysisOrchestrator and a golden-set eval harness.
**Avoids:** Pitfalls 5, 6, 7 and 11.

### Phase 4: Criteria Filtering (core value)
**Rationale:** Depends on Phase 3. This is the product's reason to exist.
**Delivers:** Free-text criteria, per-criterion verdicts, the Filtered section with reasons, restore/hide/recategorize overrides, toggles, re-evaluation on change with cost confirmation, the fail-closed pending bucket and the badge.

### Phase 5: Reader Mode
**Rationale:** Has no AI dependency, so it can run in parallel with Phases 3 and 4.
**Delivers:** Sanitized reader, the Readability fallback chain, per-feed full text, theme and text size, next/prev, share and offline reading.
**Avoids:** Pitfall 9, and Pitfall 2 for reader content.

### Phase 6: On-Device AI Provider (device-gated)
**Rationale:** An optional bonus with a high-risk plugin. Keep it isolated so it cannot block launch.
**Delivers:** Capability probe, Gemini Nano adapter with compact prompts (256-token output cap), foreground "analyzing on open" UX, and a decision on the fallback or basic mode.
**Avoids:** Pitfall 1.

### Phase 7: Background Refresh
**Rationale:** Needs the DOM-free core and the pipeline. Start with a spike.
**Delivers:** Background Runner fetch and parse into the KV inbox, an inbox drain on resume, interval and constraint settings, and opt-in background cloud analysis.
**Avoids:** Pitfall 8.

### Phase 8: Export/Import and Play Release
**Delivers:** OPML and JSON export/import (keys excluded), backup exclusions, the Data Safety form, the background-work justification, the store listing and the end of the closed test.
**Avoids:** Pitfall 10 and Anti-Pattern 6 (exporting secrets).

### Phase Ordering Rationale

- Two decisions are near-impossible to retrofit, so they go in Phase 1: the DOM-free core and the single-writer database.
- AI comes after a working non-AI reader, so ingest bugs don't get mixed up with classification bugs.
- Cloud comes before on-device. Cloud is testable and is the primary path, while on-device is risky and optional.
- The background phase comes late because it depends on both the core and the pipeline, and because it is the least predictable part of the platform.
- Play compliance has a long lead time: the closed-test clock starts in Phase 1 even though release is Phase 8.

### Research Flags

Needs `/gsd-plan-phase --research-phase`:
- **Phase 3 and Phase 4:** prompt design, taxonomy definitions and eval methodology. Use the `gsd-ai-integration-phase` / AI-SPEC flow.
- **Phase 6:** on-device plugin maturity, confirming `BACKGROUND_USE_BLOCKED`, the device list, and the feasibility of an embeddings fallback.
- **Phase 7:** runner engine globals, feedsmith in the runner, KV size limits, OEM throttling. The alternative is a native Kotlin WorkManager worker, which is the biggest architecture fork.
- **Phase 8:** Data Safety treatment of BYOK transfers, and the scope of the AI-Generated Content policy.

Standard patterns (skip research): Phases 1, 2 and 5. Phase 1 still needs to confirm Capacitor 8 minSdk, WebView minimums and 16 KB status for each plugin.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH (MEDIUM/LOW for on-device and background) | Versions checked live against npm on 2026-11-23. Wrapper and UI choices are well supported. |
| Features | MEDIUM | Reader basics are HIGH. AI-filter UX is partly inferred, since no mainstream app does free-text exclusion. |
| Architecture | MEDIUM-HIGH | Platform constraints come from official docs. The inbox handoff is a synthesis that needs a device spike. |
| Pitfalls | MEDIUM | Play, Gemini and Android facts were checked against official pages. Some items are marked [VERIFY]. |

**Overall confidence:** MEDIUM-HIGH

### Gaps to Address

- **On-device scope:** is it a v1 must or a "where available" bonus? This research recommends the bonus, which needs user confirmation. Also decide what basic mode looks like on unsupported devices.
- **Unanalyzed-article default:** fail-closed is recommended and needs an explicit decision.
- **Preset taxonomy:** the exact category list and definitions, including what "country" means, are needed before prompt work.
- **Share and star in v1:** both recommended, but they aren't in PROJECT.md. Confirm that share is not covered by the "external browser" deferral.
- **UI locales at launch:** content is multilingual, but the UI language list hasn't been decided.
- **Background mechanism:** Background Runner vs a native WorkManager worker. The Phase 7 spike decides.
- **Hardware access:** testing Phase 6 needs a physical device that supports Gemini Nano, and Phase 7 needs Samsung and Xiaomi devices.

## Sources

### Primary (HIGH confidence)
- npm registry (live version checks, 2026-11-23): Capacitor, Ionic, sqlite, AI SDK, feedsmith, ML Kit plugins
- Official Android, ML Kit GenAI and AICore docs. Capacitor and Background Runner docs. Google Play policy pages (target SDK, 16 KB, closed testing, Data Safety).

### Secondary (MEDIUM confidence)
- Competitor analysis: Feedly AI Mute Filters, Inoreader filters and BYOK, Feeder, Read You, Capy Reader, NetNewsWire, rss.app
- Community reports on OEM background throttling, feed parsing edge cases and Readability failure modes

### Tertiary (LOW confidence)
- Items marked [VERIFY] in PITFALLS.md: AICore background blocking details and embeddings fallback quality

---
*Research completed: 2026-11-23*
*Ready for roadmap: yes*
