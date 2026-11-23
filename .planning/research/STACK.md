# Stack Research

**Domain:** AI-filtered RSS/Atom feed reader, web technology packaged as a native Android app (iOS later), local-only data, pluggable AI (on-device or bring-your-own-key cloud LLM)
**Researched:** 2026-11-23
**Confidence:** MEDIUM-HIGH overall. Versions are HIGH (checked live against the npm registry on 2026-11-23). Wrapper and UI choices are HIGH. Background refresh and on-device AI are MEDIUM/LOW and need spikes.

---

## TL;DR (the prescriptive answer)

- **Web-to-Android tool: Capacitor 8.6.x.** Stay on 8.x. Capacitor 9 is only at `9.0.0-rc.0` (2026-11-12); upgrade after it goes GA.
- **UI: Ionic React 9 + React 19 + Vite 8 + TypeScript 6.0.** Pin `react-router-dom@6.30.x`, because Ionic 9 supports React Router 6 only.
- **Storage:** `@capacitor-community/sqlite` 8.1.x, with Drizzle ORM 0.45.x through the `sqlite-proxy` driver.
- **Native HTTP:** the `CapacitorHttp` direct API, which is built into `@capacitor/core`. Leave global fetch patching OFF.
- **Feed parsing / OPML:** `feedsmith` 3.1.x. It is pure JS, covers RSS/Atom/RDF/JSON Feed and OPML, and also runs inside the background runner.
- **Reader mode:** `@mozilla/readability` 0.6.0 on the WebView's own `DOMParser`, then `dompurify` 3.5.x.
- **Cloud AI (BYOK):** Vercel AI SDK `ai` 7.0.x with `@ai-sdk/anthropic`, `@ai-sdk/openai`, `@ai-sdk/google` and `@openrouter/ai-sdk-provider`. Use `generateText` + `Output.object` with Zod 4, and route requests through a native-fetch adapter.
- **On-device AI (Android):** Gemini Nano via `@capacitor-mlkit/genai-prompt` 8.2.x (ML Kit GenAI Prompt API, beta). It is **foreground only**, has a **validated-languages caveat**, and works on a limited device list. Pair it with ML Kit Language ID + Translation for multilingual input. The universal fallback is `@huggingface/transformers` 4.3.x with a multilingual embedding model.
- **Background refresh:** `@capacitor/background-runner` **3.0.0**, not 4.0.0, which requires Capacitor 9. It does fetch-only pre-loading into a staging queue. AI analysis runs on app open/resume. **Spike required.**
- **Secrets:** API keys go in `@aparajita/capacitor-secure-storage` 8.0.x (Android Keystore / iOS Keychain), never in Preferences or SQLite.

---

## Key Decision 1: The web → Android conversion tool

**Recommendation: Capacitor 8 (HIGH confidence).**

| Option | Verdict | Reason |
|--------|---------|--------|
| **Capacitor 8.6.x** | **USE** | It is the maintained successor to Cordova from the Ionic team. The web app runs in the system WebView, and native capabilities come from npm-installed plugins. `CapacitorHttp` gives native, CORS-free HTTP, which is the main reason this project needs a native wrapper at all. It has first-party plugins for background runner, preferences, filesystem, share, app lifecycle and an experimental local LLM. Third parties (Capawesome) wrap ML Kit GenAI/Translation/Language ID. Capacitor 8 already targets API 36, which Play has required for new apps and updates since 2026-08-31, and it handles Android 15+ edge-to-edge with its built-in `SystemBars`. The same project adds iOS with `npx cap add ios` (SPM by default). The `android/` folder is a normal Gradle project, so custom Kotlin is easy if needed. |
| Cordova | AVOID | Legacy. It has a smaller plugin ecosystem, lags on target-SDK compliance, and has no ML Kit GenAI plugins. Capacitor can still consume most Cordova plugins if one is ever needed. |
| TWA / Bubblewrap | AVOID | A TWA is a Chrome tab showing a *hosted* PWA. It has no native HTTP, so CORS would require a proxy server, which breaks "no backend in v1". It has no SQLite, no WorkManager, no ML Kit, and no iOS story. PROJECT.md already rules out PWA. |
| Tauri 2 mobile (CLI 2.12.x) | AVOID for this project | It is viable for mobile, but it needs a Rust toolchain. Mobile plugin coverage is thin: no maintained Gemini Nano / ML Kit plugins, and background work relies on a community plugin (`tauri-plugin-background-service`) running a foreground service. More native glue would have to be written by hand. |
| React Native / Expo (RN 0.88, Expo SDK 58) | AVOID (conflicts with constraints) | Not "web technology wrapped": UI must be written in RN primitives, not HTML/CSS. It also loses `DOMParser`, so Readability needs `linkedom` workarounds. It is a strong platform in general, but it contradicts the stated constraint and the "web → Android conversion tool" intent. |
| NativeScript / Flutter | AVOID | Not web tech. |

