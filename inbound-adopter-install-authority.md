## Inbound

### `[ ]` **Commit the hand-migration test's install with the installed hooks once installs pass the link check**
- _Created:_ `2026-12-07`
- _Id:_ `0e6799e7`

- _Observation:_ `cutover-tracked-state-removal`'s hand-migration test
  (`store-selection-tracked-state.test.ts`, "migrates a base that still tracks state by following the refusal")
  points `core.hooksPath` at an empty directory before committing `arc init`'s install. With the installed hooks the
  commit fails: the shipped link check refuses `strategy-work-organization.md`'s links to `promote-work-unit.md` and
  `branch-format.md`, which `init-recipe.json` does not install. This unit's § 2.5 claims and its criterion 3 (every
  fresh install passes the shipped hook's link check) close that defect.

- _Approach:_ whichever of the two units lands second drops the empty hooks directory from that test, so the install
  commit runs the hooks `arc init` installed, and the test then shows the printed remedy works end to end.

- _Captured during:_ `cutover-tracked-state-removal`'s verification companion pass (2026-12-07, finding F1, rejected
  there as owned by this unit).

