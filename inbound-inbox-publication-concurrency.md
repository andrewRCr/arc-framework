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

### `[ ]` **Let a queue set settle only the conflicts its caller observed**
- _Created:_ `2026-12-07`
- _Id:_ `d6c1b71a`

- _Observation:_ a record version digests the blob and the record's own metadata, not its conflict records, so a
  conflict recorded after a caller's `arc errand queue --json` leaves the listed version unchanged. The set then passes
  its version check and settles that conflict from its own later read (`resolves`), though the caller never saw it.

- _Approach:_ bind a set's conflict settlement to what its caller observed, for example a listing version that covers
  conflict records. Verify that a conflict recorded after a listing survives a set built from that listing.

- _Captured during:_ the `errand-queue-set-version` Errand's standard pass 2 (Owner-approved deferral, 2026-12-07).

### `[ ]` **Run the Errand queue's concurrency tests under the production `Queue` grammar**
- _Created:_ `2026-12-07`
- _Id:_ `d84f8243`

- _Observation:_ the shared reference fixture declares `personal/errand-queue`'s entry section as `Entries`, the
  conformance suite's generic grammar, while production uses `Queue`. The inbox harness's queue race tests therefore
  read members as prose and do not show how two distinct members merge in production.

- _Approach:_ run the queue's race tests under the production grammar and assert the returned status and the stored
  members.

- _Captured during:_ the `errand-queue-set-version` Errand's standard pass 2 (Owner-approved deferral, 2026-12-07).

