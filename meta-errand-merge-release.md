# Metadata: errand-merge-release

| **State**  | **Owner** | **Branch** | **Class** | **Priority** |
| ---------- | --------- | ---------- | --------- | ------------ |
| `Planning` | `andrew`  | [none]     | `Heavy`   | `P1`         |

- **Cohort:** `approval-flow-refinement`
- **Depends On:** [none]

- **Origin:** [internal] — autonomy-levels design discussion (2026-10-13)
- **Design:** `draft-errand-merge-release.md`
- **Task List:** [none]
- **Review Rubric:** [none]

- **Current Workflow:** `create-spec`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** [begin current workflow]

- **State at Handoff:** `5aaf615190fefd131b079ce3b7db3a11ec132ff1`
- **Commit at Handoff:** `ad585f18561bc7a780fe2df79862093b30b2d0a9`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

_Written 2026-12-30._

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

[none]

### Blockers

- None for writing the spec. Its review waits on `autonomy-levels` settling how an autonomy-log entry states its type
  (that unit's inbound entry `c8581de2`).

### Additional Context

- **Read before create-spec:** the project manager's brief for this unit, `pm-briefs/errand-merge-release.md` (working
  memory `bc30ebb4` says where such briefs live). It carries the unit's price, its ADR number, and what to bring to the
  project manager first.
- **Neighbors:** `host-policy-evidence`'s session builds in the same merge path (`errand-merge.ts`,
  `merge-composition.ts`) and is owed this unit's shape once the spec is settled, to agree which lands first in those
  files. `autonomy-levels`' session was told of its three inbound entries from this draft (`575956ef`, `c8581de2`,
  `b7dbb7a1`).
- **Base:** the draft's cited code was last checked against the base branch at `893cbb0e02`. This checkout is detached
  at an older commit and has not been moved. #1687, which the draft names as built, was open and unmerged at handoff;
  the project manager's session reports when it lands.
- **Dates:** the project manager's session holds a build estimate of 01-05 for this unit and asked that no review be
  shortened to reach a date.
- **Evidence kept outside ARC:** the replay's raw output and each review look's report and probes are in this unit's run
  folder on this host. Each look's prompt and report are also under the unit's scratch folder, and each pass has a
  stored record.

---
