# Phase 3: Cloud AI Categorization - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-11-26
**Phase:** 03-cloud-ai-categorization
**Areas discussed:** Category boundaries, Source country, Setup/cost/failures, Browsing and status

---

## Category boundaries

| Question | Options (selected in bold) |
|----------|----------------------------|
| Domestic action on one sector | **Follows its sector** / Politics if government acts / Health only is special |
| Foreign government acting in a sector | **World** / Its sector |
| Own diplomacy, defence, EU news | **Politics at home** / All World / EU counts as home |
| Remaining proposals | **Accept all** / Accept with changes / Review one by one |

## Source country

| Question | Options (selected in bold) |
|----------|----------------------------|
| How a feed's country is known | **Guessed, user can fix** / Model infers it / User picks per feed / One home country |
| After the user changes it | **New articles only** / Ask to re-analyze / Re-analyze automatically |

## Setup, cost, failures

| Question | Options (selected in bold) |
|----------|----------------------------|
| Default daily cap | **200,000** / 100,000 / No cap |
| Invalid output | **Store nothing, retry** / Retry only if unreadable / Always Other |
| Injection wording | **Contained and tested** / One article per call / Keep wording |
| First analysis | Last 3 days / Show count and confirm / **Only new articles** (later replaced) |
| http:// servers | **Local network only** / Plus VPN ranges / Any with warning / https only |
| Feed name sent | Publisher's name / Custom name / No feed name. **Free text:** "no feed name, ony title and web address" |
| Meaning of web address | Plain-text follow-up. **Free text:** "full link" |
| Which link | **Article link** / Feed address / Both |
| Send summary | **No, title and link only** / Yes |
| Send country code | **Yes** / No |
| What to queue (after "queue all the articles for analysis") | **Every stored article, newest first** / Every unread / Last 3 days |

## Browsing and status

| Question | Options (selected in bold) |
|----------|----------------------------|
| Chip row | Only with unread / Always all 12 / **All 12, empty dimmed** |
| Waiting and failed rows | Quiet / Label every row / Banner only. **Free text:** "articles not analyzed do not appear" |
| No-key prompt | **Dismissible card** / Chip row invites / Settings only |
| Manual retry | Retry all in banner / Automatic only. **Free text:** "automatic retry; after 3 times show the article as it is" |
| While analysis is paused | **Show them** / Keep hidden / Banner opens them |
| Move FILT-11 into Phase 3 | Move hide + banner / Move all / **Keep in Phase 4** |

**Notes:** Keeping FILT-11 in Phase 4 means the hiding behaviour applies from Phase 4; Phase 3 shows unanalyzed articles. "Only new articles" was superseded by queueing every stored article.

## Claude's Discretion

Status presentation; progress and banner design. Not discussed: default models, evaluation languages, labelers, pass marks, fixture sources.

## Deferred Ideas

FILT-11 hiding behaviour (Phase 4).
