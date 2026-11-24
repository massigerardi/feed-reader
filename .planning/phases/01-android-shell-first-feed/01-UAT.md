---
status: complete
phase: 01-android-shell-first-feed
source: [ROADMAP.md Phase 1 success criteria, factory/jobs/001-007 build.md "Needs device check" (phase built by the software factory; no SUMMARY.md files)]
started: 2026-11-23T21:30:00Z
updated: 2026-11-23T20:59:42.787Z
---

## Current Test

[testing complete]

## Tests

### 1. Cold Start Smoke Test
expected: After a fresh install of the current development build, the app opens from the launcher: splash, then the List tab with the "No feeds yet" empty state and an "Add a feed" link; the bottom tab bar shows only List and Feeds. No crash, no white frame.
result: pass

### 2. Add an https feed
expected: On the Feeds tab, tap the + button, paste `https://hnrss.org/frontpage` and confirm. The sheet closes, the feed appears in the Feeds list with its title and favicon (or an RSS icon), and its articles are already in the List tab without any refresh.
result: pass

### 3. Add an http-only feed
expected: Adding a feed that is served over plain http (no redirect to https) works the same way: it is saved with its title and its articles appear in the List tab.
result: pass

### 4. Web page URL is rejected clearly
expected: Adding `https://example.com/` shows "This looks like a web page, not a feed. Paste the site's RSS/Atom feed URL." and saves nothing.
result: pass

### 5. Duplicate feed
expected: Adding `http://hnrss.org/frontpage/` (same feed, different scheme and trailing slash) shows "You already follow this feed" and opens that feed instead of adding a second one.
result: pass

### 6. Reading list rows
expected: The List tab shows articles newest first. Each row shows the article's own title (not the feed's name) on up to two lines, plus the source and a relative time. No duplicate articles.
result: pass

### 7. Oldest-first sort persists
expected: In the top-bar ⋮ menu choose "Oldest first": the list starts with the oldest article. Swipe the app away from recents and reopen it: the list still starts with the oldest article and ⋮ shows "Oldest first" selected.
result: pass

### 8. Smooth scrolling with a large feed
expected: With a large feed added (hundreds or thousands of articles), flinging the List up and down is smooth: rows never flash blank or stutter, and the list keeps loading to the end.
result: pass

### 9. Feeds survive a restart
expected: After swiping the app away and reopening it, the Feeds tab still lists every added feed and the List tab still shows their articles, with no duplicates.
result: pass

### 10. Back gesture
expected: On the List tab, back sends the app to the background and reopening shows the same screen. After switching List → Feeds → List → Feeds, back still sends the app to the background (no tab switching). With the add-feed sheet open, back closes only the sheet.
result: pass

### 11. System bars, edge-to-edge and launcher icon
expected: In both light and dark mode the status bar area takes the toolbar's colour with readable icons, the toolbar reaches under the status bar while its title sits below it, the tab bar sits above the navigation bar with nothing tappable under either bar, and the launcher icon shows the orange tile with the white RSS mark, unclipped.
result: pass

### 12. Dark-mode switch
expected: Switching the phone's dark mode in Settings and returning to the app shows it directly in the new mode, both ways, with no orange frame and no frame in the old mode, and matching status-bar icons. Same result when the app sat in the background about 5 minutes before the switch.
result: pass

### 13. Material You colour
expected: On Android 12+, the app's primary colour follows the wallpaper accent instead of the brand orange.
result: pass
reason: "Verified on the user's phone (OnePlus CPH2709, Android 16) on 2026-11-23 during job 002 device checks: --ion-color-primary was #adc6ff (dark) / #005ac2 (light) from the wallpaper; the dynamic-colour code is unchanged since."

### 14. Signed release build installs and is accepted by Play
expected: A release AAB signed with the real upload key installs on the phone and is accepted on a Play Console closed-testing track with no target-API or 16 KB warning.
result: skipped
reason: "Deferred follow-up: Phase 6 (DIST-03/04) per D-05, revised 2026-11-23 on the user's instruction \"I want to do the final release only, no intermediate releases\". Release signing was verified with a throwaway key in job 001."

## Summary

total: 14
passed: 13
issues: 0
pending: 0
skipped: 1

## Deferred Follow-Ups

```yaml
- test: 14
  idea: "Signed release AAB with the real upload key, release install on the phone and Play closed-testing upload — Phase 6 (DIST-03/04), D-05: one release only, at the end"
  deferred_at: 2026-11-23
```

## Gaps

[none]
