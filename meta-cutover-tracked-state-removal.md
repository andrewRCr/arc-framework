# Metadata: Cutover Tracked-State Removal

| **State** | **Owner** | **Branch**                            | **Class** | **Priority** |
| --------- | --------- | ------------------------------------- | --------- | ------------ |
| `Active`  | `andrew`  | `chore/cutover-tracked-state-removal` | `Heavy`   | `P1`         |

- **Cohort:** `state-storage/storage-cutover`
- **Depends On:** [none]

- **Origin:** [internal] — the `storage-cutover` cut (2026-11-03)
- **Design:** `spec-cutover-tracked-state-removal.md`
- **Task List:** `tasks-cutover-tracked-state-removal.md`
- **Review Rubric:** [none]

- **Current Workflow:** `process-task-loop`
- **Blockers:** waits on `cutover-flip` landing (`Depends On`); Task 1.1's census runs at that landing

- **Next Action:** Start Task 1.1.a — Confirm the window has closed

- **State at Handoff:** `d490d3800a728f5480b17496737791c5664411fb`
- **Commit at Handoff:** `37a9701d4f05ff8de3a317e304c2a024eabcf7ef`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

1. Activation Step 4's old-branch deletion, handed to the Owner as a `!` command (2026-12-02), since the session's
   classifier blocks it. If `git ls-remote origin refs/heads/plan/cutover-tracked-state-removal` still lists it, offer
   it again; the work branch already contains that tip:

   ```bash
   git push --force-with-lease=refs/heads/plan/cutover-tracked-state-removal:d60762cd931771f7428ea9b747b7300853857a26      origin --delete plan/cutover-tracked-state-removal
   ```

2. Return to Task 1.1.a — Confirm the window has closed.

### Blockers

[none]

### Additional Context

- Merge order (project-manager.ARC, 2026-12-02, 12:10 pm CT): Phases 1–3 build now; only 3.2's
  `strategy-file-classification.md` overlaps `cutover-documentation`, a small doc merge. Before Phases 4 and 5, merge a
  `main` that contains `cutover-documentation` (it shares most of 4.1–4.4, 5.2 and 5.3's files); before 4.3, also the
  Windows `join` fix (`0d976dd5`, which edits `join.ts` and `join.test.ts`). The rebuild-marks Errand (#1430) shares
  only `materialization.test.ts`.
- A fresh `arc init` install fails its own pre-commit link check on this build (personal-inbox capture `68a0714a`), so
  the hand migration's install commit, which task 2.2's remedy names, meets it until that capture is placed; the test
  suite commits fixtures with hooks off, so tasks 2.1.b and 2.2's tests will not show it.

---
