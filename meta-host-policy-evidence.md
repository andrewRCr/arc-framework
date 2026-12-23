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

- **Next Action:** After right-sizing lands: `arc resume`, check the six Prerequisite items, then `generate-tasks`

- **State at Handoff:** `21b3952188189764d811173dd67040b0fe739a60`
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
- **Reason:** The task list waits: right-sizing's remaining work rewrites files this unit edits.
- **Waits On:** `review-orchestration-right-sizing`

### Resume Notes

Start by checking the specification's six Prerequisite items, and the code names it cites, against what landed on
`main`. If one is missing or different, amend the specification first. Then run `generate-tasks`, and confirm the unit's
size (M until then) with the project manager.

---
