## Description

### `[ ]` **Skip an unbound frontline lane without an Owner stop**
- _Created:_ `2026-12-04`
- _Id:_ `01b6caaa`

- _Observation:_ with `review.frontline_sources: []` (its comment: "Empty means unbound") and no
  `arc.frontlineSources` override, `arc review frontline resolve -` on a sensitive Errand returns
  `offered / bind-source` (`frontline-command.ts`, the `offer` arm; reasons `sensitive-change-set`,
  `frontline-policy-attempt`, `source-unbound`). Every session stops for the Owner although no source exists to
  bind, and the Owner's answer is always skip (2026-12-03, 7:32 pm CT).

- _Approach:_ when no frontline source resolves, return `skipped / none` with reason `source-unbound` and a diagnostic
  naming how to bind one (`review.frontline_sources`, or `git config --add arc.frontlineSources <source-id>`),
  recording the skip as an explicit skip does. An offer to authorize a bound source (`obtain-authorization`) still
  goes to the Owner.

- _Files:_ `packages/arc-framework/src/scripts/review-gate/policy/frontline-command.ts` (the `offer` arm) and the
  routing's frontline decision.

- _Captured during:_ `candidate-advance-review` (rank 2), 2026-12-03.