**Why Capacitor 8.x and not 9 RC:** Capacitor 9 published `9.0.0-rc.0` on 2026-11-12, and some plugins (for example `@capacitor/background-runner@4.0.0`) already require `@capacitor/core >=9.0.0-alpha.5`. Start on 8.6.x stable with 8-compatible plugin majors, and schedule a "Capacitor 9 upgrade" chore once 9.0.0 is GA and the community plugins (`@capacitor-community/sqlite`, Capawesome ML Kit) have published v9 majors.

---

## Key Decision 2: UI framework

**Recommendation: Ionic Framework 9 (React flavour) on React 19 + Vite 8 (HIGH confidence).**

Why:
- Ionic provides the mobile-native widgets this app needs out of the box: navigation stack with Android back-button handling and swipe-back, `IonRefresher` (pull-to-refresh), `IonSegment` for category tabs, `IonItemSliding`, modals/sheets, toggles and inputs, and Material Design ("md") mode on Android. Building these by hand on Tailwind/shadcn is weeks of work with worse touch fidelity.
- Ionic 9 is current (9.0.13 on 2026-11-23, released 2026-08). It supports React 18/19, and Ionic has a published roadmap (Modular Ionic, Q2 2027).
- React has the deepest ecosystem (TanStack Query/Virtual, Zustand, i18next) and is the framework AI coding agents generate most reliably. That matters for a GSD/agent-driven build.

**Hard constraint:** `@ionic/react-router@9` has peer deps of `react-router` / `react-router-dom` `>=6.4.0 <7`. Pin **`react-router-dom@6.30.6`**. Do not install React Router 7/8 (latest is 8.5.x) or TanStack Router for page navigation. They break Ionic's view stack and page transitions. React Router 7 support is on Ionic's roadmap.

Alternatives: Vue 3.5 + Ionic Vue 9 is equally valid if the developer prefers Vue. Svelte 5 + Konsta UI 5 is lighter but lacks Ionic's navigation stack. Plain React + Tailwind 4 + shadcn is not mobile-native enough without significant work.

---

## Recommended Stack

### Core Technologies

| Technology | Version | Purpose | Why Recommended | Confidence |
|------------|---------|---------|-----------------|------------|
| Capacitor (`@capacitor/core`, `/cli`, `/android`; `/ios` later) | 8.6.2 | Native wrapper: produces the Android Gradle project, signed AAB, and plugin bridge | See Key Decision 1. Targets API 36 / minSdk 24 by default, edge-to-edge via SystemBars. Requires Node 22+, Android Studio Otter 2025.2.1+, AGP 8.13, Gradle 8.14.3 | HIGH |
| React + React DOM | 19.3.x | UI runtime | Ionic 9 peer `^18 \|\| ^19`; largest ecosystem | HIGH |
| Ionic React (`@ionic/react`, `@ionic/react-router`) | 9.0.13 | Mobile UI components, navigation stack, Android back button, theming | See Key Decision 2 | HIGH |
| react-router-dom | 6.30.6 (pinned `~6.30`) | Routing under Ionic | Required by Ionic 9 (`<7`) | HIGH |
| Vite + `@vitejs/plugin-react` | 8.3.x / 6.3.x | Dev server and production bundle that Capacitor copies into the app | Standard Capacitor + Ionic build tool, Rolldown-based, fast. Node `^20.19 \|\| >=22.12` (use Node 22/24 LTS to satisfy Capacitor too) | HIGH |
| TypeScript | 6.0.3 (pin `~6.0`) | Type safety | TS 7.0.2 (Go-native) is now `latest`, but `typescript-eslint` 8.x peer-caps at `<6.1.0` and much tooling still targets the TS 6 JS API. Use 6.0 now and optionally try `tsgo` (TS 7) for CI type-check speed later. | MEDIUM |
| `@capacitor-community/sqlite` | 8.1.1 | On-device SQLite (Android `SQLiteDatabase`, iOS SQLite; web via `jeep-sqlite` wasm for browser dev) | The de-facto maintained free SQLite plugin for Capacitor. Major version tracks Capacitor's. Real SQL with indexes, FTS-capable, transactions, survives WebView storage eviction (IndexedDB does not). | HIGH |
| Drizzle ORM (`drizzle-orm`) + `drizzle-kit` | 0.45.4 / 0.31.x | Typed schema, queries, SQL migration generation | Use the `drizzle-orm/sqlite-proxy` driver, backed by a small adapter calling the plugin's `query`/`run`/`executeSet`. `drizzle-kit generate` produces plain SQL migrations, applied by your own versioned runner at startup. The same schema runs against `better-sqlite3` in Vitest for fast repository tests. Stay on 0.45 stable; 1.0 is still `rc.6`. | MEDIUM (sqlite-proxy + Capacitor adapter is a known pattern but not first-party; validate in Phase 1) |
| CapacitorHttp (built into `@capacitor/core`) | 8.6.2 | Native HTTP for feeds, article pages and (via adapter) LLM APIs | Bypasses WebView CORS entirely. Use the direct API (`CapacitorHttp.get/request`) with `connectTimeout`/`readTimeout`. Keep `plugins.CapacitorHttp.enabled = false` (global patching) so third-party libraries and dev-mode web builds keep normal fetch semantics. | HIGH |

