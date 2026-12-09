# Metadata: Naming Conventions

| **State** | **Owner** | **Branch**                    | **Class** | **Priority** |
| --------- | --------- | ----------------------------- | --------- | ------------ |
| `Active`  | `andrew`  | `refactor/naming-conventions` | `Heavy`   | `P1`         |

- **Cohort:** `doc-conventions`
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-naming-conventions.md`
- **Task List:** `tasks-naming-conventions.md`

- **Current Workflow:** `process-task-loop`
- **Last Completed:** Provisional stub captured from Worktree Foundation planning (2026-05-24): the
  `TYPE.QUALIFIER` convention + scope ladder, inbox collapse, and the `STATUS` / `MEMORY` / `NOTES`
  renames.
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** Task 1.1.a — write the leftover-term check into `notes-naming-conventions.md` § Leftover-term check

- **State at Handoff:** `d405599332422eefcf4977a13a1d69a3377f1f71`
- **Commit at Handoff:** `6ce6ecd1be4fc43b4cbc7098da77d639ade7a460`

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

[none]

### Blockers

- Activation is held until the three removals below are merged to `main`: Owner direction on 2026-12-03 at 7:09 pm
  CT, answering this unit's activation timing (activating now to run only 1.1.a–b was declined). At 6:51 pm CT, with
  `main` at `2586256be3`: `cutover-documentation` shipped and merged (#1433); `cutover-notes-removal` and
  `cutover-tracked-state-removal` were Active; `cutover-decompose-removal` was in Planning, with no session and its task
  generation not yet run, which the PM cleared to start from the planning side (6:55 pm CT).
- Re-check each with `arc status <slug>` and its pull request's merge commit before activating. Task 1.1.c repeats
  that check and stops until all four merge commits are ancestors of `origin/main` and the head.

### Additional Context

- Once the removals land, the Owner's shape (6:51 pm CT) is to activate, then hand off so implementation opens in a
  fresh session.

---
