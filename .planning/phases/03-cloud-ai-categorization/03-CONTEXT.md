# Phase 3: Cloud AI Categorization - Context

**Gathered:** 2026-11-26
**Status:** Ready for planning

<domain>
## Phase Boundary

With the user's own API key (Anthropic, OpenAI or an OpenAI-compatible base URL), each article is sorted into exactly one of 12 preset categories, in any language, within a daily token cap, and the reading list can be browsed by category. Without a key the app stays a plain reader.

Not in this phase: filtering by user criteria, hiding unanalyzed articles (FILT-11), category override, background or on-device analysis.

**These decisions override `03-AI-SPEC.md` where they differ.** See "Where the AI-SPEC is now out of date".

</domain>

<decisions>
## Implementation Decisions

Prior decisions still apply: the category chip row at the top of the list, All then the 12 categories (01-CONTEXT D-11); Settings behind the gear icon (01-CONTEXT D-09). Framework: Vercel AI SDK, no tracing or analytics (03-AI-SPEC §2, SET-08).

### Category rules
- **D-01:** A clear topic beats geography. Country holds the source country's news with no clearer topic (local events, accidents, crime). World holds foreign news with no clearer topic, plus foreign politics, diplomacy, war and disasters. A foreign non-political topic story takes its topic (US tech launch: Tech).
- **D-02:** Domestic government action on one sector follows the sector (schools: Society; pensions, labour: Economy; tech rules: Tech; environment law: Science; health reform: Health). Whole budget, elections, constitution, justice, defence, government stability and party fights: Politics.
- **D-03:** A foreign government, parliament, party or court acting, including on a sector (French health reform seen from Italy): World. Foreign studies, outbreaks, companies and matches take their topic; foreign central-bank decisions: Economy.
- **D-04:** The source country's own government or parliament deciding or disputing foreign policy or defence: Politics. Events abroad or between other states: World. EU news: World unless centred on the effect at home.
- **D-05:** The spec's remaining boundary proposals are accepted as written (03-AI-SPEC §1b, Q1 and Q5 to Q17), including:
  - Effects on prices, jobs, firms or markets, company earnings, mergers and layoffs: Economy. Product launches: Tech. Sport club finances and transfers: Sport.
  - Party or parliament contest: Politics. Rights, lived conditions, social movements: Society. Pay strike: Economy.
  - A single incident: Country (abroad: World). A pattern or debate about a social problem: Society.
  - Conduct in a public role takes that role's category (officeholder corruption: Politics; doping: Sport). Celebrity private legal trouble: Entertainment/Gossip.
  - Works, reviews, releases, festivals, awards: Culture/Cinema. Private lives, feuds, reality TV: Entertainment/Gossip.
  - Mayor, council or regional government decisions: Politics, with D-02 for single-sector measures.
  - Human disease or treatment: Health. Basic research, space, climate trends, wildlife: Science.
  - Games and consoles: Tech. Esports: Sport.
  - Diet and wellbeing: Health. Food, travel, fashion, trivia: Entertainment/Gossip. Religion: Society.
  - Cross-border story centred on source-country people abroad: domestic.
  - Other only for ads, deals, horoscopes, puzzles, text too thin to judge, mixed roundups and invalid output.

### Source country
- **D-06:** Each feed has a source country. The app suggests it from the web address and feed language; the user can change it in Feed settings. — **Reversibility:** costly — it needs a schema column and is part of the prompt input, so changing the design later means a prompt version bump and paid re-analysis.
- **D-07:** A feed with no clear country (international outlet) has none: never Country, and its politics is World.
- **D-08:** The feed's country code **is sent** with each article.
- **D-09:** Changing a feed's country affects only articles analyzed afterwards. No re-analysis.

### What is sent to the provider
- **D-10:** Each article is sent as **title, article link and the feed's country code only** (plus the internal ref used to match results). No summary or article text, no feed name (publisher's or custom), no feed language. — **Reversibility:** costly — adding fields later is a prompt version bump and paid re-analysis, and changes the disclosure.
- **D-11:** The link is the article's own link with any username and password removed. The feed's address is never sent.
- **D-12:** The disclosure (SET-07) must name exactly what is sent and come before the first send. (Its Google free-tier statement is dropped with Gemini: D-26.)

