## Inbound

### `[ ]` **Refuse a confirmed queue repair whose check passed before a competing repair published**
- _Created:_ `2026-12-07`
- _Id:_ `8cc62527`

- _Observation:_ `arc errand queue set` checks `expectedVersion` against its own read and then writes. When another
  session publishes a repair in between, the ref store merges the now-stale put (`mergeCapturedStaleWrite`) instead of
  refusing it, so an approved repair that drops a member can still drop it from the queue the other session repaired.

- _Approach:_ enforce the set's observed version where the write publishes; a superseded repair leaves the newer queue
  intact and returns it for reconsideration. Verify with a competing repair that lands after the setter's check.

- _Captured during:_ the `errand-queue-set-version` Errand's standard pass 2 (Owner-approved deferral, 2026-12-07).
