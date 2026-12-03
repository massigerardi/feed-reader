---
status: complete
phase: 03-cloud-ai-categorization
source: [ROADMAP.md Phase 3 success criteria, factory/jobs/033-047 build.md "Needs device check" and decision.md (phase built by the software factory; no SUMMARY.md files)]
started: 2026-12-03T13:28:15Z
updated: 2026-12-03T15:51:56.740Z
---

## Current Test

[testing complete]

## Tests

### 1. Cold Start Smoke Test
expected: Fresh install of the current development build opens from the launcher: splash, then the List tab. No crash, no white frame. With no AI backend configured the List tab shows your feeds' articles and one card "Sort your news by category" with Set up AI and Don't show again; there are no category chips and no analysis status.
result: pass

### 2. Setup card at large font (DIST-05)
expected: At 360dp wide with the largest system font and no AI backend, the card's heading and body wrap without being cut off, both buttons stay reachable, and the first article row starts right under the card.
result: pass

### 3. Back from the connect page keeps the card (DIST-05)
expected: Tap Set up AI, then use the Android back gesture on the connect page. You return to the List tab with the setup card still showing. Tapping Don't show again hides it for good, also after swiping the app away and reopening.
result: pass

### 4. Connect Anthropic and OpenAI keys (AI-03, SET-02, SET-03, SET-04)
expected: Choosing Own API key shows the consent text ("What is sent"), then the connect form with the Model field pre-filled with the cheap recommended default. A valid key passes Test key for Anthropic and for OpenAI, and Turn on analysis saves. The key is not shown again in plain text afterwards.
result: pass

### 5. Wrong key and offline (SET-03)
expected: A wrong key shows the "rejected this key" message and nothing is saved. In airplane mode Test key shows the offline message instead.
result: pass

### 6. Local OpenAI-compatible server (SET-03)
expected: With an Ollama (or similar) server on your Wi-Fi, an OpenAI-compatible connection with its base URL and a model name passes Test key, and Turn on analysis then saves without testing again.
result: skipped
reason: user skipped (no local server available)

### 7. Model choice (SET-04)
expected: Typing a model other than the recommended one shows "Other models may cost more." and a Use recommended model button that puts the default back. The model you saved is the one analysis uses.
result: pass

### 8. Disclosure in Settings (SET-07)
expected: Settings, AI analysis, shows a "What is sent" section that says article titles, links and feed country codes go to the chosen provider. It is also shown with no connection.
result: pass

### 9. Real feeds get categorized (AI-01, AI-05, AI-06)
expected: With a connected key and a few real feeds, new articles are analyzed once in batches and the status line shows progress. Articles end up with sensible categories, and failed ones retry later without duplicating requests.
result: pass

### 10. Multilingual feeds (AI-02)
expected: Feeds in at least two non-English languages (for example Spanish and Arabic or Japanese) get sensible categories. Accuracy figures still need the labeled evaluation set, so judge by eye here.
result: pass

### 11. Category chips and counts (LIST-06)
expected: The List tab shows All plus the category chips with unread counts. Choosing a chip shows only that category, reading an article lowers its count, and Mark all as read applies to that category only. Next and Previous in the reader stay inside the category.
result: pass

### 12. Chip row at large font (LIST-06)
expected: At 360dp wide with the largest system font, labels like "Culture/Cinema" and "Entertainment/Gossip" with a count are not clipped, the row scrolls by touch, and a selected chip scrolls into view.
result: pass

### 13. Usage figures and daily cap (SET-05, SET-06)
expected: Settings shows this month's token usage and the daily limit line. Setting a low daily limit pauses analysis with a clear message, and articles stay in the list unanalyzed.
result: pass
note: minimum limit is 20,000 by design (UI-SPEC item 5); the refusal below it was judged clear

## Summary

total: 13
passed: 12
issues: 0
pending: 0
skipped: 1
blocked: 0

## Gaps

[none yet]
