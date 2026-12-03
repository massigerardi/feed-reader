---
phase: "3"
slug: "cloud-ai-categorization"
status: verified
# threats_open = count of OPEN threats at or above workflow.security_block_on severity (the blocking gate)
threats_open: 0
asvs_level: 1
created: "2026-12-03"
---

# Phase 3 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.
>
> Register built from the `<threat_model>` blocks of all 25 Phase 3 plans (61 `T-03-xx` IDs plus the repeated `T-03-SC`, consolidated into one row). The phase was built by the software factory (jobs 033–047), so there are no SUMMARY threat flags; the factory security reviews (all PASS) were read as supplementary evidence. The auditor read the implementation on `development` and ran 40 test files (718 tests, all passing). Playwright e2e and device checks were not run by the auditor.

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| TB-1 | App → AI provider (Anthropic, OpenAI, OpenAI-compatible) through the native-fetch adapter | Article titles, links, feed country codes; the user's API key in a header |
| TB-2 | Provider reply → analysis pipeline | Untrusted model output (categories), possibly prompt-injected |
| TB-3 | Feed content → prompt | Untrusted titles and links that may carry instructions or hidden text |
| TB-4 | App → secure storage / Preferences / SQLite / backup | API key and consent record (secure storage only); non-secret settings; usage ledger |
| TB-5 | User-entered base URL → network | Credentials, cleartext traffic to LAN hosts |
| TB-6 | Developer workstation → `evals/` live harness | `EVAL_`-prefixed keys, saved run files |

---

## Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation | Status |
|-----------|----------|-----------|----------|-------------|------------|--------|
| T-03-01 | Info disclosure | Payload builder | high | mitigate | Only country, title, link (`src/core/analysis/payload.ts:83-90`); single builder `runAnalysis.ts:96` | closed |
| T-03-02 | Info disclosure | Links with credentials | high | mitigate | `withoutUserinfo`, non-http(s) → null (`payload.ts:75-81`) | closed |
| T-03-03 | Info disclosure | Send before consent | high | mitigate | Backend then consent gate before connection read (`controller.ts:133-141`); `CONSENT_VERSION` (`index.ts:231-233`) | closed |
| T-03-04 | Tampering | Model reply | high | mitigate | `validateItems` (`schema.ts:79-112`), `revalidate` before `judge` and save (`runAnalysis.ts:343-358`) | closed |
| T-03-05 | Spoofing | Ref spoofing | medium | mitigate | 4-byte random refs per request (`index.ts:103-106`, `runAnalysis.ts:87-98`) | closed |
| T-03-06 | DoS (wallet) | Repeated sends | high | mitigate | `markStarted` before send, `MAX_ATTEMPTS = 3`, single flight | closed |
| T-03-07 | Info disclosure | Bridge logging | high | mitigate | `loggingBehavior: 'none'` (`capacitor.config.ts:7`), guarded by a build test | closed |
| T-03-08 | Info disclosure | Backup, Preferences, SQLite | high | mitigate | Key and consent only in secure storage; Preferences hold `hasKey`; backup allow-list | closed |
| T-03-09 | Info disclosure | Key sent to another origin | high | mitigate | `{origin,key}` stored, null on mismatch (`secretStore.ts:26-39`) | closed |
| T-03-10 | Info disclosure | Key test before consent | high | mitigate | Consent then online check (`index.ts:251-253`); fixed sample articles | closed |
| T-03-11 | Info disclosure | Key in UI state, toasts, errors | medium | mitigate | Password input, state cleared, fixed catalog errors (`ConnectForm.tsx`) | closed |
| T-03-12 | Tampering | Prompt injection | high | mitigate | Untrusted-data rule, one JSON object, enum-only output, no tools, random refs (see W7 for the live measurement) | closed |
| T-03-13 | Tampering | Hidden text | high | mitigate | `visibleText`, percent-decoding, invisible-character removal (`payload.ts`, `hiddenText.ts`) | closed |
| T-03-14 | Tampering | Invalid categories at scale | medium | mitigate | `judge.ts:8-17` rejects batches of 4+ with half or more coerced | closed |
| T-03-15 | DoS | Parser patterns | medium | mitigate | Linear scans; 100,000x hostile corpus test | closed |
| T-03-16 | Info disclosure | Redirect carrying key | high | mitigate | `disableRedirects: true` (`http.ts:122`), 3xx throws (`llmFetch.ts:64-67`) | closed |
| T-03-17 | Info disclosure | Request to another origin | high | mitigate | Origin and POST-only check (`llmFetch.ts:40-43`) | closed |
| T-03-18 | Info disclosure | Errors exposing URL or headers | medium | mitigate | `FailureKind` mapping, canary tests | closed |
| T-03-19 | Info disclosure | User agent | low | mitigate | SDK user-agent dropped, `feed-reader` set | closed |
| T-03-20 | DoS (wallet) | Cap bypass by concurrency | high | mitigate | Check and book inside `serialized` + transaction (`repos/usage.ts:81-95`) | closed |
| T-03-21 | Repudiation | Under-counted usage | medium | mitigate | `keep` leaves the reservation counted | closed |
| T-03-22 | Tampering | Invalid stored cap | low | mitigate | Digits in range or the default (`preferences.ts:180-187`) | closed |
| T-03-23 | DoS (wallet) | Unbounded resends | high | mitigate | Attempt committed before send, refund only when unbilled, backoff | closed |
| T-03-24 | Tampering | One article poisoning a batch | medium | mitigate | `goesAlone`, reject step (`runAnalysis.ts:151-158,297-316`) | closed |
| T-03-25 | Tampering | Cross-feed category copy | low | accept | See R-3-01 | closed |
| T-03-26 | Info disclosure | Prompt text in stored errors | medium | mitigate | Only `FailureKind` and constants stored | closed |
| T-03-27 | Tampering | Stale run using an old connection | medium | mitigate | `generation` and `shouldContinue` (`controller.ts`) | closed |
| T-03-28 | DoS (wallet) | Parallel runs | high | mitigate | Single flight with a follow-up flag (`controller.ts:246-266`) | closed |
| T-03-29 | DoS (wallet) | Background, paused or unconsented sends | high | mitigate | Ordered gates, persisted pause (`controller.ts:133-178`) | closed |
| T-03-30 | Tampering | Malformed persisted pause | low | mitigate | `toPause` shape check | closed |
| T-03-31 | Info disclosure | Gateway routing | high | mitigate | String models excluded (`models.ts:30-37`); build test forbids gateway and Google imports | closed |
| T-03-32 | Info disclosure | SDK errors or warnings in logs | high | mitigate | `AI_SDK_LOG_WARNINGS = false`; no `console.` in `src/` | closed |
| T-03-33 | DoS (wallet) | SDK retries | high | mitigate | `maxRetries: 0` (`classifyBatch.ts:127`) | closed |
| T-03-34 | Info disclosure | OpenAI storing responses | medium | mitigate | `store: false` (`models.ts:70-76`) | closed |
| T-03-35 | Tampering | Reply shaped by injection | medium | mitigate | Envelope, `validateItems`, no tools | closed |
| T-03-36 | Info disclosure | Public cleartext base URL | high | mitigate | `baseUrl.ts:27-30` enforced on save, every run and in `providerFactory.ts` | closed |
| T-03-37 | Info disclosure | Credentials in base URL | medium | mitigate | Userinfo, query and fragment refused (`baseUrl.ts:24-26`) | closed |
| T-03-38 | Info disclosure | Key reused for a new origin | high | mitigate | Origin match (`secretStore.ts:33`) | closed |
| T-03-39 | Info disclosure | Local cleartext readable on the LAN | medium | accept | See R-3-02 | closed |
| T-03-40 | Info disclosure | Provider text in status | medium | mitigate | Status codes map to catalog strings | closed |
| T-03-41 | Tampering | Unknown category key rendered | low | mitigate | `isCategoryKey` | closed |
| T-03-42 | Tampering | Malformed spend limit | medium | mitigate | Digits-only parse with bounds | closed |
| T-03-43 | Tampering | Hostile language tag or host | medium | mitigate | `known()` ISO codes only (see W1) | closed |
| T-03-44 | Tampering | Suggestion overriding user choice | low | mitigate | `setSuggestedCountry` only where not chosen | closed |
| T-03-45 | Tampering | Category value in SQL | low | mitigate | Bound `eq()`; no `sql.raw` outside migrations | closed |
| T-03-46 | DoS | Slow category list | low | mitigate | `EXPLAIN QUERY PLAN` tests | closed |
| T-03-47 | Info disclosure | Send without a backend | high | mitigate | Early return (`controller.ts:133-136`); controller spy test and foreign-request e2e | closed |
| T-03-48 | Info disclosure | Keys or logs committed | high | mitigate | `.gitignore` covers `.env*`, `evals/.runs/`, `evals/data/local/`; no headers recorded | closed |
| T-03-49 | Info disclosure | Publisher text in fixtures | medium | mitigate | `.example` hosts enforced by a test | closed |
| T-03-50 | DoS (dev wallet) | Unattended live runs | medium | mitigate | `EVAL_LIVE=1` gate, `EVAL_` variables only, token stop | closed |
| T-03-51 | Info disclosure | Restored settings sending without consent | high | mitigate | Consent only in secure storage (excluded from backup) (see W7 for the device check) | closed |
| T-03-52 | Tampering | Unknown stored category key | low | mitigate | `isCategoryKey` | closed |
| T-03-53 | Info disclosure | Restored connection resuming without consent | high | mitigate | Enforced at the send boundary (`controller.ts:137-140`) | closed |
| T-03-54 | Info disclosure | Removal leaving the key | medium | mitigate | `deleteApiKey()` first (`index.ts:223-228`) | closed |
| T-03-55 | Info disclosure | Saved-key test without consent | medium | mitigate | `index.ts:272-275` | closed |
| T-03-56 | DoS (wallet) | Key test outside budget | medium | mitigate | `usage.reserve` before `provider.analyze` | closed |
| T-03-57 | DoS (wallet) | Connection change granting fresh attempts | high | mitigate | Attempts only written by `markStarted` and `refund`; `clearWaits` keeps them | closed |
| T-03-58 | DoS (wallet) | Timers or triggers sending while hidden | medium | mitigate | Foreground-only arming and gate | closed |
| T-03-59 | Tampering | Writers overriding user country | low | mitigate | Two writers only | closed |
| T-03-60 | DoS | Count refetch slowing the list | low | mitigate | Single grouped query (query-key separation not traced; low severity) | closed |
| T-03-61 | DoS (wallet) | Remove and re-add resending | low | accept | See R-3-03 | closed |
| T-03-SC | Tampering | npm installs | high | mitigate | Two dependency commits, exact pins, lockfile from `registry.npmjs.org`, no install scripts on the AI SDK or zod entries | closed |

