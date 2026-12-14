## Description

### `[ ]` **Add a verb that sets a work unit's priority**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `62f1f57d`

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).

- _Observation:_ `arc set-class` and `arc set-stage` exist, but nothing sets `Priority` after `arc stub --priority`.
  Changing it means editing the meta's table cell by hand and running `arc save`, as `naming-conventions`' move to P1
  did on 2026-12-01.

- _Approach:_ `arc set-priority <priority> [slug]`, mirroring `arc set-class`, with help text and tests.

- _Captured during:_ `naming-conventions` draft-design.
