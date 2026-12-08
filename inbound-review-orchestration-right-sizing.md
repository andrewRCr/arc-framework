# Inbound

## Inbound

### `[ ]` **Let a prepared, unlaunched local review be withdrawn or superseded**
- _Shapes:_ `§ Design, The Owner-accepted stop, and § Design, The head-bound model (what an ended attempt records)`
- _Created:_ `2026-12-08`
- _Id:_ `2b684c4c`
- _Routed from:_ 2ec064c0-4c0b-4134-b03a-22cd5cace6da § Inbound

  with its hosted counterpart, "Let an unacknowledged hosted review request be withdrawn or superseded".


- _Re-checked:_ 2026-11-03 at `41963788ec`, after `seam-delivery-review` merged: partly addressed; merged with a second
  capture. Details are in that day's verification notes, kept outside the repository.

- _Observation:_ on PR #1087, `arc review local prepare -`, run only to see what it would admit, recorded a pending
  local complete pass at the head. A later `arc review hosted request` for the CodeRabbit full review the Owner chose
  then refused "Hosted review capacity is already held by a pending request" (`hosted-reservation-admission.ts`,
  `handlers/review.ts`). No verb withdraws a prepared, unlaunched local review: `arc review local` has only prepare,
  attest, and resume, and attesting `failed` would record a terminal failure for a review that never ran. The only
  clean continuation was to run the prepared pass, which took the source choice away.

- _Observation:_ `arc review local cancel` now exists (`e4d8c1bb6f`, 2026-10-25), but it records the attempt as
  `terminal-failure` with `consumedPass: false`, and the policy driver blocks on that record
  (`review-policy-driver.ts`, the `blocked` branch) before it reaches the terminus check. The same record stops both
  a switch to another source and an Owner-accepted stop. Merged here: "Let an Owner-accepted stop take effect after a
  cancelled local review dispatch" (`machine-check-runner` pre-publication, head `33b6ea7ae`, 2026-10-28), where
  re-entry with `lanes.standard.terminus: { mode: "owner-accepted" }` returned `source-outcome-terminal-failure`
  and only merging base, which gave a head with no attempts, applied the stop.

- _Observation:_ an Errand opened for this on 2026-11-04 at `680f08c208` stopped before writing code, because
  withdrawal is not the small change it looked like. Frontline withdraws an admission only while no execution record
  exists (`admissionHasStarted`, `frontline-pending-admission.ts:29-33`); a prepared local review already has its
  operation record and a materialized source, so frontline's rule does not reach it.

- _Observation:_ on the native store, the ended outcome cancel writes is how an execution ends. It prunes the
  in-flight record (`hosts/local/in-flight-outcomes.ts`), lets a shared source release once every owner has finished
  (`hosts/local/source-sweep-records.ts`, pinned by `review-local-shared-source-native.test.ts`), and makes a retried
  cancel replay. Removing the attempt without an outcome leaves a shared source pinned until the cleanup timeout, and
  when both owners cancel, the sweep's duplicate-owner refusal blocks even that. On the repository store, a cancel
  retried after a withdrawal finds no admitted attempt and refuses as corrupt state (`local-cancel-command.ts:82-85`),
  and the tested persist-then-release order depends on the record withdrawal removes.

- _Observation:_ native already records a cancel distinctly, as an ended local `terminal-failure` with no receipt
  (`replayEndedLocalCancel`). The repository lane attempt cannot carry that difference without a new field, and the
  `state-storage` pull-forward filter admits review work ahead of the seam only as Errands that "add no stored record
  or record shape". An admission that consumed conditional pass authority (`admittedBy` on native, a consumed
  authorization on the repository store) cannot be withdrawn without releasing or orphaning that authority.

