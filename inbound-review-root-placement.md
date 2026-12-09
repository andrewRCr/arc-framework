## Inbound

### `[ ]` **Keep one root per prepared review for a chunked pass, or return the root cap to the Owner**
- _Shapes:_ `the placement choice (Problem / Motivation, "A chunked pass shares one root"; Scope boundary)`
- _Created:_ `2026-12-09`
- _Id:_ `79145738`

- _Observation:_ `chunk-scope-binding`'s chunk-series driver runs a chunked pass's chunk, seam and aggregate
  evaluators in its prepared review's one root and keeps their reports outside it, so a pass makes no checkout per
  chunk and needs no cap on concurrent checkouts (its folded inbound `bbb12236`). This unit's Scope boundary leaves
  that cap to `chunk-scope-binding`. A placement with a root per evaluator would bring the count back with no unit
  holding its cap.
- _Approach:_ a placement that keeps one root per prepared review needs nothing more. One that gives each evaluator its
  own root returns the cap to the Owner as a scope call when the placement is chosen.
- _Captured during:_ `chunk-scope-binding`'s draft design, 2026-12-09, routed at the Owner's pass (7:36 am CT).
