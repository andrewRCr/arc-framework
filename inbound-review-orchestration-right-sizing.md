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

### `[ ]` **Make an Owner-accepted review terminus bind thereafter, across every lane and every later subject**
- _Shapes:_ `The head-bound model and its records: the Owner-accepted stop`
- _Created:_ `2026-12-08`
- _Id:_ `923cc4e6`
- _Routed from:_ c1df4ad2-ea45-4e8d-9852-2546ab41f01b § Inbound

- _Observation:_ The terminus is built as conversational direction bound to one exact subject and one lane, not as
  the Owner's standing decision about the work unit. Two defects, both verified in source. It is **discarded when the
  Candidate advances** — `handlers/review.ts:3078` replays lanes through `consumeOwnerAcceptedTerminus` whenever
  `locus === "candidate-fix-pending"`, and the function's own doc calls the acceptance "the old conversational
  direction". And it **cannot cover frontline at all** — `pre-publication-request.ts:51` and
  `review-policy-driver.ts:148,197` all refuse with "owner-accepted terminus can be applied only to the standard
  lane", so there is no way to express the decision over the lane that was still demanding passes.

- _Third facet, observed after the first two were written:_ the durable boundary **does** persist the terminus —
  `candidates/<wu>.boundary.json` still carried `kind: owner-accepted, acceptedBy: andrew` — but the live
  procedure does not read it back. A plain `arc review pre-publication <wu> --json` reported `terminus: null`
  against that same persisted record, and only re-supplying `--lanes` restored it and reached
  `candidate-publish-ready`. This contradicts `prepare-work-unit.md:157` directly, which says the durable boundary
  carries `owner-accepted` through convergence and to "not restate it" — restating it is exactly what was required.
  So the record is right and the reader is wrong; the fix may be smaller than the first two facets suggest.

- _The sharp form:_ the acceptance is destroyed by the fix it authorized. The Owner approves a disposition set and
  accepts the terminus together; applying the approved fix advances the Candidate, and that advance revokes the
  acceptance. The one action ARC asked the Owner to authorize is the action that cancels their authorization.

- _Why this is a contradiction rather than a gap:_ the design already knows re-asking is wrong.
  `prepare-work-unit.md:68-71` says "The Owner's decision is the authorization, so do not ask for a second
  confirmation", and :157 says the durable boundary carries `owner-accepted` through convergence, "do not restate
  it." Both scope survival to "while the exact Candidate remains current" — a condition an authorized fix always
  breaks. So the rule is right and its binding is wrong.

- _Approach:_ treat the terminus as a work-unit-level Owner decision that binds thereafter: it survives subject
  movement and applies to every review lane, frontline included. ARC may report that the subject moved and what
  changed; it may not silently revoke, re-ask, or route another metered pass on the strength of the movement alone.
  Preserve the existing distinctions — accepted risk is still not provider clean, not converged, not no-op.

- _Sibling in this same draft:_ "Make Owner-accepted termini settle hosted review blockers" is the third
  manifestation of one principle — after the Owner accepts, do not force another metered pass or a second authority
  request. Fold all three together rather than fixing the hosted case alone.

- _Related:_ § Work Unit "Name the holder at every `[invariant]` firing site, or state the owner's standing once and
  reach it" (`WU_Target: owner-authority-boundary (planned)`) holds the principle; this is its executable instance.
  An agent using ARC to overrule the Owner is the product failure that capture exists to guard against.

- _Boundary:_ does not re-derive which rules yield to judgment or how an override is disclosed, which the cohort
  reserves to `judgment-authority-model`. Does not extend the terminus to Errand targets — that is
  `review-orchestration-right-sizing`'s existing capture, which independently records that the terminus is
  "inseparable from a delivery member's Candidate boundary" and already contemplates it covering frontline.

- _Evidence:_ observed live during `concurrent-integration-characterization` pre-publication review. The Owner
  accepted the standard terminus; the approved fix advanced the Candidate; the terminus was dropped and the gate
  composed `ready / run-frontline` at pass 2 of 2 against the new head. The pass was stopped before it persisted
  anything, so no pass was consumed.

- _Captured during:_ `concurrent-integration-characterization` pre-publication review, 2026-09-15.

- _Additional routed evidence:_ a review note carried from the terminus-carry Errand (PR #657), moved from
  `singleton-integration-continuity` at the `state-storage` re-cut (2026-09-28). A carried terminus keeps the
  `completedPasses` measured over the pre-movement subject while it feeds `readLaneProgressAcrossLineage`. Keeping that
  count as provenance of the judgment, not authority over the new subject, looks right; but convergence acceptance is
  the ordinary terminus, so the durable design should state the choice rather than leave it incidental.

