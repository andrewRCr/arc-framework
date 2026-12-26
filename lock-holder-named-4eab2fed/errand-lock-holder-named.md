## Description

### `[ ]` **Name who holds the projection lock when creating the lock file uses up the wait**

- _Created:_ `2026-12-24`
- _Id:_ `726e0ba5`

- _Kind:_ Fix
- _Area:_ Storage and sync

- _Observation:_ in the scheduled whole-suite run `51553991889` on hosted Windows, `edit.test.ts`'s "refuses while its
  opening lock is held and succeeds after release" got "Projection lock held by null." where it expects the holder's
  process. A person on a slow machine would read the same line. The refusal itself was right.

- _Likely cause, read in the code and not reproduced:_ `acquireAdvisoryLock` (`lib/advisory-lock.ts`) throws its timeout
  before any read of the lock file when the first create alone outlasts the wait, so `onWait` never runs and
  `withProjectionLock` (`lib/store/projection/lock.ts`) returns the `null` it started with. `edit.ts` and `engine.ts`
  both print it as JSON.

- _Approach:_ reproduce it with a create slower than the wait. Then either read the holder once before giving up, or
  have both messages say another command holds the lock when no holder was read. Leave the timeout itself unchanged, and
  keep the test's check that the holder is named wherever one was read.

- _Captured during:_ a read of the scheduled whole-suite run on 2026-12-24.
