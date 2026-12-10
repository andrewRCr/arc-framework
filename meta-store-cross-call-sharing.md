# Metadata: store-cross-call-sharing

| **State** | **Owner** | **Branch**                       | **Class** | **Priority** |
| --------- | --------- | -------------------------------- | --------- | ------------ |
| `Active`  | `andrew`  | `chore/store-cross-call-sharing` | `Heavy`   | `P2`         |

- **Cohort:** [none]
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-store-cross-call-sharing.md`
- **Task List:** `tasks-store-cross-call-sharing.md`
- **Review Rubric:** [none]

- **Current Workflow:** `process-task-loop`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** process-task-loop — Task 1.1 Publish the five diagnostics events

- **State at Handoff:** `75fd3c451644ee132d65e46770c789a695d95edf`
- **Commit at Handoff:** `71bd1cb8d044339712baa5f3f69d47b9aa123202`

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

- **Check the spec's names on `main` before writing tasks.** The spec is grounded at `71bd1cb8d0`, where this checkout is
  still detached with no branch. Up to `d439cfc094`, `main` changed nothing it cites. `naming-conventions` is at its
  verification and will rename things the tasks would cite: `arc wu reconcile` becomes `arc design-unit reconcile`,
  "work unit" becomes "design unit" in visible text, and the lifecycle workflows, templates and briefs move. If it has
  landed, write the tasks in the new names.
- **Evidence and review records** are in this unit's `runs/store-cross-call-sharing/` folder beside the PM files
  (working memory `bc30ebb4`): the measurement traces, the prototype patches and reports, and every review look's
  prompt, report and probes. The look files are also kept under the work unit's scratch `adversarial-review/`.
- **The task list's own review takes the project's in-force rules** (`IN-FORCE.md`, one folder above those PM files):
  the review bar (a) to (c), how findings on a plan are disposed of, and how cuts are put to the Owner. Carry the bar in
  every reviewer brief. Never give a reviewer the spec stage's record (`create-spec-record.md`) or the prototype reports:
  they carry the author's reasoning, and one review run did not count because of it.
- **The stop on the spec's review was for that review only** (Owner, 2026-12-10, decisions 96 and 98). It does not carry
  to the task list's review.

---
