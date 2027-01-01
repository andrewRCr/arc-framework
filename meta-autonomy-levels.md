# Metadata: autonomy-levels

| **State** | **Owner** | **Branch**             | **Class** | **Priority** |
| --------- | --------- | ---------------------- | --------- | ------------ |
| `Active`  | `andrew`  | `feat/autonomy-levels` | `Novel`   | `P1`         |

- **Cohort:** `approval-flow-refinement`
- **Depends On:** [none]

- **Origin:** `[internal] — autonomy-levels design discussion (2026-10-13)`
- **Design:** `spec-autonomy-levels.md`
- **Task List:** `tasks-autonomy-levels.md`
- **Review Rubric:** [none]

- **Current Workflow:** `process-task-loop`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** Ask the Owner how the build runs, then Task 1.1 — Measure what a finished grant and log cost

- **State at Handoff:** `1fc0cd7b1a09d9322ac8d537865fc86e82f2f2a9`
- **Commit at Handoff:** `72ee05ac8b27292bc587434ebefbdb27168cc932`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

_Written 2027-01-01._

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

1. Ask the Owner how the build runs: the notes, § Conditions still in force, name the question and where its wording is.
2. Start Task 1.1.

### Blockers

- The build-start question has no answer yet, and no build task starts before it. Agreement to the task list, to
  activation or to this handoff does not answer it.

### Additional Context

- **How far this build goes.** The Owner's direction covers the tasks up to Task 5.5. At 5.5, check whether
  `errand-merge-release`'s first step has landed. If it has not, stop and ask how to go on: the task's `_Note:_` says
  what then stays unbuilt. No direction has been given yet on Task 5.6 or Phase 6 in that case.
- **`host-policy-evidence` changes code that this list names,** and was in its last review at this handoff. It touches
  `readConfigSettings` (Task 1.5), `runErrandBaseReconcile` (3.4), the Errand's close and merge (4.1 to 4.3) and
  `resolveMergeMethod` (5.5), and it edits `DEV-RULES.ARC`, `run-errand` and `code-review`, which Phase 6 also edits
  near their read limits. Once it lands, take in `main` before Task 3.4, and check Tasks 3.4 and 4.1 to 4.3 against its
  code before building them. Criterion 27 then applies.
- **An ask that cuts, defers or narrows this unit's scope** opens with its aim and the count of cuts so far, now 35
  (the notes, § What was cut from the first aim).

---
