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

---
