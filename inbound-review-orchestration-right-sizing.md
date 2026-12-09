# Inbound

## Inbound

### `[ ]` **Hold an Errand's open review when the standard source list is emptied**
- _Shapes:_ `§ Design, The sequence up to publication: the Errand's review route, with the full-protection Errand's push moving behind its review, and "Where the code pass cannot run before publication".`
- _Created:_ `2026-12-09`
- _Id:_ `037c7786`

- _Observation:_ `local-review-default` turns standard review off with `review.standard_sources: []`. Its D3 keeps every stop the code already computes for a review under way. A work unit's review under way therefore holds, on pre-publication's pending-review and pending-response stops. An Errand has no such stop before its pull request: `arc review resolve` sees only the attempts its caller supplies, `run-errand` completes the pre-PR lane on `no-op`, and Step 5 stops on a pending or response action only under an Owner-directed stop. So an Errand's review under way when the list empties drops, which `local-review-default` states as a limit in its D4 (the Owner, 2026-12-08, 8:31 pm CT, "if the PM agrees with the RORS routing, yes - agreed"; the project manager agreed at 8:32 pm CT). What still holds it: the Owner's integration approval, the host's own review verdict, and the stops the code computes: the evidence check on a findings result with no approved dispositions, Errand status's refusal while a host reply is still owed, and a mismatched ceiling override. Loss: an Errand whose review was under way when the list emptied can merge without that review finishing, and a prepared local operation for it stays recorded and is never run. It arises only when a project empties the list during an Errand's review.

- _Approach:_ When the Errand's review route is designed, decide whether its open review holds across an emptied list. Holding it needs Errand status to tell open work at the exact head (its latest attempt pending, or findings not yet responded to) from a review merely owed, and the ordinary route to stop on that open work. If the decision is that the review does not hold, the loss becomes permanent: put that to the Owner as a decision rather than closing this entry quietly. Until the Errand's route is built, the loss is as `local-review-default`'s D4 states it.

- _Captured during:_ `local-review-default` create-spec, fix check round 3 after spec pass 2.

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

