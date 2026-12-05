## Description

### `[ ]` **Stop the store teardown's replay summary calling an already-deleted branch "left intact"**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `d29e6a6c`

- _Observation:_ on the ref store, after a self-teardown husks a shipped work unit's checkout and deletes its branch,
  `arc teardown <slug>` run by name from the primary leaves the husk and reports `Branch: feat/demo (left intact)` and
  `Worktree: (none — in-place)`, though the branch is gone and a husk remains. The self-teardown printed the right
  continuation (`arc teardown <uid> --husk '<path>'`), but the name-only summary reads as if nothing was there to clean.

- _Approach:_ report a branch the evidence links but no longer finds as already deleted, and name a stamped husk the
  name-only run did not select, with the `--husk` continuation, in `runStoreTeardown`'s result
  (`lib/work-unit/verbs/teardown-store.ts`) or its renderer.

- _Captured during:_ `cutover-flip` Task 3.4.b.1 (A20's stop; the Owner chose to capture rather than fix in the flip).

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).