### Queue, cost and failures
- **D-13:** Connecting a key queues **every stored article, newest first**. This replaces the spec's 3-day window and 30-per-new-feed limit.
- **D-14:** Default daily token cap: **200,000**, user-changeable.
- **D-15:** A single invalid category becomes Other. An unreadable or truncated reply, or a batch (4 or more) where at least half the categories are invalid, stores nothing and is retried; analysis stops after repeated failures (spec guardrail G12 accepted). This is the agreed reading of AI-01 and success criterion 4.
- **D-16:** Retries are automatic only. After 3 failed attempts the article is shown as it is (uncategorized). No manual retry button.
- **D-17:** Success criterion 4's "cannot change the result" is read as **contained and tested**: injected text cannot run actions, break the output format or leak the key; its effect on categories, own or batch neighbours', is measured with attack fixtures against a pass mark. Hidden text (comments, script bodies, zero-width characters) is stripped from anything sent. Batching stays.
- **D-18:** `http://` base URLs only for local-network addresses, with a warning; everything else must be `https://`.

### Browsing and status
- **D-19:** The chip row always shows All plus all 12 categories in fixed order, with unread counts; empty categories are dimmed.
- **D-20:** In Phase 3 unanalyzed articles stay in the list, shown without a chip. Hiding them is Phase 4 (see Deferred Ideas).
- **D-21:** When analysis is paused (daily cap, rejected key, offline), a banner says why (SET-06).
- **D-22:** Without a key: one card above the list pointing to AI setup, dismissible for good; setup stays in Settings; no chip row until a key is connected.

### Decided at planning (2026-11-26)
- **D-23:** A prompt or taxonomy version change re-analyzes **nothing**. Stored results are kept; only articles without a result use the new prompt. This drops the spec's version-based requeue condition and its tests.
- **D-24:** Reading-list rows carry no pending or failed label (confirms UI-SPEC open point 1). Status shows on the reader's category line and as counts on the AI analysis page.
- **D-25:** The title, link and country payload (D-10) stays in Phase 3. The reserved filter verdicts keep their place in the output schema; Phase 4 decides whether to send more, knowing that means paid analysis.
- **D-26:** **Google Gemini is not offered in Phase 3.** Research found its API terms restrict clients offered to users in the EEA, Switzerland and the UK to paid services and require users to be 18+. No Google provider option, adapter, SDK package, default model or Google disclosure or connect copy. This overrides the AI-SPEC, UI-SPEC and RESEARCH wherever they name Google.
- **D-27:** An attempt is refunded **only when the request was certainly not billed**. A billed failure counts, so no article is paid for more than 3 times.
- **D-28:** Saved articles of removed feeds are **not analyzed**. This narrows D-13 to articles of current feeds.
- **D-29:** A backlog may use the whole daily cap; newer articles then wait for the next day. No reserve; newest first.
- **D-30:** A change of provider, model or base URL **clears waits and pauses only**. Attempt counts are kept, so D-27's limit holds across connections; an article that failed 3 times stays uncategorized.
- **D-31:** An article the provider rejects when sent alone **counts that attempt**, although the request is not billed. This is the one agreed exception to D-27's refund rule.
- **D-32:** On a phone where consent was not given, nothing is sent until the user agrees there. A **restored** connection, with or without a key, asks for consent again before analysis resumes (D-12).

### Decided after plan re-check (2026-11-27)
- **D-33:** One article's own retries do not pause analysis for others: retries of the same articles count **once** toward the repeated-failure stop (D-15). It still stops when different batches keep failing, and D-27's limit holds.
- **D-34:** Removing a feed **starts over**. Adding it again may send its articles again with fresh attempt counts; this is accepted as outside D-27, and nothing extra is kept after removal.
- **D-35:** Approved wording: the pause banner "Analysis paused: agree again to what is sent from this phone." with a **Review** button, and the disclosure narrowed to articles "from the feeds you follow". The disclosure is reviewed again at DIST-03.

