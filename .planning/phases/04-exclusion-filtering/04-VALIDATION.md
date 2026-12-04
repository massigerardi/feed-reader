---
phase: "4"
slug: "exclusion-filtering"
status: draft
nyquist_compliant: false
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

Task IDs are filled when the plans exist. Requirement coverage and the commands come from the research.

| Requirement | Behavior | Test Type | Automated Command | File Exists |
|-------------|----------|-----------|-------------------|-------------|
| FILT-01 | Add, replace-on-edit, delete; 10-enabled limit inside the transaction; 200-character cleaning | unit (repo) | `npx vitest run tests/data/criteria-repo.test.ts` | ❌ W0 |
| FILT-02 | `isHidden` truth table (overrides, criteria on, off, deleted, keyword); Filtered window; no temp sort in the query plan | unit (repo) | `npx vitest run tests/data/articles-repo.test.ts tests/data/hidden-predicate.test.ts` | extend + ❌ |
| FILT-03 | `reasonsFor` priority, "+N", empty reason; 112 px row with reason line | unit + e2e | `npx vitest run tests/data/hidden-reasons.test.ts`; `tests/e2e/filtered.spec.ts` | ❌ |
| FILT-04 | Restore wins over later verdicts, keywords, passes and imports; Undo restores the exact state | unit | `npx vitest run tests/data/overrides-repo.test.ts` | ❌ |
| FILT-05 | Hide sets `force_hide`, the row leaves lists, Undo | unit + e2e | `npx vitest run tests/data/overrides-repo.test.ts`; `tests/e2e/hide-restore.spec.ts` | ❌ |
| FILT-06 | Category override in list, counts, category view and reader; survives `saveResults` | unit + e2e | `npx vitest run tests/data/category-override.test.ts` | ❌ |
| FILT-07 | A disabled criterion hides nothing and is sent in no request | unit | `npx vitest run tests/data/criteria-repo.test.ts tests/services/analysis/runAnalysis.test.ts` | ❌ / extend |
| FILT-08 | The pass books through `usage.reserve`, resumes from `backfill_at`, never exceeds the confirmed spend | unit (scripted provider) | `npx vitest run tests/services/analysis/runCriterionPass.test.ts` | ❌ |
| FILT-09 | Estimate equals the sum of bookings; preview results kept on save, dropped when text changes | unit | `npx vitest run tests/core/analysis/batching.test.ts tests/services/analysis/preview.test.ts` | extend + ❌ |
| FILT-10 | Count of articles filtered today across midnight; restore lowers it; 999+ | unit | `npx vitest run tests/data/hidden-reasons.test.ts` | ❌ |
| FILT-11 | Pending predicate; hold on and off; released when paused; 72 h and failed articles visible | unit + e2e | `npx vitest run tests/data/pending-predicate.test.ts tests/services/filters/holdPolicy.test.ts`; `tests/e2e/awaiting.spec.ts` | ❌ |
| FILT-12 | Matcher table (trumpet, accents, Arabic, kana with Latin, phrases, metacharacters, long input); ingest hook; scope; removed feed | unit | `npx vitest run tests/core/filters/keywordMatch.test.ts tests/data/keyword-rules-repo.test.ts` | ❌ |
| AI-08 | Fixture schema, scoring, gate and harness on scripted providers | unit | `npx vitest run tests/evals/filterDataset.test.ts tests/evals/filterScoring.test.ts tests/evals/filterGate.test.ts tests/evals/filterHarness.test.ts` | ❌ |
| READ-06 | Notice shows at most 3 reasons and "+N"; header toggle; stays put after hide | unit + e2e | `npx vitest run tests/ui/filterNotice.test.ts`; `tests/e2e/reader-filter.spec.ts` | ❌ |
| DATA-03 | Backup accept and reject matrix; export never holds keys or consent; merge skips duplicates; one-transaction rollback; round trip | unit + e2e | `npx vitest run tests/core/filters/backupFile.test.ts tests/services/filters/backup.test.ts`; `tests/e2e/backup.spec.ts` | ❌ |
| BG-05 | Deletes filtered older than 7 days and read older than 30; never saved ones; cascades clear dependent tables; daily gate | unit | `npx vitest run tests/data/retention-repo.test.ts tests/services/filters/retention.test.ts` | ❌ |
| W1 | An invalid country code is rejected at each boundary and never sent | unit | `npx vitest run tests/core/feed/sourceCountry.test.ts tests/core/analysis/payload.test.ts` | extend |
| Schema | Migration 0016 tables, foreign keys, indexes | unit | `npx vitest run tests/data/migrate.test.ts` | extend |

*Status column is added by the planner per task: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] The test files marked ❌ above (all new; none needs a new package)
- [ ] A shared helper in `tests/data/` that seeds criteria, verdicts, overrides, rules and old-dated articles (extract from the inline seeds in `articles-repo.test.ts`)
- [ ] A Playwright helper that turns analysis on and sets `page.clock` near the fixture dates (extract from `category.spec.ts`)
- [ ] Hostile backup files as test data (under `tests/`, not `fixtures/feeds`)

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

- [ ] All tasks have an automated verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without an automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency under 15 s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
