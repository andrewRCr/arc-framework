# Inbound

## Inbound

### `[ ]` **Read and show the disclosure line at the publication ask and at an Errand's merge ask**
- _Shapes:_ `The sequence up to publication — the publication ask reads and shows the disclosure line; an Errand's merge ask too`
- _Created:_ `2026-12-09`
- _Id:_ `9fb29599`

- _Observation:_ `review-evaluator-isolation` puts a rendered disclosure line on every command that returns one local
  review's result (`arc review local attest`, `arc review local resume`, `arc review reduce`), read from that review's
  receipt. It does not add the line to the publish-ready result of `arc review pre-publication` or to `arc review lane
  read`. This unit's draft has the publication ask show the line as carried on that publish-ready result, so the ask
  now has to read it, and an Errand's merge ask shows no line. Five facts traced at fc3d5274b3 about reading a lane's
  last local result at those two stops: (1) at a work unit's publication stop the checkout can hold a staged review
  copy (`exportWorkUnitSpec`, when design documents are tracked and a spec is stored), and resume, reduce and the lane
  read derive their target from the checkout and refuse it (`deriveFromCheckout`); (2) `arc review pre-publication`
  answers an unchanged ready Candidate from the saved boundary without composing (`readAdvancedPrePublicationReentry`);
  (3) `readLaneProgressAcrossLineage` returns the current head's attempts; (4) with state stored off-branch,
  `inheritedCandidateOwner` drops a superseded Candidate's attempts whose outcome is `findings`, `partial` or
  `ambiguous-delivery`, so the inherited owners `readReviewLaneHistory` returns can omit the last local result; (5) on
  the repository-backed path a clone with no repository identity record reads empty progress (`readRepositoryIdentity`,
  `readResolvedLane`), so an Errand left `awaiting-merge` and resumed on another machine reads as having no local
  review.

- _Approach:_ Each ask reads the line from the record this unit's head-bound model keeps for the reviewed head. It
  says "no local review" only for a history it read, and says so separately when the history could not be read. A
  receipt written before the disclosure existed renders as "disclosure not recorded".

- _Captured during:_ `review-evaluator-isolation`'s draft design, 2026-12-08; route confirmed by the Owner at 8:57 pm CT.

