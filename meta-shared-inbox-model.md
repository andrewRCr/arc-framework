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

- **State at Handoff:** `df542e4072a48ed1118d6072f3992129d8a74830`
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
- Before task 3.2, run `arc status review-orchestration-right-sizing`. If it has landed, merge `main` first. If not,
  message project-manager.ARC that the build has reached 3.2, and bring the Owner the choice. Do not ask right-sizing to
  stop and merge this unit's changes to `open.ts` and `errand.ts`: four units and several Errands wait on it. On
  2026-12-23 it had Phase 7, verification and its own review left, so it is likely to be open still.
- Recommended order in that case, from project-manager.ARC and checked here against the task text, the spec and
  right-sizing's branch: 3.1, 3.6, 4.1, 4.2, 4.3, 4.4.a, 5.1, 5.2. Then, once it lands: 3.2 to 3.5, 3.7, the rest of
  4.4, and 4.5. None of the early tasks needs 3.2 to 3.5, with these limits:
    - 3.6 comes before 4.2, 4.3 and 5.1. It adds `inbox.review_after_days`, which 4.2.b copies the wiring of and 4.3 and
      5.1 read, and the search for past removals that 5.1 returns.
    - 4.4.a comes before 5.1, which leaves out a queued entry only when the offer would not pass over it. Right-sizing
      changes nothing in `lib/inbox/`, where that rule lives. 4.4.b is in the close code, so it waits.
    - In 5.2.b, the warning after an abandon waits for 3.4.b, which rewrites that path. 5.2 stays open until then.
- Message project-manager.ARC if this unit's size changes.
- The decision record in task 6.2 is ADR-053, reserved for this unit in `~/dev/agents/arc-framework/IN-FORCE.md`
  (right-sizing has 051). Use 053 whatever is on `main` by then. This replaces 6.2's line about taking the next free
  number. Carry this note through every handoff until 6.2 is done.
- Project inbox entries `706437a4`, `1fe44ee2` and `6948e252` stay off every queue until this unit lands, since it
  changes the code they fix. `a035ee87`, in the personal inbox, can move at a later drain.
- `500576ea` (removing files saved by mistake) needs a written design. Proposing it to the Owner as a small design unit
  is still to do.


---
