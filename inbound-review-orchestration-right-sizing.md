# Inbound

## Inbound

### `[ ]` **Filter the review classifier's divergence by path treatment**
- _Shapes:_ `§ Design, After the head moves (what carries a review across a moved head).`
- _Created:_ `2026-12-08`
- _Id:_ `ec5588f8`

- _Observation:_ `classifyReviewContributionApplicability` has no path filter, so a divergence that holds only
  non-reviewable paths still raises the applicability ask (the residue of `cb00f1db`).
  `classifyCandidateApplicability` filters a divergence by its subject's treatments, keeps any path the subject does
  not know and never filters a conflict's paths, but that source goes with the Candidate.

- _Approach:_ Source the filter from `classifyPathTreatment`, which reads the path alone and survives the Candidate.
  Never drop a conflict's paths.

- _Scope:_ Not checked: whether a residual of only such paths still occurs now that work-unit records are stored and
  not tracked. Verify that before building.


- _Captured during:_ `applicability-by-head-movement`'s draft-design, which the Owner narrowed and retired on
  2026-12-08; the route was approved at 12:54 pm CT.

