## Inbound

### `[ ]` **Retire or rewrite `strategy-user-notes-concurrency.md` once notes sync is gone**

- _Shapes:_ `its Scope's register documentation rows, "notes prose".`
- _Created:_ `2026-12-01`
- _Id:_ `790237ed`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ the project strategy `strategy-user-notes-concurrency.md`, with its `STRATEGY-INDEX.md` entry, governs
  every mutator of notes state: the canonical notes ref, `.sync-state.json`, partial-push markers, sync-state refs,
  temp refs, and notes locks. `cutover-notes-removal` deletes all of them except the notes lock. No plan names the
  strategy: `cutover-notes-removal` leaves strategy doctrine to `cutover-documentation` (its D6), and that unit's open
  inventory covers only shipped prose, while this strategy is project-internal. Its lock and stale-break disciplines
  govern `.notes.lock`, which stays live after the notes removal (its D3) for the personal-reference reconcile.

- _Approach:_ cut it, with its index entry, to what survives the notes removal (the notes lock's disciplines); retire it
  only once the lock leaves.

- _Moved:_ from `cutover-documentation` to `cutover-notes-removal` on 2026-11-24 (Owner, 10:34 am, agreed that
  `cutover-documentation` lands first among the follow-ons, if this unit takes the cut; `project-manager.ARC` placed
  it). The cut is true only once the notes writers are gone. Before its generate-tasks, amend the spec's § Non-Goals
  bullet on strategy rewrites and D6's last sentence, and narrow the index entry to the lock rather than dropping it.
  Retirement is not this unit's: D3 keeps the lock.

- _Captured during:_ `cutover-notes-removal` draft-design, the Owner's planning pass, 2026-11-17 (Owner-approved
  capture).

### `[ ]` **Take the cut of `strategy-user-notes-concurrency.md` into this unit's spec and task list (Owner's decision)**

- _Created:_ `2026-12-01`
- _Id:_ `a14a10de`

- _Observation:_ This unit's spec (§ Non-Goals and D6) leaves retiring or rewriting `strategy-user-notes-concurrency.md`
  and its STRATEGY-INDEX row to `cutover-documentation`, while `cutover-documentation`'s spec § 5 leaves it to this
  unit, so neither owns it. The Owner decided at 1:13 pm CT 2026-12-01 ("yes, agreed on 2 as well", on
  `process-task-loop.CD`'s recommendation) that this unit takes it, since its deletion of notes sync is what makes the
  cut possible. Inbound `790237ed`, "Retire or rewrite `strategy-user-notes-concurrency.md` once notes sync is gone",
  carries the work itself.

- _Approach:_ at generate-tasks, amend the spec and task list through the amendment gate to take the cut: retire the
  strategy, or cut it to the notes lock's disciplines, together with its STRATEGY-INDEX row, and remove the matching
  Non-Goals line and D6's hand-off.

- _Sequencing:_ before `cutover-documentation` lands, if possible. At its landing, the storage-coupling register's
  doctrine row names this unit as the cut's owner only if this unit's plan has taken it by then; otherwise that save
  stops for the Owner. `cutover-documentation` already landed a head note on the strategy saying notes writes refuse
  once the store is imported.

- _Captured during:_ `cutover-documentation`'s build, 2026-12-01; relayed by `project-manager.ARC`, since this unit has
  no session yet.

