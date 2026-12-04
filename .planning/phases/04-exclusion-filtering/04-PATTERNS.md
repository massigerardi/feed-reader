# Phase 4: Exclusion Filtering - Pattern Map

**Mapped:** 2026-12-04
**Inputs:** 04-CONTEXT.md (D-01 to D-29, wins), 04-RESEARCH.md (file list, job split, pitfalls), 04-AI-SPEC.md §3 to §5 (module names), 04-UI-SPEC.md (screens and routes)
**Files analyzed:** about 60 new or modified (rows group related files)
**Analogs found:** 54 exact or role matches / 60. All analogs are git-tracked source under `src/`, `tests/` and `evals/` (checked with `git ls-files`; no `.gsd` or mirror paths).

Line numbers refer to the tree at commit `5e3d8b8`.

## Overrides and size warnings to apply while copying

- **300-line rule.** Files already over or near it, with the file each new piece must split from (never grow them):

| Existing file (lines) | Rule for Phase 4 |
|---|---|
| `src/data/repos/articles.ts` (505) | Move `notFiltered`, `ofFollowedFeed`, `viewPredicate`, `listWhere`, `sortKey` (lines 117-236) to new `src/data/repos/listPredicates.ts` first (job J01, behaviour-neutral). `articles.ts` then shrinks and only imports. |
| `src/data/repos/analysis.ts` (510) | Add nothing. Verdict saving goes in new `repos/criteria.ts`; the pending predicate is re-expressed in `listPredicates.ts`, importing `MAX_ATTEMPTS` / `MAX_ANALYSIS_AGE_MS` from here (lines 32, 37). |
| `src/services/analysis/runAnalysis.ts` (391, already over) | Only the three seams change (batch build line ~220, `saveReply` 361-391, booking). Put new logic in `runCriterionPass.ts` and a small `verdictRows.ts`; do not add helpers here. |
| `src/services/analysis/index.ts` (306) | Add nothing; wiring for the pass goes in a new module. |
| `src/services/analysis/controller.ts` (297) | One call site for `runCriterionPass` after `runAnalysis` returns `done`; extract sequencing to a new file if more than a few lines. |
| `src/ui/pages/Reader.tsx` (618), `ReadingList.tsx` (356), `AiAnalysis.tsx` (338), `strings/en.ts` (509) | Split first (J01): `ReadingRow.tsx`, `reader/ReaderCategoryLine.tsx`, `strings/<feature>.ts` composed into `en`. New copy never goes into `en.ts` directly. |
| `src/data/schema.ts` (244) | Four additions (about 50 lines) stay under 300; if more are added, stop and split the file by table group. |

- **No new dependency**: `git diff package.json` must stay empty.
- **Core is pure**: `src/core/**` has no DOM, no `@capacitor/*`, no top-level `URL` or `TextEncoder` (`check:core` bare vm). Copy `batching.ts` line 9, where `TextEncoder` is used only inside a function.
- **D-26/D-27/D-28/D-29 amend RESEARCH**: add the `purged_articles` tombstone table to migration 0016; cleanup windows run on the article sort key (7 days for hidden, 30 for read unsaved); imported criteria always arrive disabled; the criterion-only pass covers only classified articles.
- **Tests are `.ts` only** (no `.test.tsx`): every decision lives in a pure function; components are covered by Playwright.

## File Classification