### AI Layer (pluggable)

Define an `AnalysisBackend` interface (`classify(articles[], categories, criteria) → {category, filtered, matchedCriterion, confidence}[]`) with these implementations:

| Backend | Library / Version | Role | Notes | Confidence |
|---------|-------------------|------|-------|------------|
| **Cloud BYOK** (Anthropic, OpenAI, Gemini, OpenRouter) | `ai` 7.0.x, `@ai-sdk/anthropic` 4.0.x, `@ai-sdk/openai` 4.0.x, `@ai-sdk/google` 4.0.x, `@openrouter/ai-sdk-provider` 3.1.x (peer `ai ^7`), optional `@ai-sdk/openai-compatible` 3.0.x for custom endpoints | **Primary, most reliable backend.** Truly multilingual, high accuracy, runs in background-safe contexts | One SDK, one structured-output API across all providers: `generateText({ model, output: Output.object({ schema }) })` with a Zod 4 schema. Batch 10–25 articles per call (title + snippet) to cut cost and latency. Pass a custom `fetch` built on `CapacitorHttp` to each `createX({ apiKey, fetch })` so requests go native: no CORS, and no need for Anthropic's `anthropic-dangerous-direct-browser-access` header. Do not stream; it isn't needed for classification and CapacitorHttp doesn't stream. | HIGH (SDK/versions), MEDIUM (native-fetch adapter needs a small spike) |
| **On-device LLM (Android)**: Gemini Nano via ML Kit GenAI Prompt API | `@capacitor-mlkit/genai-prompt` 8.2.2 (Capawesome, Android-only; wraps `com.google.mlkit:genai-prompt`, plugin default `1.0.0-beta2`, Google docs now at `1.0.0-beta4`) | Free, private backend on supported devices | Hard limits: (1) **foreground only**: `BACKGROUND_USE_BLOCKED`, even from a foreground service; (2) input under 4000 tokens, keep output ≤256 tokens; (3) per-app inference and battery quotas (`BUSY`, `PER_APP_BATTERY_USE_QUOTA_EXCEEDED`) → exponential backoff; (4) **prompts validated only for English and Korean**; (5) device list limited (Pixel 9/10/11, Galaxy S25/S26, select Xiaomi/OPPO/vivo/Honor/Motorola/OnePlus…), needs a locked bootloader and an AICore model download; (6) API is beta. No native structured output in the plugin → prompt for compact JSON, validate with Zod, retry once. Requires `minSdkVersion 26`. | MEDIUM |
| Multilingual pre-processing for Nano | `@capacitor-mlkit/language-identification` 8.2.2, `@capacitor-mlkit/translation` 8.2.2 (Android + iOS) | Detect language, translate title+snippet to English *before* Nano classification | Classic ML Kit on-device translation (~50+ languages, ~30MB model per language pair, downloaded on demand). Also translate the user's criteria once. This works around Nano's English/Korean validation. | MEDIUM (classification quality on translated text needs evaluation) |
| **Universal on-device fallback** (any device, incl. no Nano) | `@huggingface/transformers` 4.3.2 (WASM backend; WebGPU opportunistic) + `Xenova/multilingual-e5-small` (MIT, ~100 languages). Upgrade option: `onnx-community/embeddinggemma-300m-ONNX` (Gemma license, higher quality, larger) | Embedding-based categorization (cosine similarity to category prototype descriptions) + criteria similarity threshold | Runs in a Web Worker inside the WebView. Download the model on demand and cache it (do NOT bundle it in the AAB). Weaker than an LLM at negation-style criteria ("no gossip" → embed "celebrity gossip" and threshold). Treat it as a "basic" tier and let users review the Filtered section. WebGPU availability in Android **WebView** is unverified → assume WASM. | LOW-MEDIUM |
| iOS on-device (later) | `@capacitor/local-llm` 1.0.0 (official, **experimental, unsupported**; Apple Foundation Models on iOS 26+, Gemini Nano on Android, minSdk 28) | Evaluate when iOS is added | One API for both platforms, but labelled experimental and unchanged since 2026-05. For Android use Capawesome's actively maintained plugin instead. | LOW |
| Schema validation | `zod` 4.6.x | LLM output schemas, import/export (OPML/JSON settings) validation | Peer of all AI SDK providers (`^3.25.76 \|\| ^4.1.8`) | HIGH |

