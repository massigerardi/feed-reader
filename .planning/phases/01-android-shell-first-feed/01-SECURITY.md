---
phase: "1"
slug: "android-shell-first-feed"
status: verified
# threats_open = count of OPEN threats at or above workflow.security_block_on severity (the blocking gate)
threats_open: 0
asvs_level: 1
created: "2026-11-23"
---

# Phase 1 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.
>
> Built in **retroactive-STRIDE mode** (`register_authored_at_plan_time: false`): Phase 1 was built by the software factory (jobs 001–007), so there were no PLAN.md threat models or SUMMARY threat flags. The register comes from the implementation, AGENTS.md, ROADMAP Phase 1 Notes, 01-CONTEXT.md, PITFALLS.md and the factory security reviews and decisions (`factory/jobs/00{1..7}-*/`). Every factory security note maps to one of T-1-01 … T-1-28.

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| TB-1 | Remote feed and favicon hosts → CapacitorHttp → WebView JS (`src/platform/http.ts` → `src/services/feeds/*` → `src/core/feed/*`) | Untrusted XML/HTML, favicon bytes, redirects; network attacker on cleartext http |
| TB-2 | Pasted feed URL → `normalizeFeedInput` | User-supplied text |
| TB-3 | WebView JS ↔ Capacitor native bridge (all plugins incl. app-local `DynamicColorPlugin`) | Any script running in the WebView origin |
| TB-4 | Services → SQLite (Drizzle `sqlite-proxy` → `@capacitor-community/sqlite`) | Feed-derived strings, cursor values |
| TB-5 | App sandbox → Google cloud backup / device transfer | Feed list DB, non-secret prefs |
| TB-6 | Other apps on the device → exported components | Intents |
| TB-7 | Developer workstation → git repo / release build | Signing config and secrets |

No Repudiation surface: single-user, local-only app with no server or multi-party actions.

---

## Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation | Status |
|-----------|----------|-----------|----------|-------------|------------|--------|
| T-1-01 | Tampering / EoP (XSS) | Feed titles, names, authors in the bridge-enabled WebView | high | mitigate | Plain-text normalization (`src/core/feed/parse.ts:41-47`); React text only (`ReadingList.tsx:51,53`, `Feeds.tsx:45,51`); 0 HTML sinks in `src/` and `index.html` | closed |
| T-1-02 | Tampering / EoP (XSS) | Raw feed HTML (`summary`, `content:encoded`) | high | mitigate | Stored only (`src/data/repos/feeds.ts:91-98`), never read or rendered in Phase 1; DOMPurify required at render (AGENTS.md) | closed |
| T-1-03 | Tampering / EoP (defence in depth) | WebView document policy (CSP) | medium | mitigate | Build-only Vite plugin injects a CSP meta right after `<meta charset>` in `dist/index.html`: `script-src 'self'; object-src 'none'; frame-src 'none'; base-uri 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'` (`vite.config.ts`, factory job 008, merged c50c789); guarded by `tests/build/csp.test.ts`; dev server intentionally without CSP | closed |
| T-1-04 | Tampering | Feed-supplied URLs (`javascript:`, `data:`, `file:`) | medium | mitigate | Resolved and limited to http(s) (`parse.ts:50-60,75-77`); no feed-derived href/src in UI | closed |
| T-1-05 | Spoofing / Tampering | Redirects to non-http schemes; https→http downgrade | medium | mitigate | Manual redirect follower: http/https only, no downgrade, max 5 hops (`src/platform/http.ts:10,18-28,66-70`) | closed |
| T-1-06 | Tampering / Info disclosure | App-wide cleartext HTTP | medium | accept | See R-1-01 | closed |
| T-1-07 | Tampering | User-entered feed URL | medium | mitigate | http(s) with a real host only (`src/core/feed/url.ts:6-26`, `addFeed.ts:54`) | closed |
| T-1-08 | DoS | Oversized bodies, slow hosts | medium | mitigate | 5 MB / 100 KB caps before decode, 15 s timeouts, safe base64 (`fetchFeed.ts:11`, `addFeed.ts:10`, `http.ts:6,55-56,83-89`, `httpPort.ts:27-45`) | closed |
| T-1-09 | DoS | ReDoS in HTML detection | medium | mitigate | Unambiguous regex, first 4096 chars only (`parse.ts:23,25,166`); regression fixture | closed |
| T-1-10 | DoS / Info disclosure | XML entity expansion / XXE | medium | mitigate | feedsmith `processEntities: false`; HTML named entities only on second pass (`parse.ts:45`) | closed |
| T-1-11 | Tampering (SQLi) | All SQLite access | high | mitigate | Drizzle builder with bound params; `sql.raw` only on bundled migrations (`migrate.ts:12-16,45,48`); params passed separately (`db.ts:69,76`); sort pref allow-listed | closed |
| T-1-12 | Tampering | Hostile favicon (SVG / non-image) | medium | mitigate | Magic-byte sniff, raster only, SVG refused, stored as `data:` URI (`src/core/feed/favicon.ts`, `addFeed.ts:42-51`) | closed |
| T-1-13 | Info disclosure / SSRF-lite | Favicon GET to a feed-chosen origin (incl. LAN) | low | accept | See R-1-02 | closed |
| T-1-14 | Info disclosure | Userinfo credentials in `feeds.url` reach the backed-up DB | low | accept | See R-1-03 | closed |
| T-1-15 | Info disclosure | Android backup / device transfer of secrets | high | mitigate | Allow-list `database "."` + `CapacitorStorage.xml` only (`backup_rules.xml:9-12`, `data_extraction_rules.xml:9-18`, manifest `:5-7`); secure-storage prefs excluded; DB unencrypted so no passphrase prefs | closed |
| T-1-16 | Info disclosure | Secrets in JS storage or logs | medium | mitigate | No secrets in Phase 1; 0 `console.` calls in `src/`; rule stated in `preferences.ts:1-2` | closed |
| T-1-17 | EoP | `DynamicColorPlugin` on the bridge; CSS injection from its result | low | mitigate | No input, no permission; `^#[0-9a-f]{6}$` validation, `textContent`, 1 s timeout with fallback (`DynamicColorPlugin.java:18-34`, `colorVariants.ts`, `dynamicColor.ts`) | closed |
| T-1-18 | EoP | Bridge surface spread (layering) | low | mitigate | Only `src/platform` imports Capacitor; Biome restriction on `src/core/**` (`biome.json:36-59`) | closed |
| T-1-19 | Tampering | Global fetch patching / hidden native routing | low | mitigate | `CapacitorHttp.enabled: false`; direct API (`capacitor.config.ts:8-10`, `http.ts:50-57`) | closed |
| T-1-20 | Info disclosure | Release keystore and signing secrets in git | high | mitigate | Gradle properties only, fail-fast without values (`android/app/build.gradle`); `*.jks`/`*.keystore`/`local.properties` gitignored; none in history | closed |
| T-1-21 | Info disclosure / EoP | WebView debugging in release | medium | mitigate | No `webContentsDebuggingEnabled`; release not debuggable | closed |
| T-1-22 | Spoofing / EoP | Exported components | medium | mitigate | Only the launcher activity exported; FileProvider not exported; library components permission-guarded | closed |
| T-1-23 | Info disclosure / Play policy | Plugin-merged permissions (location incl. background, exact alarm, biometric, notifications) and ML Kit datatransport / AICore | medium | accept | See R-1-04 | closed |
| T-1-24 | Tampering / Info disclosure | Dev-only fixture server and web stand-ins in production | low | mitigate | `apply: 'serve'` middleware; web adapters gated on `import.meta.env.DEV`; no fixtures in `dist/` | closed |
| T-1-25 | Tampering (supply chain) | npm dependencies | medium | mitigate | STACK.md allow-list; 358/358 lockfile entries from registry.npmjs.org; off-list `entities@^7` human-approved (job 004) | closed |
| T-1-26 | DoS | Crash from a hostile date when rendering | low | mitigate | Bounded date parser (`src/core/feed/date.ts`) | closed |
| T-1-27 | DoS | Storage growth from a noisy feed | low | accept | See R-1-05 | closed |
| T-1-28 | Tampering (integrity) | Re-fetch overwriting analysis or override state | low | mitigate | Insert-only ingest with `onConflictDoNothing` (`feeds.ts:52-103`) | closed |

