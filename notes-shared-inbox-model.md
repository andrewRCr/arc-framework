# Notes: Shared-Inbox Model

## Planning review history

### Draft, pass 1 of 2 (2026-12-22)

- **Reviewed:** `draft-shared-inbox-model.md` at
  `6cbda533723a6777f465d7f52da1d9bfd26128728f9dd4d42ebda49487c6ced8`, by an independent reviewer in a disposable clone.
- **Rubric:** draft readiness, proportionality, design audit and source grounding.
- **Result:** 25 findings, verified as 2 critical, 17 major and 6 minor. 24 fixed, 1 rejected (F21, wording that changes
  nothing built).
- **Folded version:** `4f9428553ced620680d108c8dd77656ca2bfa6494e067adbe3302649cc002dff`. All findings originate in the
  original draft.

| Finding      | Grade    | Action and tag                                                                                    |
| ------------ | -------- | ------------------------------------------------------------------------------------------------- |
| F12          | critical | Fix, local: anything not listed as going ahead stops, in one ask                                  |
| F17          | critical | Fix, local: two homes across machines is a stated limit; `errand-queue-lists` widens its warning  |
| F2           | major    | Fix, new design: housekeeping deletes receipts older than 30 days; the lookup by entry is dropped |
| F3           | major    | Fix, new design: a `Captured by` field                                                            |
| F4, F23      | major    | Fix, local: stated limits for partial protection and older builds                                 |
| F5, F6, F22  | major    | Fix, local: each write observes every record its decision was read from                           |
| F7           | major    | Fix, local: review skips held entries; a returned entry shows why it was removed                  |
| F8, F13      | major    | Fix, local: how a wait is read; a `Decide` entry is never ready                                   |
| F9, F10      | major    | Fix, local: starting points for the review dates; overdue entries go first                        |
| F11          | major    | Fix, local: look up only the names that waits hold                                                |
| F14, F16     | major    | Fix, local: other `pm.mode` values; entries already on hold                                       |
| F15          | major    | Fix, local: what a removal lookup returns and searches                                            |
| F18          | major    | Fix, local: ADR-053 replaces the clause in ADR-042                                                |
| F1, F19, F20 | minor    | Fix, local                                                                                        |
| F24, F25     | minor    | Fix, local                                                                                        |
| F21          | minor    | Reject                                                                                            |

- **Corrections while folding:** the lookup by name also has to skip finished work, since today's reads the archive; an
  entry's ID is followed for the 30 days its move record lasts.
- **Entries added to other units:** `3427626d` (`nudge-offer-evaluation`) and `74520261` (`cutover-in-repo-removal`).
- **Next look approved:** a fix check of these changes, then pass 2.

#### Fix check, round 1 (2026-12-22)

- **Reviewed:** `6cbda533723a6777f465d7f52da1d9bfd26128728f9dd4d42ebda49487c6ced8` to
  `4f9428553ced620680d108c8dd77656ca2bfa6494e067adbe3302649cc002dff`. Runner independent.
- **Report:** `e20b0b9b4c06132e4bc78e7ff524dda16c6c9bdcb607863f7cd920043520f14f`; prompt
  `91196792e5a247b25c882ab14a03f8ce7c1a4df40d805471b9c5d0ed81feda31`.
- **Result:** 12 findings, verified as 7 major and 5 minor. All 12 fixed.

| Finding | Grade | Origin       | Action and tag                                                                                     |
| ------- | ----- | ------------ | -------------------------------------------------------------------------------------------------- |
| Q1      | major | F2's fix     | Fix, new design: each move deletes the older receipts, so the bound does not need housekeeping     |
| Q2      | minor | F2's fix     | Fix, local: a receipt stays while its entry is still in the inbox it left                          |
| Q3      | minor | F7's fix     | Fix, local: a return can recur; every recorded removal is compared, however old                    |
| Q4      | major | F6's fix     | Fix, local: the listing shows each clashing entry's two positions; a conflict is a queue repair    |
| Q5      | major | F8's fix     | Fix, local: a wait no longer follows an entry; one that has left is looked into at review          |
| Q6      | major | F17's fix    | Fix, local: `errand-queue-lists`' scope covers any two homes; two unstarted units are an exception |
| Q7      | major | F4's fix     | Fix, local: whichever side finds the other undoes its own write                                    |
| Q8      | minor | F12's fix    | Fix, local: triage reads the scope window again as it writes                                       |
| Q9      | major | F13's fix    | Fix, local: the next offer passes over a `Decide` entry; a person can still name one               |
| Q10     | major | F3, F9 fixes | Fix, local: the personal inbox admits the new fields                                               |
| Q11     | minor | PM wording   | Fix, local: the session-start offer is the main trigger, not the only one                          |
| Q12     | minor | F17's fix    | Fix, local: the guarantee covers one clone and its worktrees                                       |

- **Corrections while folding:** only an entry's latest receipt is kept; each group checks its own inbox; the first
  deletion's size is not stated; settling a queue conflict is a new stop, not one the drain has today.
- **Next look approved:** a second fix check of these repairs, then pass 2.

## For the specification

### Triage's stops, agreed with `autonomy-levels`

State each stop by its condition and reason, and give its kind only as a label, since the two units' terms are still
being reconciled. The kinds are those in `spec-review-orchestration-right-sizing.md` § Ground rules.

| Stop                                                                                          | Label                        |
| --------------------------------------------------------------------------------------------- | ---------------------------- |
| A decision, an unclear home, a new design unit, splitting an entry, settling a queue conflict | Design                       |
| Declining, merging duplicates, sending an entry to an unstarted unit                          | The person's own word        |
| Replacing a damaged queue                                                                     | Break-out                    |
| Settling an entry edited after it moved, where that could drop routed work                    | Break-out                    |
| A move that goes ahead                                                                        | None: it carries no decision |

- None of these is a gate, and no autonomy level releases any of them.
- No level reaches housekeeping, and none is planned. It stops only when it leaves something to decide, at every level.
  The records need no room for one: a sweep's transient identity is enough for a later grant to bind to.

---
