## Inbound

### `[ ]` **Keep a review in flight valid when its source leaves the configured list**
- _Shapes:_ `§ Operator Selection Override, D1.3 (the effective source order and its consumers)`
- _Created:_ `2026-12-08`
- _Id:_ `a5a53f8e`
- _Routed from:_ c1df4ad2-ea45-4e8d-9852-2546ab41f01b § Inbound

- _Observation:_ a review whose source is removed from `review.standard_sources`, or whose fallback chain is
  reordered, while it is in flight can be stranded. `validateConfiguredAttempts` requires a request's attempts to be
  an ordered subsequence of the configured sources. On the work-unit path `policyAttempts` keeps the latest logical
  pass's attempts whatever the list now says, `bindReviewPolicyEvidence` parses them against the current list, and
  `evidenceCompositionRefusal` rethrows the failure, so `arc review pre-publication` throws with no typed refusal.
  The Errand path differs: `resolveErrandLaneAtHead` binds one settled attempt against its own source placed ahead of
  the current list. Two more readers use the current list: the response path takes recorded sources only when the
  configured list is empty (`respond-composition.ts`), and `applyCarriedStandardReviewReservation` restores a
  reservation's saved list, which can then request a source the project has since disabled.

- _Approach:_ decide one order that validates every recorded attempt of a pass (the order recorded with the pass,
  not the current list), have new selection read the current list alone, and say when the current list takes over
  from an outstanding reservation. All three readers follow it, on both the work-unit and Errand paths.

- _Scope:_ `local-review-default` planned this for the work-unit path alone and dropped it when a design review
  showed the rule incomplete. Until this lands, a project that changes its list does so when no live unit's current
  pass holds an attempt from a source the change removes; this repository's own switch to `[delegated-agent]` is
  timed that way by hand. Traced at `a6cb1bece0`.

- _Captured during:_ `local-review-default` draft-design, design review pass 1, 2026-12-08.

