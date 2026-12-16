# Inbound

## Inbound

### `[ ]` **Give the session-init delivery observation a typed refusal reason**
- _WU_Target:_ `operational-advisory-registers`
- _Created:_ `2026-09-16`
- _Id:_ `d37dab9f`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-09-16).


- _Observation:_ `DeliveryPositionObservation`'s refused arm is `{ status: "refused" }` with no reason field, so
  every internal refusal inside `observeMember` and `observeFacts` reaches `readDeliveryPositionView` as the one
  reason `observation-unavailable`. A proven terminal rewrite, an ancestry read git could not answer, an
  unreachable host, and a benign append-only advance are indistinguishable at that boundary, and session-init
  raises all of them as `Delivery position is unavailable: observation-unavailable.`

- _Approach:_ widen the observation's refused arm to a closed reason union and thread a reason through the
  `return { exact: false, requestState: null }` and `return null` paths that produce it. The outer
  `ReadDeliveryPositionViewResult` already carries typed reasons and needs only the finer input to pass along.

- _Files:_ `lib/session-init/delivery-position-facts.ts`, `lib/session-init/delivery-position.ts`,
  `handlers/status.ts`.

- _Boundary:_ diagnostics only — no change to what the observation admits or refuses. Passing the append-only
  terminal allowance at the session-init call site is a separate captured errand, and this is the reason the
  operator sees whether or not that one lands.

- _Shape:_ this is the same collapse the ancestry-primitive capture describes one layer down, where a failed read
  becomes a verdict. Here it is a dozen distinct conditions becoming one word at an observation boundary, which is
  why the remedy is a reason union rather than a better predicate.

- _Captured during:_ `delivery-post-landing-conflict-recovery` draft-design, 2026-09-16, from a source-verified
  read of the observation boundary.

### `[ ]` **Remove internal vocabulary from user-facing session-init advisories**
- _Created:_ `2026-08-20`
- _Id:_ `b82f67c1`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: operational-advisory-registers`), housekeep drain
  (2026-08-20).
- _Concern:_ routine session-init output leaks implementation terms such as `projection-mismatch`, locus diagnostics,
  and topology-mismatch without conveying an operator action. Reconcile notices are paragraphs instead of routine
  register clauses; expected notes drift is rendered as a wall; orientation prints a full absolute worktree path.
- _Fold-in:_ make vocabulary accuracy its own deliverable beside cadence/register classification, with calm
  one-line or silent expected-state rendering and operator-facing language for actionable faults.

### `[ ]` **Explain residual delivery position after append-only terminal movement**
- _Created:_ `2026-09-07`
- _Id:_ `dbba7a4d`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: operational-advisory-registers`), housekeep drain
  (2026-09-07); captured during `delivery-native-stack-composition` dogfooding.
- _Concern:_ making the routine session-init slot tolerate append-only terminal movement is an immediate Errand,
  but unresolved `pendingReviewFixVerification`, active-operation, and bound terminal coordinates still need calm,
  actionable diagnostics rather than raw delivery internals.
- _Fold-in:_ place those residual conditions in the register model and give each surfaced state one operator-facing
  remedy without changing delivery authority.

### `[ ]` **Single-source the unrelated-base remedy, or stop claiming the copies are identical**
- _Created:_ `2026-09-19`
- _Id:_ `53c5e2d2`

- _Routed from:_ `USER-INBOX § Errand`, housekeep drain (2026-09-19).

- _Observation:_ the unrelated-base remedy exists in three independently worded copies
  (`checkpoint.ts:714`, `review-gate/status.ts:1203`, `errand-merge.ts:283`) beneath a docstring asserting
  they are kept identical. Nothing pins them, so the assertion is unenforced and already only approximately
  true.

- _Approach:_ either have `status.ts` and `errand-merge.ts` call one exported constructor — both already
  import from `spine-refusal.ts`, and `checkpoint.ts` already exports `checkpointUnrelatedBaseRemedy` —
  parameterizing only the trailing verb; or delete the identity claim and state that each surface words its
  own. If the copies stay, pin them against each other in one test.

- _Interim rationale:_ which way this resolves is a design choice about where the remedy's ownership sits,
  not a correction the review increment can make on its own authority.

- _Captured during:_ an approved deferral from the `delivery-post-landing-conflict-recovery`
  pre-publication standard review, disposition set `sha256:deb4baeb…`, 2026-09-18. The finding was
  verified against source before it was deferred; nothing here is an unconfirmed report.

