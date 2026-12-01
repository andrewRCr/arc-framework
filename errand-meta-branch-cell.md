## Description

### `[ ]` **Keep the meta's Branch cell in step with the store's branch link across store-backed lifecycle verbs**
- _Created:_ `2026-12-01`
- _Id:_ `8ea57483`

- _Observation:_ After `arc activate cutover-documentation --type chore` (2026-12-01), the stored meta's core table
  still read `plan/cutover-documentation`, while the store's branch link and `arc locus` had
  `chore/cutover-documentation`; the session corrected the cell by hand. At c2d3569eb3: `transitionContent`
  (`lib/work-unit/lifecycle-store-executor.ts`) rewrites State, Class, Current Workflow and Next Action but never the
  Branch cell; `runStoreActivate` (`lib/work-unit/verbs/activate-deactivate-store.ts`) puts the new branch only into
  `links.branches`; `executeStoreTransition`, `archive-store.ts` and `park-resume.ts` return `branchFieldWritten: null`.
  The pre-flip executor projected the cell through `applyBranchField`, and the only store-side writer, `writeMetaBranch`
  (`lib/store/kinds/meta/core-writers.ts`), is now called only from the legacy `lib/active/meta-reader.ts`. A unit
  planned after the flip carries `[none]` in the cell, so every activation leaves it wrong, not only the ten units
  planned before the flip.

- _Approach:_ make the branch link the authority and keep the cell in step with it at every store-backed verb that
  changes the link (activate, deactivate, rename, Errand promotion, archive), or, if the core table should no longer
  store a value the link derives (`storage-contract` C2), render the cell from the link instead; choose one and say
  which. Check deactivate, rename and promotion, which the report did not. Restore `branchFieldWritten` so the
  transition report says what it wrote.

- _Sequencing:_ a flip regression that every activation hits: the post-canary batch's next opening, ahead of the
  remaining activations (`adopter-install-authority`, `cutover-tracked-state-removal`, `cutover-notes-removal`,
  `cutover-decompose-removal`). The Owner wants it fixed outside `cutover-documentation` (2026-12-01).

- _Captured during:_ `cutover-documentation`'s activation, reported by `process-task-loop.CD` 2026-12-01 9:42 am CT;
  placed by `project-manager.ARC`.
