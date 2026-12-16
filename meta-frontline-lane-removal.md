# Metadata: frontline-lane-removal

| **State**     | **Owner** | **Branch**                     | **Class** | **Priority** |
| ------------- | --------- | ------------------------------ | --------- | ------------ |
| `Integrating` | `andrew`  | `chore/frontline-lane-removal` | `Heavy`   | `P2`         |

- **Cohort:** `review-right-sizing`
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-frontline-lane-removal.md`
- **Task List:** `tasks-frontline-lane-removal.md`
- **Review Rubric:** [none]

- **Current Workflow:** `integrate-work-unit`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** Resume publication at the idempotent push, then resolve or open the change request.

- **State at Handoff:** `19d96fc2257d786415b15683333bdadd9b186054`
- **Commit at Handoff:** `984953f440aff979c4ac82703cecbcc78b6dc15a`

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

- No phase had its Windows and macOS dispatch: pushes were held through the deferred batch (Phases 1 to 7) and the
  branch first reaches `origin` with this handoff. Dispatch the branch's changed test files on the hosted pair during
  verification, under `DEV-RULES.PROJECT` § Platform feedback at phase close.
- Before disposing of a review's findings, read the project's `IN-FORCE.md`: it says which findings are settled now and
  which are left to the build, and that `project-manager.ARC` checks a proposed cut before it goes to the Owner.
- When routing an entry to a unit whose session is live, message that session too (`project-manager.ARC`, 2026-12-10).

---