*Status: open · closed · open — below high threshold (non-blocking)*
*Severity: critical > high > medium > low — only open threats at or above workflow.security_block_on count toward threats_open*
*Disposition: mitigate (implementation required) · accept (documented risk) · transfer (third-party)*

---

## Accepted Risks Log

| Risk ID | Threat Ref | Rationale | Accepted By | Date |
|---------|------------|-----------|-------------|------|
| R-3-01 | T-03-25 | Cross-feed category copy needs the same link, country and versions, and a link unique in each feed. The outcome is a visible category only. (Plan 03-10, factory 035 review) | product owner (plan time) | 2026-11-27 |
| R-3-02 | T-03-39 | Cleartext http only for local-network base URLs, with a visible warning (D-18). R-1-01's condition (reject non-https AI base URLs in code) is met by `baseUrl.ts`. | product owner (D-18) | 2026-11-27 |
| R-3-03 | T-03-61 | Removing a feed starts over and re-adding it may resend its articles (D-34). | product owner (D-34) | 2026-11-27 |

*Accepted risks do not resurface in future audit runs.*

---

## Warnings (non-blocking, not in the register)

- **W1 (low):** country codes are not validated at the service or send boundary (`src/services/feeds/index.ts:113`, `repos/feeds.ts:250-257`, `payload.ts:83-90`). Only the UI picker and `suggestCountry` write them today and there is no import path. Add a check before building any settings or JSON import. Factory 033 flagged this and it was not actioned.
- **W2 (low):** `feeds.language` has no length cap. It is never sent or rendered.
- **W3:** an uncommitted `package.json` `allowScripts` block (not part of any Phase 3 commit) permits install scripts for five packages. Review it before committing.
- **W4:** the comment in `network_security_config.xml` says AI calls use https, but cleartext is allowed app-wide and D-18 allows LAN http. Enforcement is in app code and tested.
- **W5:** the key-test samples bypass `toPromptInput` (fixed constants, no user data); `testAnalysisKey` checks consent but not the backend. It runs only on an explicit user action.
- **W6:** `connectAnalysis` leaves a stale key in secure storage when a saved connection is switched to a keyless compatible server. It stays origin-bound and unsent; `removeAnalysisKey` clears it.
- **W7 (evidence not established statically):**
  - No live prompt-injection baseline exists (`evals/.runs/` is absent). Run `npm run eval:live` and record it before DIST-03 (T-03-12, D-17).
  - Device checks from the factory reviews are unverified: secure-storage exclusion after a real restore, no key in logcat, CapacitorHttp POST honouring `disableRedirects` with no cookies, `User-Agent: feed-reader`, and Android Autofill on the key field.
  - UAT test 6 (local OpenAI-compatible server) was skipped.
- **Informational:** `factory/jobs/` is git-ignored, so the factory security reviews are local-only. The Phase 1 flag to narrow the backup rule `database "."` to the single DB file (T-1-15) is still open.

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|---------------|--------|------|--------|
| 2026-12-03 | 62 | 62 | 0 | gsd-security-auditor (ASVS 1, block_on high) |

---

## Sign-Off

- [x] All threats have a disposition (mitigate / accept / transfer)
- [x] Accepted risks documented in Accepted Risks Log
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-12-03
