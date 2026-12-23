## Inbound

### `[ ]` **Take `amend-design` as an early eval fixture**

- _Shapes:_ `§ Scope — the rule-by-rule cases`
- _Created:_ `2026-12-23`
- _Id:_ `27e9c9fe`
- _Routed from:_ 66bf2d2c-63c2-4000-ba2c-28c6a93447b6 § Inbound

- _Observation:_ The procedure-evolution check-doc names evals as the judgment layer's only correctness
  instrument, peer to typecheck and lint. `amend-design` is about to ship as the largest new judgment surface the
  corpus has added — an outcome-keyed five-step decision tree, three arms with distinct authority, a depth ladder,
  and a ceiling — reached from five detection sites plus a skill door. Nothing statically checks any of it, and its
  failure mode is quiet: a wrong arm costs either ceremony on a trivial fix or an unreviewed design change.

- _Approach:_ use it as an early fixture rather than a later one. The tree's steps are keyed to outcomes and are
  meant to be exclusive, which makes them unusually testable for judgment prose: a case that matches two steps, or
  none, is a defect in the tree rather than in the reviewer.

- _Captured during:_ `plan-amendment` task generation, forward-compat check against the procedure-evolution
  check-doc, 2026-09-11.
