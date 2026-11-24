# Phase 2: Complete Feed Reader - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-11-24
**Phase:** 2-Complete Feed Reader
**Areas discussed:** Images & privacy, Reader experience, List triage & refresh, Feeds & OPML

---

## Images & privacy

| Option | Description | Selected |
|--------|-------------|----------|
| Direct, CSP img-src https: | Open img-src to https:, no-referrer, lazy loading, strip trackers | |
| Proxy via native HTTP → data URLs | Fetch all images natively, keep the CSP strict | |
| Tap-to-load images | No images by default, placeholders | ✓ |

**User's choice:** Tap-to-load images.

| Option | Description | Selected |
|--------|-------------|----------|
| Setting, off by default | "Load images" setting; when on, thumbnails and article images load automatically | ✓ |
| Thumbnails always, reader tap-to-load | Thumbnails always load, article images tap-to-load | |
| No thumbnails at all | Drop thumbnails and change LIST-02 | |

**User's choice:** "Load images" setting, off by default.

| Option | Description | Selected |
|--------|-------------|----------|
| Native HTTP → cached blob | CapacitorHttp, cached locally, CSP stays strict, no Referer, offline | ✓ |
| Direct WebView load, CSP https: | Simpler, but loosens the CSP | |
| You decide | | |

**User's choice:** Native HTTP → cached blob.

| Option | Description | Selected |
|--------|-------------|----------|
| One tap loads all images in that article | One bar or tap loads every image | ✓ |
| Per image | Each placeholder loads its own image | |
| Per image + "always for this feed" | Per image plus a per-feed setting | |

**User's choice:** One tap loads all images in the article.

| Option | Description | Selected |
|--------|-------------|----------|
| Strip, keep a link | Remove video/audio/iframes/forms/fonts, leave an "Embedded media" link | ✓ |
| Strip silently | Remove with no trace | |
| You decide | | |

**User's choice:** Strip, keep a link.

---

## Reader experience

| Option | Description | Selected |
|--------|-------------|----------|
| Bottom bar buttons | ‹ Prev · Share · Aa · Save · Next › | |
| Horizontal swipe between articles | Carousel paging | |
| Both | Buttons plus swipe, with edge swipes ignored | ✓ |

**User's choice:** Both.

| Option | Description | Selected |
|--------|-------------|----------|
| Aa sheet in reader + Settings | Live sheet in the reader, mirrored in Settings | ✓ |
| Settings only | | |
| Reader only | | |

**User's choice:** Aa sheet in reader + Settings.

| Option | Description | Selected |
|--------|-------------|----------|
| Whole app | One theme for the app; text size for the reader only | ✓ |
| Reader only | Separate reader theme | |

**User's choice:** Whole app.

| Option | Description | Selected |
|--------|-------------|----------|
| On open; prefetch only for "always fetch" feeds | Extract on open, prefetch at refresh for READ-03 feeds | ✓ |
| Always on open, never prefetch | | |
| Prefetch all summary-only articles at refresh | | |

**User's choice:** On open; prefetch only for "always fetch" feeds.

| Option | Description | Selected |
|--------|-------------|----------|
| Menu: Share / Copy link | Action sheet; the WebView never navigates | ✓ |
| Pull RDX-01 forward: open in browser | | |
| Links inert | | |

**User's choice:** Menu: Share / Copy link.

---

## List triage & refresh

| Option | Description | Selected |
|--------|-------------|----------|
| Left → read/unread, right → save | IonItemSliding with an edge dead-zone | ✓ |
| Both actions on one side | | |
| Full swipe = action, partial = reveal | | |

**User's choice:** Left → read/unread, right → save.

| Option | Description | Selected |
|--------|-------------|----------|
| Stays until next refresh/leave | Read rows stay dimmed in place | ✓ |
| Disappears immediately | | |

**User's choice:** Stays until next refresh/leave.

| Option | Description | Selected |
|--------|-------------|----------|
| ⋮ overflow menu | Next to the sort order; mark-all toast with Undo | ✓ |
| Top-bar icons | | |
| Mixed | | |

**User's choice:** ⋮ overflow menu.

| Option | Description | Selected |
|--------|-------------|----------|
| Quiet: spinner + summary toast | Toast only for new articles or failures, with a link to Feeds | ✓ |
| Detailed progress | | |
| Silent | | |

**User's choice:** Quiet: spinner + summary toast.

| Option | Description | Selected |
|--------|-------------|----------|
| Cold start + resume | Refresh whenever data is more than 15 minutes old on foreground | ✓ |
| Cold start only | | |

**User's choice:** Cold start + resume.

---

## Feeds & OPML

| Option | Description | Selected |
|--------|-------------|----------|
| Tap → its articles; ⋮ → feed settings | Feed settings page with name, URL, always fetch, health, Remove | ✓ |
| Tap → feed settings; articles via button | | |
| Long-press for actions | | |

**User's choice:** Tap → its articles; ⋮ → feed settings.

| Option | Description | Selected |
|--------|-------------|----------|
| Delete all except Saved | Saved articles kept with their source name | ✓ |
| Delete everything | | |
| Ask each time if saved exist | | |

**User's choice:** Delete all except Saved.

| Option | Description | Selected |
|--------|-------------|----------|
| 30 days | | ✓ |
| 14 days | | |
| Adaptive | | |

**User's choice:** 30 days.

| Option | Description | Selected |
|--------|-------------|----------|
| Save at once, fetch in background; flatten folders | Fast import, errors shown through feed health | ✓ |
| Validate each before saving | | |
| Keep folder names as metadata | | |

**User's choice:** Save at once, fetch in background; flatten folders.

| Option | Description | Selected |
|--------|-------------|----------|
| Feeds tab ⋮ + empty state; export via share sheet | | ✓ |
| In Settings → Data | | |
| Both | | |

**User's choice:** Feeds tab ⋮ + empty state; export via share sheet.

| Option | Description | Selected |
|--------|-------------|----------|
| One → add directly; several → picker | Single-choice picker, first rel=alternate preselected | ✓ |
| Always confirm | | |
| Several → multi-select | | |

**User's choice:** One → add directly; several → picker.

---

## Claude's Discretion

- Image cache storage, size cap and eviction.
- Tracking-pixel heuristics and the DOMPurify allow-list.
- The "feed content is complete" heuristic.
- The reader open style and header layout.
- The swipe-to-page component.
- Refresh and import concurrency.
- Empty-state copy, Saved view sort order, Settings layout and toast wording.

## Deferred Ideas

- Opening in an external browser (RDX-01, v2).
- A per-feed "always load images" option.
- OPML folder metadata.
- An adaptive staleness threshold.
- A Settings → Data section (possibly Phase 4, with DATA-03).
