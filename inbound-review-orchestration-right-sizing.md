# Inbound

## Inbound

### `[ ]` **Hold a published head's review open while the Owner's additional-pass decision is unconsumed**
- _Shapes:_ `§ Design, After the head moves`
- _Created:_ `2026-12-08`
- _Id:_ `9021e687`

- _Observation:_ The Owner may void a local review run that counted, by the lane's stored additional-pass decision
  (`review-evaluator-isolation`, Design, A void). Before publication that decision holds the review open, and
  `review-evaluator-isolation` adds it to `deriveReviewReadinessBinding` so `arc publish` refuses. After the pull
  request is open it does not hold: `readRoutedObligation` calls `composeNativePublishedStatusGrants`, drops the
  returned judgment and returns `readUnreservedObligation`, which reports `candidate-publish-ready` and
  `publication-pending` as settled from the stored mark alone. So the merge checkpoint reads the review as settled
  while an Owner-directed pass is still owed.

- _Approach:_ In the closure rule for a published head, an unconsumed Owner decision for an additional complete pass
  keeps the lane open until that pass concludes, with a route to run the pass at that head.

- _Scope:_ The published-head path only. The rule up to publication is `review-evaluator-isolation`'s.

- _Captured during:_ `review-evaluator-isolation`'s draft design, 2026-12-08; route confirmed by the Owner at 3:57 pm CT.