### `[ ]` **Name the remedy when `inbox-mark-execute-bound` rejects a non-Errand entry**
- _Created:_ `2026-09-19`
- _Id:_ `f76d8da3`

- _Routed from:_ `USER-INBOX § Errand`, housekeep drain (2026-09-19).

- _Observation:_ promoting a capture to the execute-bound queue failed with
  `USER-INBOX entry '<title>' is not in the Errand section.` The entry was real and correctly formed; it was
  simply filed under `## Work Unit`, and the fix was to relocate it to `## Errand` first — which the message
  never says. It is a bare `throw new Error` in `lib/user-sync/inbox-writer.ts` rather than a typed refusal
  carrying a remedy, unlike the checkpoint refusals next door that compose `spineRemedy(cause, instruction, argv)`.

- _Family:_ fifth in the "diagnostics that report a state without naming the fix" family tracked under "Make the
  in-flight artifact advisory name its remedy". That entry's standing clause — "If a fifth appears, state the
  obligation once in the spine rather than patching another site" — fires here. Treat this as the evidence that
  the count has been reached, not as another single site to patch.

- _Secondary observation:_ the verb takes the complete ordered queue, so promoting one capture to the front means
  restating all thirty titles exactly. The atomicity is deliberate and worth keeping; what is missing is a
  positional affordance that derives the untouched remainder from current state.

- _Scope:_ refusal text and remedy shape, plus optionally the positional affordance. No change to queue
  semantics, ordering contract, or atomicity.

- _Captured during:_ `delivery-post-landing-conflict-recovery` integration, 2026-09-19.

### `[ ]` **Stop treating append-only as an invariant in operational-advisory-registers**
- _Created:_ `2026-09-30`
- _Id:_ `4c9fcba4`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: operational-advisory-registers`), housekeep drain (2026-09-30);
  captured during `storage-contract` draft close, 2026-09-30.
- _Observation:_ The plan treats append-only history as an invariant. Once notes retire, `history.policy` defaults to
  `rewrite-with-lease` with `append-only` opt-in (ADR-035 items 9 and 10), built by `history-policy`.
- _Approach:_ Re-derive whatever rests on append-only against the policy at next planning.

### `[ ]` **Start from a silent calm base line: Errand `212efa8e` takes it before this unit resumes**
- _Created:_ `2026-12-16`
- _Id:_ `d21a9782`

- _Observation:_ this draft's § Direction keeps an ordinary steady state silent, and names base drift as the one
  advisory a healthy session still rendered. The Owner approved pulling that one case forward (2026-12-16, 2:34 pm
  CT, "yes, agreed"): Errand `212efa8e`, after `store-cross-call-sharing` lands, stops session start showing the
  base line when its register is `calm`. Its `attention` and `degraded` text is unchanged and still reads as
  written for the integration flow: "1 sibling integration ahead … 9 integrations ahead" reads as two conflicting
  counts, and "The typed checkpoint decides whether integration proceeds, reconciles, or stops" speaks to the agent.
- _Approach:_ treat the calm case as settled when this unit resumes; its register inventory covers the remaining
  `attention` and `degraded` wording with the other session-start surfaces.
- _Captured during:_ `project-manager.ARC`, the Owner's question about a `review-orchestration-right-sizing` session
  start's report, 2026-12-16.

### `[ ]` **Start from `--next` stopping only for steps that need the person: Errand `212efa8e` takes it first**
- _Created:_ `2026-12-16`
- _Id:_ `fff48b86`

- _Observation:_ `canAutoProceed` (`commands/agenda/orientation.ts`) lets any informational session-start line stop
  `--next`, so it almost never takes effect. The Owner approved taking the "actionable now" register early, for
  auto-proceed alone (2026-12-16, 4:05 pm CT, "yes, agreed"). Capture `0a516eda`, folded into Errand `212efa8e` after
  `store-cross-call-sharing` lands, will do two things. Each orientation step gets a stated effect on auto-proceed,
  stopping by default, with a short list of informational surfaces exempted. Session start also stops reporting
  read-only reference findings.
- _Approach:_ when this unit resumes, take that per-step effect as the first field of its register inventory, and
  reconcile it with `BaseDriftRegister` and `notesDriftSurface` in the same mapping. Its exempt list is a starting
  point, not a classification.
- _Captured during:_ `project-manager.ARC`, the Owner's question about `--next` on a `store-cross-call-sharing`
  session start, 2026-12-16.

