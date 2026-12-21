## Description

### `[ ]` **Make it a project rule that work every command runs must not grow with history, and ask it of each draft**

- _Created:_ `2026-12-21`
- _Id:_ `0e212f6d`

- _Observation:_ #1556 regrouped closed Errand files with a step meant to run once. It listed the whole archive again
  whenever finished work changed, and nothing in its brief, review or CI asked what made that cost grow. The store
  count test caught it in #1567, for nine read commands and finished units only. A working-memory entry holds the rule
  meanwhile.
- _Approach:_ put the entry's rule in `DEV-RULES.PROJECT` § Engineering Standards, then add this project's override to
  `assess-draft-readiness` (`extend`): for each command, save or refresh path a design touches, the draft says what
  makes its work grow (finished units, live units, checkouts, inbox entries) and what bounds it. Add no general
  performance item to the review methods. The package copy of the method is unchanged. Remove the working-memory entry
  at the merge.
- _Captured during:_ `project-manager.ARC`, the Owner's question on guarding speed at scale (approved 2026-12-21).