### Supporting Libraries

| Library | Version | Purpose | When to Use | Confidence |
|---------|---------|---------|-------------|------------|
| `feedsmith` | 3.1.0 | Parse RSS 0.9x/2.0, Atom, RDF/RSS 1.0, JSON Feed with namespaces (Dublin Core, `content:encoded`, media); **parse and generate OPML** | All feed parsing + OPML import/export. Depends only on `fast-xml-parser` + `entities` (no DOM, no Node APIs), so the same parser runs in the WebView *and* in the Background Runner bundle | HIGH (versions) / MEDIUM (runner bundling) |
| `@mozilla/readability` | 0.6.0 | Full-article extraction (Firefox Reader View algorithm) | Reader mode when feed content is a summary. Parse fetched HTML with the WebView's native `DOMParser`, set `<base href>` to the article URL so relative links/images resolve, call `isProbablyReaderable()` first, fall back to feed summary + "content unavailable" | HIGH |
| `dompurify` | 3.5.0 | Sanitize feed HTML and Readability output before rendering | **Always**, for both `content:encoded` and extracted HTML (feeds are untrusted input; XSS in a WebView with a native bridge is serious) | HIGH |
| `@tanstack/react-query` | 5.108.x | Async state over SQLite repositories and AI jobs; cache invalidation after refresh | Reading list, feed list, filtered section; invalidate on refresh completion | HIGH |
| `zustand` | 5.1.x | Small UI/app state (selected category, pipeline progress, backend choice mirror) | Global UI state that isn't DB-derived | HIGH |
| `@tanstack/react-virtual` | 3.14.x | Virtualized article lists (Ionic has no virtual scroll since v6) | Lists over ~200 items. Bind to `IonContent`'s scroll element via `getScrollElement()` | MEDIUM |
| `@aparajita/capacitor-secure-storage` | 8.0.1 | Store user LLM API keys in Android Keystore / iOS Keychain | BYOK backend. Never put keys in Preferences, SQLite, or the JSON settings export | HIGH |
| `@capacitor/preferences` | 8.0.1 | Small non-secret settings (selected backend, refresh interval, onboarding flags) | Settings; criteria/categories live in SQLite | HIGH |
| `@capacitor/background-runner` | **3.0.0** (NOT 4.0.0) | Periodic background JS (WorkManager on Android, BGTaskScheduler on iOS) | Background feed pre-fetch. Runner has `fetch`, `CapacitorKV`, notifications, device/app info, **no DOM, no SQLite, no other plugins**, ~30s budget recommended, ≥15 min interval. 4.0.0 requires Capacitor 9 | MEDIUM-LOW (spike) |
| `@capacitor/app` | 8.1.2 | `appStateChange`/`resume` → drain background staging queue + run AI analysis; Android back button | Core pipeline trigger (on-device AI can only run in foreground) | HIGH |
| `@capacitor/network` | 8.0.1 | Skip refresh offline; optionally Wi-Fi-only refresh | Refresh scheduler | HIGH |
| `@capacitor/filesystem` + `@capacitor/share` | 8.1.5 / 8.0.3 | Write OPML/JSON export to cache dir, then share sheet | Export | HIGH |
| `@capawesome/capacitor-file-picker` | 8.1.1 | Pick OPML/JSON files for import | Import | HIGH |
| `@capacitor/splash-screen`, `@capacitor/keyboard`, `@capacitor/haptics` | 8.0.x | Standard native polish | App shell | HIGH |
| `ionicons` | 8.1.x | Icon set matching Ionic | UI | HIGH |
| `i18next` + `react-i18next` | 27.2.x / 18.0.x | UI localization (optional for v1) | If the UI ships in more than one language; feed *content* language is handled by the AI layer | MEDIUM |
| Native `Intl` (`RelativeTimeFormat`, `DateTimeFormat`) | built-in | Relative/absolute dates | Prefer over `date-fns`/`dayjs`; zero bundle cost | HIGH |

