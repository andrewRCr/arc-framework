# Metadata: errand-merge-release

| **State** | **Owner** | **Branch**                  | **Class** | **Priority** |
| --------- | --------- | --------------------------- | --------- | ------------ |
| `Active`  | `andrew`  | `feat/errand-merge-release` | `Heavy`   | `P1`         |

- **Cohort:** `approval-flow-refinement`
- **Depends On:** [none]

- **Origin:** [internal] — autonomy-levels design discussion (2026-10-13)
- **Design:** `spec-errand-merge-release.md`
- **Task List:** `tasks-errand-merge-release.md`
- **Review Rubric:** [none]

- **Current Workflow:** `process-task-loop`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** Start Task 1.1 — Read and write the log's entries through one parser

- **State at Handoff:** `4502abc188dd6616715649533956943ff428a513`
- **Commit at Handoff:** `a0045fc2d282f916710db52d8474132cb4511ca5`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

_Written 2026-12-31._

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

[none]

### Blockers

[none]

### Additional Context

- **Read before generate-tasks:** the project manager's brief for this unit, `pm-briefs/errand-merge-release.md`
  (working memory `bc30ebb4` says where such briefs live). It carries the unit's price, the turns that merges changing
  `manifest.json` take, and the one question to ask before the first build task. Two things in it are out of date:
  `host-policy-evidence` now lands first in the shared merge files, and the review repair it keeps private has landed as
  #1683 and may be named.
- **The ADR number is 055.** It is reserved for this unit. `npm run -s lint:adr -- next` prints one past the highest
  number in use, so it skips that gap. Fetch and check that 055 is still free when the file is written.
- **Base:** this checkout is detached at `a0045fc2d2`. `main` has since gained #1657, #1691 to #1694, #1697 and #1698.
  Every existing code name the spec cites still resolved at `be87eef158`; the last two change the overlap read and the
  saved-state reads, so check D9 and the cost section's claims again. Read the code at the current `main` for the task
  list, which means moving this checkout first.
- **Write the tasks for the merge path as `host-policy-evidence` leaves it.** Its branch is built and in verification,
  and it reshapes `errand-merge.ts`, `errand-act-closure.ts` and the checks reader that this unit extends. Its session
  has this unit's shape and agreed to it.
- **`autonomy-levels`' session was sent five passages of its spec to bring in line with this one:** the one-clone rule,
  how the queue step can move here, the fields of the shared `act` and `close` entries, the conditions, and the cost
  rule. It replies only if one conflicts with something it has settled. No reply had come at handoff.
- **One thing is left to land before the step is switched on, and it doesn't hold the build:** project inbox `3f4ee1e2`.
  The project manager's session says when it does. The overlap repairs landed as #1697 and project inbox `f9354e0e` as
  #1698.
- **Three passages of the spec are out of date because of those two, and changing them needs approval:** D9's "The
  repairs this rests on", which still has them under way and may be built here; the cost section's "Two are known
  today", which should name `3f4ee1e2` alone; and Rollout item 2's wait for the overlap repairs. Propose them together
  at the first approval.
- **For the cost test's task:** two callers still load whole archives (`captureRefViewState` with `archivedRecords`): a
  check before a write that lists or looks up records (`createRefWriteViews`), and `cohort-coordinates.ts`. Find out
  whether a log write, the act entry or the close reaches either one. If so, the cost test covers it.
- **Dates:** the build start estimate is 01-05. It is to be confirmed or changed with the project manager's session by
  the evening of 01-04, once the task list is written. No review is shortened to reach a date.
- **Evidence kept outside ARC:** the replay's raw output and each review look's report and probes are in this unit's run
  folder on this host. Each look's prompt and report are also under the unit's scratch folder, and both passes of the
  spec's review have stored records.

---
