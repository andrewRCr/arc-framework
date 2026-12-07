## Description

### `[ ]` **Compare the pull request's head repository, not only its branch name, in Errand readiness**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `c49ae940`

- _Observation:_ Errand readiness compares the pull request's branch by name only. No head repository is compared
  (`src/scripts/review-gate/readiness-store.ts`; the GitHub adapter carries none), so a fork's branch of the same name
  would match. The comparison predates the flip.

- _Approach:_ carry the head repository through the GitHub adapter and compare it with the branch, for the review gate.

- _Scope:_ after `cutover-flip` lands. Evidence: the flip's review record, `2.10__readiness-pr-head-coordinate`.

- _Captured during:_ `cutover-flip`'s review sweep (Owner, disposition set, 2:17 pm CT 2026-11-25); placed by
  `project-manager.ARC`.

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).
