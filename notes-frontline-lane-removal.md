# Notes: frontline-lane-removal

## Design review of the draft

`Heavy`, cap 2 for each loop, fold verification on. Each recorded pass holds its findings, accounts and actions as a
planning pass of this unit; its prompt and report are named there by file name and hash.

| Loop | Pass | Recorded as | Material findings | Ended as     |
| ---- | ---- | ----------- | ----------------- | ------------ |
| 1    | 1    | 1           | 12                | `re-entered` |
| 2    | 1    | 2           | 13                | `re-entered` |
| 3    | 1    | 3           | 17                | `re-entered` |
| 4    | 1    | 4           | 12                | `re-entered` |
| 5    | 1    | not yet     | 10                | open         |

### Loop 4, pass 1

Ended as `re-entered` after one fix-check round, which found 3 critical and 6 major problems in the fixes. The complete
set, its accounts and the fix check are in the recorded pass. The Owner cut the stop on frontline findings and its
closing command, approved the other six fixes and three changed success-signal points, and approved one fresh complete
design review of the reworked draft (2026-12-10, 11:34 am CT, "yes, agreed").

### Loop 5, pass 1

3 critical, 7 major and 4 minor findings, verified (the reviewer graded one minor as major); report
`draft-review-l5p1.md`. Six of the ten material ones were in rules added at 11:34 am CT. Actions: CUT F1, F2, F5 and F6;
accept F3; fix F4 and F7 to F14, with entries `20954b7d` and `5700445b` and a correction to `35f3f59c`. The Owner
approved the set, two changed success-signal points and one check of the changes (2026-12-10, 12:15 pm CT, "ok,
agreed"), and has no clone on the desktop or laptop. The pass is recorded once that check is settled. A second complete
pass needs its own approval.

## For the landing

- Run the check before the merge (the draft, What the removal keeps reading): frontline findings, responses, saved steps
  and the reason `frontline-inactive`, in every live unit's stored records and this clone's in-flight records. Take any
  to the Owner. On 2026-12-10 there were none. Search with a reason known to be there as a control.
- Tell `project-manager.ARC` when the merge is close, so that live sessions finish or cancel a running review before
  they merge `main`.
- Working memory `438cc21a` tells sessions to pass `lanes.frontline.invocation` with an Owner-accepted stop. The new
  build refuses that half of the request, so the entry changes when this unit lands; propose it to the Owner then.

---
