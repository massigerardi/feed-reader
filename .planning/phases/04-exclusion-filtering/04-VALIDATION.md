---
phase: "4"
slug: "exclusion-filtering"
status: draft
nyquist_compliant: true
wave_0_complete: false
created: "2026-12-04"
---

# Phase 4 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. Seeded by plan-phase from `04-RESEARCH.md` § Validation Architecture; the planner fills the task IDs.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 5.1.1 (unit and repository tests, node environment); Playwright 1.65.1 (e2e, Desktop Chrome, dev-mode fake provider); live suite `vitest.eval.config.ts` (`EVAL_LIVE=1`, developer only) |
| **Config file** | `vite.config.ts` (unit), `playwright.config.ts` (e2e), `vitest.eval.config.ts` (live) |
| **Quick run command** | `npm test && npm run typecheck` (the whole unit suite takes about 7 s) |
| **Full suite command** | `npm test && npm run typecheck && npm run build && npm run check:core && npm run lint -- <changed files>`; UI jobs add `E2E_PORT=<port> npm run e2e` |
| **Estimated runtime** | about 10 s quick; several minutes with e2e |

Component tests do not exist (no jsdom, no `.test.tsx`): decisions live in pure `.ts` modules tested with Vitest, and components are covered by Playwright.

---

## Sampling Rate

- **After every task commit:** `npm test && npm run typecheck`, plus the touched e2e spec for UI tasks
- **After every plan wave:** the full suite command, and the full `npm run e2e`
- **Before `/gsd-verify-work`:** full suite green, and `git diff package.json` empty (no new package)
- **Max feedback latency:** 15 seconds for unit feedback

---

## Per-Task Verification Map

Task IDs are `{plan}-{task}`: `04-03-1` is the first task of plan `04-03-PLAN.md`. Each plan's own `<verify><automated>` command is authoritative for that task; the commands below are the per-requirement set. Plan 04-24 has three tasks: 1 tracer, 2 a `checkpoint:decision` (no automated command, a human settles the backup layout), 3 the schema and export.

