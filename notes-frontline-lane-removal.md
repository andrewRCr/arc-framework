# Notes: frontline-lane-removal

## Design review of the draft

`Heavy`, cap 2 for each loop, fold verification on. Each recorded pass holds its findings, accounts and actions as a
planning pass of this unit; its prompt and report are named there by file name and hash.

| Loop | Pass | Recorded as | Material findings | Ended as         |
| ---- | ---- | ----------- | ----------------- | ---------------- |
| 1    | 1    | 1           | 12                | `re-entered`     |
| 2    | 1    | 2           | 13                | `re-entered`     |
| 3    | 1    | 3           | 17                | `re-entered`     |
| 4    | 1    | 4           | 12                | `re-entered`     |
| 5    | 1    | 5           | 10                | `owner-accepted` |

### Loop 4, pass 1

Ended as `re-entered` after one fix-check round, which found 3 critical and 6 major problems in the fixes. The complete
set, its accounts and the fix check are in the recorded pass. The Owner cut the stop on frontline findings and its
closing command, approved the other six fixes and three changed success-signal points, and approved one fresh complete
design review of the reworked draft (2026-12-10, 11:34 am CT, "yes, agreed").

### Loop 5, pass 1

3 critical, 7 major and 4 minor findings, then 4 major and 4 minor in its fix check. The complete sets, accounts and
actions are in the recorded pass. The Owner approved the pass's set, two changed success-signal points and one check at
12:15 pm CT ("ok, agreed"), and the check's seven fixes and one deferral (`c1d31655`) at 12:51 pm CT ("yes"), ending the
draft's reviews there. It ended as `owner-accepted`, not converged: the last seven fixes have had no independent read,
and no complete pass on this draft came back without material findings. The spec's own review reads them.

## For the landing

- Run the check before the merge (the draft, What the removal keeps reading): frontline findings, responses, saved steps
  and the reason `frontline-inactive`, in every live unit's stored records, this clone's in-flight records and the saved
  checkpoints in the identity root's `.internal/integration-checkpoints`. Take any to the Owner. On 2026-12-10 there
  were none. Search with a reason known to be there as a control. Read the local store refs as they are; a fetch onto a
  local `refs/arc/*` name can roll back another session's unpublished state.
- Tell `project-manager.ARC` when the merge is close. They ask live sessions to finish or cancel a running review before
  merging `main`, have the four older checkouts merge it, and propose new text to the Owner for working memory
  `438cc21a` and `27687548`, whose recipes pass a frontline part the new build refuses.

## For the spec

- State the exact request that replaces `lanes.frontline.invocation: { mode: "skip" }` beside an Owner-accepted stop,
  which those two recipes need (`project-manager.ARC`, 2026-12-10, 12:55 pm CT).

---
