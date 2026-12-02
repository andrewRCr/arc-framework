## Description

### `[ ]` **Let a cancelled local review attempt stop binding its pass's coverage**
- _Created:_ `2026-12-02`
- _Id:_ `0479a3f6`

- _Observation:_ A local fix check was prepared for logical pass 2 with incremental coverage, then cancelled with
  `arc review local cancel` (it had been prepared under an evaluator identity that did not match the model that ran it,
  so its attest was refused). At the next head the policy driver admitted only complete coverage for pass 2, but
  `arc review local prepare` refused with `corrupt-state` "local review coverage differs from the shared logical pass":
  `requireSharedLogicalPassCoverage` (`runtime/local-prepare.ts`) runs `sharedLogicalPassCoverageMatches`
  (`policy/local-review-coverage-selection.ts`), which compares every attempt of the logical pass, the cancelled
  `terminal-failure` one included. The lane is left with no admissible pass, so the Errand needed an unrecorded
  advisory review and an Owner-accepted stop.

- _Approach:_ Leave a `terminal-failure` attempt that never produced a result out of the shared-coverage comparison,
  or advance the logical pass when the driver's admitted coverage changes after one; add a test that cancels an
  incremental attempt, moves the head, and prepares the complete pass the driver admits. Separately, consider having
  `prepare` warn when the request's `evaluatorIdentity` is reused across sources, since a mismatch is found only at
  attest.

- _Captured during:_ the session-start-corrections Errand's review (2026-12-01).
