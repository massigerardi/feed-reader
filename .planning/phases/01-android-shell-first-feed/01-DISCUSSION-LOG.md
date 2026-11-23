# Phase 1: Android Shell & First Feed - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-11-23
**Phase:** 01-android-shell-first-feed
**Areas discussed:** App identity, Play account & devices, Navigation skeleton, Add-feed flow

---

## App identity

| Option | Description | Selected |
|--------|-------------|----------|
| Keep 'feed-reader' for now | Working name; real store name in Phase 6 | ✓ |
| I have a name | User provides the name | |
| Suggest some | Claude proposes names | |

| Option | Description | Selected |
|--------|-------------|----------|
| xyz.blinx.feedreader | Based on a domain the user owns | |
| Ambulando-based | e.g. com.ambulando.feedreader | |
| Let me specify | Exact ID from user | ✓ (`app.ambulando.feedreader`) |

| Option | Description | Selected |
|--------|-------------|----------|
| Material You | Wallpaper-based dynamic color with brand fallback | ✓ |
| Fixed brand color | Same look on every phone | |
| You decide | Claude picks | |

| Option | Description | Selected |
|--------|-------------|----------|
| Simple placeholder | Generated adaptive icon now, final art before launch | ✓ |
| I'll provide art | Leave a slot | |

**User's choice:** Working name "feed-reader", applicationId `app.ambulando.feedreader`, Material You colors, placeholder icon.

---

## Play account & devices

| Option | Description | Selected |
|--------|-------------|----------|
| Personal account | 12 testers × 14 days closed test applies | ✓ |
| Organization | Needs D-U-N-S, exempt from the tester rule | |
| Already have one | Existing account | |

| Option | Description | Selected |
|--------|-------------|----------|
| Android 8 / API 26 | Matches the Gemini Nano plugin minimum | ✓ |
| Android 7 / API 24 | Capacitor default; would need raising later | |
| Android 9 / API 28 | Drops more old phones | |

| Option | Description | Selected |
|--------|-------------|----------|
| One modern phone | Single recent device | ✓ |
| Several phones | Multiple brands/versions | |
| Emulator only | No physical device yet | |

| Option | Description | Selected |
|--------|-------------|----------|
| Play App Signing | Google holds signing key; upload key outside repo | ✓ |
| Self-managed key | Developer holds the only key | |

**User's choice:** Personal account, minSdk 26, one modern phone, Play App Signing.

---

## Navigation skeleton

| Option | Description | Selected |
|--------|-------------|----------|
| Bottom tabs | List · Filtered · Saved · Feeds, Settings in top bar | ✓ |
| Side drawer | Hamburger menu with categories, feeds, sections | |
| Single list + menus | Everything behind top-bar menus | |

| Option | Description | Selected |
|--------|-------------|----------|
| Chips across the top | Scrollable category chips above the list | ✓ |
| Dropdown in title | Category picker in the title | |
| You decide | Claude picks | |

| Option | Description | Selected |
|--------|-------------|----------|
| Comfortable | 2-line title, source + time, thumbnail right | ✓ |
| Compact | 1-line title, ~10 rows per screen | |
| User setting | Comfortable default, compact option later | |

| Option | Description | Selected |
|--------|-------------|----------|
| Top-bar menu | ⋮ overflow item for sort order | ✓ |
| Settings only | Global preference | |
| You decide | Claude picks | |

| Option | Description | Selected |
|--------|-------------|----------|
| Hidden until built | Tabs appear when their feature merges | ✓ |
| Visible, 'coming soon' | Final layout with placeholder screens | |

**User's choice:** Bottom tabs, category chips on top, comfortable rows, sort in ⋮ menu, unbuilt tabs hidden.

---

## Add-feed flow

| Option | Description | Selected |
|--------|-------------|----------|
| FAB on Feeds tab | + button on Feeds; empty list links to it | ✓ |
| FAB on both tabs | + on List and Feeds | |
| Top-bar + icon | No floating button | |

| Option | Description | Selected |
|--------|-------------|----------|
| Clear error | "This looks like a web page, not a feed…" | ✓ |
| Try common paths | Probe /feed, /rss now | |

| Option | Description | Selected |
|--------|-------------|----------|
| Say so and open it | "You already follow this feed", normalized URL match | ✓ |
| Silently ignore | Close the sheet | |

| Option | Description | Selected |
|--------|-------------|----------|
| Immediately | Save articles from the validation fetch | ✓ |
| On next refresh | Save feed only | |

**User's choice:** FAB on Feeds tab, clear error for web pages, duplicate notice + open, articles saved immediately.

---

## Claude's Discretion

- Brand fallback color, placeholder icon design, splash design
- Error wording beyond the web-page case
- Overflow menu and add-sheet details within Ionic md conventions

## Deferred Ideas

- Final app name, store listing and icon art (Phase 6)
- Probing common feed paths (part of FEED-02 autodiscovery, Phase 2)

## Revisions

- **2026-11-23, D-05:** The user chose "final release only, no intermediate releases". The early closed-test upload after Phase 1 is dropped. Debug builds are used on the phone until launch, and the upload key, release install and closed test move to Phase 6. The user accepted the trade-off: launch takes at least 14 days plus Google's review after the upload.
