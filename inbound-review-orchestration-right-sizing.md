# Inbound

## Inbound

### `[ ]` **Hold an Errand's open review when the standard source list is emptied**
- _Shapes:_ `§ Design, The sequence up to publication: the Errand's review route, with the full-protection Errand's push moving behind its review, and "Where the code pass cannot run before publication".`
- _Created:_ `2026-12-09`
- _Id:_ `037c7786`

- _Observation:_ `local-review-default` turns standard review off with `review.standard_sources: []`. Its D3 keeps every stop the code already computes for a review under way. A work unit's review under way therefore holds, on pre-publication's pending-review and pending-response stops. An Errand has no such stop before its pull request: `arc review resolve` sees only the attempts its caller supplies, `run-errand` completes the pre-PR lane on `no-op`, and Step 5 stops on a pending or response action only under an Owner-directed stop. So an Errand's review under way when the list empties drops, which `local-review-default` states as a limit in its D4 (the Owner, 2026-12-08, 8:31 pm CT, "if the PM agrees with the RORS routing, yes - agreed"; the project manager agreed at 8:32 pm CT). What still holds it: the Owner's integration approval, the host's own review verdict, and the stops the code computes: the evidence check on a findings result with no approved dispositions, Errand status's refusal while a host reply is still owed, and a mismatched ceiling override. Loss: an Errand whose review was under way when the list emptied can merge without that review finishing, and a prepared local operation for it stays recorded and is never run. It arises only when a project empties the list during an Errand's review.

- _Approach:_ When the Errand's review route is designed, decide whether its open review holds across an emptied list. Holding it needs Errand status to tell open work at the exact head (its latest attempt pending, or findings not yet responded to) from a review merely owed, and the ordinary route to stop on that open work. If the decision is that the review does not hold, the loss becomes permanent: put that to the Owner as a decision rather than closing this entry quietly. Until the Errand's route is built, the loss is as `local-review-default`'s D4 states it.

- _Captured during:_ `local-review-default` create-spec, fix check round 3 after spec pass 2.

