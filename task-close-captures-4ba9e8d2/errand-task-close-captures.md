## Description

### `[ ]` **Make task close's retry after a base refresh keep capture selection**

- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `74f76517`

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).

- _Observation:_ when a base refresh empties a formerly nonempty capture set, `prepareTaskClose`
  (`lib/work-unit/verbs/task-close.ts`) names `arc task close <ids> --state-only`, which skips capture selection even
  if a new commit has since appeared. `spec-seam-lifecycle.md` § 9.2 names a plain `arc task close <id>` rerun, which
  finds the set empty.

- _Approach:_ name the plain rerun in the remedy (or decide the spec is wrong and record why), with a test where a
  commit lands between the refresh and the retry.

- _Captured during:_ the closing read of `cutover-documentation` (Owner-approved capture, 2026-12-01).
