## Inbound

### `[ ]` **Start the build from `main` at `c8cdf18f03`: right-sizing landed and moved no decision here**

- _Shapes:_ `` `§ Prerequisites`, and Tasks 2.1, 3.3 and the shipped-text task that edits `code-review.md` ``
- _Created:_ `2026-12-29`
- _Id:_ `55fa45ba`

- _Observation:_ `review-orchestration-right-sizing` landed as #1664. Its changes from `ccbbeab67c`, which this unit's
  task list was written against, to the landed head were read against the spec, the notes and the task list. No decision
  they rest on moved. `run-errand.md`, both merge commands, the change-request port and `checks-await.ts` are as they
  were at `ccbbeab67c`.
- _Three things to carry into the tasks:_
    - `code-review.md` is 38,999 bytes against its 39,000-byte read limit, so its edit has to cut first.
    - `integrate-design-unit.md` (37,713 bytes) now says what to do when a merge answers `blocked / retry` with
      `review-closure-open`: finish the review, then run the remedy under the same approval while the head holds. The
      retries D7 adds join that branch in Task 3.3.
    - In `scripts/review-gate/status.ts`, `blockedStatusRead` now builds the answer for a status read that failed, and
      keeps an extra review the caller chose in its retry. A blocked obligation's `scope` is optional there. It sits
      beside the reducer Task 2.1 changes; `readStatusHostChecks` is unchanged.
- _Tests:_ `integrate-base-movement.e2e.test.ts` and `singleton-review-closure.e2e.test.ts`, which this unit's tasks
  name, gained cases. The first now records a skipped criteria read in its seed.
