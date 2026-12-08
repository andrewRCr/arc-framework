## Description

### `[ ]` **Keep a merge route in the rewrite remedy when the local live ref is absent but its history ref exists**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `2b9257d5`

- _Observation:_ with a locally retired, unpublished item whose live ref the publisher rewrote, the remedy
  (`fetch-remedy.ts`) now offers only "take theirs", which recreates the live ref. The guard exists so the remedy
  never renders a push with an empty source, which deleted the publisher's registry.

- _Approach:_ offer a merge route in that case while keeping the empty-source guard.

- _Scope:_ after `cutover-flip` lands. Evidence: the fix-check report for `be72473462`.

- _Captured during:_ `cutover-flip`'s Thursday correction round (Owner, 8:54 am CT 2026-11-26, capture rather than
  fix); placed by `project-manager.ARC`.

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).