| New (N) / Modified (M) file | Role | Data flow | Closest analog | Match |
|---|---|---|---|---|
| N `src/core/filters/keywordMatch.ts` | utility | transform | `src/core/analysis/payload.ts` (`visibleText`, `truncate`) + `src/core/feed/url.ts` | role |
| N `src/core/filters/backupFile.ts` | model | transform | `src/core/opml/opml.ts` (hostile-file parse) + `src/core/analysis/schema.ts` (zod) | exact |
| M `src/core/feed/sourceCountry.ts` | utility | transform | itself (private `known`, line 49) | exact |
| M `src/core/analysis/prompts.ts` | config | transform | itself (lines 9-50) | exact |
| M `src/core/analysis/schema.ts` | model | transform | itself (verdict slot, lines 11-59, 79-112) | exact |
| M `src/core/analysis/batching.ts` | utility | batch | itself (lines 14-54) | exact |
| M `src/core/analysis/provider.ts` | model | request-response | itself (lines 25, 48-86) | exact |
| M `src/core/analysis/dailyCap.ts` | config | transform | itself | exact |
| M `src/core/index.ts` | config | - | itself | exact |
| M `src/data/schema.ts` + N `src/data/migrations/0016_*.sql` | model, migration | CRUD | `usageLedger` table (lines 221-242), `articleOverride` (186-193) | exact |
| N `src/data/repos/listPredicates.ts` | service | CRUD | `articles.ts` lines 117-236 (moved, then extended) | exact |
| M `src/data/repos/articles.ts` | service | CRUD | itself | exact |
| N `src/data/repos/overrides.ts` | service | CRUD | `src/data/repos/imageCache.ts` (upsert on write queue) | exact |
| N `src/data/repos/criteria.ts` | service | CRUD | `analysis.ts` `saveResults` (457-505) + `usage.ts` | exact |
| N `src/data/repos/keywordRules.ts`, `ingestRules.ts` | service | CRUD, batch | `feeds.ts` `insertArticles` (63-123), `imageCache.ts` | role |
| N `src/data/repos/hiddenReasons.ts` | service | CRUD | `articles.ts` `categoryCounts` (444-461) aliased grouped query | role |
| N `src/data/repos/retention.ts` | service | batch | `articles.ts` `markAllRead` (466-484) chunked tx; `feeds.ts` `removeFeed` (320-358) | role |
| M `src/data/repos/feeds.ts` | service | CRUD | itself (`insertArticles`, `removeFeed`) | exact |
| M `src/data/repos/analysis.ts` | service | CRUD | itself (`saveResults`, `reuseByLink`) | exact |
| N `src/services/analysis/runCriterionPass.ts` | service | batch | `src/services/analysis/runAnalysis.ts` (193-336) | exact |
| M `src/services/analysis/{classifyBatch,controller,fakeProvider,status}.ts` | service | request-response | themselves | exact |
| N `src/services/filters/{overrides,keywordRules,backup,holdPolicy,retention}.ts` | service | CRUD | `src/services/opml/{importOpml,exportOpml}.ts`, `services/feeds/autoRefresh.ts` | exact |
| M `src/platform/filePicker.ts`, `files.ts` | service | file-I/O | themselves | exact |
| M `src/platform/preferences.ts` | store | CRUD | itself | exact |
| N `src/ui/pages/Filters.tsx` + `src/ui/filters/{CriteriaSection,KeywordRulesSection,HoldBackSection}.tsx` | component | CRUD | `src/ui/pages/AiAnalysis.tsx`, `Settings.tsx` | exact |
| N criterion and keyword editors, `PreviewResults`, `FeedScopePicker` | component | request-response | `FeedSettings.tsx` `FeedForm`, `CountryPicker.tsx` | role |
| N `ReadingRow.tsx`, `FilteredReasonLine`, `AwaitingBanner` | component | pub-sub | `ReadingList.tsx` row (228-262), `AnalysisStatusSlot.tsx` | exact |
| N `reader/{ReaderFilterNotice,CategorySheet}.tsx` | component | CRUD | `Reader.tsx` `ReaderStatus` | role |
| M `CategoryChips.tsx`, `categoryChipState.ts` | component | request-response | themselves | exact |
| M `readingListQuery.ts`, `readingListCache.ts`, `readerContext.ts`, `tabBar.ts`, `MainTabs.tsx`, `AppShell.tsx` | route, store | - | themselves | exact |
| N `src/ui/importReview` (`ImportReviewSheet`, `useBackup`) | component, hook | file-I/O | `src/ui/opml/useOpml.ts` | exact |
| N `evals/filter{Dataset,Scoring,Gate,Harness}.ts`, `filter.eval.ts`, `evals/data/filter/*.jsonl` | test | batch | `evals/{dataset,scoring,harness,categorization.eval}.ts` | exact |
| N `tests/**` per RESEARCH "Phase Requirements to Test Map" | test | - | `tests/data/articles-repo.test.ts`, `tests/services/analysis/runAnalysis.test.ts`, `tests/evals/*.test.ts` | exact |

## Pattern Assignments

### `src/core/filters/keywordMatch.ts` (utility, transform)

**Analog:** `src/core/analysis/payload.ts` for `visibleText` / `truncate` (reuse, do not rewrite; RESEARCH "Don't Hand-Roll"), `src/core/feed/url.ts` for the "pure function, header comment, never throws" shape (lines 1-26 of Phase 3 map). `plainText` is exported from `src/core/feed/parse.ts` (line 49) but not from `src/core/index.ts`: export it there.

Regex design from RESEARCH Pattern 4 (boundary expression run in Node 26.8.1): `iu` flags, escape every metacharacter, lookbehind and lookahead only where the keyword edge is a letter or digit, no-space scripts (Han, Hiragana, Katakana, Thai, Lao, Khmer, Myanmar) never count as word neighbours. Search text is `title + plainText(summary)` capped at 20,000 code points. No user regex syntax reaches the engine.

### `src/core/filters/backupFile.ts` (model, transform)

**Analog 1:** `src/core/opml/opml.ts` lines 1-60. Size check first, then decode, then parse in a guarded block, result is a union with error codes, never throws.

```typescript
export const OPML_MAX_BYTES = 2 * 1024 * 1024;
...
export type ParseOpmlResult =
  | { ok: true; entries: OpmlEntry[]; invalid: number }
  | { ok: false; error: 'unreadable' | 'empty' | 'too-large' };

export function parseOpmlFeeds(body: Uint8Array): ParseOpmlResult {
  if (body.byteLength > OPML_MAX_BYTES) {
    return { ok: false, error: 'too-large' };
  }
```

Copy for `parseBackup(bytes)`: `{ ok: true; backup } | { ok: false; error: 'too-large' | 'not-backup' | 'newer' | 'invalid' }`, same 2 MiB cap, `TextDecoder('utf-8', { fatal: true })` created inside the function.

**Analog 2:** `src/core/analysis/schema.ts` lines 4-9 (zod import and the CSP rule) and `evals/dataset.ts` line 20 (`z.strictObject`).