### Development Tools

| Tool | Version | Purpose | Notes |
|------|---------|---------|-------|
| Node.js | 22 LTS or 24 LTS | Toolchain | Capacitor 8 requires Node ≥22 |
| Android Studio | Otter 2025.2.1+ (JDK 21 bundled) | Android build, emulator, signing | compile/target SDK 36, minSdk **26** (raised from 24 for `genai-prompt`) |
| `@capacitor/assets` | 4.0.0 | Generate adaptive icons and splash from one source image | Run once per icon change |
| `@ionic/cli` | 7.2.x | Optional scaffolding (`ionic start --type=react --capacitor`) and `ionic cap run android -l` live reload | Optional; Vite + `npx cap` is enough |
| Vitest | 5.1.x | Unit tests (parsers, prompt builders, classifier result mapping, repositories) | Use `better-sqlite3` 13.x + same Drizzle schema for repository tests; mock Capacitor plugins at the adapter boundary |
| Playwright (`@playwright/test`) | 1.65.x | Web-layer E2E in Chromium (dev build with `jeep-sqlite` + mocked native HTTP/AI) | Fast UI regression without a device |
| Maestro (CLI) | latest | On-device Android E2E (real WebView, real plugins) | Optional but recommended before Play submission |
| Biome (`@biomejs/biome`) | 2.6.x | Lint + format | One fast tool. If ESLint is preferred: `eslint` 10 + `typescript-eslint` 8.73 (forces TS `<6.1`) |
| Chrome DevTools `chrome://inspect` | — | Debug the Android WebView | Enable `webContentsDebuggingEnabled` only in debug builds |

## Installation

```bash
# Scaffold
npm create vite@latest feed-reader -- --template react-ts
npm install @ionic/react@^9 @ionic/react-router@^9 ionicons@^8 react-router-dom@~6.30 react-router@~6.30
npm install @capacitor/core@^8.6 && npm install -D @capacitor/cli@^8.6
npx cap init && npm install @capacitor/android@^8.6 && npx cap add android

# Data + parsing + reader
npm install @capacitor-community/sqlite@^8.1 drizzle-orm@~0.45 feedsmith@^3.1 @mozilla/readability@^0.6 dompurify@^3.5 zod@^4.6

# State + lists
npm install @tanstack/react-query@^5 zustand@^5 @tanstack/react-virtual@^3

# AI (cloud BYOK)
npm install ai@^7 @ai-sdk/anthropic@^4 @ai-sdk/openai@^4 @ai-sdk/google@^4 @openrouter/ai-sdk-provider@^3.1

# AI (on-device)
npm install @capacitor-mlkit/genai-prompt@^8.2 @capacitor-mlkit/translation@^8.2 @capacitor-mlkit/language-identification@^8.2
npm install @huggingface/transformers@^4.3        # fallback tier; can be deferred

# Native capabilities
npm install @capacitor/app@^8 @capacitor/preferences@^8 @capacitor/network@^8 @capacitor/filesystem@^8 \
  @capacitor/share@^8 @capacitor/splash-screen@^8 @capacitor/keyboard@^8 @capacitor/haptics@^8 \
  @capacitor/background-runner@~3.0 @aparajita/capacitor-secure-storage@^8 @capawesome/capacitor-file-picker@^8

# Dev
npm install -D typescript@~6.0 drizzle-kit@~0.31 vitest@^5 better-sqlite3@^13 @playwright/test@^1.65 \
  @biomejs/biome@^2.6 @capacitor/assets@^4 jeep-sqlite@^2.8

npx cap sync android
```

