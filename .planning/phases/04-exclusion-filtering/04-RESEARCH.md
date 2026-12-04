# Phase 4: Exclusion Filtering - Research

**Researched:** 2026-12-04
**Domain:** Local-first filtering in a Capacitor + Ionic React + Drizzle/SQLite app: list-query shape, override and verdict storage, deterministic Unicode keyword matching, retention with cascades, versioned backup import, and how to cut the phase into factory jobs
**Confidence:** MEDIUM-HIGH. Every in-repo claim below was read in this session. Nothing ran on a device or against a live provider. The whole-word regex was run in Node 26.8.1 only.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

#### Criterion evaluation
- **D-01:** Criteria are evaluated **inside the single analysis call**, in the slot the output schema already reserves for filter verdicts (Phase 3 D-25). New articles cost no extra request. — **Reversibility:** costly — the prompt, the output schema and the stored verdicts all depend on it; a separate call would need a new request path and re-measured accuracy.
- **D-02:** Adding a criterion runs a separate, cheaper pass **for that criterion only** over stored articles, writing one `criterion_matches` row per article and criterion. Existing verdicts for other criteria are not recomputed.
- **D-03:** When a criterion is added, edited or enabled, the articles re-evaluated are those **from the last 7 days** (the filtered-retention window). The app shows "N articles, about X tokens" and **asks for confirmation** first (FILT-08). The prompt is skipped when no user API key is in use.
- **D-04:** The preview before saving (FILT-09) **actually evaluates** the last 50 stored articles for that one criterion and lists those it would hide, each with its reason. The results are kept, so saving the criterion does not pay for them again. The preview shows its token cost before it runs.
- **D-05:** Re-evaluation counts against the **same daily token cap** (SET-06). New articles keep priority (Phase 3 D-29); re-evaluation uses what is left and resumes the next day. A banner says so when it is waiting.

#### Filtered section and overrides
- **D-06:** Filtered is a **chip in the existing category chip row**, beside All and the categories, with today's filtered count as its badge (FILT-10). It reuses `CategoryChips`; no new route.
- **D-07:** A filtered article shows the **criterion plus a short reason** on its row, in one line such as "No sport: match report" (FILT-03). The reader header repeats it (READ-06). A keyword hit shows "Keyword: <word>". A manual hide shows "Manually hidden".
- **D-08:** **An override always wins.** A restored article ("not a match") stays visible even if a later criterion matches it, until the user hides it again. A category override beats any new AI category. Re-evaluation never clears an override. — **Reversibility:** costly — export, import and cleanup all assume overrides are permanent.
- **D-09:** Restore ("not a match") and hide are **a swipe action on rows and a button in the reader**, with an undo toast. The category is changed from the reader's category line.

#### Keyword rules
- **D-10:** Matching uses **Unicode word boundaries, case-insensitive**, so "Trump" does not match "trumpet" and accented and non-Latin text works. Languages written without spaces (Chinese, Japanese) fall back to substring matching, and the editor says so.
- **D-11:** A rule searches the **title and feed summary** already stored at ingest, so it runs offline and before any AI call. The reader text is not searched.
- **D-12:** A rule applies to **all feeds or one chosen feed**. A keyword hit **hides at once and the article is not sent for criteria evaluation** (saves tokens). It still gets a category through the normal analysis.

#### Pending state and retention
- **D-13:** The "N awaiting analysis" banner **opens a list of the held articles** (FILT-11). A setting, "Show unanalyzed articles in the list", turns the hold-back off.
- **D-14:** The release rules from Phase 3 stand: held articles are shown while analysis is paused (cap, key, offline) and after 3 failed attempts. The banner states the pause reason. No time-limit release.
- **D-15:** Cleanup runs **daily when the app opens** (BG-05): filtered articles older than 7 days and read, unsaved articles older than 30 days are deleted. Saved articles are never removed. It needs no background work in this phase.
- **D-16:** Cleanup **deletes everything** about the article: classification, verdicts and override go with it (cascade). If the feed returns the article later it is treated as new.

#### Export and import
- **D-17:** Import **merges** into what is on the device: it adds criteria, keyword rules and overrides, skipping exact duplicates. Settings in the file replace the current ones after a confirmation that lists them (DATA-03).
- **D-18:** Overrides are exported **keyed by the article's URL**, so they reattach if that article is fetched again. Overrides for articles that never return stay inert and are dropped by cleanup.
- **D-19:** The file is **versioned and strictly validated**: a format version, a size cap, and the whole file is rejected if it is invalid or from a newer version. API keys and the consent record are never written to or read from the file. — **Reversibility:** one-way — the format is a published contract once users keep backup files.

#### Accuracy gate (AI-08)
- **D-20:** The gate is **precision first**, because wrongly hiding a wanted article is worse than showing an unwanted one: filter precision of at least **90%** per language, recall of at least **70%**, and categorization accuracy of at least **80%**. The figures are the product owner's sign-off for planning; the first live run may justify revisiting them.
- **D-21:** The labeled set covers **the languages the product owner reads plus three more** (for example Spanish, Arabic, Japanese). Two native readers label each article and the product owner adjudicates disagreements, as proposed in Phase 3. Real feed text enters the repository only after the product owner agrees; until then use hand-written fixtures.
- **D-22:** The gate **blocks the Play launch (Phase 6), not Phase 4's completion**. Phase 4 completes once filtering works and the evaluation harness runs against the labeled set. This differs from ROADMAP success criterion 5, which reads as if Phase 4 were not done until the threshold is met. The ROADMAP wording must be updated at planning.

#### Criteria editor
- **D-23:** Criteria and keyword rules are managed on a **new Filters page in Settings**, with two sections, Criteria and Keyword rules, also reachable from the Filtered view. It reuses the Settings page patterns from Phase 3.
- **D-24:** At most **10 enabled criteria**, **200 characters** each, with placeholder examples such as "celebrity gossip" and a note that short topic phrases work best.
- **D-25:** Each criterion shows a **status line**: "hid N in the last 7 days" or "no matches yet", plus a plain message when its evaluation is waiting on the cap or the key.

### Claude's Discretion
- Exact wording of the confirmation, banner and status messages, within the tone of the existing Phase 3 copy.
- The token estimate method for the confirmation (any reasonable estimate, labeled "about").
- Table and index changes needed beyond the existing `criteria`, `criterion_matches` and `article_override` tables.
- How the Filters page lays out its two sections.

### Deferred Ideas (OUT OF SCOPE)
- Google Gemini as a provider (Phase 3 D-26): revisit at the privacy review (DIST-03).
- A tombstone to keep overrides for deleted articles: rejected for cost and export complexity; revisit if users report re-shown articles.
- Removing unread, unsaved articles after 30 days: not adopted, so nothing the user never saw is silently dropped.

### Open from earlier phases
- The live per-language accuracy run and the live prompt-injection run are still owed from Phase 3 (see `03-VERIFICATION.md`); they feed the AI-08 gate.
- `REQUIREMENTS.md` AI-01 and the ROADMAP Phase 3 criterion 2 still list 12 categories; the code has 13 (`music`).
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description (REQUIREMENTS.md) | Research support |
|----|-------------------------------|------------------|
| FILT-01 | Add, edit, delete free-text criteria | Pattern 1 (migration), Pattern 9 (job split); criteria repo with immutable text per `04-AI-SPEC.md` §4 |
| FILT-02 | Matching articles hidden, shown in a Filtered section | Pattern 2 (`isHidden`, `ListScope`, Filtered view), Pitfalls 1, 4 |
| FILT-03 | Filtered row shows criterion and short reason | Pattern 2 (`reasonsFor`), Pitfall 9 |
| FILT-04 | Restore ("not a match"); survives re-analysis | Pattern 3 (override repo, snapshot undo), Pitfall 5 |
| FILT-05 | Manual hide, reason "manually hidden" | Pattern 3 |
| FILT-06 | Change category; survives re-analysis | Pattern 2 (`effectiveCategory`), Pattern 3, Pitfall 6 |
| FILT-07 | Enable/disable a criterion | Pattern 1, `notFiltered` already requires `enabled = 1` |
| FILT-08 | Re-evaluate on change, count and confirm | `04-AI-SPEC.md` §4 (pass), Pitfall 3 (candidate predicate) |
| FILT-09 | Preview the last 50 articles | `04-AI-SPEC.md` §4 (preview), Pattern 9 (job order) |
| FILT-10 | Badge: articles filtered today | Pattern 2 (`hiddenAt`, `countHiddenToday`) |
| FILT-11 | Pending hold-back, banner, setting | Pattern 5, Pitfalls 1, 2 |
| FILT-12 | Whole-word keyword rules, optional feed scope | Pattern 4 (matcher), Pattern 1 (tables), Pitfalls 7, 8 |
| AI-08 | Measured accuracy gate | `04-AI-SPEC.md` §5; Validation Architecture; Pattern 9 |
| READ-06 | Reader shows the filter reason | Pattern 2 (`reasonsFor`), Reader.tsx extraction in Pattern 9 |
| DATA-03 | Versioned JSON export/import | Pattern 7 (file), Pattern 8 (W1), Security Domain |
| BG-05 | Retention cleanup on app open | Pattern 6, Pitfall 10 (re-ingest), Open Question 1 |
</phase_requirements>

## Project Constraints (from CLAUDE.md and AGENTS.md)