| Task IDs | Requirement | Behavior | Test Type | Automated Command | File Exists | Status |
|----------|-------------|----------|-----------|-------------------|-------------|--------|
| 04-03-1, 04-03-2, 04-04-1, 04-04-2, 04-08-1, 04-08-2 | FILT-01 | Add, replace-on-edit, delete; 10-enabled limit inside the transaction; 200-character cleaning; consent version 2 before any criteria text is sent; Filters page | unit (repo) + e2e | `npx vitest run tests/data/criteria-repo.test.ts tests/core/filters/criterionText.test.ts tests/ui/criterionForm.test.ts`; `tests/e2e/filters-criteria.spec.ts` | ❌ W0 | ⬜ pending |
| 04-05-1, 04-05-2, 04-05-3, 04-38-1, 04-38-2, 04-06-1, 04-06-2, 04-09-1, 04-09-2, 04-39-1, 04-39-2 | FILT-02 | Request shape, strict verdict validation and the 25,000 minimum cap in core (04-05); `analyze` with criteria through every provider kind and the fake (04-38); verdicts stored with the category (04-06); `isHidden` truth table (overrides, criteria on, off, deleted, keyword), Filtered window and no temp sort in the query plan (04-09); AI-off chip row, Filtered empty states and count parity (04-39) | unit (core, services, repo) + e2e | `npx vitest run tests/core/analysis/prompts.test.ts tests/core/analysis/schema.test.ts tests/services/analysis/classifyBatch.test.ts tests/services/analysis/providers.test.ts tests/data/articles-repo.test.ts tests/data/hidden-predicate.test.ts tests/services/analysis/runAnalysis.test.ts tests/services/analysis/verdictRows.test.ts tests/ui/categoryChipState.test.ts tests/ui/emptyStateKind.test.ts`; `tests/e2e/filtered.spec.ts` | extend + ❌ | ⬜ pending |
| 04-12-1, 04-12-2 | FILT-03 | `reasonsFor` priority, "+N", empty reason; 112 px row with reason line | unit + e2e | `npx vitest run tests/data/hidden-reasons.test.ts tests/core/filters/reasons.test.ts`; `tests/e2e/filtered.spec.ts` | ❌ | ⬜ pending |
| 04-13-1, 04-13-2 | FILT-04 | Restore wins over later verdicts, keywords, passes and imports; Undo restores the exact state | unit + e2e | `npx vitest run tests/data/overrides-repo.test.ts tests/data/hidden-predicate.test.ts`; `tests/e2e/hide-restore.spec.ts` | ❌ | ⬜ pending |
| 04-02-1, 04-02-2, 04-35-1, 04-35-2, 04-36-1, 04-36-2, 04-37-1, 04-07-1, 04-07-2 | FILT-05 | Behaviour-neutral splits first (repository predicates, test helpers, row and reader parts, string catalogs); Hide sets `force_hide`, the row leaves lists, Undo | unit + e2e | `npx vitest run tests/data/overrides-repo.test.ts`; `tests/e2e/hide-restore.spec.ts` (the split plans re-run the existing unit and e2e suites unchanged) | ❌ | ⬜ pending |
| 04-10-1, 04-10-2 | FILT-06 | Category override in list, counts, category view and reader; survives `saveResults` | unit + e2e | `npx vitest run tests/data/category-override.test.ts`; `tests/e2e/category-override.spec.ts` | ❌ | ⬜ pending |
| 04-14-1, 04-14-2 | FILT-07 | A disabled criterion hides nothing and is sent in no request | unit + e2e | `npx vitest run tests/data/criteria-repo.test.ts tests/services/analysis/runAnalysis.test.ts`; `tests/e2e/filters-criteria.spec.ts` | ❌ / extend | ⬜ pending |
| 04-20-1, 04-20-2, 04-21-1, 04-21-2 | FILT-08 | The pass books through `usage.reserve`, resumes from `backfill_at`, never exceeds the confirmed spend; confirmation, Check now, status lines | unit (scripted provider) + e2e | `npx vitest run tests/services/analysis/runCriterionPass.test.ts tests/ui/reevaluation.test.ts tests/ui/criterionStatus.test.ts`; `tests/e2e/filters-reevaluation.spec.ts` | ❌ | ⬜ pending |
| 04-33-1, 04-33-2, 04-19-1, 04-19-2, 04-19-3 | FILT-09 | Estimate equals the sum of bookings; preview results kept on save, dropped when text changes; one paid path | unit + e2e | `npx vitest run tests/core/analysis/batching.test.ts tests/services/analysis/passBatch.test.ts tests/services/filters/preview.test.ts tests/data/candidate-articles.test.ts`; `tests/e2e/filters-preview.spec.ts` | extend + ❌ | ⬜ pending |
| 04-11-1, 04-11-2 | FILT-10 | Count of articles filtered today across midnight; restore lowers it; 999+ | unit + e2e | `npx vitest run tests/data/hidden-reasons.test.ts tests/ui/categoryChipState.test.ts`; `tests/e2e/filtered.spec.ts` | ❌ | ⬜ pending |
| 04-17-1, 04-17-2, 04-18-1, 04-18-2 | FILT-11 | Pending predicate; hold on and off; released when paused; 72 h and failed articles visible; banner and awaiting list | unit + e2e | `npx vitest run tests/data/pending-predicate.test.ts tests/services/filters/holdPolicy.test.ts tests/ui/awaitingMessages.test.ts`; `tests/e2e/awaiting.spec.ts` | ❌ | ⬜ pending |
| 04-15-1, 04-15-2, 04-16-1, 04-16-2 | FILT-12 | Matcher table (trumpet, accents, Arabic, kana with Latin, phrases, metacharacters, long input); ingest hook; scope; removed feed; rules editor | unit + e2e | `npx vitest run tests/core/filters/keywordMatch.test.ts tests/data/keyword-rules-repo.test.ts tests/ui/keywordForm.test.ts`; `tests/e2e/keyword-rules.spec.ts` | ❌ | ⬜ pending |
| 04-26-1, 04-26-2, 04-26-3, 04-27-1, 04-27-2, 04-27-3, 04-28-1, 04-28-2, 04-28-3, 04-29-1, 04-29-2, 04-30-1, 04-30-2, 04-31-1, 04-31-2, 04-32-1, 04-32-2 | AI-08 | Fixture schema, quotas, scoring, gate, injection checks and harness on scripted providers; no live run is required (D-22) | unit | `npx vitest run tests/evals` | ❌ | ⬜ pending |
| 04-23-1, 04-23-2 | READ-06 | Notice shows at most 3 reasons and "+N"; header toggle; stays put after hide | unit + e2e | `npx vitest run tests/ui/filterNotice.test.ts`; `tests/e2e/reader-filter.spec.ts` | ❌ | ⬜ pending |
| 04-24-1, 04-24-2, 04-24-3, 04-34-1, 04-34-2, 04-25-1, 04-25-2 | DATA-03 | Backup accept and reject matrix; export never holds keys or consent; merge skips duplicates; one-transaction rollback; criteria imported disabled; round trip | unit + e2e | `npx vitest run tests/core/filters/backupFile.test.ts tests/services/filters/backup.test.ts tests/data/backup-repo.test.ts tests/ui/backupReview.test.ts`; `tests/e2e/backup.spec.ts` | ❌ | ⬜ pending |
| 04-22-1, 04-22-2 | BG-05 | Deletes hidden older than 7 days and read older than 30; never saved ones; cascades clear dependent tables; tombstone stops re-ingest; daily gate | unit + e2e (no regression) | `npx vitest run tests/data/retention-repo.test.ts tests/services/filters/retention.test.ts` | ❌ | ⬜ pending |
| 04-01-1, 04-01-2 | W1 | An invalid country code is rejected at each boundary and never sent | unit | `npx vitest run tests/core/feed/sourceCountry.test.ts tests/core/analysis/payload.test.ts` | extend | ⬜ pending |
| 04-03-1 | Schema | Migration 0016 tables, foreign keys, indexes | unit | `npx vitest run tests/data/migrate.test.ts` | extend | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky. Every row is pending; the executor updates it as tasks land.*