## Alternatives Considered

| Recommended | Alternative | When to Use Alternative |
|-------------|-------------|-------------------------|
| Capacitor 8 | Tauri 2 mobile | Team already writes Rust and wants a desktop build from the same code |
| Capacitor 8 | Expo / React Native | If the "web tech wrapped" constraint is dropped and you want fully native UI and performance |
| Ionic React 9 | Ionic Vue 9 (Vue 3.5 + Vue Router 5) | Developer preference for Vue; same Capacitor and plugin stack |
| Ionic React 9 | Konsta UI 5 + Tailwind 4 (+ Svelte 5 or React) | Want a lighter, Tailwind-native look and are willing to build navigation/back-stack yourself |
| `@capacitor-community/sqlite` | `@capgo/capacitor-fast-sql` 8.3.x | If bridge throughput becomes a bottleneck (custom binary protocol); younger, smaller user base |
| Drizzle ORM (sqlite-proxy) | Kysely 0.29 + hand-written dialect, or raw SQL repositories | If the Drizzle proxy/migration glue proves brittle; Kysely's existing Capacitor dialect (`capacitor-sqlite-kysely`) is stale (2024) |
| Vercel AI SDK 7 | Official SDKs (`@anthropic-ai/sdk` 1.12, `openai` 7.62, `@google/genai` 3.6) | If you need a provider-specific feature (e.g., Anthropic prompt caching, batch API) not exposed by the AI SDK provider |
| Gemini Nano via `@capacitor-mlkit/genai-prompt` | `@capacitor/local-llm` 1.0.0 (official) | When adding iOS (Apple Foundation Models) and only if it has moved beyond "experimental" |
| `multilingual-e5-small` embeddings | `Xenova/mDeBERTa-v3-base-xnli-multilingual-nli-2mil7` zero-shot NLI | Better at negation/criteria matching, but needs one inference per (article × label/criterion), which is too slow on mid-range phones over WASM |
| Background Runner 3.0 (fetch-only pre-load) | Custom in-app Kotlin plugin with WorkManager `PeriodicWorkRequest` writing raw payloads directly into the SQLite file | If the runner spike fails (KV size, reliability). More robust on Android, but must be re-implemented in Swift for iOS |
| Background Runner 3.0 | `@transistorsoft/capacitor-background-fetch` 8.2.0 (MIT) | JS callback runs in the live WebView (full app code incl. SQLite) while the process is alive; terminated-app handling needs native headless code |

## What NOT to Use

| Avoid | Why | Use Instead |
|-------|-----|-------------|
| TWA / Bubblewrap / PWA wrappers | Hosted web page: CORS blocks feed fetching without a proxy server, no SQLite/WorkManager/ML Kit | Capacitor |
| Cordova | Legacy; slower SDK compliance and dwindling plugins | Capacitor |
| `react-router-dom` 7.x / `react-router` 8.x / TanStack Router (for page nav) | Ionic 9 router peer deps are `>=6.4 <7`; breaks page stack, transitions, swipe-back | `react-router-dom@~6.30` |
| `@capacitor/background-runner@4.0.0` | Peer `@capacitor/core >=9.0.0-alpha.5` | `@capacitor/background-runner@~3.0` on Capacitor 8 |
| `rss-parser` | Unmaintained since 2023; Node-oriented (`xml2js`, `http`) | `feedsmith` |
| `@extractus/article-extractor` / `@extractus/feed-extractor` | Built around Node fetch / server use; you already have a real DOM in the WebView | `@mozilla/readability` + `DOMParser`; `feedsmith` |
| IndexedDB / localStorage as the primary store | Can be evicted by WebView storage pressure; poor querying for category/filters | SQLite via `@capacitor-community/sqlite` |
| Global `CapacitorHttp` fetch patching | Changes semantics for every library (streaming, FormData, binary) and hides which calls go native | Explicit native-HTTP service + custom `fetch` adapter for AI SDK |
| Calling LLM APIs from the WebView with browser CORS (`dangerouslyAllowBrowser`, `anthropic-dangerous-direct-browser-access`) | Works, but needlessly couples to provider CORS policies and custom endpoints often lack CORS | Native-fetch adapter passed to AI SDK providers |
| Storing API keys in Preferences/SQLite/exports | Plaintext on device and leaks into backups/JSON exports | `@aparajita/capacitor-secure-storage` |
| Chrome built-in AI / `window.ai` Prompt API in the WebView | Chrome built-in AI APIs are not exposed in Android System WebView | ML Kit GenAI via Capacitor plugin |
| MediaPipe LLM Inference (`tasks-genai`) / bundled Gemma 3n / Qwen3 in-app LLMs | MediaPipe LLM Inference for Android is deprecated/maintenance-only (successor LiteRT-LM has no maintained Capacitor plugin); models are 0.5–3 GB downloads, heavy RAM/battery use | Gemini Nano (system-managed model) + embedding fallback + BYOK cloud |
| Bundling ML models inside the AAB | Bloats install size (Play base-module limits), most users won't use that tier | Download on first use with progress UI, cache on device |
| Running Gemini Nano in background/foreground services | Blocked by AICore (`BACKGROUND_USE_BLOCKED`) | Analyze on app open/resume; background job only pre-fetches |
| TypeScript 7.0 as the project compiler (for now) | `typescript-eslint` and other TS-API tooling cap below 6.1 | TypeScript `~6.0`; optionally `tsgo` for type-check only |

