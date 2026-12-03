---
phase: "3"
slug: "cloud-ai-categorization"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
status: validated
nyquist_compliant: false
wave_0_complete: true
created: "2026-12-03"
---

# Phase 3 — Validation Strategy

> Reconstructed from artifacts (State B equivalent). Phase 3 was built by the software factory, so there are no SUMMARY.md files. Coverage was cross-referenced by test file names, test descriptions and the factory build/decision records, then confirmed green by a fresh `npm test` run (78 files, 1378 tests). Individual assertions were not re-reviewed, and the Playwright suite was not re-run here (build reports of 288 passing in job 047).

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest (unit, `better-sqlite3` repository tests), Playwright (e2e, Chromium), Vitest eval config for the gated live harness |
| **Config file** | `vitest.config.ts`, `playwright.config.ts`, `vitest.eval.config.ts` |
| **Quick run command** | `npm test` |
| **Full suite command** | `npm test && npm run typecheck && npm run check:core && npm run e2e` |
| **Estimated runtime** | ~5 s unit, several minutes e2e |

---

## Sampling Rate

- **After every task commit:** `npm test`
- **After every plan wave:** full suite
- **Before `/gsd-verify-work`:** full suite green
- **Live evaluation:** `EVAL_LIVE=1 npm run eval:live`, opt-in, never in `npm test`

---

## Per-Requirement Verification Map

| Requirement | Behavior | Test Type | Test files | Status |
|-------------|----------|-----------|------------|--------|
| AI-01 | One category per article from the preset taxonomy | unit, e2e | `tests/core/analysis/{schema,judge,prompts}.test.ts`, `tests/services/analysis/providers.test.ts`, `tests/e2e/analysis.spec.ts` | ✅ green |
| AI-02 | Any-language input reaches the provider unchanged | unit, fixture | `tests/services/analysis/runAnalysis.test.ts` (any language), `tests/core/feed/corpus.test.ts` (multiscript fixture), `tests/evals/*` | ⚠️ partial: offline proof green; accuracy figures need the labeled dataset and live run (manual-only) |
| AI-03 | Connect own key (Anthropic, OpenAI, compatible) | unit, e2e | `tests/services/analysis/{providers,connection,baseUrl,llmFetch}.test.ts`, `tests/e2e/ai-connect.spec.ts` | ✅ green |
| AI-05 | Analysis status and automatic retries | unit, repo, e2e | `tests/services/analysis/{status,policy}.test.ts`, `tests/data/analysis-repo.test.ts`, `tests/e2e/analysis-status.spec.ts` | ✅ green |
| AI-06 | Analyze once, token-bounded batches | unit | `tests/core/analysis/batching.test.ts`, `tests/services/analysis/runAnalysis.test.ts`, `tests/data/usage-repo.test.ts` | ✅ green |
| AI-07 | Prompt-injection safety and output validation | unit | `tests/core/analysis/{payload,schema,prompts}.test.ts`, `tests/services/analysis/runAnalysis.test.ts` | ✅ green (live injection measurement is manual-only) |
| SET-01 | Choose AI backend with disclosure | e2e, unit | `tests/e2e/{ai-settings,ai-connect,disclosure}.spec.ts`, `tests/platform/preferences.test.ts` | ✅ green |
| SET-02 | Key in secure storage, masked, never logged | unit, build guard, e2e | `tests/platform/secretStore.test.ts`, `tests/build/analysis-config.test.ts`, `tests/e2e/api-key.spec.ts` | ✅ green (device checks manual-only) |
| SET-03 | Test key and model with one tap | unit, e2e | `tests/services/analysis/{testConnection,index}.test.ts`, `tests/e2e/ai-connect.spec.ts` | ✅ green |
| SET-04 | Model per provider with recommended default | unit, e2e | `tests/services/analysis/connection.test.ts`, `tests/e2e/ai-connect.spec.ts` | ✅ green |
| SET-05 | Usage figures today and this month | repo, e2e | `tests/data/usage-repo.test.ts`, `tests/e2e/ai-usage.spec.ts` | ✅ green |
| SET-06 | Daily token cap pauses analysis | repo, unit, e2e | `tests/data/usage-repo.test.ts`, `tests/ui/dailyLimit.test.ts`, `tests/services/analysis/controller.test.ts`, `tests/e2e/ai-usage.spec.ts` | ✅ green |
| SET-07 | Disclosure of what is sent | e2e | `tests/e2e/disclosure.spec.ts` | ✅ green |
| LIST-06 | Browse by category with unread counts | unit, repo, e2e | `tests/ui/categoryChipState.test.ts`, `tests/data/articles-repo.test.ts`, `tests/e2e/category.spec.ts` | ✅ green |
| DIST-05 | Plain reader with no AI backend | unit, e2e | `tests/services/analysis/controller.test.ts`, `tests/e2e/ai-setup.spec.ts` | ✅ green |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ partial/flaky*

Known flaky test: `tests/e2e/analysis-status.spec.ts:372` (scroll assertion), flaky on unchanged `development`; not a regression. Backlog item still to be written.

---

## Wave 0 Requirements

Existing infrastructure covers all phase requirements.

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Categorization accuracy per language | AI-02, AI-08 | Needs a human-labeled dataset and a paid live run | Label `evals/data/` with two native readers, adjudicate, then follow `docs/runbooks/ai-evaluation.md` sections 2, 4, 5 |
| Live prompt-injection resistance | AI-07 | Needs a real model call | `EVAL_LIVE=1 npm run eval:live`, review the attack-fixture results |
| Secure storage excluded after backup/restore; no key in logcat | SET-02 | Needs a physical device | Back up and restore a device, check the key is gone; grep logcat during a run |
| CapacitorHttp POST honours `disableRedirects`, sends no cookies, `User-Agent: feed-reader` | AI-03 | Native layer, device only | Inspect the request with a local test server on a device |
| Android Autofill on the key field | SET-02 | Device only | Focus the key field with a password manager installed |
| Local OpenAI-compatible server end to end | SET-03 | UAT test 6 was skipped | Connect an Ollama server on the LAN and run Test key |
| Chip row and setup card at 360dp with the largest font | LIST-06, DIST-05 | Verified by hand in UAT (tests 2 and 12 passed) | None outstanding |

---

## Validation Sign-Off

- [x] All requirements have automated verification except the manual-only items above
- [x] No requirement lacks a test file
- [x] Wave 0 covers all MISSING references (none missing)
- [x] No watch-mode flags
- [ ] `nyquist_compliant: true` — held back: AI-02 accuracy and the live injection measurement have no automated result yet

**Approval:** partial, 2026-12-03

---

## Validation Audit 2026-12-03

| Metric | Count |
|--------|-------|
| Gaps found | 0 missing test files; 2 requirements without accuracy evidence (AI-02, AI-07 live) |
| Resolved | 0 |
| Escalated to manual-only | 6 |
