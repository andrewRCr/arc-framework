# Inbound

## Inbound

### `[ ]` **Give an Owner-directed additional pass a route from the publish-ready mark onward**
- _Shapes:_ `§ Design, After the head moves`
- _Created:_ `2026-12-08`
- _Id:_ `5d49a058`

- _Observation:_ Beside `9021e687`, the same case one step earlier. `review-evaluator-isolation` makes a void the
  existing Owner-directed additional complete pass (`code-review.md` § Convergence) and builds nothing at the
  publication boundary. Its third design review showed four limits of that pass there, each read at fc3d5274b3.
  At a Candidate marked ready to publish, `readAdvancedPrePublicationReentry` refuses a fresh lane judgment before
  anything is recorded, so no documented command can record the decision. Once recorded, `isSettledStandard` counts
  `awaiting-change-request` and `owner-accepted` as settled, so a re-marked Candidate can publish before the pass
  runs. `readReviewReadinessBinding` reads decisions for the `candidate` owner, while a private delivery member's
  decision carries a `delivery-member` lineage. And `integrate-work-unit.md` treats `Integrating` with no pull
  request as its own resumable state, which no rule for a void covers.

- _Approach:_ In the closure this unit reads at the publication ask and at the merge checkpoint, an unconsumed Owner
  decision for an additional complete pass holds the review open on every vehicle, with a command that records it at
  a settled boundary.

- _Scope:_ From the publish-ready mark to merge. Until it lands, a clean run past the mark is re-reviewed only at a
  new head.

- _Captured during:_ `review-evaluator-isolation`'s draft design, 2026-12-08; route confirmed by the Owner at 4:13 pm CT.

