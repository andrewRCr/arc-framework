# Metadata: Shared-Inbox Model

| **State** | **Owner** | **Branch**                | **Class** | **Priority** |
| --------- | --------- | ------------------------- | --------- | ------------ |
| `Active`  | `andrew`  | `feat/shared-inbox-model` | `Heavy`   | `P3`         |

- **Cohort:** [none]
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-shared-inbox-model.md`
- **Task List:** `tasks-shared-inbox-model.md`

- **Current Workflow:** `process-task-loop`
- **Last Completed:** Grooming pass (2026-07-02) — reframed the WU from rot-fix sweep to shared-inbox model
  (renamed `shared-inbox-housekeep` → `shared-inbox-model`); settled the scope + tenure semantics, the
  promote-by-default drain fork, the consumption wiring, dual-mode `drain-inbox`, and the concurrency shape
  (consuming shipped `concurrent-work-doctrine`); recorded arc-backend compose notes and the coordination seams.
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** activate-design-unit Step 4 — Publish the work branch

- **State at Handoff:** `1f505bf0c8e50f3fe1732c8deb2694bef2c4c2ed`
- **Commit at Handoff:** `03ae737e69882b749e931cf0ef2151d8a86cfe8c`

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

1. Bring this detached checkout up to `main` before grounding any task. It sits at `03ae737e69`, and the specification's
   claims about code were checked there. Since then `b5f1b7fa13` (#1592) changed how entry fields are written when an
   entry moves, which D2.2 and D3.1 build on.
2. Ask `queue.ARC` and `primary.ARC` what goes wrong in drains before cutting the triage tasks (D1.8, D2.8). They run
   the drains and have not been asked.

### Blockers

[none]

### Additional Context

- The task list is wanted before the build starts on 2026-12-28. `project-manager.ARC` asked to be told if this unit's
  dates or size change, because `errand-queue-lists` starts after it. Its size has not changed since the design settled.
- Project inbox entries `706437a4`, `1fe44ee2` and `6948e252` stay off every queue until this unit lands, since it
  changes the code they fix. `a035ee87`, in the personal inbox, can move at a later drain.
- `500576ea` (removing files saved by mistake) needs a written design. Proposing it as a small design unit is still to do.
- The specification's review ended with six fixes that no independent reader has seen, all in D1.1, D1.4, D1.6, D2.8, D3.2
  and D3.5. The author reread them before finalizing. The task list's own review should read those sections closely.

---
