# AGENTS.md

feed-reader is an Android app (iOS later) built with web technology: an RSS/Atom
reader that uses AI to categorize articles and hide the ones that match the
user's own free-text criteria. Data stays on the device; there is no backend.

## Read before you change anything

- `.planning/PROJECT.md`: what the product is and its constraints.
- `.planning/research/STACK.md`: the stack, with pinned versions. It is the
  allow-list of dependencies.
- `.planning/research/ARCHITECTURE.md`: the project structure, database schema
  and patterns. Its anti-patterns section is binding.
- `.planning/research/PITFALLS.md`: read the entries for the area you touch.

Never edit anything under `.planning/`. It is GSD's plan.

## Status

The project scaffold is built by requirement DIST-01. Until that job has merged,
the commands below don't exist yet; DIST-01 must create them exactly as written
here, and update this file if anything has to differ.

## Stack

Capacitor 8 (Android), Ionic React 9, React 19, Vite 8, TypeScript ~6.0,
`@capacitor-community/sqlite` with Drizzle ORM (`sqlite-proxy`), `feedsmith`,
`@mozilla/readability` + `dompurify`, Vercel AI SDK 7 + Zod 4, TanStack Query,
Zustand, TanStack Virtual, Vitest, Playwright, Biome. Node 22 or newer.

## Commands

Run everything from the repo root.

| What | Command |
|---|---|
| Set up a fresh checkout | `npm ci` |
| Dev server (browser) | `npm run dev -- --port <port> --strictPort` |
| Unit tests | `npm test` |
| Type-check | `npm run typecheck` |
| Lint changed files | `npm run lint -- <files>` (Biome, never `--write`) |
| Web build | `npm run build` |
| Core bundle check | `npm run check:core` (bundles `src/core` for the Background Runner) |
| E2E (web layer) | `npm run e2e` |
| Android debug build | `npm run build && npx cap sync android && (cd android && ./gradlew assembleDebug)` |

A change is done when `npm test`, `npm run typecheck`, `npm run build` and the
lint of the changed files pass. Run the Android debug build too when the change
touches `android/`, `capacitor.config.ts` or native plugins.

## Browser dev mode

Reviewers and the builder look at the app in a desktop Chromium at phone size,
not on a device, so `npm run dev` must give a working app in a plain browser:

- `src/platform/` has web stand-ins for every native adapter: `jeep-sqlite` for
  the database, plain storage for secrets (dev only), and no-ops for share,
  haptics and the background runner.
- Real feed URLs fail in a browser because of CORS. The web HTTP adapter serves
  the fixture corpus in `fixtures/feeds/` for `https://fixtures.local/<file>`
  URLs, so flows like "add a feed" can be exercised with those.
- The AI backend in dev mode is a deterministic fake. Never put a real API key
  into the app or the repo.

View pages at 412×915 (a common Android phone size), in light and dark mode:
`agent-browser --session <name> set viewport 412 915` and
`agent-browser --session <name> set media dark` (or `light`).

## Rules

- `src/core/` is pure TypeScript: no DOM, no `window`, no `@capacitor/*`. Only
  `src/platform/` imports Capacitor plugins.
- Native HTTP goes through the `CapacitorHttp` direct API in `src/platform/http.ts`.
  Global fetch patching stays off.
- Only the WebView writes to SQLite. Schema changes are Drizzle migrations
  generated with `drizzle-kit generate`, forward-only; never edit a merged migration.
- Feed and page HTML is untrusted: sanitize it with DOMPurify before rendering.
  Titles and list text are rendered as text, never through `innerHTML`.
- API keys live only in secure storage (Keystore). They are never logged,
  exported, or included in Android backups.
- Every UI string comes from the English string catalog. Dates use `Intl`.
- Use Ionic components in Material ("md") mode and theme through Ionic CSS
  variables; no hard-coded colours.
- Dependencies: only packages from `STACK.md`, within its version ranges.
  `react-router-dom` stays on `~6.30` (Ionic 9 breaks on 7+).
- No analytics, trackers or network calls other than feeds, article pages and
  the AI provider the user chose.
- New logic in `core` and `data` gets Vitest tests. Repositories are tested
  against `better-sqlite3` with the same Drizzle schema.

## What only a human can check

Background refresh, secure storage, on-device AI (Gemini Nano), the share
sheet, the system back gesture, splash screen and status bar, release signing
and Play Console uploads need a real device or account. When an acceptance
criterion depends on one of them, the builder verifies what it can in the
browser and in tests, and lists the device check under "Needs device check" in
`build.md`. The release keystore is never in the repo: the release build reads
its path and passwords from `~/.gradle/gradle.properties`.
