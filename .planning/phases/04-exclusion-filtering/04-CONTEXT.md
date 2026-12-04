# Phase 4: Exclusion Filtering - Context

**Gathered:** 2026-12-04
**Status:** Ready for planning

<domain>
## Phase Boundary

The user describes in plain words what they never want to see, and the reading list excludes it. Every hidden article stays reviewable, explained and correctable. This phase delivers free-text criteria (add, edit, delete, toggle, preview), whole-word keyword rules, the Filtered section with its badge and reasons, manual overrides (restore, hide, change category), re-evaluation when criteria change, the Pending hold-back with its banner and setting, automatic cleanup of old articles, the versioned JSON export and import, and the accuracy gate.

Requirements: FILT-01 to FILT-12, AI-08, READ-06, DATA-03, BG-05 (16 in total; the ROADMAP lists all of them). AI-02's filtering half is also proven here.

Not in this phase: background refresh and on-device analysis (Phase 5), the privacy review and Play launch (Phase 6), Google Gemini (D-26 of Phase 3).

</domain>

<decisions>
## Implementation Decisions

### Criterion evaluation
- **D-01:** Criteria are evaluated **inside the single analysis call**, in the slot the output schema already reserves for filter verdicts (Phase 3 D-25). New articles cost no extra request. — **Reversibility:** costly — the prompt, the output schema and the stored verdicts all depend on it; a separate call would need a new request path and re-measured accuracy.
- **D-02:** Adding a criterion runs a separate, cheaper pass **for that criterion only** over stored articles, writing one `criterion_matches` row per article and criterion. Existing verdicts for other criteria are not recomputed.
- **D-03:** When a criterion is added, edited or enabled, the articles re-evaluated are those **from the last 7 days** (the filtered-retention window). The app shows "N articles, about X tokens" and **asks for confirmation** first (FILT-08). The prompt is skipped when no user API key is in use.
- **D-04:** The preview before saving (FILT-09) **actually evaluates** the last 50 stored articles for that one criterion and lists those it would hide, each with its reason. The results are kept, so saving the criterion does not pay for them again. The preview shows its token cost before it runs.
- **D-05:** Re-evaluation counts against the **same daily token cap** (SET-06). New articles keep priority (Phase 3 D-29); re-evaluation uses what is left and resumes the next day. A banner says so when it is waiting.

### Filtered section and overrides
- **D-06:** Filtered is a **chip in the existing category chip row**, beside All and the categories, with today's filtered count as its badge (FILT-10). It reuses `CategoryChips`; no new route.
- **D-07:** A filtered article shows the **criterion plus a short reason** on its row, in one line such as "No sport: match report" (FILT-03). The reader header repeats it (READ-06). A keyword hit shows "Keyword: <word>". A manual hide shows "Manually hidden".
- **D-08:** **An override always wins.** A restored article ("not a match") stays visible even if a later criterion matches it, until the user hides it again. A category override beats any new AI category. Re-evaluation never clears an override. — **Reversibility:** costly — export, import and cleanup all assume overrides are permanent.
- **D-09:** Restore ("not a match") and hide are **a swipe action on rows and a button in the reader**, with an undo toast. The category is changed from the reader's category line.

### Keyword rules
- **D-10:** Matching uses **Unicode word boundaries, case-insensitive**, so "Trump" does not match "trumpet" and accented and non-Latin text works. Languages written without spaces (Chinese, Japanese) fall back to substring matching, and the editor says so.
- **D-11:** A rule searches the **title and feed summary** already stored at ingest, so it runs offline and before any AI call. The reader text is not searched.
- **D-12:** A rule applies to **all feeds or one chosen feed**. A keyword hit **hides at once and the article is not sent for criteria evaluation** (saves tokens). It still gets a category through the normal analysis.

### Pending state and retention
- **D-13:** The "N awaiting analysis" banner **opens a list of the held articles** (FILT-11). A setting, "Show unanalyzed articles in the list", turns the hold-back off.
- **D-14:** The release rules from Phase 3 stand: held articles are shown while analysis is paused (cap, key, offline) and after 3 failed attempts. The banner states the pause reason. No time-limit release.
- **D-15:** Cleanup runs **daily when the app opens** (BG-05): filtered articles older than 7 days and read, unsaved articles older than 30 days are deleted. Saved articles are never removed. It needs no background work in this phase.
- **D-16:** Cleanup **deletes everything** about the article: classification, verdicts and override go with it (cascade). *Amended by D-26:* the article's identity key is kept in a tombstone so it is not re-ingested.