*Status: open · closed · open — below high threshold (non-blocking)*
*Severity: critical > high > medium > low — only open threats at or above workflow.security_block_on (high) count toward threats_open*
*Disposition: mitigate (implementation required) · accept (documented risk) · transfer (third-party)*

**T-1-03 follow-up for Phase 2** (reader mode READ-01, thumbnails/images LIST-02): the policy has no `default-src` by design, so `connect-src`, `font-src`, `media-src` and `form-action` are unrestricted. Before HTML rendering lands, either configure DOMPurify to drop remote media, forms and fonts, or add `media-src 'none'; form-action 'none'; font-src 'self'`. Reader mode must work within `img-src 'self' data:` (add https hosts once remote images land, and strip tracking pixels), `frame-src 'none'` and `base-uri 'none'` (no live `<base>` tag).

---

## Accepted Risks Log

| Risk ID | Threat Ref | Rationale | Accepted By | Date |
|---------|------------|-----------|-------------|------|
| R-1-01 | T-1-06 | Keep app-wide cleartext so http-only feeds work (`network_security_config.xml:7`). Condition: Phase 3 must reject non-`https:` AI base URLs in code; the XML comment's "AI provider calls use https" is not yet enforced. Data Safety (Phase 6) must cover it. | User (factory job 005 `rework-1.md`, merged) | 2026-11-23 |
| R-1-02 | T-1-13 | Favicon GET to a feed-chosen origin: GET only, no credentials, 100 KB cap, image-sniffed. Revisit for background refresh. | User (job 005 `decision.md` "Recorded for later phases", merged as 83138c4) | 2026-11-23 |
| R-1-03 | T-1-14 | Userinfo in feed URLs is stored in the backed-up DB. Decided 2026-11-26: OPML export strips usernames and passwords from every exported URL (factory job 031, DATA-02). Stored URLs are unchanged, so the backed-up DB risk stays accepted. | User (job 005 `decision.md`, merged; export decision during job 031) | 2026-11-26 |
| R-1-04 | T-1-23 | Plugin-merged permissions and ML Kit datatransport stay until Phase 6 (DIST-03); no code requests or calls them. | User (job 001 `decision.md` item 4, merged) | 2026-11-23 |
| R-1-05 | T-1-27 | No article pruning yet; pruning is BG-05 and Phase 1 has no automatic refresh trigger. | User (job 006 `decision.md`, merged) | 2026-11-23 |

*Accepted risks do not resurface in future audit runs.*

### Forward flags for later phases (not Phase 1 surface)

- Phase 3: enforce `https:` for AI base URLs (R-1-01); reduce provider error text in `analysis_state.last_error` to codes, since the DB is backed up (T-1-15); render LLM `reason` as text only (T-1-01).
- Before OPML/settings import: validate `feeds.favicon` as `data:image/` (T-1-12).
- Background refresh: revisit favicon / LAN fetches (R-1-02); background-runner KV label must never be `CapacitorStorage` (T-1-15).
- Narrow backup `database "."` to `feedreaderSQLite.db` (T-1-15).
- Phase 6 Data Safety must cover cleartext and ML Kit datatransport (R-1-01, R-1-04).
- Recheck `file_paths.xml` `external-path "."` when share/export starts granting URIs (T-1-22).

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|---------------|--------|------|--------|
| 2026-11-23 | 28 | 27 | 1 (0 blocking) | gsd-security-auditor (retroactive STRIDE, ASVS L1) |
| 2026-11-24 | 28 | 28 | 0 | orchestrator: T-1-03 closed by factory job 008 (security review PASS, re-verification 12/12) |

---

## Sign-Off

- [x] All threats have a disposition (mitigate / accept / transfer)
- [x] Accepted risks documented in Accepted Risks Log
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-11-23; T-1-03 closed 2026-11-24 by job 008 (CSP device boot check pending as a human item in 01-VERIFICATION.md)
