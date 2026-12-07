## Description

### `[ ]` **Match teardown's "physical removal deferred" husk line across the boxed note's wrap**
- _Created:_ `2026-12-03`
- _Id:_ `899a8b55`

- _Observation:_ `teardown.e2e.test.ts` › "reports marked self-teardown as a live husk" asserts
  `/physical removal deferred/iu` against the boxed teardown note. When the husk's path is long enough, the note wraps
  the `Husk:` line between "physical removal" and "deferred", so the phrase spans a box border and the case fails. It
  failed twice on the desktop WSL runner, whose temp root is long, and passed 39 of 39 on linux-box-host at the same
  head (`873bfb3e3e`, a branch that touches no teardown code).

- _Approach:_ normalize the box borders and whitespace before matching (or match the two halves across the wrap), so
  the assertion holds at any path length; check the file's other boxed-output assertions for the same exposure.

- _Files:_ `packages/arc-framework/__tests__/e2e/teardown.e2e.test.ts` (~line 387).

- _Captured during:_ cutover-notes-removal Phases 1–2 batch gate, deferred review capture.
