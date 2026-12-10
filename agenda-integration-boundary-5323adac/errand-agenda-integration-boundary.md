## Description

### `[ ]` **Scope the agenda's integration-boundary stop to work-unit entry**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `2c1ed831`

- _Observation:_ the stop (`agenda/compile.ts`) runs before the entry row is chosen, so while the boundary is
  unavailable, `--context` entry loses its reads and orientation, and branch-gone recovery is bypassed.

- _Scope:_ after `cutover-flip` lands. Evidence: the fix-check report for `e2a537f215`.

- _Captured during:_ `cutover-flip`'s Thursday correction round (Owner, 8:54 am CT 2026-11-26, capture rather than
  fix); placed by `project-manager.ARC`.

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).
