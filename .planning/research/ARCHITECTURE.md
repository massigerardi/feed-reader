# Architecture Research

**Domain:** Local-first, AI-filtered RSS/Atom reader. Web tech wrapped as a native Android app (Capacitor), iOS later.
**Researched:** 2026-11-23
**Confidence:** MEDIUM-HIGH. Platform constraints come from official docs and are HIGH. The background-handoff design is a synthesis and is MEDIUM; it needs a spike on real devices.

---

## TL;DR: The Five Decisions That Shape Everything

1. **Split the code into a DOM-free `core` and a WebView `app`.** Feed parsing, normalization, prompt building, LLM response parsing and cloud LLM clients live in pure TypeScript with no DOM, no Capacitor imports and an injected `fetch`. This is the only way the same logic can run in the WebView and in the Capacitor Background Runner (a headless JS engine with no DOM, no SQLite and no plugins).
2. **The WebView is the only writer to SQLite.** The background task writes into a small key-value "inbox". The app drains it into SQLite when it opens or resumes. You get no multi-process DB locking and no duplicated data layer.
3. **On-device AI (Gemini Nano via AICore) only works in the foreground.** This is a hard platform rule: background calls return `BACKGROUND_USE_BLOCKED`, even from a foreground service. So:
   - Background analysis is only possible with a cloud provider (the user's own key).
   - On-device users get "fetched in background, analyzed on open".
   - The pipeline must be resumable and priority-ordered so this feels instant.
4. **Store the category and the filter decision separately.** The category is stable per article, prompt version and taxonomy version. Filtering is stored per (article, criterion) match. Adding a criterion re-evaluates only that criterion. Removing one costs zero AI calls. Editing one counts as delete + add.
5. **Derive AI work from state, not from a separate queue.** "Pending" means an article in the analysis window has no current-version result. Retry and backoff metadata sit next to the result. Re-evaluation after a prompt, taxonomy or criteria change is then just a version bump.

---

## Standard Architecture

### System Overview

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                         ANDROID WEBVIEW (foreground)                         │
├──────────────────────────────────────────────────────────────────────────────┤
│  UI LAYER                                                                    │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐ ┌──────────────────────┐ │
│  │ Reading List │ │ Filtered     │ │ Reader Mode  │ │ Settings / Feeds /   │ │
│  │ (by category)│ │ (with reason)│ │ view         │ │ Criteria / AI / I-E  │ │
│  └──────┬───────┘ └──────┬───────┘ └──────┬───────┘ └──────────┬───────────┘ │
│         └────── reactive queries / domain events ──────────────┘             │
├──────────────────────────────────────────────────────────────────────────────┤
│  SERVICES (app orchestration, run only in WebView)                           │
│  ┌──────────────┐ ┌────────────────────┐ ┌───────────────┐ ┌──────────────┐  │
│  │ SyncEngine   │ │ AnalysisOrchestr.  │ │ ContentExtract│ │ Export/Import│  │
│  │ (single-     │→│ (batch, budget,    │ │ (Readability +│ │ (OPML/JSON)  │  │
│  │  flight)     │ │  priority, retry)  │ │  DOMPurify)   │ │              │  │
│  └──────┬───────┘ └─────────┬──────────┘ └───────┬───────┘ └──────┬───────┘  │
│         │   ┌───────────────┴─────────┐          │                │          │
│         │   │ ProviderRegistry        │          │                │          │
│         │   │  ├ OnDeviceProvider ────┼──────────┼────┐           │          │
│         │   │  ├ CloudProviders (core)│          │    │           │          │
│         │   │  └ HostedProvider (v2)  │          │    │           │          │
│         │   └─────────────────────────┘          │    │           │          │
├─────────┴────────────────────────────────────────┴────┼───────────┴──────────┤
│  DATA LAYER: Repositories + Migrations (only SQLite writer)                  │
├────────────────────────────────────────────────────────┼─────────────────────┤
│  PLATFORM ADAPTERS (only place that imports Capacitor) │                     │
│  HttpPort  DbPort  SecretStorePort  KvBridgePort  LocalLlmPort  FilesPort    │
└──────┬────────┬──────────┬──────────────┬─────────────┬───────────┬──────────┘
       │        │          │              │             │           │
┌──────┴──┐ ┌───┴─────┐ ┌──┴─────────┐ ┌──┴─────────┐ ┌─┴─────────┐ ┌┴─────────┐
│Capacitor│ │ SQLite  │ │ Keystore-  │ │CapacitorKV │ │ AICore /  │ │Filesystem│
│Http     │ │ plugin  │ │ backed     │ │(SharedPrefs│ │ Gemini    │ │+ Share + │
│(native) │ │ (native)│ │ secure     │ │ shared w/  │ │ Nano      │ │FilePicker│
│         │ │         │ │ storage    │ │ runner)    │ │ (fg only) │ │          │
└─────────┘ └─────────┘ └────────────┘ └─────┬──────┘ └───────────┘ └──────────┘
                                             │ inbox / config mirror
┌────────────────────────────────────────────┴─────────────────────────────────┐
│ BACKGROUND RUNNER (headless JS, OS-scheduled, ≥15 min, no DOM / no SQLite)   │
│  runner.ts → uses `core` only: fetch feeds (conditional GET) → parse →       │
│  dedupe vs seen set → [optional: cloud classify] → write inbox chunk to KV   │
└──────────────────────────────────────────────────────────────────────────────┘
```

### Component Responsibilities

| Component | Owns | Communicates with | Typical implementation |
|-----------|------|-------------------|------------------------|
| **core/feed** | Fetch planning (conditional GET headers), decoding bytes to text by declared charset, parsing RSS/Atom/RDF/JSON Feed, normalization into `NormalizedItem`, GUID/URL canonicalization, dedupe key | Nothing directly. Callers inject `fetch` | Pure TS + `feedsmith` (fast-xml-parser-based, DOM-free, also does OPML) |
| **core/analysis** | Prompt templates (versioned), output JSON schema, batch planning (token estimate), response parsing and validation, cloud provider HTTP clients | Injected `fetch` only | Pure TS + a schema validator (zod/valibot) |
| **core/opml** | OPML parse/generate, settings JSON schema with `schemaVersion` | none | feedsmith OPML + validator |
| **SyncEngine** | When to refresh. Drains the background inbox, refreshes due feeds, ingests items, triggers analysis. Single-flight (one run at a time) | HttpPort, FeedRepo, ArticleRepo, KvBridge, AnalysisOrchestrator | TS service, triggered on app start, resume and pull-to-refresh |
| **AnalysisOrchestrator** | Choosing pending work, priority order, batching, budget enforcement, retries/backoff, writing results, pausing on app background | ProviderRegistry, AnalysisRepo, SettingsRepo, App lifecycle events | TS service with a cooperative loop that yields between batches |
| **ProviderRegistry / `AnalysisProvider`** | Uniform interface over on-device, user-key cloud and the future hosted tier. Advertises capabilities (background-capable, max batch, context size, structured output) | LocalLlmPort (on-device), HttpPort (cloud), SecretStorePort (keys) | Strategy pattern. Cloud impls live in `core` so the runner can reuse them |
| **ContentExtractor** | Reader-mode body: use feed content if "complete enough", else fetch the page, run Readability, sanitize, cache. Fallback chain | HttpPort, ContentRepo | `@mozilla/readability` on a `DOMParser` doc + DOMPurify. WebView only (needs DOM) |
| **Repositories + Migrations** | All SQL, transactions, schema versions, retention/pruning | DbPort | Thin repo layer over a query builder (Kysely or Drizzle sqlite-proxy) |
| **Platform adapters (ports)** | Isolating Capacitor/native APIs behind interfaces so `core` and services are testable in Node/Vitest | Capacitor plugins | One file per port, plus in-memory fakes for tests |
| **Background runner** | Periodic headless fetch + parse (+ optional cloud classify) and handoff via KV | `core` only + CapacitorKV + runner `fetch` | `@capacitor/background-runner`, separate esbuild IIFE bundle |
| **Native shell** | Build, signing, manifest, backup rules, minSdk | n/a | Capacitor Android project (generated, lightly customized) |

---

## Recommended Project Structure

```
src/
├── core/                      # PURE TS. No DOM, no Capacitor, no window. Lint-enforced.
│   ├── model/                 # Shared types: Feed, NormalizedItem, Category, Criterion, AnalysisResult
│   ├── feed/
│   │   ├── fetchPlan.ts       # builds conditional-GET headers from etag/last-modified
│   │   ├── decode.ts          # bytes → string honoring XML prolog / Content-Type charset
│   │   ├── parse.ts           # feedsmith → NormalizedItem[]
│   │   └── identity.ts        # canonical URL, guid hash, dedupe key
│   ├── analysis/
│   │   ├── taxonomy.ts        # preset category keys + TAXONOMY_VERSION
│   │   ├── prompts.ts         # templates + PROMPT_VERSION
│   │   ├── schema.ts          # output JSON schema + validator
│   │   ├── batching.ts        # token estimate, batch planner, input truncation
│   │   ├── provider.ts        # AnalysisProvider interface + capability flags
│   │   └── providers/         # openaiCompatible.ts, anthropic.ts, gemini.ts (fetch-injected)
│   ├── opml/                  # OPML + settings JSON (schemaVersion) codecs
│   └── index.ts
├── platform/                  # The ONLY place that imports @capacitor/*
│   ├── http.ts                # HttpPort → CapacitorHttp.request (explicit, not global patch)
│   ├── db.ts                  # DbPort → SQLite plugin
│   ├── secrets.ts             # SecretStorePort → Keystore-backed secure storage
│   ├── kvBridge.ts            # KvBridgePort → BackgroundRunner/CapacitorKV mirror + inbox drain
│   ├── localLlm.ts            # LocalLlmPort → Gemini Nano plugin (availability, download, prompt)
│   ├── files.ts               # export/import (Filesystem + Share + file picker)
│   └── lifecycle.ts           # App pause/resume/network events
├── data/
│   ├── migrations/            # 0001_init.sql, ... (forward-only, transactional)
│   └── repos/                 # FeedRepo, ArticleRepo, AnalysisRepo, CriteriaRepo, ContentRepo, SettingsRepo
├── services/
│   ├── sync/SyncEngine.ts
│   ├── analysis/AnalysisOrchestrator.ts
│   ├── analysis/OnDeviceProvider.ts   # wraps LocalLlmPort (WebView-only provider)
│   ├── content/ContentExtractor.ts
│   ├── transfer/ExportImport.ts
│   └── settings/SettingsService.ts
├── ui/                        # screens, components, stores (framework per STACK.md)
├── background/
│   └── runner.ts              # entry for Background Runner; imports from core only
└── main.ts
android/                       # Capacitor-generated native project (+ backup rules, minSdk, signing)
tests/
├── core/                      # Node/Vitest: parsing fixtures (multilingual, odd charsets), prompt/schema
├── golden/                    # labeled multilingual articles for classification accuracy evals
└── services/                  # with in-memory port fakes
```

### Structure Rationale

- **core/** is the contract that keeps background work possible. If anything in `core` touches `window`, `document`, `DOMParser` or `@capacitor/*`, the runner bundle breaks. Enforce this with an ESLint `no-restricted-imports`/`no-restricted-globals` rule and a CI step that bundles `background/runner.ts` and executes it in a bare JS engine (QuickJS via `quickjs-emscripten` or plain Node with no DOM globals).
- **platform/** keeps the iOS port and testing cheap. Every native capability sits behind a port with an in-memory fake.
- **services/** holds things that need app lifecycle, the DOM or SQLite. The runner never imports them.
- **background/runner.ts** is built as a separate IIFE bundle copied to the path set in `capacitor.config` `plugins.BackgroundRunner.src`.

---

## Local Database Schema (SQLite)

Design principles:
- Keep large text (content) separate from hot list rows.
- Analysis results carry the version stamps that decide staleness.
- Visibility is derived, not stored.
- Tombstones stop pruned items from coming back and being re-analyzed.

```sql
-- Feeds
CREATE TABLE feeds (
  id              INTEGER PRIMARY KEY,
  url             TEXT NOT NULL UNIQUE,          -- normalized fetch URL
  site_url        TEXT,
  title           TEXT,
  custom_title    TEXT,
  language        TEXT,                          -- from feed, informational only
  etag            TEXT,
  last_modified   TEXT,
  last_fetched_at INTEGER,
  last_status     INTEGER,                       -- HTTP status / error code
  last_error      TEXT,
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  fetch_interval_min   INTEGER,                  -- adaptive; respects <ttl>/<sy:updatePeriod>
  enabled         INTEGER NOT NULL DEFAULT 1,
  created_at      INTEGER NOT NULL
);

-- Articles (hot, list-facing)
CREATE TABLE articles (
  id              INTEGER PRIMARY KEY,
  feed_id         INTEGER NOT NULL REFERENCES feeds(id) ON DELETE CASCADE,
  guid_hash       TEXT NOT NULL,                 -- hash(guid || link || title+date fallback)
  canonical_url   TEXT,
  title           TEXT NOT NULL,
  author          TEXT,
  summary         TEXT,                          -- sanitized, truncated feed summary/description
  has_full_content INTEGER NOT NULL DEFAULT 0,   -- feed content:encoded judged complete
  image_url       TEXT,
  published_at    INTEGER,
  fetched_at      INTEGER NOT NULL,
  is_read         INTEGER NOT NULL DEFAULT 0,
  is_starred      INTEGER NOT NULL DEFAULT 0,
  UNIQUE(feed_id, guid_hash)
);
CREATE INDEX idx_articles_pub ON articles(published_at DESC);
CREATE INDEX idx_articles_url ON articles(canonical_url);  -- cross-feed dedupe

-- Large content, lazily filled (feed full content or extracted page)
CREATE TABLE article_content (
  article_id      INTEGER PRIMARY KEY REFERENCES articles(id) ON DELETE CASCADE,
  source          TEXT NOT NULL,                 -- 'feed' | 'extracted' | 'failed'
  html            TEXT,                          -- sanitized
  text_length     INTEGER,
  extracted_at    INTEGER,
  extractor_version TEXT
);

-- Seen-item tombstones (survive pruning; stop re-ingest + re-analysis)
CREATE TABLE seen_items (
  feed_id    INTEGER NOT NULL,
  guid_hash  TEXT NOT NULL,
  first_seen INTEGER NOT NULL,
  PRIMARY KEY (feed_id, guid_hash)
) WITHOUT ROWID;

-- Preset taxonomy (seeded by migration; keys are stable English ids, labels localized in UI)
CREATE TABLE categories (
  key        TEXT PRIMARY KEY,                   -- 'politics','society','world','sport','cinema',...,'other'
  sort_order INTEGER NOT NULL
);

-- Filter criteria (free text). Editing text = soft-delete + new row (new id).
CREATE TABLE criteria (
  id         INTEGER PRIMARY KEY,
  text       TEXT NOT NULL,
  enabled    INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  deleted_at INTEGER
);

-- Classification: one current row per article (criteria-independent)
CREATE TABLE article_classification (
  article_id       INTEGER PRIMARY KEY REFERENCES articles(id) ON DELETE CASCADE,
  category_key     TEXT REFERENCES categories(key),
  confidence       REAL,
  detected_lang    TEXT,
  provider_id      TEXT NOT NULL,                -- 'ondevice:gemini-nano' | 'openai' | ...
  model_id         TEXT NOT NULL,
  prompt_version   INTEGER NOT NULL,
  taxonomy_version INTEGER NOT NULL,
  analyzed_at      INTEGER NOT NULL
);

-- Per-criterion verdicts: the filter decision is the OR of active matches
CREATE TABLE criterion_matches (
  article_id     INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  criterion_id   INTEGER NOT NULL REFERENCES criteria(id),
  matched        INTEGER NOT NULL,
  reason         TEXT,                           -- short, user-facing ("Football match report")
  provider_id    TEXT NOT NULL,
  model_id       TEXT NOT NULL,
  prompt_version INTEGER NOT NULL,
  evaluated_at   INTEGER NOT NULL,
  PRIMARY KEY (article_id, criterion_id)
) WITHOUT ROWID;

-- Work-tracking (retry/backoff), NOT a queue: pending is derived
CREATE TABLE analysis_state (
  article_id      INTEGER PRIMARY KEY REFERENCES articles(id) ON DELETE CASCADE,
  attempts        INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER,
  last_error      TEXT,
  skipped_reason  TEXT                           -- 'out_of_window' | 'budget' | 'no_provider'
);

-- User overrides (trust + feedback signal)
CREATE TABLE article_override (
  article_id INTEGER PRIMARY KEY REFERENCES articles(id) ON DELETE CASCADE,
  visibility TEXT NOT NULL,                      -- 'force_show' | 'force_hide'
  category_key TEXT,                             -- manual recategorization
  created_at INTEGER NOT NULL
);

-- Token/cost accounting for budgets
CREATE TABLE usage_ledger (
  day         TEXT NOT NULL,                     -- 'YYYY-MM-DD'
  provider_id TEXT NOT NULL,
  input_tokens  INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  requests      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, provider_id)
);

CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);  -- non-secret only
CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL);
```

**Derived visibility (a view, never stored):**

```sql
CREATE VIEW article_visibility AS
SELECT a.id,
  CASE
    WHEN o.visibility = 'force_show' THEN 'visible'
    WHEN o.visibility = 'force_hide' THEN 'filtered'
    WHEN EXISTS (SELECT 1 FROM criterion_matches m JOIN criteria c ON c.id = m.criterion_id
                 WHERE m.article_id = a.id AND m.matched = 1
                   AND c.enabled = 1 AND c.deleted_at IS NULL) THEN 'filtered'
    WHEN c.article_id IS NULL THEN 'pending'
    ELSE 'visible'
  END AS visibility,
  COALESCE(o.category_key, c.category_key) AS category_key
FROM articles a
LEFT JOIN article_classification c ON c.article_id = a.id
LEFT JOIN article_override o ON o.article_id = a.id;
```

Product decision to surface in requirements: how should articles that are still "pending" (not yet analyzed) be shown? Recommended: show them in the list with an "analyzing" chip. Do not hide them, because hiding makes on-device users stare at an empty list. Make "hide until analyzed" a setting.

---

## Architectural Patterns

### Pattern 1: Ports and adapters, with a portable core

**What:** Business logic depends on interfaces (`HttpPort`, `DbPort`, `SecretStorePort`, `LocalLlmPort`, `KvBridgePort`). Capacitor implementations live in `platform/`. `core` additionally takes an injected `fetch` so it can run in both runtimes.
**When to use:** Always here. It is what makes Background Runner reuse, Node unit tests and the iOS port possible.
**Trade-offs:** Slightly more indirection. That is cheap compared with rewriting parsing and prompt logic for the background.

```typescript
// core/analysis/provider.ts
export interface ProviderCapabilities {
  backgroundCapable: boolean;     // false for on-device (AICore foreground-only)
  maxBatchItems: number;          // on-device ~1-3, cloud ~10-25
  maxInputTokens: number;
  maxOutputTokens: number;        // on-device plugin caps at 256
  structuredOutput: 'json_schema' | 'json_mode' | 'prompt_only';
  costClass: 'free' | 'user_paid' | 'developer_paid';
}

export interface AnalysisRequest {
  items: Array<{ ref: string; title: string; summary: string; feedTitle?: string }>;
  taxonomy: readonly string[];                       // category keys
  criteria: Array<{ id: number; text: string }>;     // ONLY criteria needing evaluation
  wantCategory: boolean;                             // false when re-evaluating criteria only
  uiLanguage: string;                                // language for `reason`
}

export interface AnalysisItemResult {
  ref: string;
  category?: string;
  confidence?: number;
  matches: Array<{ criterionId: number; matched: boolean; reason?: string }>;
}

export interface AnalysisProvider {
  readonly id: string;               // 'openai' | 'anthropic' | 'gemini' | 'ondevice:gemini-nano' | 'hosted'
  readonly modelId: string;
  readonly capabilities: ProviderCapabilities;
  isAvailable(): Promise<{ ok: boolean; reason?: string }>;   // key present / model downloaded
  analyze(req: AnalysisRequest, signal?: AbortSignal):
    Promise<{ results: AnalysisItemResult[]; usage?: { input: number; output: number } }>;
}
```

### Pattern 2: State-derived work with version stamps (no job queue)

**What:** Work is computed by a query instead of being enqueued:
- **needs classification:** no `article_classification` row, or a row whose `prompt_version` / `taxonomy_version` is older than the current constants.
- **needs criterion eval:** an active criterion with no `criterion_matches` row for this article.
- In both cases the article must be inside the analysis window and `analysis_state.next_attempt_at` must have passed.

**When to use:** Any time the same output depends on inputs that change: model, prompt, taxonomy or criteria.
**Trade-offs:** Queue bookkeeping can never drift, and re-evaluation becomes "bump a constant". You do need good indexes, and the pending query must be bounded by the analysis window.

```typescript
// AnalysisOrchestrator: one cooperative tick
async function tick(ctx: Ctx) {
  const provider = ctx.registry.active();
  if (!(await provider.isAvailable()).ok) return 'idle:no-provider';
  if (ctx.lifecycle.isBackground && !provider.capabilities.backgroundCapable) return 'paused';
  if (await ctx.budget.exhausted(provider.id)) return 'paused:budget';

  // Priority: newest first, unread first, currently-viewed category first
  const work = await ctx.analysisRepo.pendingWork({ window: ctx.settings.analysisWindowDays, limit: 200 });
  const batches = planBatches(work, provider.capabilities);   // core/analysis/batching.ts
  for (const batch of batches) {
    if (ctx.abort.aborted) break;                             // app paused → stop cleanly
    try {
      const { results, usage } = await provider.analyze(batch.request, ctx.abort);
      await ctx.analysisRepo.saveResults(batch, results, provider, PROMPT_VERSION, TAXONOMY_VERSION); // 1 tx
      await ctx.budget.record(provider.id, usage);
      ctx.events.emit('analysis:batch-saved', batch.articleIds);   // UI re-queries
    } catch (e) {
      await ctx.analysisRepo.backoff(batch.articleIds, e);        // exponential, capped attempts
      if (isRateLimit(e) || isQuota(e)) break;                    // AICore BUSY / 429
    }
  }
}
```

### Pattern 3: Category and criteria decoupled, per-criterion verdicts

**What:** Classification is criteria-independent and cached per article. Filtering is stored per (article, criterion). The request sends only the criteria still missing for that article.
**When to use:** Free-text criteria that users will add, toggle and edit often.
**Trade-offs:** A few more rows. In return:
- Toggling or deleting a criterion costs no AI calls.
- Adding a criterion costs a small "criteria-only" call (no category, short output) over the analysis window.
- The Filtered section can say exactly which criterion matched and why.

**Optional cost optimization ("criterion compilation"):** On save, ask the model once whether a criterion is purely category-based (for example "no sport" maps to `category=sport`). If so, store `criteria.compiled_rule` and evaluate it in SQL with no per-article calls. Defer this until there is data showing it matters. Free text like "no celebrity gossip" rarely compiles cleanly.

### Pattern 4: Background inbox handoff (single writer)

**What:** The Background Runner cannot open SQLite. It reads a compact config mirror from KV, does its work and appends results to KV inbox chunks. When the app starts or resumes, the WebView drains the chunks into SQLite in one transaction, then deletes them.
**When to use:** Any time a non-WebView context must produce data while the WebView owns the DB.
**Trade-offs:**
- Pros: no cross-process SQLite access, and background logic stays in JS.
- Cons: KV is SharedPreferences (whole file in memory, string values), so the inbox must be bounded (for example ≤ 300 items per chunk, summaries truncated to 1 KB, oldest chunks dropped past a cap). Dropped items are not lost; the next foreground sync fetches them again.

```typescript
// background/runner.ts (bundled as IIFE; runs in headless engine)
import { planFetch, decode, parseFeed, dedupeKey } from '../core';
addEventListener('refresh', async (resolve, reject) => {
  try {
    const cfg = JSON.parse(CapacitorKV.get('bg.config')?.value ?? 'null');   // mirrored by app
    if (!cfg) return resolve();
    const deadline = Date.now() + 25_000;                                     // stay iOS-safe (~30s)
    const out = [];
    for (const feed of cfg.feeds) {
      if (Date.now() > deadline) break;
      const res = await fetch(feed.url, { headers: planFetch(feed) });
      if (res.status === 304) continue;
      const items = parseFeed(decode(await res.text(), res.headers));         // DOM-free
      out.push(...items.filter(i => !cfg.seen[feed.id]?.includes(dedupeKey(i))).map(i => ({ feedId: feed.id, ...i })));
    }
    // Optional: cloud classify if cfg.provider.backgroundCapable && cfg.bgAnalysisEnabled
    CapacitorKV.set(`bg.inbox.${Date.now()}`, JSON.stringify(out.slice(0, 300)));
    resolve();
  } catch (e) { reject(e); }
});
```

**Verify in a spike** (MEDIUM confidence on details):
- Which globals the Android runner engine exposes (`Response.text()` vs `arrayBuffer()`, charset handling, `Intl`).
- How KV is enumerated: KV has get/set/remove only, so keep a `bg.inbox.index` key listing the chunk ids.
- Whether feedsmith runs in that engine unchanged.

### Pattern 5: Lifecycle-aware cooperative orchestration

**What:** SyncEngine and AnalysisOrchestrator subscribe to Capacitor `App` `pause`/`resume`. On pause they abort in-flight on-device inference with an AbortSignal, because AICore will reject it anyway. On resume they drain the inbox and restart the tick. Every batch commits on its own, so killing the work loses at most one batch.
**When to use:** Always on mobile. The OS can freeze the WebView at any time.

---

## Data Flow

### Key Data Flows

**1. Foreground refresh (app open / resume / pull-to-refresh)**
```
resume event
  → SyncEngine.run() [single-flight lock]
      → KvBridge.drainInbox() ──tx──► ArticleRepo.upsertMany (+ seen_items)      (background results)
      → for due feeds: HttpPort.get(url, If-None-Match/If-Modified-Since)
            → core.decode → core.parseFeed → core.normalize → dedupe (guid_hash, canonical_url, seen_items)
            → ArticleRepo.upsertMany (tx per feed) ; FeedRepo.updateFetchMeta(etag, status)
      → KvBridge.mirrorConfig()  (feeds, etags, recent seen hashes, criteria, provider cfg)
      → AnalysisOrchestrator.kick()
  → UI: list shows new articles immediately ("analyzing" chip), updates as batches commit
```

**2. Analysis**
```
AnalysisOrchestrator.tick()
  → AnalysisRepo.pendingWork(window, priority)           [derived from version stamps + missing matches]
  → core.planBatches(items, provider.capabilities)       [token estimate, truncate summary ~600 chars]
  → provider.analyze(batch)                              [on-device: LocalLlmPort | cloud: HttpPort+key]
  → core.validate(output, schema) → map refs → AnalysisRepo.saveResults (tx)
  → usage_ledger += usage ; emit event → UI re-query of article_visibility
```

**3. Criteria change**
```
User adds "no celebrity gossip"
  → CriteriaRepo.insert → (no rows touched elsewhere)
  → pendingWork now includes (article, newCriterionId) for every article in window
  → orchestrator sends criteria-only batches (wantCategory=false, larger batches, tiny output)
User disables/deletes criterion → view recomputes instantly; zero AI calls
User edits text → soft-delete old id + insert new id → same as add
```

**4. Reader mode**
```
open article
  → ContentRepo.get(id) cached? → render
  → else if articles.has_full_content → sanitize feed content → cache(source='feed')
  → else HttpPort.get(canonical_url) → DOMParser → Readability → DOMPurify → cache(source='extracted')
  → on failure/too-short → show feed summary + "Couldn't load full article" (cache source='failed', retry later)
```

**5. Background refresh (process may be dead)**
```
OS (WorkManager-backed, ≥15 min, OEM-throttled)
  → Background Runner context (fresh each run, no state)
  → KV bg.config → fetch/parse (core) → optional cloud classify (core providers, key from KV mirror)
  → KV bg.inbox.<ts> (bounded) → resolve()
  → (later) app resume → Flow 1 drains inbox
```

**6. Export / import**
```
Export: FeedRepo → core.opml.generate → Filesystem.writeFile(cache) → Share sheet
        Criteria + non-secret settings → JSON {schemaVersion, criteria[], settings{}} → Share
Import: file picker → core.opml.parse / settings codec (validate schemaVersion)
        → upsert feeds by normalized URL (skip dupes), criteria by normalized text
        → new criteria trigger Flow 3 ; new feeds trigger Flow 1
NEVER export API keys.
```

### State Management

```
SQLite (source of truth)
   ↓ repositories emit domain events ('articles:changed', 'analysis:batch-saved', 'criteria:changed')
UI query layer (re-runs bounded queries on events; paginated list by category/visibility)
   ↓
Components ──actions──► services (SyncEngine / Orchestrator / CriteriaService) ──► repos ──► SQLite
```
Do not keep a second full in-memory copy of the articles. Query pages from SQLite. The DB is the cache.

---

## AI Provider Abstraction: Concrete Guidance

| Provider | Runs in | Background? | Batch size | Notes |
|----------|---------|-------------|-----------|-------|
| **On-device Gemini Nano** (ML Kit GenAI / AICore via a Capacitor plugin) | WebView → native plugin | **No.** Foreground-only by platform rule | 1-3 items | Device-limited (Pixel 9/10, recent Galaxy and some OEM flagships). Per-app inference quota (`BUSY`) and a daily battery quota. Prompt API is beta with structured output. `@capacitor/local-llm` is experimental and caps output at 256 tokens. Physical device required, no emulator |
| **User-key cloud** (OpenAI-compatible, Anthropic, Gemini) | `core` via HttpPort/fetch | **Yes**, if the key is available to the runner | 10-25 items | Use JSON-schema structured output where supported. Put the static system prompt + taxonomy + criteria first so provider-side prefix caching applies. The "OpenAI-compatible" client also covers OpenRouter, Groq, Mistral and similar |
| **Hosted paid tier (future)** | `core` via HttpPort | Yes | Server decides | Same interface. The device sends an entitlement token, not a provider key. Server-side batching and caching across users (same article URL) is the monetization lever. Do not build in v1, but keep the `costClass` field and a provider id slot |

**Recommended v1 provider order:**
1. **Cloud first.** It works on every device and the emulator, gives deterministic structured output, and establishes the accuracy baseline on the golden set.
2. **On-device second.** It is device-gated and foreground-only.

**Do not** run WebLLM/transformers.js inside the WebView as the "on-device" option. WebGPU availability in Android WebView is unclear and device-dependent, model downloads are hundreds of MB to GB, and thermal and memory pressure would kill the WebView. MediaPipe LLM Inference on Android is deprecated in favor of LiteRT-LM. If a non-AICore on-device fallback (a Gemma model through LiteRT-LM) is ever needed, it is a native plugin project and belongs in a later milestone.

**Output contract (per batch), kept small for on-device output caps:**
```json
{ "r": [ { "i": "a17", "c": "sport", "p": 0.92, "m": [ { "k": 3, "x": 1, "y": "Match report" } ] } ] }
```
Short keys keep on-device outputs under 256 tokens. `i` is the article ref, `c` the category, `p` the confidence, `m` the matches, `k` the criterion id, `x` matched or not, and `y` the short reason in the UI language. The app validates the output, discards unknown refs and categories (mapping them to `other`), and retries the remaining refs once.

**Cost and token control (cloud):**
- Analyze only title + feed summary, truncated (about 600 chars). Never send full extracted articles for classification.
- Analysis window: only articles published in the last N days (default 3-7). A newly added feed analyzes at most its newest 30-50 items.
- Dedupe across feeds by canonical URL before analysis and reuse the result.
- Daily token budget per provider (`usage_ledger`). When it is exhausted, pause and tell the user. Never silently drop work.
- Skip criteria that are not currently enabled. Use criteria-only requests for re-evaluation.
- Back off exponentially on 429/5xx. Cap attempts at 5, then mark the article `skipped_reason='failed'`. It stays visible, never hidden.

---

## Background Refresh: Decision and Fallback

**Recommendation:** Use `@capacitor/background-runner` for v1 background refresh, with the inbox handoff above.

**Why:**
- It is the only maintained Capacitor option that runs **JavaScript** while the app process is dead.
- Transistorsoft's background-fetch needs a hand-written Java `BackgroundFetchHeadlessTask` for terminated-app events, which would duplicate parsing in Java.
- A custom native worker duplicates logic again in Kotlin (and later Swift).

**Hard limits to design for:**
- Android minimum interval is 15 min, and OEMs (Samsung, Xiaomi) throttle further.
- Android allows up to 10 min per run, but iOS allows about 30 s. Design for 25 s, time-boxed and resumable.
- No DOM, no SQLite, no other plugins.
- Each run is a fresh context with no state.

**API key in background:** The runner can only read CapacitorKV (plain SharedPreferences, app-private, not Keystore-encrypted). Recommended policy:
- Keys live in Keystore-backed secure storage by default.
- "Analyze in background" is an explicit opt-in toggle. When on, the key is mirrored into runner KV, with disclosure.
- Both the KV prefs file and the DB are excluded from Android Auto Backup (`dataExtractionRules`), so keys and articles never reach Google Drive backups.
- When the toggle is off, the runner only fetches and parses, and analysis happens on open.

**Fallback if the spike shows the runner is unreliable or too constrained:**
- Write a ~150-line Kotlin WorkManager plugin that only does conditional GETs and saves raw bodies to app files plus a manifest.
- No parsing, no AI natively. The WebView ingests and analyzes on resume.
- This keeps logic duplication near zero but gives up background analysis.

---

## Scaling Considerations

On-device app: "scale" means feeds, articles and the device, not users.

| Scale | Architecture adjustments |
|-------|--------------------------|
| 1-20 feeds, <2k articles | Everything above works as-is. Simple pagination |
| 50-200 feeds, 10k-50k articles | Retention pruning (default 30 days, keep starred) + `seen_items` tombstones. Index on `(published_at)` and covering indexes for the visibility view. Cap concurrent fetches (4-6). Adaptive per-feed intervals |
| Heavy users with 500+ feeds | Background run cannot cover all feeds in 25 s, so rotate feeds across runs (oldest-fetched first). Consider materializing visibility into a column updated on result save, if the view gets slow |
| Paid hosted tier (future) | Server-side shared classification cache by canonical URL + prompt version. This is the main cost lever and makes the hosted tier cheaper per user than BYO key |

### Scaling Priorities

1. **First bottleneck: AI cost/latency on first launch and when a feed is added.** Fix it with the analysis window, the newest-N cap, priority ordering and criteria-only re-eval.
2. **Second bottleneck: DB growth and WebView memory.** Fix it with content kept in a separate table, retention pruning and paginated queries (no full-list in-memory stores).
3. **Third: background coverage with many feeds.** Fix it with feed rotation and conditional GET (304s are cheap).

---

## Anti-Patterns

### Anti-Pattern 1: Using DOMParser or Readability in shared logic
**What people do:** Parse feeds with `DOMParser` because it is in the WebView.
**Why it's wrong:** The Background Runner has no DOM. Background refresh then needs a second parser, or a rewrite late in the project.
**Do this instead:** DOM-free parsing (feedsmith / fast-xml-parser) in `core`. Readability, which genuinely needs a DOM, stays in `services/content` and runs only in the foreground.

### Anti-Pattern 2: Storing a single "filtered" boolean per article
**What people do:** One AI call returns `{category, hidden: true}` against the whole criteria list, and the result is stored as a flag.
**Why it's wrong:** Every criteria edit invalidates every article, which means a full re-analysis and cost spikes. You also cannot explain which rule matched.
**Do this instead:** Per-criterion verdicts with reasons, and visibility derived in a view.

### Anti-Pattern 3: Hiding unanalyzed or failed articles
**What people do:** Treat "no result" as "filtered" to be safe.
**Why it's wrong:** On-device users (foreground-only analysis) and users with failing keys see an empty app. Errors become invisible data loss.
**Do this instead:** Pending and failed articles stay visible with a status chip. Only a positive match hides an article.

### Anti-Pattern 4: Globally patching `fetch` with CapacitorHttp and trusting `.text()` blindly
**What people do:** Enable CapacitorHttp's global fetch/XHR patch and read feeds as text.
**Why it's wrong:** Global patching also affects the cloud LLM SDKs and third-party code in surprising ways. Non-UTF-8 feeds (ISO-8859-1, Windows-1251/1252, Shift_JIS) come out as mojibake, which hurts multilingual classification.
**Do this instead:** Call `CapacitorHttp.request` explicitly through `HttpPort`. Fetch feeds as bytes (`responseType: 'arraybuffer'`) and decode with `TextDecoder` using the XML prolog / Content-Type charset in `core/feed/decode.ts`. Keep fixtures for each charset.

### Anti-Pattern 5: Multiple writers to SQLite
**What people do:** Add a native worker that writes the same DB file the WebView plugin holds open.
**Why it's wrong:** Lock contention, `SQLITE_BUSY` and migrations racing the background task.
**Do this instead:** The WebView is the single writer, and the background hands off through KV (or files in the fallback).

### Anti-Pattern 6: Exporting or backing up secrets
**What people do:** Dump all settings to JSON, or leave Android Auto Backup on defaults.
**Why it's wrong:** API keys leak into shared files and Google Drive backups.
**Do this instead:** An explicit allowlist of exportable settings, plus `dataExtractionRules` exclusions for secret stores, KV and the DB.

### Anti-Pattern 7: A separate job-queue table for analysis
**What people do:** Enqueue a job per article and dequeue it.
**Why it's wrong:** The queue drifts from reality (prompt-version bumps, criteria edits, pruned articles), and you need reconciliation code.
**Do this instead:** State-derived pending work (Pattern 2).

---

## Integration Points

### External Services

| Service | Integration pattern | Notes |
|---------|---------------------|-------|
| Feed servers (arbitrary) | Native HTTP via CapacitorHttp (foreground) / runner `fetch` (background) | Conditional GET, timeouts (10-15 s), redirect handling, polite User-Agent, gzip. Persist the redirected URL on 301 |
| Article web pages | Native HTTP → Readability | Paywalls and JS-rendered sites fail, so the fallback chain is mandatory. Cap response size (~5 MB) |
| Cloud LLM APIs (user key) | `core/analysis/providers/*` over injected fetch | Structured outputs. Handle 401 (bad key → surface in settings), 429 (backoff), model deprecation (model id is a setting, with a sensible default) |
| AICore / Gemini Nano | Capacitor plugin (`@capacitor/local-llm`, experimental, or a Capawesome/Capgo ML Kit wrapper) | Check availability, then download, then warmup. Foreground only. Handle `BUSY` and quota errors. Gate the UI on device support |
| Google Play | Signed AAB | minSdk raised for the on-device plugin (API 28+). Background-work and data-safety declarations (no data collected; the user's key is sent only to the provider the user chose) |

### Internal Boundaries

| Boundary | Communication | Notes |
|----------|---------------|-------|
| UI ↔ services | Direct async calls + domain events | UI never touches repos or ports directly |
| services ↔ core | Pure function calls, injected fetch | core has no side effects except via the injected fetch |
| services ↔ data | Repositories, explicit transactions | One tx per feed ingest and per analysis batch |
| WebView ↔ Background Runner | CapacitorKV only (`bg.config`, `bg.inbox.index`, `bg.inbox.<id>`), plus `BackgroundRunner.dispatchEvent` for manual test runs | Versioned JSON payloads (`v` field) so app updates don't choke on old inbox chunks |
| WebView ↔ native AI | LocalLlmPort → plugin | AbortSignal on pause. Serialize calls (one at a time) |
| App ↔ secrets | SecretStorePort | Read lazily, never logged, never in exports |

---

## Suggested Build Order (dependencies)

```
[1] Shell + ports + DB/migrations + core/feed  ──►  [2] Feeds & reading list (no AI)
                                                         │
                     ┌───────────────────────────────────┤
                     ▼                                   ▼
[3] Provider abstraction + cloud provider + secrets   [4] Reader mode (extraction)
    + AnalysisOrchestrator (categories)                  (independent, parallelizable)
                     │
                     ▼
[5] Criteria + per-criterion verdicts + Filtered section + overrides + budgets
                     │
          ┌──────────┴──────────┐
          ▼                     ▼
[6] On-device provider     [7] Background runner + inbox handoff
    (device-gated)             (requires DOM-free core + pipeline)
                     │
                     ▼
[8] Export/import (OPML/JSON) + Play release hardening (backup rules, data safety, AAB)
```

1. **Foundation (shell, ports, DB, core/feed):**
   - Prove CapacitorHttp, the SQLite plugin, a signed release build on a real device and multilingual/charset parsing.
   - Install the "core is DOM-free" lint rule and the runner-bundle CI check **now**. Retrofitting them later is a rewrite.
2. **Feed management + reading list without AI.** Validates ingest, dedupe, pagination and the pending-visible UX.
3. **AI pipeline with cloud provider.**
   - Covers the provider interface, structured output, batching, version stamps, usage ledger and the golden-set eval harness.
   - Cloud before on-device because it is testable on the emulator and sets the accuracy bar.
4. **Reader mode.** Independent of AI; can run in parallel with 3.
5. **Criteria filtering.** Covers the per-criterion verdicts, the Filtered section with reasons, force-show/hide overrides, and re-eval on criteria change. This is the core value.
6. **On-device provider.**
   - Device-gated, foreground-only.
   - Needs prompt and output compaction for the 256-token output cap.
   - Needs a physical supported device for testing. Plan that hardware access.
7. **Background refresh.**
   - Needs a spike first: runner engine globals, feedsmith compatibility, KV size behavior, OEM throttling.
   - Ship fetch+parse first, then the background cloud-analysis opt-in.
8. **Export/import + release hardening.**
   - OPML/JSON, backup exclusions, Play data-safety form, background-work justification, store listing.

**Research flags:**
- Phase 6: the on-device plugin choice, since all candidates are experimental, beta or paid.
- Phase 7: runner engine capabilities and OEM reliability.
- Phase 3/5: prompt design and eval methodology (use the `gsd-ai-integration-phase` / AI-SPEC flow).
- Phases 1, 2, 4 and 8 use standard patterns.

---

## Sources

- Capacitor Background Runner docs (v8): headless JS, available APIs, KV only, 15 min / 10 min / ~30 s limits, fresh context per run. https://capacitorjs.com/docs/apis/background-runner (HIGH)
- Capacitor Local LLM plugin (experimental; Android API 28+, Gemini Nano, `maximumOutputTokens` 1-256, fails in background). https://capacitorjs.com/docs/apis/local-llm (HIGH)
- ML Kit GenAI overview: AICore, foreground-only inference (`BACKGROUND_USE_BLOCKED`), per-app inference quota, daily battery quota. https://developers.google.com/ml-kit/genai (HIGH)
- ML Kit GenAI Prompt API (beta, structured output). https://developers.google.com/ml-kit/genai/prompt/android (HIGH)
- Prompt API alpha announcement. https://android-developers.googleblog.com/2025/10/ml-kit-genai-prompt-api-alpha-release.html (MEDIUM)
- MediaPipe LLM Inference (Android deprecated → LiteRT-LM). https://developers.google.com/edge/mediapipe/solutions/genai/llm_inference/android (MEDIUM)
- Capawesome ML Kit GenAI Prompt / LLM plugins. https://capawesome.io/docs/sdks/capacitor/mlkit/genai-prompt/ , https://capawesome.io/docs/sdks/capacitor/llm/ (MEDIUM)
- Transistorsoft capacitor-background-fetch (headless requires a Java `BackgroundFetchHeadlessTask`). https://unpkg.com/@transistorsoft/capacitor-background-fetch@8.1.3/README.md , https://transistorsoft.github.io/capacitor-background-fetch/ (MEDIUM)
- Runner OEM reliability issue (Samsung). https://github.com/ionic-team/capacitor-background-runner/issues/25 (MEDIUM)
- SQLite plugin landscape (community free / Capawesome paid). https://capawesome.io/blog/alternative-to-capacitor-community-sqlite-plugin/ (MEDIUM, vendor source)
- Jetpack Security Crypto deprecation (EncryptedSharedPreferences). https://developer.android.com/reference/androidx/security/crypto/package-summary (HIGH)
- Secure storage plugin options. https://capawesome.io/plugins/secure-preferences/ , https://github.com/aparajita/capacitor-secure-storage (MEDIUM)
- WebGPU in Android WebView: compatibility mode ships in WebView 146; core WebGPU WebView status unclear. https://groups.google.com/a/chromium.org/g/blink-dev/c/N3RlLGCOTJ4 (MEDIUM)
- feedsmith (TS, fast-xml-parser based, RSS/Atom/RDF/JSON Feed + OPML). https://cdn.jsdelivr.net/npm/feedsmith@3.0.1/README.md (MEDIUM)
- Android background work restrictions. https://developer.android.com/develop/background-work/background-tasks/bg-work-restrictions (HIGH)

---
*Architecture research for: local-first AI-filtered RSS reader (Capacitor/Android, iOS later)*
*Researched: 2026-11-23*
