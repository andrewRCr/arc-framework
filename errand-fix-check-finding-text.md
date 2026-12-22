## Description

### `[ ]` **Put the earlier findings' recorded text in fix-check instructions, and make the caller-note rule match its text**

- _Hold:_ `true`
- _Created:_ `2026-12-21`
- _Id:_ `a01e4284`

- _Hold rationale:_ retained at the 2026-12-21 drain: waits for a queue; `project-manager.ARC` ranks the held pool.

- _Observation:_ since `review-evaluator-isolation` (#1534), a fix check's evaluator instructions name the earlier
  findings only by id and locus. The authoring session must relay their text, the evaluator then discloses that
  review with a `caller` origin, and `arc review local attest` stops as `separation-failure / accept-or-rerun`. On
  2026-12-15 (Errand `rename-move-settlement`, head `b0047e6d45`) the Owner accepted it at 3:19 pm CT: "no separation
  failure here". Every fix check launched by the authoring session now stops for the Owner the same way. Separately,
  the instructions say "An entry with `caller`, and no other, has a one-line `note`"
  (`src/scripts/review-gate/policy/local-evaluator-instructions.ts`), but attest refused an entry with origins
  `assigned, caller` and no note as invalid input; the evaluator had to resume to add one.
- _Approach:_ where the lane's records hold the earlier findings' text, print it in the fix-check instructions, so the
  evaluator receives it as procedure-assigned and nobody relays it; if they don't, say so and stop, since composing
  inputs from ARC's own records is `review-evaluator-launch`'s (`ceddf895`). Make attest's caller-note rule and the
  instruction sentence say the same thing, following `review-evaluator-isolation`'s archived spec. The policy question
  (refusal or advisory) stays with `review-evaluator-launch`.
- _Captured during:_ `primary.ARC`'s Errand `rename-move-settlement`; routed by `project-manager.ARC` at the Owner's ask
  (3:18 and 3:20 pm CT 12-15).