### Claude's Discretion
- Progress indication during analysis, banner layout and copy (string catalog).
- Not discussed, so the AI-SPEC proposals stand until revisited: default models per provider, evaluation languages, labelers, quality pass marks, the Phase 3 exit, and whether real feed text may enter the public repository (use hand-written fixtures until agreed). The AI-08 threshold stays with Phase 4.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### AI design contract
- `.planning/phases/03-cloud-ai-categorization/03-AI-SPEC.md` — framework, native-fetch adapter, ledger, evaluation and guardrails. Superseded where this file differs.

### Scope and requirements
- `.planning/ROADMAP.md` § Phase 3 — goal and success criteria.
- `.planning/REQUIREMENTS.md` — AI-01 to AI-07, SET-01 to SET-07, LIST-06, DIST-05; FILT-11 (Phase 4).
- `.planning/research/ARCHITECTURE.md` — analysis tables and state-derived work. The AI-SPEC places SDK adapters in `src/services/analysis`, not `src/core`.
- `.planning/research/PITFALLS.md` — taxonomy overlap and injection.

### Prior decisions and security
- `.planning/phases/01-android-shell-first-feed/01-CONTEXT.md` — D-09, D-11.
- `.planning/phases/02-complete-feed-reader/02-CONTEXT.md` — list menu, Feed settings page (D-17).
- `.planning/phases/01-android-shell-first-feed/01-SECURITY.md` — accepted risks (R-1-01: reject non-https AI base URLs in code, now per D-18; R-1-03).
- `AGENTS.md` — repo conventions and commands.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `src/ui/components/ReadingList.tsx` — reserved category slot (`data-slot="category"`).
- `src/data/schema.ts` — `article_classification`, `analysis_state`, `article_override`, `criteria`, `criterion_matches` exist. `usage_ledger` and a feed country column do not.
- `src/ui/pages/FeedSettings.tsx` — home for the country setting.
- `src/ui/pages/Settings.tsx` — home for AI setup, usage and cap.
- `src/ui/components/ReadingListPage.tsx`, `ReadingOrderMenu.tsx` — list header and per-view actions.

### Established Patterns
- Forward-only Drizzle migrations; all UI text from the string catalog.
- The parser already returns feed `language`; it is not stored.

### Integration Points
- `src/platform/http.ts` is GET only; the LLM adapter needs POST (AI-SPEC §4).
- Analysis runs after refresh and on key connection, in the app's foreground.

</code_context>

<specifics>
## Where the AI-SPEC is now out of date

The planner must apply these and flag anything it cannot reconcile.

- **Payload (D-08, D-10):** replaces feed title, host name, language and 600-character summary in §4/4b, rubric D10, token estimates, truncation limits, the prompt's source rule and `DEFINITIONS`, and the "label from the same input" evaluation note. Cost and batch figures need recomputing. The article link is now untrusted input to injection fixtures.
- **Window (D-13):** replaces the 3-day / newest-30 queue and its tests. Estimates assuming a 600-article first run no longer bound the backlog.
- **Definitions (D-02 to D-05):** align `prompts.ts` definitions with these rules.
- **Known spec gaps to fix:** refund attempts only when a request was certainly not billed (D-27), without allowing unbounded resends; count rejected and coerced items; send the same link once; honour a stopped run (§5, "Gaps These Checks Are Expected to Expose").

## Open for the user

Resolved at planning: re-analysis (D-23), Phase 4 payload (D-25). The SET-07 and success criterion 1 wording was aligned with D-10 in commit 80a2053.

</specifics>

<deferred>
## Deferred Ideas

- **Google Gemini as a cloud provider (D-26):** revisit after the terms are read in full at the privacy review (DIST-03).
- **Phase 4 (FILT-11), already decided here:** unanalyzed articles are hidden until analyzed; they are shown while analysis is paused (cap, key, offline), and shown as they are after 3 failed attempts. FILT-11's banner and setting stay in Phase 4.

</deferred>

---

*Phase: 03-cloud-ai-categorization*
*Context gathered: 2026-11-26*
