# Inbound

## Inbound

### `[ ]` **Resolve the Git common directory once per review command in the head-bound model**
- _Shapes:_ `` § Direction So Far — the head-bound review model's readers, beside entry `30b7936f`. ``
- _Created:_ `2026-12-08`
- _Id:_ `cd677b05`

- _Observation:_ `git-read-reuse` measured repeated `rev-parse --git-common-dir` starts in the review suites at
  `00c64171`: 557 in `pre-publication-delta.test.ts`, 331 in `pre-publication-correction-proof.test.ts` and 313 in
  `review-status-base-movement.test.ts`. In the first, they come from each `RepositoryGitCommonStatePublisher` a
  composition builds (260), `withRepositoryReviewOperationLock` (123), `withRepositoryLocalReviewLock` (116) and
  `createLocalReviewSourceDescriptor` (29), each resolving the same checkout's common directory again. `git-read-reuse`
  dropped its one-publisher-per-local-review change after its task-list review (Owner, 2026-12-08, 10:35 am CT): no
  target rested on it, and each statement of it left a composition or vehicle uncovered.

- _Approach:_ A design input, not a decision. When the head-bound model's commands are composed, create one
  common-state publisher per checkout where the command starts and pass it down, so the review locks, the source
  descriptor and every composition read it. What the review found a complete version needs: the review-lock
  primitives take the publisher from their caller; local attest builds its own publisher today
  (`createLocalAttestDependencies`); a delivery member's lookup builds another (`RepositoryDeliveryMemberLookup`);
  an Errand's review selects its subject through a different path (`readReviewCheckoutErrandSelection`); and a
  counting test over every vehicle is the check. The common directory locates the review lock itself, so a rule that
  keeps reads under a review lock fresh has to exempt it.


- _Captured during:_ `git-read-reuse`'s task-list review.

### `[ ]` **Reconcile the three Owner-acceptance instances behind one primitive, or record why not**
- _Shapes:_ `The head-bound model and its records: the Owner-accepted stop, one acceptance shape`
- _Created:_ `2026-12-08`
- _Id:_ `20148486`
- _Routed from:_ c1df4ad2-ea45-4e8d-9852-2546ab41f01b § Inbound

- _Observation:_ `delivery-post-landing-conflict-recovery` closed planning consuming the Candidate
  `applicability-selection` transition as the terminal member's acceptance rather than minting a record of its
  own. That leaves three instances of one shape in the tree — an Owner accepting a review terminus, an Owner
  accepting a review contribution's applicability, and an Owner accepting a Candidate movement whose
  contribution ARC cannot prove. Whether they should consume one abstracted acceptance primitive is a real
  question and deliberately not that work unit's to answer.

- _Approach:_ decide after the terminus binding defect is fixed — an abstraction authored against the current
  shape would be authored against a shape about to change. Consuming the existing selection rather than adding
  a sibling leaves one fewer instance to reconcile, so the seam is narrower than it was.

- _Captured during:_ `delivery-post-landing-conflict-recovery` planning close, 2026-09-16, per that draft's
  § Boundaries instruction to route the seam at planning close.

