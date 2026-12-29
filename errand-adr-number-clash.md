## Description

### `[ ]` **Keep ADR numbers unique across open branches, not only against base**

- _Hold:_ `true`
- _Created:_ `2026-12-21`
- _Id:_ `ac9edfa5`

- _Hold rationale:_ retained at the 2026-12-21 drain: waits for a queue; `project-manager.ARC` ranks the held pool.

- _Observation:_ `lint:adr` (`check-adr-records.ts`) checks an ADR's number for uniqueness only against the base tree,
  so two open branches that each take the next free number both pass and collide at the second merge, which must then
  rename its records and every reference to them. On 2026-12-16 `frontline-lane-removal` (#1548) and
  `store-cross-call-sharing` both held ADR-046 and ADR-047, and `ci-cross-platform-hardening` was about to take ADR-048
  beside them; `project-manager.ARC` assigned numbers by hand (048–049, 050, 051 for the right-sizing throughline) in
  the project's in-force list.
- _Approach:_ reserve a number when an ADR is created (a store record naming the unit or Errand, released if the ADR is
  dropped), or have the lint read the numbers on open units' branches as well as base and refuse a duplicate; the
  methodology's "numbers increment sequentially based on creation order" then holds across parallel work.
- _Captured during:_ `frontline-lane-removal`'s landing and `ci-cross-platform-hardening`'s Task 3.4.b (2026-12-16).
