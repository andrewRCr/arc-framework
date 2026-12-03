# Metadata: Cutover Notes Removal

| **State** | **Owner** | **Branch**                    | **Class** | **Priority** |
| --------- | --------- | ----------------------------- | --------- | ------------ |
| `Active`  | `andrew`  | `chore/cutover-notes-removal` | `Heavy`   | `P1`         |

- **Cohort:** `state-storage/storage-cutover`
- **Depends On:** `cutover-tracked-state-removal`

- **Origin:** [internal] — the `storage-cutover` cut (2026-11-03)
- **Design:** `spec-cutover-notes-removal.md`
- **Task List:** `tasks-cutover-notes-removal.md`
- **Review Rubric:** [none]

- **Current Workflow:** `process-task-loop`
- **Blockers:** generate-tasks waits until `cutover-flip`'s Tasks 3.4, 4.2, and 4.R close (PM, 2026-11-19)

- **Next Action:** Start Task 1.1 — The census at activation; 1.1.a merges `main` into the work branch first

- **State at Handoff:** `7026ab5ef672dbc0c5345d149dfe45af730d19a0`
- **Commit at Handoff:** `172b5cb72179699698f7a9d4d72c5922eafbfb86`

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

- **Phase 3's start is the Owner's call (Owner, 2026-12-03, at activation).** Build Phases 1–2 now. At Task 3.1, check
  whether `cutover-tracked-state-removal` has landed on `main` (`arc status cutover-tracked-state-removal`). If it has,
  follow Task 3.1's note: save, merge `main`, and re-run the census. If it has not, stop and ask the Owner before
  editing: the project manager's plan holds the shared edits until that removal lands, while Task 3.1's note allows
  narrow edits ahead of it, and the Owner chooses between them then.

---
