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

- **Next Action:** Start Task 3.1 — `reference/briefs/` becomes `reference/agent-briefs/`, resuming the deferred range

- **State at Handoff:** `22fc8666f70fb7fe3aa8dbf330481f194188f9ee`
- **Commit at Handoff:** `4679129d4f9711ed35e335ce403f4c041a67d152`

## Session Context

### Uncommitted Work

- Nothing to commit. `packages/arc-framework/.scratch/` is untracked on purpose (notes § Deferred review, Operating
  notes for the range) and never staged.

### Remaining Work Before Returning to Task List

[none]

### Blockers

[none]

### Additional Context

- The deferred range resumes at Task 3.1. Tasks 1.1–2.3 are done but stay open until the range's approval, so the
  cursor still reads 1.1.a; start from notes § Deferred review, not the cursor.
- Phases 1 and 2 were reported to the Owner with their judgment calls on 2026-12-09. The answer, 2026-12-10 at 7:22 am
  CT ("yes, agreed - then handoff"), approved pushing the branch at `4679129d4f`, its platform run and this handoff. It
  did not approve the range's closes or any later push.
- CI run `48556066078` was still running at handoff. Read its result before dispatching another run on the branch.
- The range's report also owes one item no outcome holds: 2.2's four behavior tests were written together before the
  code, because the format raise and the rename land as one edit.


---
