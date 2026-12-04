# Phase 4: Exclusion Filtering - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-12-04
**Phase:** 4-Exclusion Filtering
**Areas discussed:** Criterion evaluation, Filtered section and overrides, Keyword rules, Pending state and retention, Export/import, Accuracy gate, Criteria editor UX

---

## Criterion evaluation

| Question | Options | Selected |
|----------|---------|----------|
| How criteria are evaluated | In the one call / Separate filter call / You decide | In the one call |
| Re-evaluation scope and warning | Last 7 days with confirmed count / Last 50 only / All unread | Last 7 days, confirm count |
| Preview before saving | Run it and show hits / Estimate only | Run it, show hits |
| Interaction with the daily cap | Same cap, new articles first / Ignore the cap | Same cap, new articles first |

**Notes:** All four recommended options chosen.

---

## Filtered section and overrides

| Question | Options | Selected |
|----------|---------|----------|
| Where Filtered lives | Chip in the category row / Own tab or page | Chip in the category row |
| Reason display | Criterion plus short reason / Criterion only | Criterion plus short reason |
| Overrides vs re-analysis | Override always wins / Restore holds per criterion | Override always wins |
| Gestures | Reader button plus swipe / Reader only | Reader button plus swipe |

**Notes:** All four recommended options chosen.

---

## Keyword rules

| Question | Options | Selected |
|----------|---------|----------|
| Matching across languages | Unicode word boundaries, case-insensitive / ASCII-style boundaries | Unicode word boundaries |
| Text searched | Title and feed summary / Title only | Title and feed summary |
| Scope and combination with AI | Global or one feed, hide wins / Keyword hits still analyzed | Global or one feed, hide wins |

**Notes:** All recommended options chosen.

---

## Pending state and retention

| Question | Options | Selected |
|----------|---------|----------|
| Banner behaviour | Opens a list / Informational | Opens a list |
| Release of held articles | Keep Phase 3 rules / Add a time limit | Keep Phase 3 rules |
| Cleanup | Daily on app open / Also unread articles | Daily on app open |
| Data on delete | Delete everything / Keep a tombstone | Delete everything |

**Notes:** All four recommended options chosen.

---

## Export/import

| Question | Options | Selected |
|----------|---------|----------|
| Import vs existing data | Merge, ask on conflicts / Replace everything | Merge, ask on conflicts |
| Overrides in the file | By article link / Not exported | By article link |
| File protection | Versioned, validated, rejects newer / Best effort | Versioned, validated, rejects newer |

**Notes:** All recommended options chosen.

---

## Accuracy gate

| Question | Options | Selected |
|----------|---------|----------|
| Threshold | Precision first (90/70/80) / Balanced F1 80% / Set after first run | Precision first |
| Dataset | Your languages plus 3 more / English plus 4 | Your languages plus 3 more |
| Gate scope | Blocks launch only / Blocks Phase 4 completion | Blocks the launch only |

**Notes:** The last choice departs from ROADMAP success criterion 5; the ROADMAP wording is to be updated at planning.

---

## Criteria editor UX

| Question | Options | Selected |
|----------|---------|----------|
| Where managed | New Filters page in Settings / Inside the Filtered view | New Filters page in Settings |
| Limits and guidance | Cap of 10 with examples / No cap | Cap of 10 with examples |
| Feedback | Per-criterion status line / None | Per-criterion status line |

**Notes:** All recommended options chosen.

---

## Claude's Discretion

- Wording of confirmations, banners and status messages; the token-estimate method; schema additions beyond the existing tables; Filters page layout.

## Deferred Ideas

- Google Gemini (privacy review); tombstones for deleted articles; removing unread articles after 30 days.
