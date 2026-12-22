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

### `[ ]` **Check that ARC's commands stay flat as each thing a project holds grows, not only its finished work**

- _Shapes:_ `Tripwire`
- _Created:_ `2026-12-21`
- _Id:_ `cfc70384`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ `store-cross-call-sharing`'s work-count check (`store-cli-counts.e2e.test.ts`, bounds in
  `latency-bounds.ts`) fails a pull request when a command does more counted work at 2,000 units than its row allows. It
  covers ten read commands, and the larger store grows only in finished units. Nothing checks the other ways cost grows:
  live units, registered checkouts and inbox entries, which both fixtures hold fixed; or the commands that write
  (`arc save`, `arc sync`, `arc route`, an Errand's open and close, a task close), whose only guard is the nightly's
  ten-file fan-out time. The project manager watches the live-unit count by hand, for `query-cache`. The check proved
  itself before it landed: #1556's one-time move of closed Errand files listed the whole archive again whenever finished
  work changed, adding 2 Git starts and 1,500 record decodes to a caught-up `arc status` at 2,000 units, and it passed
  its own pull request because the check was not on `main` yet.

- _Approach:_ grow one dimension at a time between two small sizes and compare counts, since a difference between sizes
  shows growth without a 2,000-unit store. Choose the write commands worth a row. Keep the time in mind: each row costs
  about three minutes on a hosted runner, mostly copying the two fixtures.

- _Captured during:_ `project-manager.ARC`, the Owner's question on guarding cost at scale (2026-12-21).
