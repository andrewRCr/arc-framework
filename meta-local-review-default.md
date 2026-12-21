# Metadata: local-review-default

| **State** | **Owner** | **Branch**                  | **Class** | **Priority** |
| --------- | --------- | --------------------------- | --------- | ------------ |
| `Active`  | `andrew`  | `feat/local-review-default` | `Heavy`   | `P2`         |

- **Cohort:** `review-right-sizing`
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-local-review-default.md`
- **Task List:** `tasks-local-review-default.md`
- **Review Rubric:** [none]

- **Current Workflow:** `process-task-loop`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** Start Task 1.1.a — Flip the catalog default and the packaged config (Task 1.1, the shipped default)

- **State at Handoff:** `25b2320e99f0a7c9199a63d932f94365844337ce`
- **Commit at Handoff:** `37012f09ce48ab014618f2cf706a58f364f3c2ef`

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

- The Owner's choice of reviewer for this unit is Codex, not Claude. It was given for the walk's evaluator runs and used
  for every planning review since; the task-list review's launches were approved with it by name.
- `review-orchestration-right-sizing` is in Phase 5 on its own branch. Its session said on 2026-12-21 that if this unit
  lands first, it changes the pending and unanswered Errand cases when it merges `main`, so nothing here waits on it. Its
  Tasks 5.1 and 5.4 will change `review-policy-driver.ts` again, but not `validateConfiguredAttempts` or the empty-list
  branch. Before Task 3.1.a, check whether it has landed; that task says what to do if it has.
- `arc` commands in this checkout print about 90 "withheld" projection warnings. They name other work items' files left
  from an older layout, none of them this unit's. The Owner was told, and they were left in place.


---
