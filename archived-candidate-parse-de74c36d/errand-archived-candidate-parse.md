## Description

### `[ ]` **Stop five archived candidate review records from failing to parse in the conflicts listing**
- _Created:_ `2026-12-02`
- _Id:_ `daea365d`

- _Observation:_ `arc status --conflicts --json` reports no conflicts but 5 `warnings`, one per candidate review record
  under `refs/arc/archive/2026-q3`: units 56 `integration-boundary-accuracy`, 57 `decompose-extraction`, 58
  `delivery-native-stack-composition`, 59 `plan-segmentation` and 60 `test-suite-right-sizing`, each
  `review/candidate-<uuid>.json`. They were written before the path-treatment change: entries carry the retired
  treatments `operational` and `candidate-projection` (the enum is now `reviewable`, `evidence-neutral`, `regenerable`,
  since `48cf001e4b`, 2026-09-13), in `subject`, `transitions` and `lineageAttestations` targets; some lack
  `transitions`, carry a `responses` key the schema does not know, or have a `lineageAttestations` `responseId` and
  `scope` the schema rejects. They have warned since the flip imported them.

- _Why it matters:_ `cutover-documentation`'s landing procedure (its notes § At landing, amendment A11, Owner-approved)
  treats any entry in that listing's `warnings` as an incomplete inventory and stops for the Owner. The Owner accepted
  these five for its cohort line (2:25 pm CT 2026-12-02, "yes, accept them for the cohort line"); its saves after the
  merge stop on them again, and so will any later member's check that reads the same listing.

- _Approach:_ Prefer reading over rewriting history: let the store read an archived candidate review record under the
  schema it was written with (its `schemaVersion` and `semanticsVersion`), accepting the retired treatments and the
  older shape, while any record that matches no known shape still warns. If a one-time rewrite of the five records under
  the archive ref is the better fix, check the store's rules for changing an archived record first. Cover it with a case
  that lists conflicts over a record in each legacy shape.

- _Timing:_ Land before `cutover-documentation`'s saves after its merge if it can; if not, those saves stop for the
  Owner on the same five warnings.

- _Captured during:_ `cutover-documentation`'s cohort-line publication, 2026-12-02, reported by `process-task-loop.CD`;
  captured by `project-manager.ARC`.
