# feed-reader

## What This Is

An Android app (built with web technology and wrapped as a native app, with iOS planned later) that loads RSS/Atom feeds from sources the user adds, uses AI to analyze each article, sorts it into a preset category (political, society, country, sport, cinema, etc.) and filters out articles that match the user's own natural-language criteria (e.g. "no sport, no gossip"). What survives is shown in a clean reading list with a full reading mode. It is for the general public, distributed for free on the Google Play Store.

## Core Value

The user sees only the news they want: articles from their feeds are correctly categorized and anything matching their free-text exclusion criteria is reliably kept out of the reading list.

## Business Context

- **Customer**: General public news readers on Android (iOS later) who want less noise from their feeds
- **Revenue model**: Free at launch (on-device AI or user's own API key); paid cloud-LLM analysis tier planned for the future
- **Success metric**: Published on Google Play; filtered reading list matches user criteria with few misclassifications
- **Strategy notes**: None yet

## Requirements

### Validated

- ✓ User can add a feed by URL and the app saves it locally — Phase 1 (FEED-01, FEED-07)
- ✓ App loads a feed by URL and retrieves the full article list (RSS/Atom) — Phase 1 (FEED-03)

### Active

- [ ] User can remove/edit saved feeds
- [ ] App analyzes each article with AI and assigns one preset category (political, society, country, sport, cinema, …)
- [ ] User can define filter criteria as free-text descriptions (e.g. "no sport", "no celebrity gossip")
- [ ] Articles matching the filter criteria are hidden from the reading list but kept in a reviewable "Filtered" section
- [ ] User can view remaining articles in a reading list, browsable by category
- [ ] User can open an article in full reading mode — feed content when complete, otherwise extracted from the web page (readability-style), with fallback
- [ ] User can choose the AI backend: on-device model or their own LLM API key
- [ ] Feeds refresh and get analyzed periodically in the background so the list is ready on open
- [ ] Articles in any language can be categorized and filtered
- [ ] User can export/import feeds (OPML) and settings/criteria (JSON)
- [ ] App is packaged from the web codebase into a signed Android App Bundle publishable on Google Play

### Out of Scope

- Feed discovery based on user input — deferred to a future version
- Opening an article in the external browser — deferred to a future version
- Notifications for interesting articles — deferred to v2 (background refresh ships in v1 without notifications)
- Paid hosted cloud-LLM tier — future monetization, not v1
- User accounts and cloud sync — local-only data is enough for v1; export/import covers backup/migration
- AI-generated summaries and duplicate-story grouping — v1 AI output is only category + keep/filter decision
- User-defined custom categories — categories are a preset list in v1
- Desktop browser / PWA target — Android only (iOS later); avoids CORS proxy needs for feed fetching
- iOS build — planned later; architecture should not block it

## Context

- Greenfield project; repository currently contains only a "GSD software factory" scaffolding (`factory/`, `.claude/agents`, `.claude/skills`).
- "A tool for conversion is needed": the app is built as a web/cross-platform app and must be converted/packaged into an Android app (APK/AAB) — e.g. via a native wrapper such as Capacitor — for Play Store distribution.
- Running as a native-wrapped app lets feed and article fetching use native HTTP and avoid browser CORS restrictions.
- AI analysis must support a mix of backends: on-device (free, private, quality/device-support limits) and user-supplied API key (cloud LLM); a paid backend-hosted LLM option comes later, so the AI layer should be pluggable.
- Feeds can be in any language, which constrains on-device model choice (multilingual capability).
- Many feeds carry only summaries, so full reading mode needs webpage content extraction as a fallback.

## Constraints

- **Platform**: Android first, distributed via Google Play — must produce a signed AAB that meets Play policies
- **Tech stack**: Web technology wrapped into a native Android app — chosen so the same codebase can later target iOS
- **Data**: Local-only storage on device, no backend required for v1 — keeps it free to run and private
- **AI cost**: v1 must not incur per-user costs for the developer — on-device or user's own API key only
- **Languages**: Must handle multilingual feeds — users subscribe to sources in any language
- **Background work**: Periodic background refresh must work within Android background-execution limits

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Web tech wrapped as native Android app | One codebase, iOS later; user explicitly wants a web → Android conversion tool | ✓ Good — Capacitor 8 + Ionic React runs on a real phone (Android 16) with native feel, Material You and smooth scrolling of large feeds (Phase 1) |
| Pluggable AI backend (on-device / user key / future paid cloud) | Free launch without developer-borne AI cost; monetize later via paid tier | — Pending |
| Filtered articles are hidden but reviewable | User can audit AI mistakes and trust the filter | — Pending |
| Free-text filter criteria + preset categories | Flexible user intent with a stable categorization taxonomy | — Pending |
| Reader mode: feed content with webpage extraction fallback | Many feeds only contain summaries | — Pending |
| Local-only data with OPML/JSON export/import | No backend/accounts in v1; still allows backup and migration | — Pending |
| Background refresh in v1, notifications deferred | List ready on open; notifications add scope better handled in v2 | — Pending |
| One Play release only, at the end (D-05, revised 2026-11-23) | User does not want to manage the upload key, release builds or Play uploads during development; debug builds on the phone until launch | — Pending (Phase 6: closed test 12 testers × 14 days) |
| Strict CSP in the production build only (`script-src 'self'`, no `default-src`) | Defence in depth for a bridge-enabled WebView before any feed HTML is rendered; dev server needs looser rules | ✓ Good — device-verified 2026-11-24; Phase 2 must restrict media/forms/fonts via DOMPurify or extra directives |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Business Context check — customer, revenue model, success metric still accurate?
4. Audit Out of Scope — reasons still valid?
5. Update Context with current state

---
*Last updated: 2026-11-24 after Phase 1*
