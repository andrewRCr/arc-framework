# Metadata: host-policy-evidence

| **State**  | **Owner** | **Branch** | **Class** | **Priority** |
| ---------- | --------- | ---------- | --------- | ------------ |
| `Planning` | `andrew`  | [none]     | `Heavy`   | `P1`         |

- **Cohort:** `review-protocol-alignment`
- **Depends On:** `review-orchestration-right-sizing`

- **Origin:** [internal]
- **Design:** `spec-host-policy-evidence.md`
- **Task List:** [none]
- **Review Rubric:** [none]

- **Current Workflow:** `generate-tasks`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** Once `review-orchestration-right-sizing` lands: `arc resume host-policy-evidence`, check the specification's six
  Prerequisite items against `main`, then run `generate-tasks` and write the task list

- **State at Handoff:** `e8f96ba691c1caa529cb73974106029526168f6b`
- **Commit at Handoff:** `a072d7b51f23f0b1c1939c504eff38c0633885e9`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

[none]

### Blockers

- Waits on `review-orchestration-right-sizing` to land. The Pause section says why, and what to check first.

### Additional Context

[none]

## Pause

- **Paused By:** `andrew`
- **Since:** `2026-12-23T16:24:48.954Z`
- **Reason:** The specification is final. Its task list and build wait for review-orchestration-right-sizing, whose remaining work rewrites the merge workflows, review methods and rule files this unit edits.
- **Waits On:** `review-orchestration-right-sizing`

### Resume Notes

Start by checking the specification's six Prerequisite items against what landed on main, and the code names it cites. If one is missing or different, amend the specification first. Then run generate-tasks, and confirm the unit's size (M until then) with the project manager.

---
