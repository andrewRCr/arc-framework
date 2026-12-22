# Metadata: local-review-default

| **State**     | **Owner** | **Branch**                  | **Class** | **Priority** |
| ------------- | --------- | --------------------------- | --------- | ------------ |
| `Integrating` | `andrew`  | `feat/local-review-default` | `Heavy`   | `P2`         |

- **Cohort:** `review-right-sizing`
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-local-review-default.md`
- **Task List:** `tasks-local-review-default.md`
- **Review Rubric:** [none]

- **Current Workflow:** `integrate-work-unit`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** Resume publication at the idempotent push, then resolve or open the change request.

- **State at Handoff:** `281dc7bf476782f0e4c8bad4884506a393e3795b`
- **Commit at Handoff:** `2afd699cfc11a4fe2d2cb66c983b4e2028b696f4`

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

- Phase 1–5's Windows and macOS run is hosted run `50933529788`, dispatched at `2afd699cfc` on 2026-12-21 at 6:17 pm
  CT with `portability_files` naming 244 files. Its result goes in Task 6.1's first approval report; read it with
  `npm run -s portability:verdict -- 50933529788`. A further dispatch of `ci.yml` on this branch cancels it, so start
  verification's CI only after it finishes. The changed config default reaches 2,173 of 3,140 test files, so the
  selection is the narrowed one: the changed test files, the tests that import a changed module, and the tests that
  read a changed fixture or helper.
- Until Wednesday night, 2026-12-23, start a Windows or macOS run that takes several shards after 5 pm CT; one- or
  two-file runs may start any time (the Owner, through project-manager.ARC, 2026-12-21, 2:00 pm CT).
- `check-runner-local.test.ts`, "executes captured files and exact explicit bindings with derived coordinates through
  the actual example", fails when placed on the `linux-box-host` runner, with the old default too, and passes on the
  remote runners. It is not this unit's.
- The Owner's choice of reviewer for this unit is Codex, not Claude. It was given for the walk's evaluator runs and used
  for every planning review since; the task-list review's launches were approved with it by name.
- `review-orchestration-right-sizing` had not landed on `main` as of 2026-12-21. Its session said that if this unit
  lands first, it changes the pending and unanswered Errand cases when it merges `main`, so nothing here waits on it.
- `arc` commands in this checkout print about 90 "withheld" projection warnings. They name other work items' files left
  from an older layout, none of them this unit's. The Owner was told, and they were left in place.

---