## Stack Patterns by Variant

**If the user picks the cloud BYOK backend:**
- Analysis can run immediately after fetch, including (stretch) inside the background runner via its `fetch`, since no WebView/plugin is needed for an HTTPS call.
- Batch articles; send title + first ~500 chars of summary only; full text only when the summary is empty.

**If the user picks on-device and the device supports Gemini Nano:**
- Pipeline: Language ID → (if not EN/KO) ML Kit Translation to EN → Nano prompt (compact JSON) → Zod validate → store.
- Run only while the app is foreground; show "Analyzing N new articles…" progress; queue the rest.
- Check `checkFeatureStatus()` at onboarding; trigger `downloadFeature()` with progress UI.

**If the user picks on-device but Nano is unavailable (most Android devices today):**
- Offer the embedding fallback ("Basic on-device", download ~100+ MB once) or suggest BYOK.
- Be explicit in UI that accuracy is lower; the Filtered section is the safety net.

**When iOS is added:**
- `npx cap add ios` (SPM default), swap the Android-only on-device backend for Apple Foundation Models (`@capacitor/local-llm` or a successor), keep everything else. Background runner config needs `BGTaskSchedulerPermittedIdentifiers`.

## Version Compatibility

| Package | Compatible With | Notes |
|---------|-----------------|-------|
| `@capacitor/*@8.x` plugins | `@capacitor/core@8.6.x` | Plugin major must match Capacitor major |
| `@capacitor/background-runner@3.0.0` | `@capacitor/core >=8.0.0` | 4.0.0 requires Capacitor 9 |
| `@capacitor-mlkit/*@8.2.2` | `@capacitor/core >=8.0.0` | `genai-prompt` needs `minSdkVersion 26`; Android only |
| `@capacitor/local-llm@1.0.0` | `@capacitor/core >=8.0.0` | Android minSdk 28; experimental |
| `@ionic/react@9.0.13` | `react`/`react-dom` `^18 \|\| ^19`; TS ≥5.4 | |
| `@ionic/react-router@9.0.13` | `react-router(-dom) >=6.4.0 <7` | Pin 6.30.x |
| `@openrouter/ai-sdk-provider@3.1.0` | `ai ^7.0.0`, `zod ^3.25.76 \|\| ^4.1.8` | |
| `@ai-sdk/*@4.x` | `ai@7.x`, zod 3.25+/4.1+ | |
| `typescript-eslint@8.73` | `typescript >=4.8.4 <6.1.0` | Why TS is pinned to 6.0 |
| Capacitor 8 Android | AGP 8.13.0, Gradle 8.14.3, Kotlin 2.2.20, compile/target SDK 36 | Matches Play requirement (API 36 for new apps/updates since 2026-08-31) |
| Vite 8.3 | Node `^20.19 \|\| >=22.12` | Capacitor needs Node ≥22 → use 22/24 LTS |

## Open Items Requiring Spikes (flag for roadmap)