Plans 04-01 to 04-39 hold 83 tasks, all listed above. Every one carries an `<automated>` command except the plan 04-24 checkpoint. The wave layout (10 waves) is in `ROADMAP.md`.

---

## Wave 0 Requirements

- [ ] The test files marked ❌ above (all new; none needs a new package). Each is created by the tracer or task that first needs it, so no task depends on a file a later task writes.
- [ ] A shared helper in `tests/data/` that seeds criteria, verdicts, overrides, rules and old-dated articles (`tests/data/filterSeeds.ts`, extracted from the inline seeds in `articles-repo.test.ts`): task 04-02-1
- [ ] A Playwright helper that turns analysis on and sets `page.clock` near the fixture dates (`tests/e2e/helpers/analysis.ts`, extracted from `category.spec.ts`): task 04-02-2
- [ ] Hostile backup files as test data (`tests/core/filters/hostileBackups.ts`, under `tests/`, not `fixtures/feeds`): task 04-24-1

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Foreign keys stay on after a plugin upgrade | BG-05, FILT-04 | Needs the Android SQLite plugin | Delete an article on a phone; its override and verdicts are gone |
| Hide gesture does not clash with Android back or the swipe edge zone | FILT-05 | Needs a physical device | Swipe from the screen edge and on rows; Read still works on a full swipe |
| JSON file picker and share sheet | DATA-03 | Needs the Android picker and share sheet | Export, share, pick the file again, review and import |
| Daily cleanup with a changed device clock | BG-05 | Needs a device clock change | Move the clock forward a day, open the app, check old articles are removed and saved ones are not |
| Live accuracy and injection runs | AI-08 | Needs keys and the labeled set (owed to Phase 6) | `EVAL_LIVE=1 EVAL_PARTS=gate npm run eval:live -- evals/filter.eval.ts` |
| The four device checks in `04-AI-SPEC.md` Section 5 | AI-08 | Need a phone | Follow that section |

---

## Validation Sign-Off

- [x] All tasks have an automated verify or Wave 0 dependencies (82 of 83 tasks; the 83rd is the plan 04-24 `checkpoint:decision`, a human gate)
- [x] Sampling continuity: no 3 consecutive tasks without an automated verify
- [x] Wave 0 covers all MISSING references (each new test file is created by the task that first needs it; shared helpers by 04-02-1, 04-02-2 and 04-24-1)
- [x] No watch-mode flags (every command is `vitest run`, `npm test` or `playwright test`)
- [ ] Feedback latency under 15 s (measured when the first tasks execute)
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** pending (plan checker)
