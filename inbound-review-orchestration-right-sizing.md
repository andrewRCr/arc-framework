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

### `[ ]` **Let the Owner discharge a pending verification convergence, as a review terminus is accepted**
- _Shapes:_ `The head-bound model and its records: the Owner-accepted stop, for re-verification`
- _Created:_ `2026-12-08`
- _Id:_ `f0e57a7a`
- _Routed from:_ c1df4ad2-ea45-4e8d-9852-2546ab41f01b § Inbound

- _Observation:_ A review lane can be concluded by explicit Owner judgment — a typed `owner-accepted` mode
  producing a durable, Candidate-bound terminus that carries live Owner identity and the progress it concluded
  over. Verification has no analogue. Convergence after an approved fix already reduces to three verdicts —
  evidence carries (no re-verification at all), fresh (`full`), otherwise `focused` — so narrow re-verification is
  built and a no-op path exists. But once a convergence is pending, the only exit is an attestation of covering
  scope: `--scope focused|full` chooses what is supplied, never whether the requirement applies. Every
  verification ARC asks for beyond the first is therefore effectively blocking, which is a poor default for a
  project that has looked at the change and would accept it without a further pass.

- _Approach:_ extract the acceptance shape both lanes share — judgment mode, live Owner identity, and the exact
  subject the acceptance binds — and give convergence its own terminus bound to that primitive. Permit it to
  discharge a pending convergence only; the initial attestation stays required. That last rule needs no new
  mechanism, because the initial attestation is already gated structurally on task-list closure while subsequent
  convergence is a derived evidence verdict.

- _Boundary — stated because the target is the review lane:_ do not reuse the review terminus record itself, and
  do not model convergence acceptance on its shape. That schema is bound to the standard lane and carries a
  completed-pass count; convergence has neither lanes nor passes, so reusing it would drag review vocabulary into
  Candidate state and couple two lifetimes that expire on different events. What the two share is the primitive,
  not the record — two bindings of one acceptance shape. Bind the acceptance to the exact subject digest: an
  acceptance that outlives the subject it accepted is precisely the stale-binding failure class the
  characterization work has been recording.

- _Not a remedy for:_ a convergence demanded over a wrong subject. Where an ambiguous history makes the collected
  subject name the base's own change rather than the branch's, an Owner acceptance would approve a diff that is
  not the real one. That correctness defect is routed to `delivery-post-landing-conflict-recovery`; this entry is
  the ergonomics gap alone, and neither is the other's fix.

- _Captured during:_ `concurrent-integration-characterization` Task 7.3, 2026-09-15.

### `[ ]` **Let an explicit Owner merge authorization bind a later head the tooling proves carries no unseen change**
- _Shapes:_ `Throughline, Open: a merge approval carried to a later head the tooling proves unchanged`
- _Created:_ `2026-12-08`
- _Id:_ `230c2f0b`
- _Routed from:_ c1df4ad2-ea45-4e8d-9852-2546ab41f01b § Inbound

- _Observation:_ `DEV-RULES.ARC` § Review-Increment Invariant says a pre-composition direction "never" grants
  "prospective merge authority over a head that does not yet exist", `run-errand`'s integration interlock binds
  approval to one exact request, and `arc errand merge` binds `approvedTarget.headSha` exactly. So an Owner who
  explicitly approves a merge ahead of time is re-asked whenever the head moves at all — even by a conflict-free
  base merge that cannot carry agent-authored content. That overrides the holder's own decision rather than guarding
  it: the invariant exists to stop the agent inferring or manufacturing merge authority, not to stop the Owner
  granting it conditionally. The re-ask also trains reflexive approval, which weakens the gate it protects. Same
  shape as `WORKING-MEMORY`'s standing rule for review acceptance — ARC may report that the subject moved, not
  revoke or re-ask on the strength of that movement alone.

- _Approach:_ let an explicit prior authorization cover a later head within a mechanically witnessed envelope,
  never an agent judgment of "no semantic change" (that is self-attestation). A candidate envelope: the only
  movement is a conflict-free base merge; the change's own diff against the new base equals the approved diff
  (`base drift`'s overlap read already proves the disjoint case); review re-resolves clean or exempt with no new
  finding; required checks green. Any agent-authored delta, conflict, new finding, or substantive overlap falls
  back to an ordinary stop, and the applied carry-forward is disclosed where the Owner reads. Needs a typed
  authorization scope on the merge verbs, not only a prose change — and it is a fourth instance for the buffer
  item "Reconcile the three Owner-acceptance instances behind one primitive, or record why not".

- _Captured during:_ housekeep drain session, integrating the `planning-path-subcohort-depth` Errand ahead of the
  paused housekeep PR, 2026-09-30.

### `[ ]` **Let an Owner's stop at the disposition turn bind through the fix it approves**
- _Shapes:_ `The head-bound model and its records: the Owner-accepted stop`
- _Created:_ `2026-12-08`
- _Id:_ `885a69d7`
- _Routed from:_ c1df4ad2-ea45-4e8d-9852-2546ab41f01b § Inbound

- _Observation:_ on PR #759 the Owner approved a disposition set with one fix and agreed to stop review in the same
  turn. The fix moved the head, `arc review status` reported `review-required` ("the new head still requires
  review", `retrigger: full-final`), and a second metered CodeRabbit pass was requested on that basis. Nothing at
  the disposition turn could carry the Owner's stop through the fix:
    - `review-triage`'s next-pass recommendation covers only passes beyond the routed obligation. The re-review a fix
      triggers is never presented as spend the Owner can decline, so "stop" there means "no extra pass", not "no
      more review".
    - `run-errand`'s Owner-directed review stop is the Errand's only route, and it is per-head by design: open PR
      only, refused while any review request is pending, and any changed target "requires a new exact offer …
      never carry the prior acceptance forward". An approved fix always changes the target, so the stop cannot be
      given in the turn that approves the fix.
    - The agent compounded it by presenting the re-review as the policy's call instead of offering that stop.

- _Principle (Owner, 2026-10-01):_ Owner acceptance overrides routed review policy by design. ARC must never
  overrule the Owner, above all on token spend.

- _Approach:_ fold into the draft's "sharp form" item (the acceptance destroyed by the fix it authorized) and extend
  it to the Errand vehicle and the disposition turn. Show the re-review a fix will trigger beside the disposition
  set, and let a stop given there bind through the approved fix's head movement — recorded as accepted residual
  risk, never provider clean.

- _Captured during:_ Errand `review-evidence-record`, 2026-10-01 (PR #759, second standard pass).

