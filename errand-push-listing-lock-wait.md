## Description

### `[ ]` **Stop the push-listing test's lock wait from failing on slow Windows runners**

- _Created:_ `2026-12-26`
- _Id:_ `a4b44238`

- _Kind:_ Fix
- _Area:_ Tests and CI

- _Observation:_ in `main`'s nightly 51927156129 (Windows, shard 5, 2026-12-26), both layouts of "releases its initial
  locks and retakes a grown listing without deadlocking a batch writer" (`store-ref-push-listing.test.ts`) failed: the
  push returned `lock-held` for the claims lock after 500 ms, where the test expects it to succeed. The failure is
  intermittent. Both cases were on the known-failures list, passed in nightlies 51431944110 and 51553991889, and came
  off it in `c8d9c2e7da`.

- _Suspected cause, not reproduced:_ the test gives the publisher 500 ms to take each lock (`ports.lock(name, 500)`),
  while the competing batch, which has 1,000 ms for its own, holds the claims lock until its write ends. On a slow
  Windows runner that write can outlast 500 ms.

- _Approach:_ reproduce it by holding the batch's write past 500 ms, then make the publisher's wait outlast the write it
  waits for, keeping the test's proof that the two can't deadlock. If the write itself is what hangs, fix that instead.
  `test-suite-contention-hardening` leaves these two waits as plain numbers, so check with it before giving them a
  class.

- _Files:_ `packages/arc-framework/__tests__/integration/store-ref-push-listing.test.ts`

- _Captured during:_ reading `main`'s nightly of 2026-12-26.