### Export and import
- **D-17:** Import **merges** into what is on the device: it adds criteria, keyword rules and overrides, skipping exact duplicates. Settings in the file replace the current ones after a confirmation that lists them (DATA-03).
- **D-18:** Overrides are exported **keyed by the article's URL**, so they reattach if that article is fetched again. Overrides for articles that never return stay inert and are dropped by cleanup.
- **D-19:** The file is **versioned and strictly validated**: a format version, a size cap, and the whole file is rejected if it is invalid or from a newer version. API keys and the consent record are never written to or read from the file. — **Reversibility:** one-way — the format is a published contract once users keep backup files.

### Accuracy gate (AI-08)
- **D-20:** The gate is **precision first**, because wrongly hiding a wanted article is worse than showing an unwanted one: filter precision of at least **90%** per language, recall of at least **70%**, and categorization accuracy of at least **80%**. The figures are the product owner's sign-off for planning; the first live run may justify revisiting them.
- **D-21:** The labeled set covers **the languages the product owner reads plus three more** (for example Spanish, Arabic, Japanese). Two native readers label each article and the product owner adjudicates disagreements, as proposed in Phase 3. Real feed text enters the repository only after the product owner agrees; until then use hand-written fixtures.
- **D-22:** The gate **blocks the Play launch (Phase 6), not Phase 4's completion**. Phase 4 completes once filtering works and the evaluation harness runs against the labeled set. This differs from ROADMAP success criterion 5, which reads as if Phase 4 were not done until the threshold is met. The ROADMAP wording must be updated at planning.

### Criteria editor
- **D-23:** Criteria and keyword rules are managed on a **new Filters page in Settings**, with two sections, Criteria and Keyword rules, also reachable from the Filtered view. It reuses the Settings page patterns from Phase 3.
- **D-24:** At most **10 enabled criteria**, **200 characters** each, with placeholder examples such as "celebrity gossip" and a note that short topic phrases work best.
- **D-25:** Each criterion shows a **status line**: "hid N in the last 7 days" or "no matches yet", plus a plain message when its evaluation is waiting on the cap or the key.

### Decided after research (2026-12-04)
- **D-26:** Cleanup keeps a **tombstone of the article's identity key only** (a small `purged_articles` table, no content, override or verdicts), so a cleaned-up article is not re-ingested as new on the next refresh. This amends D-16. The research found that without it an AI-hidden article returns unfiltered (articles older than 72 hours are never analyzed) and a read one returns unread. — **Reversibility:** costly — ingest, cleanup and export all consult it.
- **D-27:** D-15 reads as in REQUIREMENTS BG-05 and the ROADMAP: filtered articles older than **7 days** are removed whether read or not; **read, unsaved** articles older than **30 days** are removed. The clock for both windows is the **article date** (the same clock as D-03). A manual or keyword hide of an article already older than 7 days is therefore deleted at the next cleanup; the UI-SPEC and the plans must say so.
- **D-28:** **Imported criteria always arrive turned off** (not only those over the limit). The review shows counts only, as the UI-SPEC says; the user enables each criterion on the Filters page, which opens the cost confirmation. This settles the disagreement between AI-SPEC Section 4b (criteria text shown) and UI-SPEC F-10 (never shown) in favour of counts only plus disabled criteria; `04-UI-SPEC.md` is updated to match.
- **D-29:** The criterion-only pass covers **only articles that already have a classification** (that is, analyzed ones). Articles older than 72 hours that were never analyzed fail open (shown) and the Filters page states this limit. This is the research's recommendation, taken as the default; say if you want the pass widened.