- Global and repo `CLAUDE.md`: minimum code for the task, no speculative abstractions, surgical edits, functions do one thing, no abbreviations in names, no commented-out code, handle errors explicitly, **files under 300 lines**, imports grouped. Factory guideline: GSD workflow only; do not edit `.planning/`.
- Stack allow-list is `.planning/research/STACK.md`; **`git diff package.json` must stay empty** for this phase (`04-AI-SPEC.md` §3). No new dependency is needed anywhere below.
- `src/core/` is pure TS: no DOM, no `@capacitor/*` (`npm run check:core` runs the bundle in a bare `vm` context, `scripts/check-core.mjs`). Only `src/platform/` imports Capacitor plugins; only `src/platform/filePicker.ts` imports the file picker; only `src/platform/files.ts` imports Filesystem (AGENTS.md, Rules).
- Schema changes are forward-only Drizzle migrations from `npm run db:generate`; never edit a merged migration; expression indexes are hand-written with `drizzle-kit generate --custom` (AGENTS.md, Rules). Latest migration is `0015_usage_ledger` (journal `idx` 15), so the next is `0016`.
- Every repository write goes through `serialized(db, …)` (`src/data/writeQueue.ts`) and, for several statements, `db.transaction` inside it. Every selected column gets a unique `.as()` alias (the SQLite plugin keys rows by column name). Lists are keyset-paged, virtualized and answered by an index without `USE TEMP B-TREE FOR ORDER BY`; predicates are built in `listWhere` so Next/Previous walk the same rows (AGENTS.md, Rules).
- Re-fetch only inserts new articles; **only `removeFeed` and `pruneRemovedFeeds` delete articles** today. Phase 4 adds a third deleter (retention), so this AGENTS.md rule must be updated by the BG-05 job.
- The AGENTS.md rule "The reading list hides only positively filtered articles … Pending and failed articles stay visible" is **superseded by FILT-11** (hold-back); the FILT-11 job must rewrite it.
- All UI text from `src/ui/strings` (`format`, `plural`); Biome `noJsxLiterals`; Ionic `md` mode; no hard-coded colours; `src/core` and services return codes, never English.
- LLM text from criteria is untrusted (D-17 of Phase 3; `04-AI-SPEC.md` §4b): no criteria text in `instructions`, `visibleText` + 200-code-point cut at save and at build, plain-text rendering only, never logged.
- Evaluation fixtures: hand-written, invented outlets, `.example` hosts only, real text only in git-ignored `evals/data/local/`. Live runs are developer-only (`EVAL_LIVE=1`), never run by factory agents.
- Done means `npm test`, `npm run typecheck`, `npm run build`, `npm run check:core` and `npm run lint -- <changed files>` pass; Android debug build only if `android/`, `capacitor.config.ts` or native plugins change (none do in this phase).

## Summary

Most of the phase is plumbing around seams that already exist, and the code has more of it than the specs assume. The reading-list predicate `notFiltered` already honours `force_hide` / `force_show` overrides and enabled, non-deleted criteria; `article_override.category_key` exists but nothing reads it; `criterion_matches` and `criteria` are never written. SQLite foreign keys are on in both runtimes, so cascade deletion works as D-16 needs. The work is therefore: (1) widen one predicate module into `isHidden` / `isPending` / `visible(scope)` and add the Filtered and Awaiting views, (2) add three small tables and one column, (3) add a pure whole-word matcher and hook it into the single ingest choke point, (4) add a retention repository, (5) add a strict versioned backup module, and (6) thread a `ListScope` through the list, count, mark-all and reader-walk queries.

Three findings change the plan and need owner attention before the affected jobs are written. **First, cleanup as locked (D-15, D-16) makes deleted articles come back:** `insertArticles` inserts any feed item whose identity key is not in the table, so a feed that still carries an item the cleanup deleted re-inserts it as a new, unread article, and Phase 3's 72-hour analysis age limit means it is never analyzed again, so an AI-hidden article reappears unfiltered after 7 days and a read article reappears unread after 30 (Pitfall 10, Open Question 1). The project's own `ARCHITECTURE.md` already calls for tombstones for this reason. **Second, the specs disagree on what import shows:** `04-AI-SPEC.md` says imported criteria text is shown in the confirmation; the approved `04-UI-SPEC.md` (F-10) says the review never shows criterion text (Open Question 4). **Third, `04-AI-SPEC.md`'s pass candidate rule requires a stored classification, but articles older than 72 hours were never analyzed**, so the "not checked yet" count and the pass must use the same predicate or "Check now" will never clear (Pitfall 3).

The matcher should be a Unicode-aware regex, not `Intl.Segmenter`: the repo already ships `\p{…}` regexes at module load, the regex is deterministic across WebView and Background Runner, and it avoids ICU-dependent CJK segmentation. D-10's "fall back to substring for languages without spaces" is a small extension (a neighbour in a no-space script does not count as a word character, so "Trump" still matches in "トランプ氏 Trump氏が").

**Primary recommendation:** build in this order: a behaviour-neutral split of the crowded files (`articles.ts`, `en.ts`, `ReadingList.tsx`, `Reader.tsx`), then the verdict-slot wiring and the override repository in parallel, then the Filtered section, then everything else per the job table in Pattern 9; decide Open Questions 1 to 4 before writing the BG-05, DATA-03 and READ-06/FILT-03 plans.

## Architectural Responsibility Map

All tiers are on the device. There is no server.

