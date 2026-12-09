## Inbound

### `[ ]` **Promoted to planned behind `store-cross-call-sharing`: its latency check at scale is this unit's tripwire**

- _Created:_ `2026-12-08`
- _Id:_ `ecd9c8ce`

- _Decision:_ the Owner, 12:16 pm CT 2026-12-08 ("yes, agreed"), on `draft-design.SCCS`'s proposal brought by
  `project-manager.ARC`. This unit moves from provisional to planned and depends on `store-cross-call-sharing`. In
  that unit's session (12:14 pm) the Owner set the command-latency bar to hold at ten times today's store (about
  2,000 units), proved by its latency check at two sizes, and called a persisted index planned later work: "1 with
  forward compat seams for 2 later, planned"; "a real team with a long running project - we need scalability here, or
  we're shooting ourselves in the foot".

- _Observation:_ measured at `a6cb1bece0` on `git-read-reuse`'s fixtures, session start goes from 1.1 s at 20 units
  to 3.7 s at 200 (about 3.5 Git starts and 15 ms a unit), and `status --project` slows about 1 ms a unit at a flat
  25 starts. This unit's tripwire, "a read path exceeds its latency budget", is what `store-cross-call-sharing`'s
  check reports at scale.

- _Approach:_ design against the seams `store-cross-call-sharing` leaves for a persisted index, and against
  `git-read-reuse`'s decision record, which scopes "never across commands" to answers a command holds in memory, so a
  tip-validated local index needs no reversal of it. The index is never the authority.

- _Captured during:_ `project-manager.ARC`, 2026-12-08.

### `[ ]` **Set the measure for read cost that grows with live units**

- _Shapes:_ `its "A read path exceeds its latency budget" tripwire, and what the index answers without a decode`
- _Created:_ `2026-12-08`
- _Id:_ `f0f5c973`

- _Observation:_ `store-cross-call-sharing`'s latency check keeps live state equal at its two store sizes and grows
  only ended units (its `D23`), so cost that grows with live units has no guard. Estimated 2026-12-08 from two runs
  under different load, on fixtures that grew live and ended units together: `arc status --project` decodes each
  live unit at about 1 ms and would pass its 1 s bar at roughly 500–600 live units. Nothing measures that slope
  until this unit's design does.

- _Decision:_ the Owner, 3:57 pm CT 2026-12-08 ("yes"), in `store-cross-call-sharing`'s draft-design: the slope is
  this unit's to measure (that draft's `D25`).

- _Captured during:_ `store-cross-call-sharing` draft-design.
