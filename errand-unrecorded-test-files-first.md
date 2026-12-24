## Description

### `[ ]` **Start a test file with no recorded duration first in its shard, not last**

- _Created:_ `2026-12-23`
- _Id:_ `d9878866`

- _Kind:_ Fix
- _Area:_ Tests and CI

- _Observation:_ `sortDurationFiles` (`__tests__/helpers/heavy-first-sequencer.ts`) puts files with no recorded duration
  after every recorded one, and `shardWeight` counts them at the project's estimate, about 13 s for E2E. #1567 added
  `store-cli-counts.e2e.test.ts` (median 490 s) and `store-cli-evidence.e2e.test.ts` (319 s) hours after the weekly
  recording. Since then each has run alone at the end of its shard: the slowest E2E shard went from a median of 10.1 to
  16.9 minutes, and a pull request's wait from 13.9 to 21.4. A push to `main` skips E2E and integration, so a new heavy
  file stays unrecorded until the weekly run or a full CI dispatch.
- _Approach:_ start unrecorded files first, in their native order, then recorded ones from slowest to fastest, with the
  unit test beside it. A new heavy file then runs alongside the others and not after them. Leave the shard assignment
  and `ci.yml` alone: recording a new file sooner is `test-cost-budgets`' question.
- _Captured during:_ `test-selection-by-reach`'s measurement of what test selection saves.
