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
