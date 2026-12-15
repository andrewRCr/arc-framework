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

- **Next Action:** Task 1.1, once `frontline-lane-removal` lands (the Owner chose to wait for it, 2026-12-15)

- **State at Handoff:** `1c985aab43c6625a574d87ec0b2329551318efcb`
- **Commit at Handoff:** `5e2698accd5e4647dd33fa36e5be0c8ec685b400`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

1. Move this checkout to current `main` (it is detached at `5e2698accd`; `naming-conventions` landed as #1511,
   `a66eed069b`, at 12:03 pm CT 2026-12-11, and other merges followed): `git fetch`, then `git switch --detach
   origin/main`.
2. Rename the spec's old names, as the Owner agreed at Gate 2 (12:27 pm CT 2026-12-11) for `generate-tasks`: visible
   "work unit" becomes "design unit" (22 mentions), and the lifecycle workflow names move to `design-unit-lifecycle/`
   (`integrate-`, `prepare-`, `verify-`, `archive-`, `reopen-work-unit`, 23 mentions; for example
   `integrate-design-unit.md`). Ground each new name in the updated checkout and check the landing inventory for any
   other renamed name the spec cites. Stored values and code identifiers keep their spelling. Wording only: no design
   change.
3. Then run `generate-tasks` from the finalized spec.

### Blockers

[none]

### Additional Context

- The spec rebuilds exactly from one-paragraph-per-line sources kept in this unit's run folder under the host's agents
  directory (`spec-src`, with `build.py`, matching stored spec version `ec5c9a8e`). A hand edit to the spec leaves those
  sources stale; edit the sources and rebuild, or stop using them.

---
