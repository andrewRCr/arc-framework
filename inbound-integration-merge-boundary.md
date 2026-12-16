## Inbound

### `[ ]` **Report a work unit shipped, and its dependents unblocked, only once its pull request merges**
- _Created:_ `2026-12-16`
- _Id:_ `b8250f07`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ `arc status <slug>` reports a work unit `shipped: true` as soon as its record moves to `completed`
  (`deriveState` in `src/lib/work-unit/lifecycle-resolver.ts` maps `completed` to `shipped`). Under
  `archive.cadence: with-integration` that happens when the archive is composed, before the merge; only
  `stage: integration` beside it tells a reader the change is not on base. `frontline-lane-removal` read
  `shipped: true` on 2026-12-16 while its pull request, #1548, was an open draft awaiting the Owner's merge approval.
  `Depends On` resolution uses the same mapping (`src/lib/status/store-project-dependencies.ts`), so a dependent unit
  counts as unblocked before its dependency lands, and `DEV-RULES.ARC` § Verify before assuming names `arc status` as
  the way to check a unit's state. `review-orchestration-right-sizing`'s handoff took "reports shipped" as its start
  condition and would have started implementation before the removal landed.
- _Approach:_ Tell "archived, awaiting merge" from "landed on base" in `arc status` and in dependency satisfaction,
  for example by counting a dependency met only once its merge is observed; decide whether `shipped` itself should
  wait for the merge. The Owner, 2026-12-16, 11:04 am CT: "may be worth prioritizing".
- _Captured during:_ `review-orchestration-right-sizing`, waiting on `frontline-lane-removal` after activation
  (2026-12-16).
