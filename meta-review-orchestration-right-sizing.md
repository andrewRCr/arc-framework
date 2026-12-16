# Metadata: review-orchestration-right-sizing

| **State** | **Owner** | **Branch**                               | **Class** | **Priority** |
| --------- | --------- | ---------------------------------------- | --------- | ------------ |
| `Active`  | `andrew`  | `feat/review-orchestration-right-sizing` | `Heavy`   | `P2`         |

- **Cohort:** `review-right-sizing`
- **Depends On:** `frontline-lane-removal`

- **Origin:** [internal]
- **Design:** `spec-review-orchestration-right-sizing.md`
- **Task List:** `tasks-review-orchestration-right-sizing.md`
- **Review Rubric:** [none]

- **Current Workflow:** `process-task-loop`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** Start Task 1.1 — The comparison and the local-read histories, once `frontline-lane-removal` lands

- **State at Handoff:** `c93da1e9aa71ac923556d39cca275ae9da7bd920`
- **Commit at Handoff:** `611b8d61faa0bf431527d1d37a0340de598e00f5`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

[none]

### Blockers

- Implementation waits for `frontline-lane-removal` to land (the Owner, 2026-12-15, 1:14 pm CT, at this unit's
  activation: "wait for FLR to land to begin"). Start Task 1.1 only once its pull request, #1548, is merged into
  `main` (`gh pr view 1548 --json state,mergedAt`). `arc status frontline-lane-removal` is not that test: it has
  reported the unit shipped since its archive was written, while #1548 was still an open draft (2026-12-16; inbox
  entry `b8250f07`). The plan would let Phase 1 start before the removal lands; the Owner chose to wait, so this
  answers this unit's start only.

### Additional Context

- The spec rebuilds exactly from one-paragraph-per-line sources kept in this unit's run folder under the host's agents
  directory (`spec-src`, with `build.py`), matching the spec as saved at activation. A rebuild must keep the spec's live
  first `arc-base` line. A hand edit to the spec leaves those sources stale: edit the sources and rebuild, or stop
  using them.

---
