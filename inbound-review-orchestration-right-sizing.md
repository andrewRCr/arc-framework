# Inbound

## Inbound

### `[ ]` **Include carrier-native review blockers in integration readiness**
- _WU_Target:_ `review-source-authority`
- _Shapes:_ `What an Owner-accepted stop settles on the host: a provider's blocking review, beside a1ad620a and 6b2e3859`
- _Created:_ `2026-09-16`
- _Id:_ `3338762c`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-09-16).


- _Observation:_ the final `plan-segmentation` checkpoint reported `ready`, green checks, and both delivery-member
  reviews discharged, but GitHub rejected the exact-SHA merge with HTTP 405 because CodeRabbit still had a formal
  `CHANGES_REQUESTED` review. The underlying findings had already been corrected or explicitly owner-rejected;
  clearing the stale host review still required manual provider inspection and dismissal. ARC's machine-evidence
  surface omitted the blocker entirely.

- _Direction to settle:_ make final readiness observe carrier-native required-review and conversation state in
  addition to ARC lane settlement. Return a typed blocker with exact host loci, and decide explicitly whether an
  owner-accepted disposition may compose a bounded dismissal into the approved settlement plan or must surface a
  separate host action. Never auto-dismiss an unmatched or undecided carrier finding.

- _Captured during:_ `plan-segmentation` terminal integration, PR #580, 2026-09-09.

- _Additional evidence during:_ `test-suite-right-sizing` native landing, PRs #605–#609, 2026-09-12. ARC
  reported all six member reviews discharged and prepared the five-member atomic effect after readiness checks,
  but GitHub's async merge failed: `1 review requesting changes by reviewers with write access.` PR #606 retained
  a CodeRabbit `CHANGES_REQUESTED` review on an older head after its exact-head Owner-accepted terminus. Dismissing
  only the latest stale review (ID `5188891084`) cleared the host block; ARC had already proved no landing and
  cleared the failed reservation. The pre-native readiness gap costs a failed effect and a second attended interlock.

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
