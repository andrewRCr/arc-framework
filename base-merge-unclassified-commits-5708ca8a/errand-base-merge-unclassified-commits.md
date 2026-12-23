## Description

### `[ ]` **Let a base merge reconcile when the base holds squashed or directly pushed commits**

- _Created:_ `2026-12-22`
- _Id:_ `26d7facd`

- _Kind:_ Fix
- _Area:_ Design-unit lifecycle
- _Observation:_ `composeCheckpointMovementPlan` (`checkpoint.ts`) refuses every reconcile unless
  `integrationEvidenceComplete` is true, and one base commit that is neither a merge nor tied to an archived design unit
  makes it false (`analyzeIntegrationEvidence`, `unclassified-commits`). When such a base also overlaps the branch, or
  the host requires a current base, the checkpoint and both merge commands end in `blocked / unsafe-reconcile` with no
  way forward. Errands land as direct commits under `branch.protection: partial`, the shipped default, so a new install
  meets this in normal use. More than 256 first-parent base commits (`DEFAULT_BASE_DRIFT_SCAN_LIMIT`) does the same.
- _Why the gate can go:_ it dates from before ARC tested the merge itself. `observeGitMergeFeasibility` now does that,
  beside exact coordinates and a merge pinned to the expected base and head. The evidence otherwise only feeds the drift
  report's list of what landed (`composeBaseDriftRegister`). `concurrent-integration-characterization` measured one
  refusal that rested only on a directly pushed commit and classed it a mechanical block; no record gives a reason to
  keep the gate.
- _Approach:_ remove the condition from both reconcile arms of `composeCheckpointMovementPlan` and from
  `reconcileAuthorized` in `merge.ts`, and reword the "Complete exact integration evidence did not authorize base
  reconciliation" text there and in `errand-merge.ts` to name what still can. Keep `integrationEvidenceComplete` in the
  observation as a reported fact that decides nothing. Keep every other stop: unrelated or unreadable movement,
  unavailable Git feasibility, a substantive conflict, and unresolved or refused host admission.
- _The report:_ `integrationLimitation` already says when the list is incomplete ("N commit(s) remain unclassified base
  movement"). Keep that line, and make sure nothing around it reads as a reason to stop.
- _Text that changes:_ `strategy-integration.md` § Terminal Integration Authority, in the package source and by sync:
  "Unknown movement, incomplete evidence, substantive conflict, and other unresolved or refused host admission stop"
  drops "incomplete evidence". "Complete exact-coordinate evidence" in the same paragraph is about the base and head
  pair and stays.
- _Records that rely on it:_ working memory `3edf4733` allows the hand merge only when `integrationEvidenceComplete` is
  true, and `history-policy`'s inbound `6998e8af`, which amends `90907993`, tells its typed route to check complete
  integration evidence first. Both drop that condition when this lands; the working-memory edit is the Owner's to
  approve.
- _Tests:_ `checkpoint-movement.test.ts` expects the refusal in four cases (about lines 33, 126, 139 and 207), as do
  `errand-merge-composition.test.ts` (`partial`, about line 82) and `merge.test.ts` (about line 650). Add an overlapping
  move over a directly pushed base commit that reconciles; `advanceBase` takes `landing: "direct"`.
- _Beside `review-orchestration-right-sizing`:_ its branch adds a fourth use, `manualBaseReconcile` in
  `errand-merge.ts`, which withholds the hand-merge remedy on the same condition. That unit has been told; whichever
  lands second checks that use is gone.
- _Decision record:_ settled in `draft-host-policy-evidence.md`. ADR-054 records it when that unit lands, so this
  change's commit states the reason itself.
- _Captured during:_ `host-policy-evidence` draft
