# Metadata: local-review-default

| **State**  | **Owner** | **Branch** | **Class** | **Priority** |
| ---------- | --------- | ---------- | --------- | ------------ |
| `Planning` | `andrew`  | [none]     | `Heavy`   | `P2`         |

- **Cohort:** `review-right-sizing`
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-local-review-default.md`
- **Task List:** [none]
- **Review Rubric:** [none]

- **Current Workflow:** `generate-tasks`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** generate-tasks Step 1 — inbound entry check, then resolve depth and Class (`Heavy`) and generate the task list

- **State at Handoff:** `b775ec2b89acc6a04d7236f67b5f488edc607912`
- **Commit at Handoff:** `a6cb1bece0c1d6c702062d3c6ce1fe3e86d283e0`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

[none]

### Blockers

[none]

### Additional Context

- The post-compaction recovery audit of 2026-12-09 stopped on load-set drift: its only drift was the current workflow
  moving from `create-spec` to `generate-tasks`, which this session's finalize made. The Owner acknowledged that stop
  and approved the handoff (7:11 am CT). Its marker was left pending, as the recovery workflow requires.
- Gate 1 (7:04 am CT): the Owner asked whether a project that meets review on by default can set
  `review.standard_sources: []` and carry on unblocked. Answer: yes. With an empty list `resolveReviewPolicy` returns
  `no-op` before it reads any attempt, so a cancelled prepared pass does not hold the work. A review already under way
  stops only where D3 says, until it is run, cancelled or answered. The notes' test inventory carries this as the off
  value's main recovery case. Keep `arc init`'s and the remedies' wording true to it when writing D5's texts.
- The Owner's choice of reviewer for this unit: Codex, not Claude. It was said for the walk's evaluator runs and kept for
  the design reviews and create-spec's spec review. It was not restated for generate-tasks' review.
- The cohort record still lists this unit as `Light` in its split paragraph. The Class has been `Heavy` since the Owner's
  7:12 pm CT decision on 2026-12-08. That record's edit is the project manager's, with the Owner.
- Personal inbox capture `dc02b5e4` has been moot since the split and is the Owner's to delete.

---