```typescript
import { z } from 'zod';
// The WebView CSP has no 'unsafe-eval': stop Zod from probing `new Function`.
z.config({ jitless: true });
```

Two-stage parse: loose header `{ format, version }` first (version above the app's gives `newer`), then `z.strictObject` for v1. Confirm `z.looseObject` exists in the installed zod 4.6.7 typings before use (RESEARCH A13); otherwise use `z.object`. Settings allow-list excludes `ai.dailyCap`, backend, connection, consent, pause (D-19, A8). Keys and consent are never read or written.

### `src/core/feed/sourceCountry.ts` (W1, job J00)

Export `isCountryCode(value): value is string` over the existing private `known()` (line 49). Apply at `setFeedSourceCountry` (`src/services/feeds/index.ts:113`), the feed repo writers, and `toPromptInput` in `payload.ts` (drop a non-code, never send it). Close this before any import path ships (`03-SECURITY.md` W1).

### `src/core/analysis/{prompts,schema,batching,provider}.ts` (verdict slot, D-01)

**Analog:** the files themselves, which are small (50, 112, 54, 86 lines) so they can grow by a bounded amount. Extend, keep Phase 3 bytes identical when no criteria exist.

`prompts.ts` lines 9-50: split `SYSTEM_PROMPT` into `PROMPT_BODY` plus `REPLY_SHAPE` so `${PROMPT_BODY}\n\n${REPLY_SHAPE}` stays byte-identical (snapshot test). Criteria and article text travel only in the user message, as in the existing:

```typescript
// JSON.stringify escapes quotes and newlines, so article text cannot close its own field.
export function userPrompt(articles: readonly PromptArticle[]): string {
  return JSON.stringify({ articles });
}
```

`schema.ts` already reserves the slot. Wire the strict form and validate against the sent ids (lines 11-30, 38-59):

```typescript
const MAX_REASON_CHARS = 120;
const Verdict = z.object({ criterion: z.number(), matched: z.boolean(), reason: z.string() });
export function wireJsonSchema(withVerdicts: boolean) { ... ...(withVerdicts ? { verdicts: z.array(Verdict) } : {}) ... }
```

Change `reason.slice(0, MAX_REASON_CHARS)` (line 55) to `truncate(visibleText(reason), 80)` (code-point safe; Pitfall 9, AI-SPEC pitfall 3). `validateItems(raw, sentRefs)` (lines 79-112) takes a third `criterionIds` argument; keep its "answered exactly once, else missing" shape for verdicts too (unsent ids dropped, repeated id keeps neither).

`batching.ts`: change `maxOutputTokensFor(items)` (line 14) to `(items, criteriaCount = 0) => 200 + items * (60 + 35 * criteriaCount)`; replace `requestEstimate(prompts, headroom)` (lines 20-26) with `requestEstimate(shape: RequestShape, headroom)`; add `estimatePassTokens` as in AI-SPEC §4. `planBatches` (lines 30-54) is reused unchanged by the pass.

`provider.ts`: raise `CONSENT_VERSION` from 1 to 2 (line 25, whose comment already says to do so when the payload changes); extend `AnalysisProvider` (lines 78-86) with `analyze(articles, criteria)` and `evaluate(criterion, articles)`; `Verdict` type (line 49) loses its "reserved" comment.

### `src/data/schema.ts` + migration 0016 (model, CRUD)

**Analog:** `articleOverride` (lines 186-193) for a cascading child table, `usageLedger` (221-242) for a composite primary key plus index.

```typescript
export const articleOverride = sqliteTable('article_override', {
  articleId: integer('article_id')
    .primaryKey()
    .references(() => articles.id, { onDelete: 'cascade' }),
  visibility: text('visibility'),
  categoryKey: text('category_key'),
  createdAt: integer('created_at').notNull(),
});
```

```typescript
(table) => [
  primaryKey({ columns: [table.url, table.kind] }),
  index('idx_image_cache_last_used').on(table.lastUsedAt),
],
```

New: `criteria.backfill_at`, `idx_criterion_matches_criterion`, `keyword_rules`, `article_keyword_hits`, `imported_overrides`, and `purged_articles (feed_id, identity_key, purged_at)` (D-26, cascade from `feeds`). Every column keeps a comment naming its writer and null meaning. Generate with `npm run db:generate`; the next tag is `0016` after `0015_usage_ledger`. Extend `tests/data/migrate.test.ts` (tag order test at line 313, "keeps the rows of a database at 0014 when 0015 applies" at line 332, as the model for a 0016 case).

### `src/data/repos/listPredicates.ts` (service, CRUD; the central change)

**Analog:** `src/data/repos/articles.ts` lines 123-193, moved verbatim in J01, then extended.

```typescript
// Hidden only when filtered: a force_hide override, or a positive verdict for a criterion the user
// still has switched on, without a force_show override. Pending and failed articles stay visible.
function notFiltered(db: AppDatabase) {
  const override = (visibility: 'force_show' | 'force_hide') =>
    db.select({ one: sql`1` }).from(articleOverride)
      .where(and(eq(articleOverride.articleId, articles.id), eq(articleOverride.visibility, visibility)));
  const matchesActiveCriterion = db
    .select({ one: sql`1` })
    .from(criterionMatches)
    .innerJoin(criteria, eq(criteria.id, criterionMatches.criterionId))
    .where(and(eq(criterionMatches.articleId, articles.id), eq(criterionMatches.matched, 1),
      eq(criteria.enabled, 1), isNull(criteria.deletedAt)));
  return and(notExists(override('force_hide')),
    or(exists(override('force_show')), notExists(matchesActiveCriterion)));
}
```

Extend to `isHidden` (adds `keywordHit` as `SELECT 1 FROM article_keyword_hits WHERE article_id = articles.id`), `isPending(db, now)`, `visible(db, { now, holdPending })`, and `ArticleView` kinds `filtered` and `awaiting`. `isPending` must repeat `lt(attemptsSoFar, MAX_ATTEMPTS)` and `gte(sortKey, now - MAX_ANALYSIS_AGE_MS)` exactly as `analysis.ts` lines 91, 187 (`recentEnough`, `attemptsSoFar`), ignore `next_attempt_at`, exempt articles with any override row (Pitfall 1). Use correlated `EXISTS` per row, never a join, so `idx_articles_sort_key` keeps the order:

```typescript
// A category is a primary-key EXISTS per row, not a join, so the list keeps its sort index order.
function viewPredicate(db: AppDatabase, view: ArticleView) { switch (view.kind) { ... } }
```

The `switch` is exhaustive; add `filtered`, `awaiting`, and make the category case use the effective category (`or(override has category X, and(no override category, classification X))`). Touch every switch over `view.kind`: `viewKey` in `readingListQuery.ts`, `listPath` and `readerPath` in `tabBar.ts`, `isSameView` in `readerContext.ts`.

**Scope plumbing.** Today `visible` is built once in `createArticleRepo` (articles.ts line 251: `const visible = and(notFiltered(db), ofFollowedFeed(db))`). It becomes a per-call argument for `listVisible`, `neighbor`, `countUnread`, `unreadCountsByFeed`, `categoryCounts` and `markAllRead` (lines 257, 312, 418, 429, 444, 466). The scope is captured at list load, next to `since`.

**Effective category.** Select `COALESCE(article_override.category_key, article_classification.category_key)` through a primary-key left join added beside line 295, and alias it (`.as('category_key')`, as at line 290). Group `categoryCounts` (lines 444-461) and `getArticle` (line 362, alias `reader_category_key`) by the same expression. All aliases unique: the SQLite plugin keys rows by column name.

**Tests:** copy the `EXPLAIN QUERY PLAN` assertions at `tests/data/articles-repo.test.ts` lines 1489, 1505, 1538 (`not.toMatch(/USE TEMP B-TREE FOR ORDER BY/)`) for Filtered, Awaiting, hold-back on, and effective-category queries.

### `src/data/repos/overrides.ts` (service, CRUD)

**Analog:** `src/data/repos/imageCache.ts` lines 38-68 (factory, exported `ReturnType` type, write on the queue):

```typescript
export function createImageCacheRepo(db: AppDatabase) {
  return {
    put({ ... }: ImageCacheEntry): Promise<void> {
      return serialized(db, async () => {
        await db.insert(imageCache).values({ ... })
          .onConflictDoUpdate({ target: [imageCache.url, imageCache.kind], set: { ... } });
      });
    },
```

Behaviours from RESEARCH Pattern 3: `get(id)` returns the row or `null` (snapshot), `restore(id, snapshot)` re-creates or deletes, `setVisibility` sets `created_at = now` on every change and leaves `category_key`, `setCategory` leaves `created_at`, a row with both columns null is deleted. Validate visibility with a zod enum at the service boundary.

**UI undo:** copy `ListMenu.tsx` lines 36-66 (toast with `anchor: TAB_BAR_ID` and `action: { text: strings.common.undo, handler }`, failure toast and no Undo when the write fails) and add `removeArticlesFromLists` beside `patchArticlesInLists` in `readingListCache.ts` (lines 18-40, `setQueriesData` over `READING_LIST_QUERY_KEY`); today's helpers only patch rows, they do not remove them.

### `src/data/repos/criteria.ts` (service, CRUD)

**Analog:** `analysis.ts` `saveResults` (lines 457-505): one transaction, existence check per chunk, 50-row inserts, return what was saved.

```typescript
saveResults(rows, stamp): Promise<number[]> {
  return serialized(db, () =>
    db.transaction(async (tx) => {
      for (const chunk of chunks(rows, IDS_PER_STATEMENT)) {
        const existing = new Set((await tx.select({ id: articles.id }).from(articles)
          .where(inArray(articles.id, ids))).map((row) => row.id));
        const kept = chunk.filter((row) => existing.has(row.id));
        for (const part of chunks(kept, ROWS_PER_INSERT)) { await tx.insert(...).values(...) ... }
```

Use `insertVerdicts(tx, rows, stamp)` from AI-SPEC §4 (`onConflictDoNothing()`, only live criteria, 50-row chunks since a verdict binds 8 parameters). The same function is called inside `saveResults` (extend its signature with `verdictRows`, one transaction with the category) and alone by the pass. Replace-on-edit: tombstone the old row (`deletedAt`), delete its `criterion_matches`, insert a new row in one transaction; the 10-enabled limit is checked inside the transaction (V11), not only in the UI. Because `analysis.ts` is 510 lines, `saveResults` should import `insertVerdicts` from `criteria.ts` rather than define it.

### `src/data/repos/keywordRules.ts`, `ingestRules.ts`, and `feeds.ts` hook

**Analog:** `feeds.ts` `insertArticles` (lines 63-123 per RESEARCH; read this session at 55-123): single insert choke point for `insertWithArticles` and `insertNewArticleIds`, inside one transaction.

```typescript
const known = new Set((await tx.select({ identityKey: articles.identityKey })
  .from(articles).where(eq(articles.feedId, feedId))).map((row) => row.identityKey));
const fresh = firstPerKey(items).filter((item) => !known.has(item.identityKey));
...
return fresh.map(idOf);
```

Changes: add the `purged_articles` keys of this feed to `known` (D-26); call `applyIngestRules(tx, feedId, fresh, ids)` before returning (keyword hits for rules scoped to all feeds or this feed, then reattach `imported_overrides` by link, D-18). `removeFeed` (lines 320-358) gains `DELETE FROM keyword_rules WHERE feed_id = ?` inside its transaction (the tombstone feed row does not cascade).

Rule save scans stored articles by keyset chunks of about 200 rows and inserts hits 50 at a time, newest 5,000 only (A4). Duplicate rules are checked in the repo inside the serialized transaction, not by a `UNIQUE` (NULL `feed_id`, and drizzle-kit mis-quotes expression indexes per AGENTS.md).

### `src/data/repos/retention.ts` (service, batch)

**Analog:** `articles.ts` `markAllRead` (lines 466-484) for chunked ids inside one tx, with `IDS_PER_UPDATE = 500` and `idChunks` (lines 238-247):

```typescript
markAllRead(view, now) {
  return serialized(db, () => db.transaction(async (tx) => {
    const ids = (await tx.select({ id: articles.id }).from(articles).where(...)).map((row) => row.id);
    for (const chunk of idChunks(ids)) { await tx.update(articles).set({ ... }).where(inArray(articles.id, chunk)); }
    return ids;
```

`purge({ now })`: select ids with `is_starred = 0` and either `isHidden` and sort key below `now - 7 d`, or `is_read = 1` and sort key below `now - 30 d`; insert `(feed_id, identity_key)` into `purged_articles` and delete the articles in the same transaction, chunk by chunk (D-26, D-27). Reuse `isHidden` from `listPredicates.ts`; never copy it. `is_starred = 0` is in every delete. Cascade test through `createMigratedDatabase()` for each dependent table (foreign keys are on in both runtimes, RESEARCH Pattern 6).

### `src/services/filters/retention.ts` (daily gate)

**Analog:** `src/services/feeds/autoRefresh.ts` (whole file, 11 lines):

```typescript
export function shouldAutoRefresh(lastSuccessAt: number | null, now: number): boolean {
  return (
    lastSuccessAt === null || lastSuccessAt > now || now - lastSuccessAt > AUTO_REFRESH_AFTER_MS
  );
}
```

`shouldRunRetention(last, now)` has the same shape with a 24 h constant. Stamp in Preferences via a getter and setter pair in `src/platform/preferences.ts` (Phase 3 map: private key constant, one getter/setter per value, getter normalizes anything unrecognised; `Number.isFinite(at) ? at : null`). Run from `AppShell.tsx` beside the auto-refresh effect (`useEffectEvent` plus `onResume`, `active` flag, cleanup; lines 1-56), single-flight, before the refresh.

### `src/services/analysis/runCriterionPass.ts` (service, batch)

**Analog:** `src/services/analysis/runAnalysis.ts` (lines 58-85 deps and result kinds, 193-240 loop head, 336-391 settlement and save). Reuse its shapes, do not fork them.

```typescript
export type RunResult =
  | { kind: 'done'; streaks: RunStreaks }
  | { kind: 'paused'; reason: RunPause; streaks: RunStreaks }
  | { kind: 'hold'; until: number; streaks: RunStreaks }
  | { kind: 'cap'; needed: number; streaks: RunStreaks }
  | { kind: 'stopped'; streaks: RunStreaks };
```

```typescript
const reserved = await usage.reserve({ day: booking.day, providerId: booking.providerId,
  tokens: booking.reserved, dailyCap: await dailyCap() });
if (!reserved) { return { kind: 'cap', needed: booking.reserved, streaks }; }
```

```typescript
export function settlementOf(outcome: BatchOutcome): Settlement { ... }   // exported, reuse as-is
```

Body: AI-SPEC §4 item 4 (`MAX_JOB_STRIKES = 2`, in-memory strikes, `criteriaRepo.owingBackfill()`, `candidates`, `clearBackfill`). The pass returns the same kinds as `RunResult` so `controller.ts` pause, hold and cap handling applies unchanged; it runs only after `runAnalysis` returns `done`, inside the controller's one loop (single flight, D-05). One shared `candidateArticles(criterion, { count | list })` serves the confirmation, the pass, the status line and Check now (Pitfall 3).

`saveReply` (lines 361-391) is the seam where a keyword-hit member's verdicts are discarded per member (Pitfall 7), not per link group.

### `src/services/filters/backup.ts`, `src/ui/backup/*` (DATA-03)

**Analog:** `src/services/opml/importOpml.ts` and `exportOpml.ts` (both read whole), and `src/ui/opml/useOpml.ts` (whole).

Service shape (`importOpml.ts` lines 8-23): result union with codes and counts, deps injected (`{ feeds; now }`), "A database error is thrown, with nothing saved":

```typescript
export type ImportOpmlResult =
  | { kind: 'imported'; added: number; duplicates: number; invalid: number }
  | { kind: 'unreadable' } | { kind: 'empty' } | { kind: 'too-large' };
export async function importOpml(bytes: Uint8Array, deps: ImportOpmlDeps): Promise<ImportOpmlResult> {
  const parsed = parseOpmlFeeds(bytes);
  if (!parsed.ok) { return { kind: parsed.error }; }
```

Export (`exportOpml.ts` lines 12-35): returns `{ fileName, text }`, file name from the local date through a `pad` helper (`feed-reader-feeds-YYYY-MM-DD.opml`; use `feed-reader-backup-YYYY-MM-DD.json`). Allow-list builder only; it never reads secure storage.

Merge: plan first (new, duplicate, differing settings), counts-only review (D-28, UI-SPEC F-10), then apply in one `serialized` transaction; criteria arrive disabled (D-28); overrides update stored articles by link through `idx_articles_link`, the rest go to `imported_overrides`.

UI (`useOpml.ts`): pick, `presentLoading`, import, `presentAlert` summary with `plural(...)` lines and counts only, error alert with a catalog string, `useAppToast` with `anchor: TAB_BAR_ID` on export failure:

```typescript
const file = await pickOpmlFile();
if (file === null) { return; }
await presentLoading({ message: opml.importing, htmlAttributes: { role: 'status' } });
try { result = await importOpmlFile(file.bytes); } finally { await dismissLoading(); }
...
const uri = await writeCacheFile(fileName, text);
await shareFile({ uri, fileName, dialogTitle: opml.exportTitle });
```

**Platform generalisation (only these two files change):**

`src/platform/filePicker.ts` lines 3-32: `OPML_TYPES` is hard-coded (line 8) and the function is `pickOpmlFile`. Turn the body into `pickFile({ types })` keeping `PICK_CANCELED` handling (lines 21-26) and `base64ToBytes`, and keep `pickOpmlFile` as a one-line wrapper; add `pickBackupFile` with `application/json`, `text/plain`, `application/octet-stream`.

`src/platform/files.ts` line 12 returns `data:text/x-opml;charset=utf-8,...` in the browser; give `writeCacheFile(fileName, text, mimeType = 'text/x-opml')` a third argument. The native branch (lines 14-21) and the `exports/` cache folder stay unchanged (FileProvider grants only that folder).

### `src/services/analysis/status.ts`, `holdPolicy.ts`

`PAUSED_CONDITIONS` lives in `src/ui/pages/Settings.tsx` (line 47) and is needed by the hold policy: move it to `status.ts` (services must not import `ui`) and re-import it in Settings. Add a `known` flag to the published status (`setCurrentStatus`, lines 121-127, initial condition `'off'`) so list queries wait for it (Pitfall 2). `holdPolicy` is pure: `{ settingOn, backend own-key, known, condition not in PAUSED_CONDITIONS }`, and `retry-later` is not in the paused set.

### UI: Chips, rows, banner, reader

**`CategoryChips.tsx` (132 lines) and `categoryChipState.ts` (54 lines)**: add the Filtered chip into the existing `chips` array (lines 78-81) and `chipState` (lines 21-54) for its count. Copy the button plus `IonChip` structure (lines 94-124) including `aria-pressed`, `aria-label`, and `data-chip`. The chip row currently hides for `off`, `consent`, `missing-key` (line 12, `ROW_HIDDEN_CONDITIONS`); the UI-SPEC changes this so Filtered stays reachable with AI off (extract the visibility rule into `categoryChipState.ts` as a pure function with a test).

**`ReadingRow.tsx` (split from `ReadingList.tsx`)**: lines 228-262 are the template for the new Hide and Not a match swipe options (`IonItemSliding` > `IonItemOptions` > `IonItemOption`, `onIonSwipe`, `expandable`, `slot="top"` icon). `ROW_HEIGHT = 112` (line 47) is a fixed budget: the reason line must fit (FILT-03). Render reason and criterion as a React text node with `dir="auto"`, never `dangerouslySetInnerHTML`.

**`AwaitingBanner`, Filters waiting banner**: reuse `AnalysisStatusSlot.tsx` visuals and CSS (UI-SPEC: "reused, not forked"). Message mapping follows `src/ui/analysisMessages.ts` (switch on code, `format`, default branch).

**`Filters.tsx` and section files**: page frame and list sections copy `Settings.tsx` lines 53-67 (`IonPage`, `IonHeader`, `IonToolbar`, `IonBackButton defaultHref`, `IonList lines="none"`, `IonListHeader`); toggle and radio rows as in `Settings.tsx` and `AiAnalysis.tsx` (imports at lines 1-47; `DisclosureSection` from `../components/Disclosure`, `useAppToast` with `anchor`, `useIonAlert` with `cssClass: 'alert-button-danger'` for destructive confirms). One section per file so parallel jobs never touch the same file; `Filters.tsx` only composes them.

**Editors**: `FeedSettings.tsx` `FeedForm` (`IonInput fill="outline" labelPlacement="stacked"`, `ion-invalid ion-touched`, `<IonText color="danger"><p role="alert">`); `IonTextarea` with `maxlength={200}` and `counter` for the criterion. Feed scope picker: `CountryPicker.tsx` (radio list, controlled `IonModal`, full height).

**Routes**: add `<Route>` entries as in `MainTabs.tsx` (Phase 3 map line 39 pattern), path constants beside `SETTINGS_PATH` and `AI_CONNECT_PATH` in `tabBar.ts` (`/list/awaiting`, `/settings/filters`, `/settings/filters/criteria/new`, `/settings/filters/criteria/:criterionId`, `/settings/filters/keywords/new`, `/settings/filters/keywords/:ruleId`). `isFullScreenRoute` already covers everything under `/settings`; `/list/awaiting` keeps the tab bar.

**Reader**: `ReaderFilterNotice` and `CategorySheet` live in `src/ui/reader/` (split from `Reader.tsx`, 618 lines). `ReaderStatus` (spinner with `role="status"`, icon, text, clear button) is the visual pattern. Category change uses a `IonModal` with breakpoints and `IonRadioGroup`.

**Cache patching**: `readingListCache.ts` patch helpers stay valid because `ReadingListRow` only gains an optional `hidden` field. An `AppShell` category patch from analysis `saved` events must not overwrite an override (Pitfall 6).

### Evals (AI-08)

**Analog:** `evals/dataset.ts` (strict zod `EvalItemSchema`, `SETS`, `DATA_DIR = new URL('./data/', import.meta.url)`, `loadDataset()`), `evals/scoring.ts` (pure `score()`, `BatchRecord`, `Figure`, Wilson-style reports), `evals/harness.ts` (shipped path: `toPromptInput` > `planBatches` > `requestEstimate` > provider; seeded `mulberry32` shuffles; `maxTokens` stop), `evals/categorization.eval.ts` (`describe.skipIf(process.env.EVAL_LIVE !== '1')`, per-provider `it`, writes under git-ignored `evals/.runs/`). Phase 3's `datasetFiles()` list and hash must stay unchanged.

```typescript
export const DATA_DIR = new URL('./data/', import.meta.url);
const EvalItemSchema = z.strictObject({ id: z.string().min(1), ... labels: z.strictObject({ A: Key.nullable(), B: Key.nullable() }), ... });
```

New files `evals/filter{Dataset,Scoring,Gate,Harness}.ts` and `filter.eval.ts` follow AI-SPEC §5; `score()` is not touched. Fixtures under `evals/data/filter/` (`criteria`, `articles`, `pairs`, `injection` `.jsonl`) are hand-written with invented outlets and `.example` hosts only (D-21). `tsconfig.node.json` already includes `evals` (Phase 3 flag). Gate constants `{ precision: 0.9, recall: 0.7, categorization: 0.8 }`. Live runs are developer-only.

### Tests

| New test | Analog |
|---|---|
| `tests/data/{criteria,keyword-rules,overrides,retention,hidden-*,pending-predicate,category-override}*.test.ts` | `tests/data/articles-repo.test.ts` with `createMigratedDatabase()` from `tests/data/testDatabase.ts` (returns `{ db, sqlite, queries }`; `count(sqlite, table)` helper) |
| `tests/services/analysis/runCriterionPass.test.ts` | `tests/services/analysis/runAnalysis.test.ts` (scripted provider, fake repos) |
| `tests/services/filters/{holdPolicy,retention,backup}.test.ts` | `tests/services/autoRefresh.test.ts`, `tests/services/importOpml.test.ts`, `tests/services/exportOpml.test.ts` |
| `tests/core/filters/{keywordMatch,backupFile}.test.ts` | `tests/core/opml/*.test.ts`, `tests/core/analysis/schema.test.ts` |
| `tests/evals/filter{Dataset,Scoring,Gate,Harness}.test.ts` | `tests/evals/{dataset,scoring,harness}.test.ts` |
| `tests/e2e/{filtered,filters-criteria,hide-restore,awaiting,reader-filter,backup}.spec.ts` | `tests/e2e/category.spec.ts` (`turnOnAnalysis`, `FIXTURE_CLOCK`), `opml.spec.ts`, `swipe.spec.ts`, `list-menu.spec.ts` |

Migration case: extend `tests/data/migrate.test.ts` (`0015` cases at lines 313 and 332).

## Shared Patterns

| Pattern | Source | Apply to |
|---|---|---|
| Every repo write through `serialized(db, ...)`; several statements in `db.transaction` inside it | `src/data/writeQueue.ts`, `imageCache.ts` 38-68, `analysis.ts` 457-505 | all new repos |
| Every selected column has a unique `.as()` alias | `articles.ts` 281-290 (`'feed_title'`, `'sort_key'`, `'category_key'`) | all new queries, joins |
| Ids at most 500 and inserts at most 50 rows per statement | `articles.ts` 238-247 `IDS_PER_UPDATE`; `analysis.ts` 131 `ROWS_PER_INSERT = 50` | verdicts, hits, purge, import |
| Correlated primary-key `EXISTS`, never a join, so the sort index drives order | `articles.ts` 123-193 | `isHidden`, `isPending`, scope, category |
| One definition per concept: `isHidden` is imported by lists, counts, Filtered view, cleanup | RESEARCH key insight | `retention.ts`, `hiddenReasons.ts` |
| Result unions with codes, never English or server text | `importOpml.ts` 8-12; `opml.ts` 28-30 | all core and service files |
| Deps injected; production wiring only in a thin `index` | `RunDeps` (`runAnalysis.ts` 58-72), `ImportOpmlDeps` | services |
| `now` passed in, never `Date.now()` inside repos | `runAnalysis.ts` deps, `autoRefresh.ts` | repos, retention, pass |
| UI text only from `src/ui/strings` (`format`, `plural`); no JSX literals; Ionic `md` | `useOpml.ts` | all UI |
| Toast with `anchor: TAB_BAR_ID` and Undo action | `ListMenu.tsx` 36-66; `useOpml.ts` 91-93 | hide, restore, category change, export |
| Criteria text is untrusted: `visibleText` plus 200 code points at save and at build, user message only, never in `instructions`, never logged | `payload.ts`; AI-SPEC §4b | prompts, rules, import, UI rendering |
| Catch without logging the error object | Phase 3 `reader/index.ts` 55-60 | anything touching provider, criteria text, file contents |
| Only `src/platform/` imports Capacitor plugins | AGENTS.md Rules | file picker, files, preferences |
| AGENTS.md updates | rule that only `removeFeed` / `pruneRemovedFeeds` delete articles (BG-05 job adds retention); rule "Pending and failed articles stay visible" (FILT-11 job rewrites it); feed-row writer rule (W1) | the owning jobs |

Auth: none (no accounts). The equivalent guards are the analysis pre-send gates already in `controller.ts` (backend, consent version, connection, key, foreground, online, pause, cap) and the repo-level limits (10 enabled, 200 chars, 50 rules, 5,000 overrides).

## No Analog Found

| File | Role | Data flow | Reason | Use instead |
|---|---|---|---|---|
| `src/core/filters/keywordMatch.ts` (regex body) | utility | transform | No Unicode word-boundary matcher exists | RESEARCH Pattern 4 design |
| `core/analysis/prompts.ts` verdict text (`VERDICT_RULES`, `PASS_PROMPT`) | config | transform | Criteria prompt is new | AI-SPEC §4 item 1 |
| `src/data/repos/hiddenReasons.ts` `hiddenAt` MIN expression | service | CRUD | No multi-source timestamp exists; `COALESCE` each term because SQLite `MIN(a, b)` is NULL when any argument is NULL | RESEARCH Pattern 2 "Badge" |
| Filtered chip with `aria` count and badge semantics | component | request-response | Nearest is the category chip, not a badge | UI-SPEC "Filtered chip" |
| Criterion preview results held in memory then saved with the criterion | service | request-response | No draft-state precedent | AI-SPEC §4 "Preview (D-04)" |
| Filter eval fixture quotas and gate | test | batch | Only categorization is scored today | AI-SPEC §5 |

## Planner flags

1. **Decide before BG-05:** the `purged_articles` table is settled by D-26; every deleter (`retention`, `removeFeed`, `pruneRemovedFeeds`) should be checked for whether it records tombstones (RESEARCH leaves `removeFeed` out; confirm).
2. **Dependency order (RESEARCH Pattern 9):** J01 (splits) and J00 (W1) first; `listPredicates.ts` is the hot file for FILT-02, FILT-06, FILT-11, FILT-12, BG-05, so its section boundaries (hidden, pending, visible, view, effective category) should be fixed by J01 to avoid merge conflicts.
3. **`runAnalysis.ts` is 391 lines**, over the repo limit before this phase: the verdict-slot job (J02) should extract rather than add.
4. **Spec/RESEARCH conflicts already settled:** D-28 (counts only, imported criteria disabled), D-27 (article date clock), D-26 (tombstone). `04-RESEARCH.md` still describes older readings in places; CONTEXT wins.
5. **`z.looseObject`** must be confirmed against installed zod 4.6.7 typings (RESEARCH A13).
6. `tests/e2e` specs need the page clock near fixture dates (Pitfall 11; copy `category.spec.ts` `FIXTURE_CLOCK`).

## Metadata

**Analog search scope:** `src/core`, `src/data`, `src/services`, `src/platform`, `src/ui`, `evals`, `tests`
**Files read in full or by range this session:** about 28 (`articles.ts`, `analysis.ts` ranges, `feeds.ts` ranges, `schema.ts` ranges, core analysis modules, opml services and core, platform picker and files, `useOpml.ts`, `autoRefresh.ts`, chips, evals, AppShell, ListMenu)
**Pattern extraction date:** 2026-12-04
