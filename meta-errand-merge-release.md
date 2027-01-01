# Metadata: errand-merge-release

| **State**  | **Owner** | **Branch** | **Class** | **Priority** |
| ---------- | --------- | ---------- | --------- | ------------ |
| `Planning` | `andrew`  | [none]     | `Heavy`   | `P1`         |

- **Cohort:** `approval-flow-refinement`
- **Depends On:** [none]

- **Origin:** [internal] — autonomy-levels design discussion (2026-10-13)
- **Design:** `spec-errand-merge-release.md`
- **Task List:** [none]
- **Review Rubric:** [none]

- **Current Workflow:** `generate-tasks`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** generate-tasks — settle any inbound entries, then write the task list from `spec-errand-merge-release.md`

- **State at Handoff:** `b5cf23c7958397732eb55eb2bf2d9f29915bda5e`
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
- **Base:** this checkout is detached at `a0045fc2d2`. `main` has since gained #1691 to #1694 and #1657, and every
  existing code name the spec cites still resolved at `be87eef158`. Read the code at the current `main` for the task
  list, which means moving this checkout first.
- **Write the tasks for the merge path as `host-policy-evidence` leaves it.** Its branch is built and in verification,
  and it reshapes `errand-merge.ts`, `errand-act-closure.ts` and the checks reader that this unit extends. Its session
  has this unit's shape and agreed to it.
- **`autonomy-levels`' session was sent five passages of its spec to bring in line with this one:** the one-clone rule,
  how the queue step can move here, the fields of the shared `act` and `close` entries, the conditions, and the cost
  rule. It replies only if one conflicts with something it has settled. No reply had come at handoff.
- **Still to land before the step is switched on, none of it holding the build:** the Errand `errand-overlap-coverage`,
  and project inbox `f9354e0e` and `3f4ee1e2`. The project manager's session says when each does.
- **Dates:** the build start estimate is 01-05. It is to be confirmed or changed with the project manager's session by
  the evening of 01-04, once the task list is written. No review is shortened to reach a date.
- **Evidence kept outside ARC:** the replay's raw output and each review look's report and probes are in this unit's run
  folder on this host. Each look's prompt and report are also under the unit's scratch folder, and both passes of the
  spec's review have stored records.

---
