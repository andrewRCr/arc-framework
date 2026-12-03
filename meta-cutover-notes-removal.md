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

- **Next Action:** activate-work-unit Step 4 — Publish the work branch
  Complete activate-work-unit Step 4 for origin branch plan/cutover-notes-removal at 5149ee10e790da08140b2c20ddf592115e3c6f49.

- **Commit at Handoff:** `639c2230dd`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

[none]

### Additional Context

- **When generate-tasks starts (PM's recommendation, on which the Owner handed off, 2026-11-19):** in a fresh session on
  the new Linux box after ARC's host move (by Sun 11-22), and once `cutover-flip`'s Tasks 3.4, 4.2, and 4.R close. The
  flip's tasks are expected to close about 11-23 to 11-25. The flip may land at the window, about 11-30 to 12-04 (low
  confidence). If this task list is not implementation-ready by then, it finishes right after the window and does not
  hold it (Owner, 2026-11-16).
- **The spec grounds its source claims at the flip's `8dcf8562e3`.** The flip's branch has moved past that commit. The
  census that builds the task list (spec § 6) runs at the flip's head current at that time. One conditional member is
  already settled there: `091f72c039` (2026-11-18) renamed the agenda's narrow channel `"notes"` to `"none"`, and the
  narrow entries pass it. So § 2.5's rename is done, and the census records it rather than tasking it.
- **Read the flip's source without checking it out:** `git -C <cutover-flip worktree> show <head>:<path>` and
  `git -C <cutover-flip worktree> grep <pattern> <head> -- <path>`. Its working tree carries uncommitted edits.
- **The create-spec review loop ended** (2 of 2 passes plus a fix check after each, converged), recorded in
  `ADVERSARIAL-PASSES.md` beside these notes. Generate-tasks' review starts a fresh loop.
- **Before generate-tasks, read this capture (added 2026-11-25 by `project-manager.ARC`, Owner-approved 2:22 pm).** In
  `USER-INBOX` § Work Unit, "Retire or rewrite `strategy-user-notes-concurrency.md` once notes sync is gone"
  (`_WU_Target:_ cutover-notes-removal`). It asks, before this stage, to amend the spec's § Non-Goals bullet on strategy
  rewrites and D6's last sentence, through the design-amendment gate, and to narrow the index entry to the lock. The
  strategy's retirement is not this unit's (D3 keeps the lock). `generate-tasks.md` does not read captures, so this is
  the reminder.
- **When to start (Owner, 2026-11-25, 2:22 pm):** once the flip's head is fixed, not when its tasks close. The meta's
  blocker (Tasks 3.4, 4.2, 4.R) has closed, but the flip's review fixes change the notes writers this unit removes, so
  build the census at the head that lands.

### Blockers

generate-tasks waits until `cutover-flip`'s Tasks 3.4, 4.2, and 4.R close (PM, 2026-11-19)

---
