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

- **Next Action:** Start Task 1.1 — The store compares observations before it prepares a write

- **State at Handoff:** `3d26e02d9d3522c4a3a85ff38b253d180f0a9da4`
- **Commit at Handoff:** `bebb3f489fdc0f19810b038e5cda876351a58f13`

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

[none]

### Blockers

[none]

### Additional Context

- Nothing blocks the build. 2026-12-28 was a target, not a dependency, and the Owner chose on 2026-12-23 to activate now.
- `review-orchestration-right-sizing` is still being built, with no landing date, and its branch changes files this unit
  changes too. The overlap is small in Phase 1: `commit-provenance.ts` (task 1.4), and `create.ts`, `selection.ts` and
  `ref/operation-scope.ts` (task 1.6). It is large in tasks 3.2 to 3.5, in the Errand open, close and abandon code. Its
  last phase also rewrites workflows and rules that Phases 5 and 6 here edit.
- Before task 3.2, run `arc status review-orchestration-right-sizing`. If it has landed, merge `main` first. If not, bring
  the Owner the choice. Recommended: do tasks 3.1 and 3.6 first, then ask again.
- Project inbox entries `706437a4`, `1fe44ee2` and `6948e252` stay off every queue until this unit lands, since it
  changes the code they fix. `a035ee87`, in the personal inbox, can move at a later drain.
- `500576ea` (removing files saved by mistake) needs a written design. Proposing it to the Owner as a small design unit is
  still to do.

---
