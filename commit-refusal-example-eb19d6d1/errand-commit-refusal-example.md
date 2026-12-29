## Description

### `[ ]` **Show an accepted example when a commit message is refused**

- _Created:_ `2026-12-28`
- _Id:_ `a5314b76`

- _Observation:_ a new project's first commit with a plain message such as "Add ARC" is refused with three errors: the
  subject is not Conventional Commit syntax, it is shorter than the minimum, and the final `Context:` trailer is missing.
  The refusal shows no message that would pass and names no place that describes one. Neither the end of `arc init` nor
  the initial-setup guide mentions the rules for that commit. A refusal is meant to name a remedy the reader can act on.
- _Approach:_ after the errors, `formatCommitCheckOutcome` (`lib/commit-check/diagnostics.ts`) prints one short message
  that passes under the project's own settings, with its `Context:` trailer, and names the `commit-format` and
  `commit-footer` methods. Consider one line about it at the end of `arc init` too. `commit-message-conventions` may
  change the grammar later, so derive the example from the validator's settings instead of fixing its text.
- _Captured during:_ `first-commit-hooks`, which closed with no change because `store-selection-tracked-state.test.ts`
  already commits a fresh install through its installed hooks.