### Claude's Discretion
- Exact wording of the confirmation, banner and status messages, within the tone of the existing Phase 3 copy.
- The token estimate method for the confirmation (any reasonable estimate, labeled "about").
- Table and index changes needed beyond the existing `criteria`, `criterion_matches` and `article_override` tables.
- How the Filters page lays out its two sections.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Phase definition
- `.planning/ROADMAP.md` § Phase 4 — goal, success criteria and the AI-SPEC research the phase must run (criteria prompt design, verdict storage, eval methodology, the AI-08 threshold).
- `.planning/REQUIREMENTS.md` — FILT-01 to FILT-12, AI-08, READ-06, DATA-03, BG-05; AI-02 (filtering half).

### Decisions carried forward
- `.planning/phases/03-cloud-ai-categorization/03-CONTEXT.md` — D-15 and D-17 (validation and injection containment), D-20 and its Phase 4 note on hiding unanalyzed articles, D-23 (no re-analysis on a version change), D-25 (the reserved verdict slot), D-27 to D-29 (refunds, removed feeds, cap priority).
- `.planning/phases/03-cloud-ai-categorization/03-AI-SPEC.md` — the analysis call design, evaluation plan and proposals for labelers and pass marks.
- `.planning/phases/03-cloud-ai-categorization/03-UI-SPEC.md` — the design contract the Filtered chip, banner and Filters page must follow.

### Security and evidence
- `.planning/phases/03-cloud-ai-categorization/03-SECURITY.md` — accepted risks and warnings W1 to W7; W1 (country codes not validated) must be closed before any import path exists, and import is built in this phase.
- `.planning/phases/03-cloud-ai-categorization/03-VERIFICATION.md` — what is verified and what is still owed (live injection run, accuracy run).
- `docs/runbooks/ai-evaluation.md` — how the live evaluation is run.

### Code
- `src/data/schema.ts` — `criteria`, `criterion_matches`, `article_override`, `article_classification`, `analysis_state`.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `criteria`, `criterion_matches` and `article_override` tables already exist in `src/data/schema.ts` (verdict per article and criterion, with provider, model and prompt version; override with visibility and category).
- `CategoryChips` and `categoryChipState.ts`: the chip row and counts the Filtered chip joins.
- `src/services/analysis/` (`runAnalysis.ts`, `classifyBatch.ts`, `controller.ts`, `status.ts`, `policy.ts`): the batching, validation, cap and pause logic that criteria evaluation extends.
- `Disclosure` and the AI analysis settings page: patterns for the Filters page.
- `src/services/opml/`: an existing import and export path with hostile-file hardening, a model for DATA-03.
- `evals/` (`harness.ts`, `scoring.ts`, `dataset.ts`, `categorization.eval.ts`, `evals/data/`): the evaluation harness that gains filter scoring.

### Established Patterns
- The factory builds one requirement per job from the GSD plans; merges go to `development`.
- Overrides and analysis results are separate from articles, so cleanup relies on cascade deletes.
- Model output is always validated against a strict schema before use; invalid output becomes "Other" and never hides an article on its own.
- `src/services/analysis/index.ts` is already 306 lines: new logic goes in new modules.

### Integration Points
- The reading list query must exclude filtered and pending articles and honour overrides.
- The analysis payload and prompt carry the enabled criteria; the reserved verdict slot in the output schema is filled and validated.
- Settings gains the Filters page and the "show unanalyzed articles" switch.
- App open triggers cleanup, as it already triggers refresh.

</code_context>

<specifics>
## Specific Ideas

- Wrongly hiding an article is the failure to avoid: the gate is precision first, and every hidden article stays reviewable for 7 days with its reason.
- The user's own key pays for everything, so every action that spends tokens (preview, re-evaluation) states its cost first.

</specifics>

<deferred>
## Deferred Ideas

- Google Gemini as a provider (Phase 3 D-26): revisit at the privacy review (DIST-03).
- A tombstone to keep overrides for deleted articles: rejected for cost and export complexity; revisit if users report re-shown articles.
- Removing unread, unsaved articles after 30 days: not adopted, so nothing the user never saw is silently dropped.

### Open from earlier phases
- The live per-language accuracy run and the live prompt-injection run are still owed from Phase 3 (see `03-VERIFICATION.md`); they feed the AI-08 gate.
- `REQUIREMENTS.md` AI-01 and the ROADMAP Phase 3 criterion 2 still list 12 categories; the code has 13 (`music`).

</deferred>

---

*Phase: 4-Exclusion Filtering*
*Context gathered: 2026-12-04*