| Capability | Primary tier | Secondary | Rationale |
|------------|-------------|-----------|-----------|
| Keyword matcher, backup file schema, verdict and reason cleaning, request shapes | `src/core` (pure TS) | — | Testable without DOM; reusable by Phase 5's runner (`check:core`) |
| Hidden / pending / visible predicates, overrides, rules, criteria, verdicts, retention, imported overrides | `src/data` (SQLite repos) | — | Single writer, FK cascades, keyset queries |
| Hide-set and scope decisions (`holdPending`), cleanup scheduling, import orchestration, run sequencing (`runAnalysis` then pass) | `src/services` | `src/platform` | Reads status, Preferences, network; composes repos |
| File pick, cache write, share, Preferences keys | `src/platform` | — | Only tier allowed to import Capacitor plugins |
| Filtered/Awaiting views, chips, rows, reader notice, Filters page, editors, import review | `src/ui` | — | Reads state through query hooks; never calls providers |
| Criterion verdicts | External provider (user's key) | — | Only network destination, unchanged from Phase 3 |

## Standard Stack

### Core (all already installed; no new package)

| Library | Version (source) | Purpose | Why standard here |
|---------|------------------|---------|-------------------|
| `drizzle-orm` | `~0.45.4` [VERIFIED: package.json] | Schema, queries, `sqlite-proxy` | Existing repos and `drizzle-kit generate` migrations |
| `drizzle-kit` | `~0.31.11` [VERIFIED: package.json] | Generates the 0016 migration | `npm run db:generate` |
| `zod` | `~4.6` (4.6.7 installed per `04-AI-SPEC.md` §3) [CITED: 04-AI-SPEC.md] | Strict backup-file schema, verdict validation | `z.strictObject` already used in `evals/dataset.ts` |
| `@tanstack/react-query` | `^5.108.4` [VERIFIED: package.json] | Query hooks, cache patching | `readingListQuery.ts`, `readingListCache.ts` |
| `@tanstack/react-virtual` | `^3.14` [VERIFIED: package.json] | Virtualized rows | `ReadingList.tsx` |
| `@ionic/react` | `^9.0.13` [VERIFIED: package.json] | Sliding items, sheets, alerts, toggles | UI-SPEC inventory |
| `@capawesome/capacitor-file-picker` | `^8.1.1` [VERIFIED: package.json] | Pick the backup file | `src/platform/filePicker.ts` |
| `@capacitor/share`, `@capacitor/filesystem` | `^8.0.3`, `^8.1.5` [VERIFIED: package.json] | Export via cache file and share sheet | `shareFile`, `writeCacheFile` |
| `ai` + providers | `ai` 7.0.179 [VERIFIED: package.json] | Verdict call | `04-AI-SPEC.md` §3: unchanged |
| Vitest / Playwright / `better-sqlite3` | 5.1.1 (run this session), 1.65.1 (run this session), `^13.2.0` [VERIFIED: package.json] | Tests | Section Validation Architecture |

### Alternatives Considered

| Instead of | Could use | Tradeoff |
|------------|-----------|----------|
| Regex matcher | `Intl.Segmenter` word granularity | Baseline widely available [CITED: developer.mozilla.org Intl/Segmenter], but results depend on the runtime's ICU data, Android WebView's minimum version for it was not confirmed, and the Background Runner engine may lack it [ASSUMED]. The regex needs nothing beyond what `payload.ts` already uses |
| Hits table for keywords | Match in JS per page of rows | Breaks keyset paging, counts and the badge; a table keeps one SQL predicate |
| Expression `UNIQUE` index for rule duplicates | Repo check inside the serialized transaction | drizzle-kit mis-quotes expression indexes (AGENTS.md); one writer makes the check safe |

**Installation:** none. **Version verification:** nothing is installed, so no `npm view` is needed; versions above are the pinned ranges in `package.json` read this session, and the two test runners were executed (`npx vitest run`: v5.1.1; `npx playwright --version`: 1.65.1).

## Package Legitimacy Audit

No external package is installed or upgraded by this phase. **Packages removed due to [SLOP] verdict:** none. **Packages flagged [SUS]:** none. Any job that finds it needs a package must stop and return to the planner (`git diff package.json` must be empty).

## Architecture Patterns

### System Architecture Diagram

```
 feed refresh / add feed ──► insertArticles (feeds repo, one tx)
        │                        ├─► keyword hits (rules ≤ 50, JS matcher on title + plain summary) ─► article_keyword_hits
        │                        └─► reattach imported overrides by link ─► article_override
        ▼
 articles ──(unclassified, ≤ 72 h)──► runAnalysis (controller, one loop)
        │       criteria snapshot (enabled, live, ≤ 10) + articles (keyword hits dropped from verdicts)
        │       ──► provider.analyze ──► validateItems ──► saveResults(category + verdicts, one tx)
        │                                                        │
        │         then, same controller run: runCriterionPass ───┤ (criteria with backfill_at set)
        │         preview (user action) ─────────────────────────┘  all paths: usage.reserve / settle
        ▼
 article_classification   criterion_matches   article_keyword_hits   article_override
        └───────────────────────────┬───────────────────────────────────┘
                                    ▼
              listPredicates.ts:  isHidden | isPending | visible(scope) | effectiveCategory
                                    │
      ┌─────────────┬───────────────┼────────────────┬──────────────────────┐
      ▼             ▼               ▼                ▼                      ▼
 All/category/   Filtered view   Awaiting view   chip counts + badge   reader (reasons,
 feed lists      (window 7 d)    (pending, held) + banner count         Next/Prev walk)
      ▲                                                  ▲
      │ user: swipe / reader / sheet ─► overrides repo ──┘ (snapshot for Undo)
      │
 app open ─► retention.purge (daily) ─► DELETE articles ─► cascades: classification, verdicts, hits, override, state, content
 Settings ─► export (zod-built JSON ─► cache file ─► share)   import (pick ─► size cap ─► strict parse ─► one tx merge)
```

### Recommended Project Structure (new or split files; every file stays under 300 lines)

```
src/core/
├── filters/
│   ├── keywordMatch.ts      # compileKeyword, matchesKeyword, usesNoSpaceScript (pure)
│   └── backupFile.ts        # BACKUP_FORMAT, BACKUP_VERSION, zod schemas, parseBackup, buildBackup (pure)
├── analysis/                # per 04-AI-SPEC.md §3 (prompts, schema, batching, provider)
└── feed/sourceCountry.ts    # + isCountryCode (W1)
src/data/
├── schema.ts                # + keyword_rules, article_keyword_hits, imported_overrides, criteria.backfill_at
├── migrations/0016_*.sql    # one generated migration
└── repos/
    ├── listPredicates.ts    # NEW (split out of articles.ts): notFiltered → isHidden, isPending, visible(scope), viewPredicate, listWhere, ListScope
    ├── articles.ts          # lists, counts, reader; imports listPredicates (505 lines today: shrink, do not grow)
    ├── overrides.ts         # NEW: setVisibility, setCategory, snapshot/restore, importedOverrides reattach
    ├── criteria.ts          # NEW per 04-AI-SPEC.md §3
    ├── keywordRules.ts      # NEW: add, replace, delete, list, applyToStored, countStored
    ├── hiddenReasons.ts     # NEW: reasonsFor(ids), countHiddenToday
    ├── ingestRules.ts       # NEW: called by insertArticles inside its tx: keyword hits + override reattach
    └── retention.ts         # NEW: purge({ now })
src/services/
├── analysis/runCriterionPass.ts   # per 04-AI-SPEC.md §4
├── filters/                 # overrides.ts, keywordRules.ts, backup.ts (export/import), holdPolicy.ts, retention.ts (daily gate)
src/platform/filePicker.ts   # pickOpmlFile → generic pickFile({ types }) + pickBackupFile
src/ui/
├── components/ReadingRow.tsx        # extracted from ReadingList.tsx (356 lines)
├── reader/{ReaderCategoryLine,ReaderFilterNotice,CategorySheet}.tsx   # extracted/new (Reader.tsx is 618 lines)
├── pages/Filters.tsx + filters/{CriteriaSection,KeywordRulesSection,HoldBackSection}.tsx   # one section per file: parallel jobs never touch the same file
└── strings/                 # en.ts (509 lines) split by feature, composed back into `en`
```

### Pattern 1: One migration, additive only

**What:** a single `0016` migration generated by `npm run db:generate`. Existing installs have empty `criteria`, `criterion_matches` and `article_override` (nothing writes them yet: AGENTS.md Status), so there is no data to convert.

```
ALTER TABLE criteria ADD backfill_at integer;                                   -- 04-AI-SPEC.md §4
CREATE INDEX idx_criterion_matches_criterion ON criterion_matches (criterion_id); -- status counts and edit/delete deletes; the PK (article_id, criterion_id) cannot serve criterion-only lookups
CREATE TABLE keyword_rules (
  id integer PRIMARY KEY, text text NOT NULL, text_key text NOT NULL,
  feed_id integer REFERENCES feeds(id) ON DELETE CASCADE,                      -- NULL = all feeds
  created_at integer NOT NULL);
CREATE TABLE article_keyword_hits (
  article_id integer NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  rule_id integer NOT NULL REFERENCES keyword_rules(id) ON DELETE CASCADE,
  created_at integer NOT NULL, PRIMARY KEY (article_id, rule_id));
CREATE INDEX idx_keyword_hits_rule ON article_keyword_hits (rule_id);
CREATE TABLE imported_overrides (                                              -- D-18: overrides for articles not on the phone
  link text PRIMARY KEY, visibility text, category_key text, created_at integer NOT NULL);
```

- **Duplicates** (same `text_key` and same scope) are checked in the repository inside the serialized transaction, not by a `UNIQUE`: SQLite treats NULL `feed_id` values as distinct, and the fix is an expression index that drizzle-kit writes wrongly (AGENTS.md). `text_key = visibleText(text).normalize('NFC').toLocaleLowerCase()` [ASSUMED: case-insensitive duplicates; UI-SPEC says only "same text after trimming and collapsing spaces"].
- **`article_keyword_hits` shows the rule's own text** ("Keyword: {word}" joins `keyword_rules.text`), so no matched-surface text is stored.
- A rule scoped to a feed: `removeFeed` leaves a **tombstone feed row** when saved articles remain, so the `ON DELETE CASCADE` on `feed_id` does not fire for it [VERIFIED: src/data/repos/feeds.ts:320-358: "When saved ones remain, the row stays as a tombstone"]. `removeFeed`'s transaction must also `DELETE FROM keyword_rules WHERE feed_id = ?` (UI-SPEC open point 8).
- Add a migration test next to the existing `pragma_table_info` checks in `tests/data/migrate.test.ts`.

### Pattern 2: The list-query shape (one predicate module, one scope argument)

**Verified starting point.** `notFiltered` today (`src/data/repos/articles.ts:123-149`) is, verbatim: "`notExists(override('force_hide')), or(exists(override('force_show')), notExists(matchesActiveCriterion))`", with `override = (visibility: 'force_show' | 'force_hide')`, and `matchesActiveCriterion` requiring `criterionMatches.matched = 1`, `criteria.enabled = 1` and `criteria.deletedAt IS NULL`. `criteria.enabled` is an `integer` (default 1), not a boolean. Saved view skips the predicate (`listWhere`, lines 233-235).

Move it and the view and `listWhere` helpers to `listPredicates.ts` (a behaviour-neutral first commit; the 1,378 existing tests are the safety net) and extend:

```typescript
export type ListScope = { now: number; holdPending: boolean };

// Hidden: force_hide wins; else no force_show and a live criterion match or a keyword hit.
export const isHidden = (db) => or(exists(override(db, 'force_hide')),
  and(notExists(override(db, 'force_show')), or(exists(matchesActiveCriterion(db)), exists(keywordHit(db)))));

// Pending = what runAnalysis would still send, plus the waits it skips: no classification, fewer than
// MAX_ATTEMPTS attempts, not older than MAX_ANALYSIS_AGE_MS, followed feed, and no override of any kind.
export const isPending = (db, now) => and(notExists(classification(db)), attemptsBelowMax(db), gte(sortKey, now - MAX_ANALYSIS_AGE_MS), notExists(anyOverride(db)));

// What All, category and feed views show: not hidden, followed, and (hold-back on) not pending.
export const visible = (db, { now, holdPending }) => and(not(isHidden(db)), ofFollowedFeed(db), holdPending ? not(isPending(db, now)) : undefined);
```

- **Views.** Extend `ArticleView` with `{ kind: 'filtered' }` and `{ kind: 'awaiting' }`. Filtered = `isHidden` and followed and `sortKey >= now - 7 d`; Awaiting = `isPending` and `not(isHidden)` and followed. Both keep the sort-key index order. Touch every switch over `view.kind`: `viewPredicate`, `viewKey` (`readingListQuery.ts`), `listPath`/`readerPath` (`tabBar.ts`: `filtered` → `/list`, `awaiting` → `/list/awaiting`), `isSameView` (`readerContext.ts`). Saved keeps ignoring filters (existing test "lists filtered saved articles").
- **Scope plumbing.** `visible` is built once today in `createArticleRepo` (`const visible = and(notFiltered(db), ofFollowedFeed(db))`, line 251). It becomes a per-call argument for `listVisible`, `neighbor`, `countUnread`, `unreadCountsByFeed`, `categoryCounts` and `markAllRead`, so Mark all as read and Next/Prev cannot touch held rows. `ReaderContext` (`readerContext.ts`) gains `scope`. The scope is captured **when a list loads**, next to `since`, not read reactively (UI-SPEC F-4: released articles join "at its next load").
- **Effective category.** Left-join `article_override` (a PK lookup per row, keeps index order) and select `COALESCE(article_override.category_key, article_classification.category_key)` as `category_key`; change the category view predicate to `or(overrideHasCategory(X), and(notExists(overrideHasAnyCategory), classificationHasCategory(X)))`; group `categoryCounts` by the same expression; `getArticle.categoryKey` likewise. The AI never writes the override, so re-analysis cannot clear it (D-08).
- **Reasons** are a second query for the page's ids, not part of the keyset query: `reasonsFor(ids)` returns, per article, `manual | keyword(rule text) | criteria[(text, reason)]` in the UI-SPEC priority order (manual, keyword, then criteria oldest first). Rows and the reader both call it; `ReadingListRow` gains an optional `hidden` field so the cache patch helpers stay valid.
- **Badge.** `hiddenAt = MIN(force_hide.created_at, hit.created_at, matched verdict.evaluated_at)` over the article's current reasons, each `COALESCE`d to a large number because SQLite `MIN(a, b)` returns NULL when any argument is NULL. `countHiddenToday(startOfLocalDay, now)` counts `isHidden` articles in the Filtered window with `hiddenAt >= startOfLocalDay`. A restore (force_show) removes the article from `isHidden`, so the badge falls by itself.
- **Index and plan.** Every new predicate is a correlated lookup on a primary key (`article_override`, `article_classification`, `analysis_state`, `article_keyword_hits (article_id, rule_id)`, `criterion_matches (article_id, criterion_id)`), so `idx_articles_sort_key` still drives the order. Extend the `EXPLAIN QUERY PLAN` tests at `tests/data/articles-repo.test.ts` (the `USE TEMP B-TREE FOR ORDER BY` assertions, lines ~1489-1565 pattern) to the Filtered, Awaiting, hold-back-on and effective-category queries.

### Pattern 3: Overrides repository with exact-state undo

`createArticleOverrideRepo` (new `repos/overrides.ts`), all writes via `serialized`:

- `get(id)` returns the row or `null` (the snapshot). `restore(id, snapshot)` re-creates exactly that row, or deletes the row when the snapshot was `null`: this gives Undo "exactly the previous state, including no override" (UI-SPEC F-3).
- `setVisibility(id, 'force_hide' | 'force_show' | null, now)` upserts, **sets `created_at = now` on every visibility change** (it is the hide time used by the badge) and leaves `category_key` alone; `setCategory(id, key | null, now)` upserts and **leaves `created_at` alone**. A row with both columns null is deleted.
- `article_override.visibility` is nullable `text` with no enum in `schema.ts`; the only values in code are `'force_show'` and `'force_hide'` (`articles.ts:126`). Validate with a zod enum at the service boundary and on import.
- The override survives everything except article deletion (retention cascade): ingest never updates `articles`, and the analysis repo writes only classification and state.
- The UI removes a row from every cached list at once (a new `removeArticlesFromLists` in `readingListCache.ts`; today's helpers only patch), refreshes chip counts and the badge, and shows the toast through `useAppToast` with `anchor: TAB_BAR_ID` and `action: { text: strings.common.undo, handler }` (5000 ms with an action) exactly as `ListMenu.markAllRead` does.

### Pattern 4: Whole-word Unicode keyword matching

Use a regex built from the escaped keyword, case-insensitive and Unicode (`iu`). A "word character" is a letter, number, mark or underscore **that is not in a no-space script**; this makes a Latin keyword match inside CJK or Thai text and gives D-10's substring fallback for a keyword that itself is in such a script. Verified in Node 26.8.1 (scratchpad run): "Trump" matches `Trump’s` and `トランプ氏 Trump氏が`, not `trumpet`; Arabic and accented keywords match whole words only; a 200,000-character hostile text takes under 1 ms.

```typescript
// src/core/filters/keywordMatch.ts (design; the boundary expression was run, the module was not)
const NO_SPACE = String.raw`\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}`;
const WORD = String.raw`(?![${NO_SPACE}])[\p{L}\p{N}\p{M}_]`;           // neighbours in no-space scripts never block a match
const EDGE = /^[\p{L}\p{N}]/u;                                           // add a boundary only where the keyword edge is a word character ("C++", "#metoo" keep their symbol edge)
const escape = (part: string) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function compileKeyword(raw: string): RegExp {
  const keyword = visibleText(raw).normalize('NFC');                    // same cleaning as criteria; phrases keep single spaces
  const body = keyword.split(' ').map(escape).join(String.raw`\s+`);
  const before = EDGE.test(keyword) ? `(?<!${WORD})` : '';
  const after = EDGE.test([...keyword].at(-1) ?? '') ? `(?!${WORD})` : '';
  return new RegExp(`${before}${body}${after}`, 'iu');
}
// Search text: title + plainText(summary), both NFC. plainText is exported from src/core/feed/parse.ts (line 49) but not from src/core/index.ts: export it.
```

- **Search text must be plain text.** `articles.summary` is untrusted raw feed HTML ("Untrusted raw HTML from the feed", `schema.ts`), while titles are already `plainText`. Matching raw HTML would hit tag names, attributes and URLs ("img", "href"). Use `plainText(summary)`; cap the string length (for example 20,000 code points) so a hostile summary cannot slow ingest.
- **Existing code already needs these regex features at load time** (`payload.ts` declares `/[\p{Cc}\p{Cf}\p{Co}\p{Default_Ignorable_Code_Point}]/gu` at module scope), and Capacitor's default minimum WebView is 60 (`Bridge.java:105`: `DEFAULT_ANDROID_WEBVIEW_VERSION = 60`) while the Vite build targets modern engines; the matcher adds lookbehind and `\p{Script=…}`, which any WebView able to load the current bundle supports [ASSUMED: not tested on a device].
- **Known limits to document in the editor help, not fix:** case folding is the engine's simple folding (no "ß" = "SS", no Turkish dotless "ı"), and accents are significant ("café" ≠ "cafe"). D-10 asks for case-insensitive only.
- **No ReDoS:** the pattern is literal text between two fixed lookarounds; users supply no regex syntax (all metacharacters escaped). Test with a long hostile title and an all-metacharacter keyword.

### Pattern 5: Ingest hook and applying a rule to stored articles

`insertArticles(tx, feedId, items, now)` is the **single insert choke point** for both `insertWithArticles` (add feed) and `insertNewArticleIds` (refresh) [VERIFIED: src/data/repos/feeds.ts:63-123 and 162-188]. Add `applyIngestRules(tx, feedId, freshItems, ids)` in a new module and call it at the end of `insertArticles`, **inside the same transaction**, so an article is never visible before its keyword hit exists. It does two things: loads the (at most 50) rules whose scope is all feeds or this feed and inserts hits; and reattaches imported overrides (below).

- **Saving or editing a rule:** one serialized transaction that inserts (or replaces) the rule and scans stored articles by keyset chunks of about 200 rows (`id, title, summary`), inserting hits in chunks of 50 (3 parameters per row). Cap the scan at the newest 5,000 articles [ASSUMED] and say so in a test; PITFALLS.md recommends testing a seeded 20k-article database. The editor's live count runs the same scan without writing, after the 1 s pause the UI-SPEC specifies. Edit = delete the rule row (hits cascade) and insert a new one.
- **Deleting a rule** deletes the row; hits cascade; the articles return at the next load.
- **Main call:** keyword-hit articles are excluded from verdicts per D-12 and `04-AI-SPEC.md` §4 open item 5 (a batch of only hits is sent with no criteria; in a mixed batch the hit's verdicts are discarded). Note `runAnalysis` groups same-link articles from different feeds into one request item (`groupWindow`); a rule scoped to one feed hits only some members, so discard verdicts **per member**, not per item.

### Pattern 6: Retention (BG-05), cascades and the foreign-key setting

- **Foreign keys are on in both runtimes.** Android: the plugin calls `_db.setForeignKeyConstraintsEnabled(true)` right after opening [VERIFIED: node_modules/@capacitor-community/sqlite/android/src/main/java/com/getcapacitor/community/database/sqlite/SQLite/Database.java:276-286, "set the Foreign Key Pragma ON"]. Tests: better-sqlite3 is compiled with `'SQLITE_DEFAULT_FOREIGN_KEYS=1'` [VERIFIED: node_modules/better-sqlite3/deps/defines.gypi:14]. The app never issues `PRAGMA foreign_keys` itself (grep of `src` found none), so a plugin upgrade is the only way this could change: add a cascade test through `createTestDatabase` for every dependent table, and a device check (Validation Architecture, manual).
- **What a delete cascades to:** `article_classification`, `analysis_state`, `article_content`, `article_override`, `criterion_matches` (article side), and the new `article_keyword_hits`, all `ON DELETE CASCADE` on `article_id` [VERIFIED: migrations 0000 and 0001 `FOREIGN KEY (article_id) REFERENCES articles(id) ON DELETE cascade`]. `criterion_matches.criterion_id → criteria(id)` is `ON DELETE no action`: criteria are only ever tombstoned (`deleted_at`), never deleted, so cleanup of articles never conflicts with it.
- **Repository `retention.purge({ now })`**, one `serialized` transaction per bounded chunk (delete by id chunks of 500, as `markAllRead` does with `IDS_PER_UPDATE`, so a large delete does not hold the queue for long): delete articles with `is_starred = 0` and either (a) `isHidden` and `sortKey < now - 7 d` or (b) `is_read = 1` and `sortKey < now - 30 d`; then delete `imported_overrides` older than 30 days [ASSUMED age]. Reuse the shared `isHidden` predicate, never a copy. **`is_starred = 0` is part of every delete** ("Saved articles are never removed").
- **Includes removed-feed articles?** Unsaved articles of removed feeds are already deleted by `removeFeed` / `pruneRemovedFeeds`; the purge need not special-case them.
- **Schedule.** A Preferences key (for example `retention.lastRunAt`) and a pure `shouldRunRetention(last, now)` shaped like `shouldAutoRefresh` ("due when no run is recorded, the last is more than 24 h old, or it lies in the future") [VERIFIED: src/services/feeds/autoRefresh.ts]. Run it from `AppShell`'s existing cold-start / `onResume` effects (a second effect beside the auto-refresh one), single-flight, **before** the refresh so it never deletes what the refresh just added. It is silent (no UI) and needs no background work.
- **Which clock.** Use the article's sort key (`COALESCE(published_at, fetched_at)`) for both windows: it matches D-03, `04-AI-SPEC.md`'s candidate predicate and the Filtered window, and the existing index serves it (Open Question 3).

### Pattern 7: Backup file (DATA-03): picker, export, zod schema, merge

- **Reuse the OPML path.** Export: build text, `writeCacheFile(fileName, text)` (writes only under `Directory.Cache` `exports/`, the only folder the FileProvider grants), then `shareFile` with the dialog title (`useOpmlExport` pattern; failures toast with `anchor: TAB_BAR_ID`). **Two changes needed in `src/platform`:** `writeCacheFile` returns `data:text/x-opml;charset=utf-8,…` in the browser, hard-coded [VERIFIED: src/platform/files.ts], so give it a `mimeType` argument; and `pickOpmlFile` hard-codes `OPML_TYPES` [VERIFIED: src/platform/filePicker.ts], so generalise it to `pickFile({ types })` with a `pickBackupFile` wrapper (types `application/json` plus `text/plain` and `application/octet-stream` fallbacks, as OPML does for `.opml`; the parser rejects anything else) [ASSUMED: Android MIME for `.json` varies by provider].
- **Size cap.** The picker reads the whole file as base64 (`readData: true`) before any check, the same exposure the OPML import already accepts (`OPML_MAX_BYTES = 2 * 1024 * 1024`, checked on the bytes after reading) [VERIFIED: src/core/opml/opml.ts:11,47]. Use the same 2 MiB cap for the backup, check `bytes.byteLength` first, decode with `new TextDecoder('utf-8', { fatal: true })`, strip a BOM, `JSON.parse` in `try/catch`.
- **Two-stage zod parse.** Stage 1 reads only `{ format: 'feed-reader-backup', version: <int> }` with a loose object: a `version` above the app's gives `newer` before anything else is judged. Stage 2 is `z.strictObject` for that version (unknown keys reject the file, which also blocks `__proto__` smuggling). Proposed v1 shape (numbers marked [ASSUMED] are the planner's to confirm): `settings` (allow-list below), `criteria[]` (`text` ≤ 200 after cleaning, `enabled`, at most 100), `keywordRules[]` (`text` ≤ 50, `feedUrlKey` or `null`, at most 50), `overrides[]` (`url` ≤ 2048 and `http(s)` only, `visibility` enum or `null`, `categoryKey` from `CATEGORY_KEYS` or `null`, at most 5,000). `exportedAt` is informational.
- **Settings allow-list** (the planner's call per UI-SPEC open point 15): `readingList.order`, `readingList.unreadOnly`, `appearance.theme`, `reader.textSize`, `images.autoLoad` [VERIFIED keys: src/platform/preferences.ts], and the new show-unanalyzed setting. **Exclude `ai.dailyCap`** [ASSUMED]: it is a spend control, and a file from anywhere that raises it is a cheap social-engineering lever; also exclude backend, connection, consent, pause, setup-dismissed and refresh stamps. Each imported setting is re-validated with the same function the Preferences getter uses (theme in `light|dark|system`, text size 0 to 4).
- **Feed-scoped rules** are exported by `feedUrlKey`, never by id (feeds are not in the file: UI-SPEC says so). On import, a scoped rule whose feed is not followed on this phone is **skipped and counted** with the duplicates; never widen it to "all feeds".
- **Merge (D-17):** compute the plan first (what is new, what duplicates, what settings differ), show the review (counts and setting names only, UI-SPEC F-10), then apply in **one `serialized` transaction**: criteria through the repository's `add` (so the 10-enabled limit is re-checked in the transaction; over-limit criteria are added disabled), rules through `keywordRules.add` plus a stored-article scan, overrides by link: update `article_override` for every stored article with that link (`idx_articles_link`), and insert the rest into `imported_overrides`. `insertArticles` consumes `imported_overrides` (one `INSERT … SELECT` joining new article ids to `imported_overrides.link`, then delete the matched rows) so a returning article reattaches (D-18). A failure rolls everything back (UI-SPEC F-9).
- **Round trip test** (ROADMAP criterion 3): export, wipe, import, assert criteria, rules, overrides and settings equal; and a re-import is "Nothing new".

### Pattern 8: W1 (country codes) is a small, separate job that must precede DATA-03

`03-SECURITY.md` W1 says country codes are not validated at the service or send boundary and "Add a check before building any settings or JSON import". `ISO_COUNTRIES` and the private `COUNTRIES` set already exist in `src/core/feed/sourceCountry.ts`; only `known()` (private, line 49) checks them. Export `isCountryCode(value): value is string` from there (and `src/core/index.ts`) and apply it at: `setFeedSourceCountry` (`src/services/feeds/index.ts:113`, throw or ignore), the repo writers `setSourceCountry` / `setSuggestedCountry` / `insertFeeds` / `insertWithArticles` (`src/data/repos/feeds.ts:250-257`), and `toPromptInput` (`payload.ts`: drop a non-code instead of sending it, so a hostile value can never enter a prompt). The backup file in this phase does not carry feeds, so the file itself cannot inject a country, but the finding names the settings-import path as the trigger and the next phase to add feed import would hit it. Tests: invalid codes rejected at each boundary; `payload.test.ts` gains a hostile-country case. Update the AGENTS.md rule about feed writers.

### Pattern 9: Cutting the phase into factory jobs

The factory builds **one requirement per job** from the GSD plans; a job's spec reads the plans naming its requirement, and items without an ID are allowed as plain jobs (`.claude/skills/factory/SKILL.md`). Parallel jobs run in separate worktrees, so the main risk is merge conflicts in a few crowded files. Today: `articles.ts` 505 lines, `analysis.ts` 510, `Reader.tsx` 618, `FeedSettings.tsx` 492, `ReadingList.tsx` 356, `AiAnalysis.tsx` 338, `strings/en.ts` 509, `services/analysis/index.ts` 306 (`wc -l` this session). Hence plain jobs first.

| Job | Req | Scope (acceptance in one line) | After | Parallel with |
|-----|-----|--------------------------------|-------|---------------|
| J00 | (plain) W1 | `isCountryCode` at every boundary; hostile-country tests | none | everything |
| J01 | (plain) split | Behaviour-neutral: `listPredicates.ts` out of `articles.ts`; `ReadingRow.tsx` out of `ReadingList.tsx`; Reader category line out of `Reader.tsx`; `en.ts` split by feature. All 1,378 tests green, no UI change | none | J00, J02, J03 |
| J02 | (plain) verdict slot | `04-AI-SPEC.md` §4 changes 1 to 3: request shapes, `analyze(articles, criteria)`, `validateItems` third argument, 80-code-point `cleanReason`, verdicts saved with the category in one transaction, consent 2, `MIN_DAILY_CAP` 25,000, `maxOutputTokensFor`, fake provider, `criteria` repo (add / replace / delete / enable, limits in the transaction), migration 0016 | none | J00, J01, J03 |
| J03 | (plain) eval data | `AI-SPEC` F0 fixtures + `filterDataset.ts` loader + offline validator test (data only) | none | everything |
| FILT-05 | FILT-05 | Overrides repo + service, row swipe Hide, reader Hide button, undo toast, `removeArticlesFromLists`; the Phase 3 predicate already hides `force_hide` | J01 | J02, J00 |
| FILT-01 | FILT-01 | Settings Filters entry + route + page shell with `CriteriaSection`, criterion editor without preview, delete confirmation, disclosure line | J02 | FILT-05 |
| FILT-02 | FILT-02 | `ArticleView` `filtered`, `isHidden`, Filtered chip + view + empty states, chip row with AI off, route/`listPath`, hidden-by-criterion proven with fixtures through J02 | J01, FILT-05 | FILT-01 |
| FILT-06 | FILT-06 | `effectiveCategory` in list, counts, category view and reader; `CategorySheet`; undo | J01, FILT-05 | FILT-02 |
| FILT-10 | FILT-10 | `countHiddenToday`, badge, accessible names | FILT-02 | FILT-03/04/07 |
| FILT-03 | FILT-03 | `reasonsFor`, `FilteredReasonLine`, 112 px row budget | FILT-02, FILT-05 | FILT-10/04 |
| FILT-04 | FILT-04 | Not a match: Filtered-row swipe, reader notice button entry point, undo; override wins over later verdicts | FILT-02, FILT-05 | FILT-03 |
| FILT-07 | FILT-07 | Toggle on `CriterionRow`, limit toast, `HoldBackSection` not included | FILT-01 | FILT-12 |
| FILT-12 | FILT-12 | Migration tables, matcher, ingest hook, rule editor, feed scope picker, `removeFeed` rule cleanup, hits in `isHidden`, `KeywordRulesSection` | FILT-01, FILT-02 | FILT-07, FILT-11 |
| FILT-11 | FILT-11 | `isPending`, `ListScope`, hold policy service, `known` status flag, Awaiting route/list/banner, `HoldBackSection`, AGENTS.md rule rewrite | FILT-02 | FILT-12, FILT-09 |
| FILT-09 | FILT-09 | `PASS_PROMPT`, `evaluate`, `validatePassItems`, `estimatePassTokens`, in-memory preview, preview UI and save-keeps-results | FILT-01, J02 | FILT-11, FILT-12 |
| BG-05 | BG-05 | `retention.purge`, daily gate, AppShell hook, AGENTS.md deleter rule; **tombstone decision first** | FILT-02, Open Question 1 | FILT-09 |
| READ-06 | READ-06 | `ReaderFilterNotice`, header button toggle | FILT-03, FILT-04, FILT-05 | FILT-08 |
| FILT-08 | FILT-08 | `runCriterionPass`, controller sequencing, confirmation alert, Check now, waiting banner, status lines | FILT-09, FILT-07 | READ-06 |
| DATA-03 | DATA-03 | `backupFile.ts`, export, import review, `imported_overrides`, picker/MIME generalisation | J00, FILT-01, FILT-12, FILT-04/05/06, FILT-11 | AI-08 |
| AI-08 | AI-08 | `filterScoring`, `filterGate`, `filterHarness`, `filter.eval.ts`, F1 fixtures, runbook, ROADMAP criterion 5 reword | J02, J03, FILT-09 | DATA-03 |

- **AI-02** stays unticked: its filtering half is proven by the gate, which D-22 puts on Phase 6.
- **Section files** (`CriteriaSection`, `KeywordRulesSection`, `HoldBackSection`) let FILT-07, FILT-12, FILT-11 and FILT-08 run in parallel without touching the same file; `Filters.tsx` only composes them and is owned by FILT-01.
- A plan per requirement keeps tasks small, but a requirement's tasks must not exceed what one job can build; where a requirement above is large (FILT-02, FILT-12, DATA-03) put the pure core and repository tasks first so the UI task can be reviewed separately.
- The ROADMAP criterion 5 wording (D-22) is a `.planning/` edit for the orchestrator at planning, not a job.

### Anti-Patterns to Avoid
- **Computing keyword matches in JS per page of rows:** breaks keyset paging and counts. Use the hits table.
- **A second copy of the hidden predicate** in cleanup, counts or the Filtered view: always import `isHidden` (a copy that drifts deletes or hides the wrong rows).
- **Starting the pass from a save handler:** two loops pay twice (`04-AI-SPEC.md` §4 "Mistake to avoid"); the controller's `run` composes `runAnalysis` then `runCriterionPass`.
- **Reading `currentAnalysisStatus()` reactively to decide `holdPending`:** rows would appear or vanish under the finger (UI-SPEC F-4) and the first list load races the controller (Pitfall 2).
- **Deleting articles outside `retention.ts`, `removeFeed`, `pruneRemovedFeeds`**, and `sql.raw` anywhere outside migrations (T-03-45).

## Don't Hand-Roll

| Problem | Don't build | Use instead | Why |
|---------|-------------|-------------|-----|
| Cascade cleanup | Manual per-table deletes | `ON DELETE CASCADE` + `DELETE FROM articles` | FKs are on (Pattern 6); one delete cannot leave orphans |
| Duplicate-safe writes | Select-then-insert in JS across calls | `onConflictDoNothing()` + the single write queue | Existing repo idiom; first verdict wins (`04-AI-SPEC.md` pitfall 7) |
| Control/hidden-character cleaning | A new sanitizer | `visibleText` and `truncate` (`payload.ts`) | Already tested; code-point safe; shared by prompts and rules |
| HTML to text for summaries | Regex stripper | `plainText` (`parse.ts`) | Handles hidden markup and entities consistently with titles |
| Unicode word segmentation | `Intl.Segmenter` or a custom tokenizer | The Pattern 4 regex | Deterministic, no ICU dependence, runs in the runner bundle |
| Token estimates for the confirmation | A second estimator | `requestEstimate(shape)` / `estimatePassTokens` | One function books and announces (`04-AI-SPEC.md` §4) |
| File I/O for export/import | New plugin calls | `writeCacheFile`, `shareFile`, `pickFile` in `src/platform` | Rules restrict plugin imports; FileProvider grants only `exports/` |
| Backup validation | Hand checks | `z.strictObject` two-stage parse | Hostile-file hardening is the point (D-19) |
| Undo | Re-deriving old state | Snapshot from `overrides.get`, restore exactly | "No override" must come back as no row |

**Key insight:** the risky parts of this phase (what is hidden, what is deleted, what is imported) must each have exactly one definition in code. Every bug found by reasoning below came from two code paths defining the same thing twice.

## Common Pitfalls

### Pitfall 1: Held-forever articles (hold-back must match the analysis queue)
**What goes wrong:** an unclassified article older than 72 hours is never sent for analysis, so if "pending" is simply "no classification row" it is held for ever.
**Why:** `MAX_ANALYSIS_AGE_MS = 72 * 60 * 60 * 1000` [VERIFIED: src/data/repos/analysis.ts:37] and `pending()` also requires attempts `< MAX_ATTEMPTS` (`= 3`, line 32), followed feed and `next_attempt_at` null or due. Fixture feeds and newly added feeds with old items hit this immediately.
**How to avoid:** `isPending` repeats `recentEnough` and the attempts rule; unlike `pending()` it **ignores `next_attempt_at`** (a waiting article is still held) and the banner count must use a new `countAwaiting(now)`, not `countPending` (which excludes waits [VERIFIED: analysis.ts:406-423]). Exempt articles with any override row (user acted on them) [ASSUMED]. A test seeds an old unclassified article and asserts it is visible, not held, not counted.
**Warning signs:** a banner count that never reaches zero with analysis idle.

### Pitfall 2: Hold-back races the controller and the status
**What goes wrong:** at cold start `currentAnalysisStatus()` is `{ condition: 'off' }` until the controller's first `publish` [VERIFIED: status.ts, `let current … condition: 'off'`], so the first list load would show pending articles that should be held, or, reading reactively, change under the finger.
**How to avoid:** a `holdPolicy` service function derives `holdPending` from `{ setting on, backend own-key, status known, condition not in the paused set }`; add a `known` flag to the published status and have list queries wait for it (with the plain reader, `backend none`, publishing at once); the paused set already exists as `PAUSED_CONDITIONS` in `Settings.tsx` (`consent, missing-key, auth, quota, bad-request, redirect, bad-address, unusable, cap, offline`), so move it into `status.ts` and reuse it. `retry-later` is **not** in it: during a provider hold, articles stay held (D-14, no time-limit release; UI-SPEC pause reasons omit it). The scope is captured at list load. Playwright specs must seed the analysis state before load, as `category.spec.ts` does (`turnOnAnalysis`).

### Pitfall 3: "Not checked yet" and the pass must share one predicate
**What goes wrong:** `04-AI-SPEC.md` §4 makes pass candidates require an `article_classification` row. Articles 72 hours to 7 days old that were never analyzed have none, so if the status line's unchecked count omits that condition it counts articles the pass will never take, and "Check now" never clears.
**How to avoid:** one function `candidateArticles(criterion, { count | list })` used by the confirmation, the pass, the status line and Check now. Recommended: keep the classification condition as specified (fail open: such articles stay visible and unchecked) and state it in the Filters help; see Open Question 6 for the alternative. Also exclude articles with an override and keyword hits (spec), and bound the window `[backfill_at - 7 d, backfill_at]`.

### Pitfall 4: The Filtered window and "old" hides
**What goes wrong:** with the article-age clock a manual or keyword hide of an article older than 7 days leaves it hidden yet outside the Filtered view, and the next cleanup deletes it.
**How to avoid / accept:** this is the recommended behaviour (Open Question 3). The Undo toast is the only recovery, and the keyword editor's "Would hide N stored articles" and `savedHid` toast set the expectation. Document it in the plan so a reviewer does not file it as a bug.

### Pitfall 5: An override must beat every writer, including import and the pass
**What goes wrong:** the pass or the preview re-evaluates a restored article and a later list hides it; import overwrites a restored article.
**How to avoid:** `isHidden` reads `force_show` first (Pattern 2), the pass and preview skip articles with an override (`04-AI-SPEC.md` §4), import updates overrides only by explicit link match and never deletes. Test matrix: restore then add criterion, restore then re-analysis, restore then import with `force_hide` for the same link (decision: the file's value replaces, since the user chose to import; the review counts it under "choices on articles"; confirm with the owner).

### Pitfall 6: Category override lives in four read paths
**What goes wrong:** only the reader shows the chosen category; chips, the category view and the row tag keep the AI's.
**How to avoid:** one `effectiveCategory` SQL expression used by `listVisible`, `categoryCounts`, the category `viewPredicate` and `getArticle`; tests per path. `AppShell` patches `categoryKey` from analysis `saved` events into cached rows; a patch must not overwrite an override (skip rows whose article has one, or patch only when the effective value changed).

### Pitfall 7: Rule scope on removed feeds and same-link groups
**What goes wrong:** rules scoped to a removed (tombstoned) feed stay; a same-link item in two feeds is hit for one member only and the verdict is discarded for the wrong one.
**How to avoid:** Pattern 1 (`removeFeed` deletes its rules), Pattern 5 (discard per member). Tests for both.

### Pitfall 8: Matching text includes markup, or is unbounded
**How to avoid:** `plainText(summary)` and a length cap (Pattern 4). Test a summary that contains `<img alt="trump">` and the keyword "img".

### Pitfall 9: Reason and criterion text are untrusted and long
**What goes wrong:** a reason with an emoji pair cut by `reason.slice(0, 120)` leaves a lone surrogate [VERIFIED: src/core/analysis/schema.ts:12 `const MAX_REASON_CHARS = 120;` and the `Item` transform `reason: verdict.data.reason.slice(0, MAX_REASON_CHARS)`]. `04-AI-SPEC.md` pitfall 3 already assigns the fix (`truncate`, 80). The row must render reason and criterion as a React text node with `dir="auto"` (UI-SPEC F-11), never in a toast title, alert title or route.

### Pitfall 10: Cleanup lets deleted articles come back (needs an owner decision)
**What goes wrong:** `insertArticles` computes `known` from the feed's existing identity keys and inserts every other item [VERIFIED: src/data/repos/feeds.ts:63-92 "`const fresh = firstPerKey(items).filter((item) => !known.has(item.identityKey))`"]. Slow feeds (blogs, long-lived entries) keep returning items for months. After cleanup, the next refresh re-inserts each deleted item as a **new unread article**. For the 30-day rule the user sees old read items return as unread (their sort key is old, so they sit at the bottom, but they count as unread in chips). For the 7-day filtered rule an AI-hidden article returns **unfiltered**: its sort key is older than 72 hours so it is never analyzed (pitfall 1), and it has no verdict. Keyword-hit articles are re-hidden at ingest and deleted again at the next cleanup (churn, invisible).
**Evidence the project expected this:** `.planning/research/ARCHITECTURE.md` lists "Tombstones stop pruned items from coming back and being re-analyzed" among its design principles and "`seen_items` tombstones" for 50 to 200 feeds. D-16 ("treated as new") and the Deferred "tombstone for overrides" were decided about overrides, not about this loop.
**Recommended fix (minimal, consistent with D-16's "deletes everything about the article"):** a `purged_articles (feed_id, identity_key, purged_at, PRIMARY KEY (feed_id, identity_key))` table, `ON DELETE CASCADE` from `feeds`; `retention.purge` inserts the keys of the articles it deletes in the same transaction; `insertArticles` adds those keys to `known`; keys are pruned after 90 days [ASSUMED]. It stores no content, classification, verdict or override, so D-16's list of what goes still holds; only "treated as new" changes. The alternative (skip feed items older than the horizon at ingest) breaks the Phase 1 fixtures, which are dated January 2026 and rely on old dates. **Do not write the BG-05 plan until Open Question 1 is answered.**

### Pitfall 11: e2e tests and the clock
Fixture feeds are dated 5 to 7 January 2026 and `category.spec.ts` starts the page clock near them (`FIXTURE_CLOCK`) so articles are still within 72 hours. The Filtered window (7 days) and retention need the same treatment: use `page.clock` for fixture feeds, or build feeds dated from real time as `feedBody()` there does. Retention's daily gate stamps Preferences, so a fresh profile runs it once on an empty database; specs that test cleanup seed the stamp and the clock explicitly.

### Pitfall 12: Files already over 300 lines
Putting new logic in `articles.ts`, `analysis.ts`, `Reader.tsx`, `ReadingList.tsx`, `services/analysis/index.ts` or `en.ts` violates the repo rule and creates merge conflicts between parallel jobs. J01 exists to prevent this; builders add new modules instead (as the CONTEXT already says for `services/analysis/index.ts`).

## Code Examples

### Hidden / pending / visible (design, extending the verified `notFiltered`)
See Pattern 2. The existing correlated-subquery helpers (`override`, `matchesActiveCriterion`, `ofFollowedFeed`, `viewClassification` alias) in `src/data/repos/articles.ts:123-193` are the template; add `keywordHit` as `SELECT 1 FROM article_keyword_hits WHERE article_id = articles.id`.

### Preview of the backup schema (design, not run)
```typescript
// src/core/filters/backupFile.ts
export const BACKUP_FORMAT = 'feed-reader-backup';
export const BACKUP_VERSION = 1;
export const BACKUP_MAX_BYTES = 2 * 1024 * 1024;                           // same as OPML_MAX_BYTES (src/core/opml/opml.ts:11)
const Header = z.looseObject({ format: z.literal(BACKUP_FORMAT), version: z.number().int().min(1) });
const BackupV1 = z.strictObject({
  format: z.literal(BACKUP_FORMAT), version: z.literal(1), exportedAt: z.number().int(),
  settings: z.strictObject({ /* allow-listed keys, each optional and validated */ }),
  criteria: z.array(z.strictObject({ text: z.string().min(1).max(200), enabled: z.boolean() })).max(100),
  keywordRules: z.array(z.strictObject({ text: z.string().min(1).max(50), feedUrlKey: z.string().max(2048).nullable() })).max(50),
  overrides: z.array(z.strictObject({
    url: z.string().max(2048).refine(isHttpUrl), visibility: z.enum(['force_show', 'force_hide']).nullable(),
    categoryKey: z.enum(CATEGORY_KEYS).nullable() })).max(5000),
});
export function parseBackup(bytes: Uint8Array): { ok: true; backup: BackupV1 } | { ok: false; error: 'too-large' | 'not-backup' | 'newer' | 'invalid' } { /* decode, header, then strict */ }
```
`z.strictObject` is already used in this repo [VERIFIED: evals/dataset.ts]; `z.looseObject` exists in zod 4 [ASSUMED: confirm against the installed 4.6.7 typings before use]. After parsing, run `visibleText` over each text, re-check non-empty and the limits, and drop nothing silently.

### Keyword matcher
See Pattern 4 (the boundary expression and its behaviour were run in Node 26.8.1; the module is design).

## State of the Art

| Old approach | Current approach | Impact |
|--------------|------------------|--------|
| Phase 3 list predicate (`notFiltered`, no hold-back, AI category only) | `isHidden` / `isPending` / `visible(scope)` + `effectiveCategory` | Same file split, one predicate per concept |
| Reserved verdict slot, never requested | Verdicts requested in the main call, one pass for backfill | `04-AI-SPEC.md` §3 to §4; J02 and FILT-09 |
| OPML-only import/export | OPML path generalised to a JSON backup | MIME and picker types become arguments |

**Deprecated/outdated:** the AGENTS.md sentences "Pending and failed articles stay visible" (FILT-11) and "Only … removeFeed and pruneRemovedFeeds delete articles" (BG-05).

## Assumptions Log

| # | Claim | Section | Risk if wrong |
|---|-------|---------|---------------|
| A1 | The article's sort key (not hide time) is the clock for the Filtered window and cleanup | Pattern 6, Pitfall 4 | A hide of an old article is unreviewable; hide-time clock would need a computed expression and a different cleanup rule |
| A2 | D-15's "filtered articles older than 7 days and read" is read as REQUIREMENTS BG-05 and ROADMAP read it: filtered older than 7 days regardless of read state; read unsaved older than 30 days | Pattern 6 | If "and read" binds to the filtered rule, unread filtered articles would stay for ever |
| A3 | A `purged_articles` tombstone (identity keys only, 90 days) is acceptable despite D-16's "treated as new" | Pitfall 10 | Without it, deleted articles return unfiltered or unread |
| A4 | Keyword scan covers the newest 5,000 stored articles; summary text capped at 20,000 code points | Pattern 5, 4 | Slow editor or an unhidden old article |
| A5 | Regex `\p{Script=…}` plus lookbehind runs in every WebView that loads the current bundle (device not tested) | Pattern 4 | Matcher throws at rule save on an old WebView |
| A6 | Thai, Lao, Khmer and Myanmar join Han, Hiragana and Katakana in the no-space fallback (D-10 names only Chinese and Japanese) | Pattern 4 | Rules in those scripts match only whole space-delimited words |
| A7 | Backup caps: 2 MiB, 100 criteria, 50 rules, 5,000 overrides, 2,048-character URLs | Pattern 7 | A legitimate large backup is rejected, or a hostile one is accepted |
| A8 | `ai.dailyCap` is excluded from the backup | Pattern 7 | A user expects the cap to travel |
| A9 | Articles with any override row are exempt from hold-back | Pitfall 1 | A user-recategorized held article stays invisible |
| A10 | Duplicate criteria and rules compare case-insensitively after NFC | Pattern 1 | "Sport" and "sport" both allowed |
| A11 | Android returns `application/json`, `text/plain` or `application/octet-stream` for `.json` files | Pattern 7 | A backup file is greyed out in the picker |
| A12 | `imported_overrides` rows are dropped after 30 days | Pattern 6 | Inert rows accumulate or vanish too soon (D-18 gives no age) |
| A13 | `z.looseObject` exists in the installed zod 4.6.x | Code Examples | Use `z.object` for the header stage instead |
| A14 | The Background Runner engine may lack `Intl.Segmenter`; only relevant to rejecting that option | Standard Stack | None for this phase |

## Open Questions

1. **Cleanup resurrects deleted articles (blocks BG-05 planning).**
   - Known: Pitfall 10, with code and the project's own `ARCHITECTURE.md` text.
   - Unclear: whether the owner accepts an identity-key tombstone (A3) or prefers another guard.
   - Recommendation: adopt `purged_articles`; keep D-16 for everything else. Ask in discuss-phase.
2. **Which D-15 reading is intended** (A2). Recommend the REQUIREMENTS/ROADMAP reading; confirm.
3. **Article-age clock for the Filtered window and cleanup (A1).** Recommended because it matches D-03 and the index; the cost is that manual or keyword hides of articles older than 7 days are unreviewable and deleted at the next cleanup. Confirm, or accept hide-time.
4. **What the import review shows.** `04-AI-SPEC.md` §4b says imported criteria text is "shown to the user in the import confirmation"; `04-UI-SPEC.md` F-10 says the review never lists criterion text, keywords or addresses. Imported criteria are enabled unless over the limit (UI-SPEC), so a hostile file adds a live criterion that hides new articles and sends its text to the provider. Contained by validation, `visibleText`, the 7-day review and the Filters page listing, but the specs conflict. Recommend following the approved UI-SPEC, listing the imported criteria on the Filters page right after import (the summary offers Open Filters), and adding a test that imported text is cleaned and length-capped. Confirm, or import criteria disabled.
5. **Pass coverage of articles never analyzed (older than 72 hours).** Recommend no (Pitfall 3, fail open, one stated limitation). The alternative widens the pass to unclassified articles at extra cost and gives them verdicts without categories.
6. **Carried from `04-AI-SPEC.md` §4 "Open items for the planner"** (payload scope, edit is replace, gaps via Check now, `MIN_DAILY_CAP` 25,000, partial D-12 saving) and §5 "Decisions for the product owner" (six items). Not re-researched here; the planner should confirm them with the owner together with items 1 to 5.
7. **AI-02's tick** waits for the live per-language run (Phase 6); the ROADMAP criterion 5 reword (D-22) is an orchestrator edit.

## Environment Availability

| Dependency | Required by | Available | Version | Fallback |
|------------|-------------|-----------|---------|----------|
| Node | Everything | yes | v26.8.1 (engines `>=22`) | — |
| npm | Scripts | yes | 11.19.0 | — |
| Vitest | Unit and repo tests | yes | 5.1.1; 78 files, 1,378 tests pass in 6.6 s | — |
| `tsc` | `npm run typecheck` | yes | clean at start | — |
| Playwright + Chromium | e2e | yes | 1.65.1, `chromium-1255` cached | — |
| `better-sqlite3` | Repo tests (FKs on by default) | yes | `^13.2.0` | — |
| Live AI provider keys | `eval:live` | not used by agents | — | Developer-only, owed to Phase 6; scripted providers in tests |
| Android toolchain / device | Device checks | not needed to build | — | Listed as manual checks below; no `android/` change in this phase |

**Missing dependencies with no fallback:** none for building. The live evaluation and device checks need the developer's keys and phone.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest 5.1.1 (node environment, `tests/**/*.test.ts`, `tests/e2e/**` excluded: `vite.config.ts` `test` block); Playwright 1.65.1 (`tests/e2e`, Desktop Chrome, `E2E_PORT`); live suite `vitest.eval.config.ts` (`evals/**/*.eval.ts`, 1 h timeout, `EVAL_LIVE=1`) |
| Config file | `vite.config.ts` (unit), `playwright.config.ts` (e2e; `ai.setupDismissed` pre-set), `vitest.eval.config.ts` (live) |
| Quick run command | `npx vitest run <test files>` (the whole unit suite takes about 7 s, so run it whole after every task) |
| Full suite command | `npm test && npm run typecheck && npm run build && npm run check:core && npm run lint -- <changed files>`; UI jobs add `E2E_PORT=<port> npm run e2e` |

Component tests do not exist (no jsdom, no `.test.tsx`): logic lives in pure `.ts` modules tested with Vitest; components are covered by Playwright against the dev-mode fake provider. Keep that split: put every decision (reason line choice, chip state, import plan) in a `.ts` function.

### Phase Requirements → Test Map

| Req | Behavior | Type | Automated command | File |
|-----|----------|------|-------------------|------|
| FILT-01 | Add, replace-on-edit, delete; 10-enabled limit inside the transaction; 200-char cleaning | unit (repo) | `npx vitest run tests/data/criteria-repo.test.ts` | ❌ Wave 0 |
| FILT-01 | Criteria section: add, edit, delete flow | e2e | `E2E_PORT=5191 npx playwright test tests/e2e/filters-criteria.spec.ts` | ❌ |
| FILT-02 | `isHidden` truth table (force_hide, force_show, criterion on/off/deleted, keyword); Filtered view window; EXPLAIN without temp sort | unit (repo) | `npx vitest run tests/data/articles-repo.test.ts tests/data/hidden-predicate.test.ts` | extend + ❌ |
| FILT-02 | Chip, view, empty states, AI-off row | e2e | `... tests/e2e/filtered.spec.ts` | ❌ |
| FILT-03 | `reasonsFor` priority, "+N" count, empty reason; row 112 px with reason line | unit + e2e | `npx vitest run tests/data/hidden-reasons.test.ts`; `tests/e2e/filtered.spec.ts` | ❌ |
| FILT-04 | Restore wins over later verdict, keyword, pass and import; Undo restores exact state | unit | `npx vitest run tests/data/overrides-repo.test.ts` | ❌ |
| FILT-05 | Hide sets `force_hide`, row leaves lists, Undo | unit + e2e | `... overrides-repo.test.ts`; `tests/e2e/hide-restore.spec.ts` | ❌ |
| FILT-06 | `effectiveCategory` in list, counts, category view, reader; survives `saveResults` | unit + e2e | `npx vitest run tests/data/category-override.test.ts` | ❌ |
| FILT-07 | Disabled criterion hides nothing and is sent in no request; enable limit | unit | `npx vitest run tests/data/criteria-repo.test.ts tests/services/analysis/runAnalysis.test.ts` | ❌ / extend |
| FILT-08 | Pass books via `usage.reserve`, resumes from `backfill_at`, ≤ confirmed spend, 2 strikes, never beside the main loop | unit (scripted provider) | `npx vitest run tests/services/analysis/runCriterionPass.test.ts` | ❌ |
| FILT-09 | `estimatePassTokens` = sum of bookings; preview keeps results; stale text drops them | unit | `npx vitest run tests/core/analysis/batching.test.ts tests/services/analysis/preview.test.ts` | extend + ❌ |
| FILT-10 | `countHiddenToday` across midnight, restore lowers it, 999+ | unit | `npx vitest run tests/data/hidden-reasons.test.ts` | ❌ |
| FILT-11 | `isPending` = `pending()` ∖ waits; hold on/off; released when paused; 72 h and failed articles visible; mark-all and Next/Prev respect scope | unit + e2e | `npx vitest run tests/data/pending-predicate.test.ts tests/services/filters/holdPolicy.test.ts`; `tests/e2e/awaiting.spec.ts` | ❌ |
| FILT-12 | Matcher table (trumpet, accents, Arabic, kana + Latin, phrase, metacharacters, long input); ingest hook; scope; removed feed; re-apply on edit | unit | `npx vitest run tests/core/filters/keywordMatch.test.ts tests/data/keyword-rules-repo.test.ts` | ❌ |
| AI-08 | Fixture schema and quotas; scoring; gate; harness on scripted providers | unit | `npx vitest run tests/evals/filterDataset.test.ts tests/evals/filterScoring.test.ts tests/evals/filterGate.test.ts tests/evals/filterHarness.test.ts` | ❌ (list from `04-AI-SPEC.md` §5) |
| AI-08 | Live gate (developer only) | live | `EVAL_LIVE=1 EVAL_PARTS=gate npm run eval:live -- evals/filter.eval.ts` | owed to Phase 6 |
| READ-06 | Notice shows ≤ 3 reasons + "+N"; header button toggles; stays put after hide | unit + e2e | `npx vitest run tests/ui/filterNotice.test.ts`; `tests/e2e/reader-filter.spec.ts` | ❌ |
| DATA-03 | `parseBackup` accept/reject matrix (too large, not backup, newer, extra key, bad enum, bad URL, `__proto__`); export never holds keys or consent; merge skips duplicates; over-limit criteria off; one-transaction rollback; round trip | unit | `npx vitest run tests/core/filters/backupFile.test.ts tests/services/filters/backup.test.ts` | ❌ |
| DATA-03 | Export download and import review in the browser | e2e | `... tests/e2e/backup.spec.ts` | ❌ |
| BG-05 | Deletes filtered > 7 d and read > 30 d, never starred; cascades clear every dependent table; daily gate; tombstone prevents re-ingest | unit | `npx vitest run tests/data/retention-repo.test.ts tests/services/filters/retention.test.ts` | ❌ |
| W1 | Invalid country code rejected at each boundary and never sent | unit | `npx vitest run tests/core/feed/sourceCountry.test.ts tests/core/analysis/payload.test.ts` | extend |
| Schema | Migration 0016 tables, FKs, indexes | unit | `npx vitest run tests/data/migrate.test.ts` | extend |

### Sampling Rate
- **Per task commit:** the whole unit suite (`npm test`, about 7 s) and `npm run typecheck`; the touched e2e spec for UI tasks.
- **Per wave merge:** `npm test && npm run typecheck && npm run build && npm run check:core && npm run lint -- <changed files>` and the full `npm run e2e`.
- **Phase gate:** the above green, `git diff package.json` empty, then `/gsd-verify-work`.
- **Manual device checks (UAT):** `PRAGMA foreign_keys` effective after a plugin upgrade (delete an article, see its override gone); Android back and swipe edge zone unaffected by the new Hide option; imported file picker shows a `.json` file; export via share sheet; cleanup after a day with a changed device clock; plus the four `04-AI-SPEC.md` §5 device checks.

### Wave 0 Gaps
- [ ] The test files marked ❌ above (all new, none requires a new package).
- [ ] A shared helper to seed criteria, verdicts, overrides, rules and old-dated articles in `tests/data/` (the existing `articles-repo.test.ts` has seeds inline; extract them rather than copying).
- [ ] A Playwright helper that turns analysis on and sets `page.clock` near the fixture dates (extract from `category.spec.ts`).
- [ ] `fixtures/` for hostile backup files (kept in `tests/` data, not under `fixtures/feeds`).

## Security Domain

`security_enforcement` is on with ASVS level 1 (`.planning/config.json`). Chapter names are from ASVS 4.0.x [ASSUMED: training knowledge, not fetched].

### Applicable ASVS Categories

| ASVS category | Applies | Standard control |
|---------------|---------|------------------|
| V2 Authentication, V3 Session, V4 Access Control | no | No accounts or server |
| V5 Validation, Sanitization, Encoding | yes | Strict zod schemas for the backup and verdicts; `visibleText` + length caps on criteria, rules and reasons; Drizzle bound parameters, no `sql.raw` outside migrations; React text nodes only for reasons and criteria |
| V6 Cryptography | no | Nothing new; API keys stay in secure storage and are never exported (D-19) |
| V7 Error Handling and Logging | yes | Counts only in logs; criteria text never logged (`04-AI-SPEC.md` H7); fixed catalog error lines, never file or provider text |
| V8 Data Protection | yes | Criteria can reveal opinions: sent only to the user's provider (consent version 2); export is an explicit user action, unencrypted, said so in the UI; override URLs reveal reading choices |
| V10 Malicious Code / V12 Files and Resources | yes | Size cap before parsing, strict schema, no file content shown, no network fetch of URLs in the file, cache-only write location, whole-file reject |
| V11 Business Logic | yes | Limits enforced in the repository transaction, not only the UI (10 enabled, 200 characters, 50 rules); one reservation path for every paid request |

### Known Threat Patterns

| Pattern | STRIDE | Standard mitigation |
|---------|--------|---------------------|
| Hostile backup (oversized, deep, extra keys, `__proto__`, javascript: URLs) | Tampering, DoS | 2 MiB cap, strict schema, `http(s)` check, counts-only review, one transaction |
| Imported criterion carries instructions or hides everything | Tampering | `visibleText`, 200 cap, text only in the user message (`04-AI-SPEC.md` §4b), 7-day review, override wins; Open Question 4 |
| Backup raises the daily cap | Elevation | `ai.dailyCap` excluded from the file (A8) |
| ReDoS or regex injection through a keyword | DoS | All metacharacters escaped, fixed lookarounds, length cap 50, hostile-input test |
| Hostile summary slows ingest | DoS | `plainText` then a length cap before matching |
| Reason or criterion rendered as markup | XSS | React text node, `dir="auto"`, never `dangerouslySetInnerHTML`; existing rule |
| Hostile country code reaches a prompt | Tampering | W1 job (`isCountryCode` at repo, service and `toPromptInput`) |
| Cascade skipped (FKs off) leaves orphans and stale hides | Integrity | Cascade tests on every dependent table; device check |
| Cleanup deletes saved articles | Integrity | `is_starred = 0` in every delete; test with saved filtered and read articles |
| Export leaks keys or consent | Info disclosure | Allow-list builder, never reads secure storage; test asserts no key, origin or consent field |

## Sources

### Primary (HIGH confidence): read this session
- `src/data/schema.ts`, `src/data/repos/{articles,analysis,feeds}.ts`, `src/data/{migrate,database,writeQueue}.ts`, migrations 0000, 0001, 0014, 0015 and `meta/_journal.json`
- `src/core/analysis/{schema,batching,prompts,payload,provider,dailyCap,judge}.ts`, `src/core/opml/opml.ts` (cap), `src/core/feed/{parse,hiddenText,sourceCountry}.ts`
- `src/services/analysis/{controller,runAnalysis,status,index,fakeProvider}.ts`, `src/services/articles/index.ts`, `src/services/opml/*`, `src/services/feeds/{index,autoRefresh,sourceCountries}.ts`
- `src/ui/{AppShell,MainTabs,tabBar,readerContext,readingListQuery,readingListCache,categoryChipState,useAppToast}.ts(x)`, `src/ui/components/{ReadingList,ReadingListPage,CategoryChips,ListMenu,AnalysisStatusSlot}.tsx`, `src/ui/pages/{Reader,Settings}.tsx`, `src/ui/opml/useOpml.ts`, `src/platform/{preferences,filePicker,files,share,db}.ts`
- `node_modules/@capacitor-community/sqlite/.../Database.java:276-286` (foreign keys on), `node_modules/better-sqlite3/deps/defines.gypi:14`, `node_modules/@capacitor/android/.../Bridge.java:105`
- `AGENTS.md` (status and rules), `.planning/{ROADMAP,REQUIREMENTS,STATE}.md`, `.planning/research/{ARCHITECTURE,PITFALLS}.md`, `04-CONTEXT.md`, `04-AI-SPEC.md`, `04-UI-SPEC.md`, `03-RESEARCH.md` (format), `03-SECURITY.md` (W1), `evals/{dataset,categorization.eval,harness,scoring}.ts`, `.claude/skills/factory/SKILL.md`
- Executed: `npx vitest run` (78 files, 1,378 tests), `npx tsc --noEmit` (clean), `node` regex checks (scratchpad `wb.mjs`)

### Secondary (MEDIUM)
- MDN `Intl.Segmenter` page: "Baseline widely available" (April 2024); compatibility table not retrievable, so minimum Android WebView version unconfirmed

### Tertiary (LOW)
- ASVS chapter names, Android MIME types for `.json`, WebView feature floors: training knowledge, tagged [ASSUMED]

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH. No new package; versions read from `package.json` and runs.
- Architecture (predicates, overrides, migration, ingest hook): MEDIUM-HIGH. Built from code read in full; not implemented or run.
- Matcher: MEDIUM. Behaviour run in Node; WebView not tested.
- Retention and backup: MEDIUM. Rests on Open Questions 1 to 4.
- Job split: MEDIUM. Dependencies derived from file overlap and data flow; the planner should re-check conflicts.

**Research date:** 2026-12-04
**Valid until:** 2026-12-18 (the repo moves fast: Phase 3 jobs are still merging; re-read `articles.ts` and `analysis.ts` before planning if `development` has moved)
