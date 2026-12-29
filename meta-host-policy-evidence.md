# Metadata: host-policy-evidence

| **State**  | **Owner** | **Branch** | **Class** | **Priority** |
| ---------- | --------- | ---------- | --------- | ------------ |
| `Planning` | `andrew`  | [none]     | `Heavy`   | `P1`         |

- **Cohort:** `review-protocol-alignment`
- **Depends On:** `review-orchestration-right-sizing`

- **Origin:** [internal]
- **Design:** `spec-host-policy-evidence.md`
- **Task List:** `tasks-host-policy-evidence.md`
- **Review Rubric:** [none]

- **Current Workflow:** `generate-tasks`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** After right-sizing lands, compare the plan with its final code, then activate-design-unit Step 1 — pre-condition gate

- **State at Handoff:** `423de3aa442dcb9c6e54d571255cb4a7a1b79a6d`
- **Commit at Handoff:** `a072d7b51f23f0b1c1939c504eff38c0633885e9`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

1. Once `review-orchestration-right-sizing` is on `main`, compare its final code with `ccbbeab67c`, the commit that the
   design and the task list were written against. Look at the files the tasks name and at the six things in the
   specification's Prerequisite paragraph.
2. Where something the plan relies on changed, correct the task list. If a prerequisite no longer holds, tell the
   project-manager session what that changes before proposing a cut to the Owner.
3. Activate the unit, then Task 1.1 — Pin what a delivery reads and returns.

### Blockers

- Waits on `review-orchestration-right-sizing` to land. Its last full review was still to finish, and fixes from it may
  move code this plan relies on. This unit is not built or merged before it.

### Additional Context

- The project-manager session makes the same comparison after that review and reports what changed. Read its message
  first; it may already answer step 1.

---
