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

### `[ ]` **Refuse an adoption move whose capture another Errand took after the plan's read**
- _Shapes:_ `§ Concerns, Enforce inbox and queue concurrency at publication`
- _Created:_ `2026-12-14`
- _Id:_ `3437098d`

- _Observation:_ `arc errand open --from-inbox` and `arc errand link` plan a capture's move out of the inbox from one
  read, then write it later. When another session opens an Errand from the same capture in between, the plan's inbox
  removal is a stale put the ref store merges (both sides removed the entry, so `entry-merge.ts` records no
  conflict), and the batch creates a second Errand holding the capture, with nothing reported. A fresh plan at that
  point refuses (`entry-held`, or `entry-gone` once the other Errand closed). Reproduced on the ref store with the
  other Errand still open and already closed (arc-offload run `9c77dae1440d4998a38f038ae1ae9627`); present on `main`.
  The likely exposure is two opens or links of one capture within the seconds an open takes, and, by the same merge,
  across machines before a sync. Nothing is lost; the work is duplicated.

- _Approach:_ refuse the move where it publishes when the source inbox it removes from was superseded, or when the
  entry was already moved by another routing; a fresh run then reports the holder. A planner-side re-read only narrows
  the window, and refusing whenever the latest receipt names a closed Errand would refuse an entry legitimately back
  in the inbox. Verify with an adoption planned before a competing open of the same capture, with that Errand open and
  closed, and with a same-ID entry returned to the inbox.


- _Captured during:_ the `slug-reuse-admission` Errand's standard pass 3 (deferral approved 2026-12-14).

### `[ ]` **Refuse a partial open whose capture moved to another Errand during its planning reads**
- _Shapes:_ `§ Concerns, Enforce inbox and queue concurrency at publication`
- _Created:_ `2026-12-14`
- _Id:_ `61a66690`

- _Observation:_ A partial `arc errand open --from-inbox` reads the source inbox, then the entry's latest routing
  receipt. When another session moves the entry into its Errand and closes that Errand between the two reads, the
  receipt reports a completed home with no live holder, and the planner falls back to the earlier inbox row: the open
  applies and its marker binds the already consumed capture at the stale source version. A fresh plan at that point
  refuses `entry-gone`. Reproduced through the registered partial open in an advisory fix check of the
  `slug-reuse-admission` Errand; present on `main`. Nothing is lost; a second checkout is bound to finished work.

- _Approach:_ establish at partial-open admission that the routing and the source row still authorize the capture,
  keeping ADR-042's treatment of a concurrent inbox edit and an entry legitimately back in the inbox. The sibling
  entry for full opens and links (stale removal merged at the batch) shares the mechanism.


- _Captured during:_ the `slug-reuse-admission` Errand's advisory fix check after standard pass 3 (2026-12-14).