- _Decision:_ neither remaining shape is an Errand (Owner, 2026-11-04). Withdrawal, with native deleting the owner's
  execution record, changes how the native store ends an execution, which the cutover builds on. Reading a receiptless
  cancel as a run that never happened adds a record shape on the repository store. Until this lands, `WORKING-MEMORY`
  carries the avoidance and the exits: run and attest the prepared review, cancel it only to retry locally, or move to
  a new head.

- _Approach:_ two shapes remain. Cancel withdraws the pending attempt, and native also retires the owner's execution
  record, releasing before it withdraws so an interrupted cancel still finishes on retry. Or cancel keeps its ended
  record, and the lane projection and policy driver read a receiptless local failure as a run that never happened, so
  it blocks neither another source nor an Owner-accepted stop while an attested `failed` run still blocks. Fit with
  the native model, which already records the fact, favors the second. Either way, a refused hosted request names the
  holding operation and its exit.

- _Files:_ `packages/arc-framework/src/scripts/review-gate/runtime/local-cancel-command.ts`,
  `policy/review-policy-driver.ts`, `policy/review-policy-attempt.ts` (`isSafeUnavailable`),
  `hosts/local/lane-outcome-composition.ts`, `hosts/local/source-sweep-records.ts`, and the three
  "Hosted review capacity is already held by a pending request" sites (`handlers/review.ts`,
  `policy/hosted-reservation-admission.ts`).

- _Evidence:_ the 2026-10-21 investigation's local-prepare and hosted-request results, kept outside the repository.

- _Observation:_ `local-review-default` folded this on 2026-12-08, in the second shape, and two looks of its design
  review showed that shape incomplete there; the Owner moved it here (1:43 pm CT). What the review found, traced at
  `a6cb1bece0`. The second shape's discriminator is false: an attested `failed` result writes the same record as a
  cancel, `terminal-failure` with `consumedPass: false` and no receipt (`local-attest-command.ts`, the
  `result.status === "failed"` branch; the test "keeps a receipt-less failed attempt terminal"), so "receiptless"
  cannot tell them apart and a cancel needs a mark of its own, on both store arms. A mark on the stored attempt does
  not reach a full-protection Errand: `run-errand` has the session compose `arc review resolve -` by hand, and
  `bindReviewPolicyEvidence` returns the supplied attempt without reading a stored result. A cancelled attempt that
  consumed a conditional next-pass approval cannot be read as never run without deciding that approval's fate: a
  retry must keep the original source, scope and coverage (`conditional-retry-contract.ts`; `982cfcf5`). And an
  accepted stop after a cancel still needs a completed pass on an Errand (`bda801cf`).

- _Captured during:_ Errand `test-cost-diagnosis-method`, PR #1087 review, 2026-10-21; routed by the Owner 2026-10-21.
  Re-filed from `§ Errand` on 2026-11-04 after the Errand `withdraw-local-cancel` was abandoned unrun.

### `[ ]` **Read the review response port's listings once a command**
- _Shapes:_ `§ The head-bound model — each exact-head fact is read once per command and passed down, where 30b7936f is folded`
- _Created:_ `2026-12-08`
- _Id:_ `86c2932a`

- _Observation:_ the review response port (`createReviewResponsePort`) lists review records on each call: 582
  listings plus 1,164 identity `config` reads in `review-status-base-movement`, 5.6% of that suite's starts with
  about 4.9% saveable, and none in `pre-publication-delta` (measured 2026-12-07 at `00c64171` with
  `git-read-reuse`'s counter). `git-read-reuse` dropped a held-outcomes listing from its design because invalidating
  on writes through the ports misses review records committed straight to the store: `native-review-successor` and
  `native-terminus-persistence` commit through `store.batch` and `store.write`.

- _Approach:_ whichever review listings the head-bound model keeps, read each once a command and pass it down,
  fresh under a review lock. `store-cross-call-sharing` rejected the alternative, a per-repository write epoch
  (2026-12-08): a counter kept across calls outlives a command.

- _Captured during:_ `store-cross-call-sharing`'s planning pass, from its inbound entry `65f7ae1d`.

