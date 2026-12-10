# Notes: frontline-lane-removal

## Design review of the draft

`Heavy`, cap 2 for each loop, fold verification on. Each recorded pass holds its findings, accounts and actions as a
planning pass of this unit; its prompt and report are named there by file name and hash.

| Loop | Pass | Recorded as | Material findings | Ended as     |
| ---- | ---- | ----------- | ----------------- | ------------ |
| 1    | 1    | 1           | 12                | `re-entered` |
| 2    | 1    | 2           | 13                | `re-entered` |
| 3    | 1    | 3           | 17                | `re-entered` |
| 4    | 1    | not yet     | 12                | open         |

### Loop 4, pass 1

Reviewed draft `486de31d316a…` at `71bd1cb8d0`; the reviewer reported 4 critical, 10 major and 1 minor, verified as 2
critical, 10 major and 3 minor. The Owner approved 14 fixes, 1 reject, two changed success-signal lines, the rule for
which development state stays readable, and one fix check (2026-12-10, 10:37 am CT, "yes, agreed"). The second complete
pass is a separate decision, after the fix check.

Corrections made while grounding the fixes, inside the approved actions:

- The closing decision covers the findings it names by a digest over their outcomes' keys, not by being later than them:
  `reviewDecisionKey` leaves the time out, so an earlier skip at the same head would keep it from being recorded.
- An Errand's last check is its review status. The Errand merge reads no review findings, and review status does not look
  at the frontline lane today, so the stop there is new.
- The limit on an older checkout continuing a newer review also covers a reservation made without `frontline-inactive`.
- After the fix check's target was fixed (`58a0f6facbb7…`): the "no repeated review" cut is split in two, on
  `project-manager.ARC`'s readiness check (10:46 am CT). Right-sizing takes back only a finished review; a running one
  stays an accepted limit. The correction entries are cited, and Coordination gains the landing step.

## For the landing

- Tell `project-manager.ARC` when the merge is close, so that live sessions finish or cancel a running review before
  they merge `main`.
- Working memory `438cc21a` tells sessions to pass `lanes.frontline.invocation` with an Owner-accepted stop. The new
  build refuses that half of the request, so the entry changes when this unit lands; propose it to the Owner then.

---
