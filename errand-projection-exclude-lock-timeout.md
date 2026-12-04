## Description

### `[ ]` **Name the cause when acquiring Git's exclude lock times out**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `e1b0d71c`

- _Observation:_ a timeout acquiring Git's exclude lock still gets the generic file remedy; only permission refusals
  name their cause.

- _Scope:_ after `cutover-flip` lands.

- _Captured during:_ `cutover-flip`'s fix builders, beside their fixes (Owner, 4:47 pm CT 2026-11-25); placed by
  `project-manager.ARC`.

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).