1. **Background refresh mechanism.** Verify that Background Runner 3.0 can run a bundled `feedsmith` + conditional-GET fetch within ~30s and stage results in `CapacitorKV` (SharedPreferences, so keep it compact, cap size). Fall back to a custom Kotlin WorkManager plugin if not. Test on Samsung/Xiaomi (OEM battery killers).
2. **Charset handling in native HTTP.** Non-UTF-8 feeds and pages (Windows-1251, ISO-8859-x, Shift_JIS) must be decoded correctly. Test whether `CapacitorHttp` `responseType: 'arraybuffer'` + `TextDecoder(charset from header/XML prolog/meta)` round-trips on Android.
3. **Gemini Nano classification quality** on translated multilingual text vs a cloud baseline. Build a small labelled eval set (≥100 articles, ≥5 languages).
4. **AI SDK + CapacitorHttp `fetch` adapter.** Make sure `generateText` with `Output.object` works for all four providers without streaming.
5. **transformers.js in Android WebView.** Measure WASM throughput and memory for `multilingual-e5-small` on a mid-range device, and check whether WebGPU is exposed in WebView.

## Sources

- npm registry (`npm view`, queried 2026-11-23): all version numbers, dist-tags and peer dependencies above. HIGH
- https://capacitorjs.com/docs/updating/8-0: Capacitor 8 requirements (Node 22, SDK 36/minSdk 24, AGP 8.13, Gradle 8.14.3, Kotlin 2.2.20, SystemBars). HIGH
- https://ionic.io/blog/announcing-capacitor-8: SPM default, edge-to-edge SystemBars. HIGH
- https://capacitorjs.com/docs/apis/http: CapacitorHttp direct API, patching off by default, limitations. HIGH
- https://capacitorjs.com/docs/apis/background-runner: runner APIs (fetch, CapacitorKV, no DOM), 15-min minimum, time limits. HIGH
- https://github.com/ionic-team/capacitor-background-runner/releases: 4.0.0 changes. MEDIUM
- https://capacitorjs.com/docs/apis/local-llm: official experimental local LLM plugin, Android minSdk 28, foreground-only, quotas. HIGH
- https://ionicframework.com/docs/updating/9-0 and https://ionic.io/blog/?p=6843: Ionic 9 requirements, React Router 6 only, roadmap. HIGH
- https://developers.google.com/ml-kit/genai: GenAI device tiers (Nano 2/3/4), foreground-only rule, quotas. HIGH
- https://developers.google.com/ml-kit/genai/prompt/android and /get-started: Prompt API beta, `genai-prompt:1.0.0-beta4`, <4000-token input. HIGH
- https://capawesome.io/docs/sdks/capacitor/mlkit/genai-prompt/: plugin API, minSdk 26, "prompts only validated for English and Korean". HIGH
- https://developers.google.com/edge/mediapipe/solutions/genai/llm_inference/android: MediaPipe LLM Inference Android deprecated/maintenance, migrate to LiteRT-LM. MEDIUM
- https://support.google.com/googleplay/android-developer/answer/11926878: Play target API 36 for new apps/updates from 2026-08-31. HIGH
- https://ai-sdk.dev/docs/ai-sdk-core/generating-structured-data: `generateText` + `Output.object` structured output. HIGH
- https://simonwillison.net/2024/Aug/23/anthropic-dangerous-direct-browser-access: Anthropic browser CORS header. MEDIUM
- https://huggingface.co/blog/transformersjs-v4: Transformers.js v4 WebGPU runtime. MEDIUM. Hugging Face API for model availability (`Xenova/multilingual-e5-small`, `onnx-community/embeddinggemma-300m-ONNX`, `Xenova/mDeBERTa-v3-base-xnli-multilingual-nli-2mil7`). HIGH
- https://developer.chrome.com/blog/new-in-webgpu-121: WebGPU on Chrome Android 121+ (Android 12+, Qualcomm/ARM). WebView status not confirmed. LOW for WebView
- https://unpkg.com/@transistorsoft/capacitor-background-fetch@8.2.0/README.md: MIT, 15-min minimum, iOS stops on terminate. MEDIUM
- https://v2.tauri.app/blog/tauri-20/ and docs.rs `tauri-plugin-background-service`: Tauri mobile maturity and background limits. MEDIUM

---
*Stack research for: AI-filtered RSS/Atom reader (Capacitor/Android, iOS later)*
*Researched: 2026-11-23*
