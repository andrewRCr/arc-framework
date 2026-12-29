# Inbound

## Inbound

### `[ ]` **Refuse a verified fix whose index carries reviewable content `HEAD` does not, on delivery-member targets**

- _Hold:_ `true`
- _Created:_ `2026-10-03`
- _Id:_ `24b22b95`
- _Hold rationale:_ an Errand (2026-11-16 drain): `delivery-rebuild-continuity`'s scope rules out review-fix
  consumption, so no unit homes it; it runs when delivery resumes after the cutover.

- `WU_Target: delivery-rebuild-continuity`

- _Observation:_ for a `delivery-member` review source, `confirmLocalReviewTarget` verifies the pinned member commits
  and reads nothing about the checkout, so the dirty-worktree refusal never runs. The root Candidate response then
  collects its subject from the index (`collectGitCandidateSubject`, `diff --cached`), derives the fix target from
  `HEAD`, and guards only worktree-versus-index and untracked paths (`collectUnstagedReviewablePaths`). A committed
  fix plus an extra staged reviewable edit passes every guard, and the verified response attests that edit as part
  of the reviewed delta (`persistCandidateResponse` in `respond-command.ts`). Change-set targets are safe: their
  confirmation refuses any dirty or staged worktree.

- _Approach:_ before projecting the Candidate delta, refuse when the index carries reviewable content `HEAD` does
  not (staged reviewable paths, classified as the unstaged guard does), with a remedy that names committing or
  unstaging them. Delivery is paused, so this lands with the delivery rebuild rather than ahead of the seam.

- _Captured during:_ Errand `review-fix-next-step`, 2026-10-01 — hosted standard review on PR #770, deferred by
  approved disposition set `sha256:b8e60c60f6fd16eb2142a58e4d3e4809afa85365562dc0f7f727b36c42d3d90d`.

### `[ ]` **Adopt the pull-request title and body rules in delivery code**

- _Hold:_ `true`
- _Created:_ `2026-10-15`
- _Hold rationale:_ owner adoption at the 2026-10-15 housekeep drain — `delivery-rebuild-continuity` is in flight at
  Planning; its owning session absorbs this. Its active draft still composes member titles as
  `{type}({workUnitId}): [{k}/{n}] {planned.title}`.

- `WU_Target: delivery-rebuild-continuity`

- _Shapes:_ no section names delivery's title or body composition yet; the drain places it.
- _Id:_ `5317dd5d`

- _Observation:_ `pull-request-surface-policy` settles the grammar while delivery code is held. Member titles become
  ordinary `type(scope): summary` subjects, with no work-unit slug as scope and no `[n/N]` position
  (`composeDeliveryRequestTitle`, `deriveDeliveryTitleIdentity`). Stack position goes in the host's stack display where
  one exists — GitHub's stacked pull requests are generally available on github.com since 2026-10-06, with Enterprise
  Server later — and otherwise in a body line regenerated on publish.

- _Approach:_ remove the type derivation and the `terminal-title-not-conventional` refusal; give
  `DeliveryMemberReviewerPresentation` the one template's gated sections and key-decision bullets; replace the
  filename-style `designReference` with the commit-pinned design link.

- _Captured during:_ `pull-request-surface-policy` draft-design close, `draft-pull-request-surface-policy.md` §
  Coordination (2026-10-14).

### `[ ]` **Run native delivery's hosted member admission and acknowledgment retry for real at this unit's first native delivery**

- _Hold:_ `true`
- _Created:_ `2026-11-10`
- _Hold rationale:_ owner adoption: `delivery-rebuild-continuity` is started and held at Planning with no session; its
  owning session integrates this when the unit re-enters after the cutover.
- _WU_Target:_ `delivery-rebuild-continuity`

- _Shapes:_ § Readiness's hold for the storage program, on which D8 is expected to survive, and D8's acknowledgement
  (§ The correction continuation).
- _Id:_ `49d45483`

- _Observation:_ `cutover-flip`'s rehearsal stops at the host boundary, and its canary landings land no delivery
  stack. So two native delivery paths first run for real at this unit's first native delivery: hosted delivery-member
  admission (`executeDefaultHostedRequest` → `authorizeCapacity`, `handlers/review.ts`; `seam-delivery-review` pass 2
  AGG-F2), and the native acknowledgment's retry after a partial write (`handlers/delivery-execution.ts`,
  `lib/delivery/review-fix.ts`; pass 4 AGG-F7). Both were fixed with tests at the host seam; neither has run natively
  against a real host.

- _Approach:_ when this unit re-enters after the cutover, plan its first native delivery as those paths' first real
  run, exercised deliberately with the Owner present.

- _Evidence:_ `~/dev/agents/arc-framework/runs/cutover-flip/seam-delivery-review-paths.md` § G12; `draft-cutover-flip.md`
  § The rehearsal.

- _Captured during:_ `cutover-flip` draft-design, 2026-11-05 (Owner-approved; the target's checkout has no session).

### `[ ]` **Keep a delivery plan with the work-unit generation that authored it when a retired unit's name is reused**
- _Created:_ `2026-12-01`
- _Id:_ `64e10f25`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ delivery plans and authoring maps are keyed by work-unit name alone. Off the branch, delivery reads
  rename history from the store (`readStoreUserReferenceTransitions`), which drops a retired unit's former name once a
  new unit holds that name again. So after X is renamed to T, T is abandoned or decomposed, and a new X starts, a plan
  authored under the old X still in `.git/arc/delivery/` resolves to the new X. The branch-tree history had the
  opposite flaw: it kept X's rename, so a plan the new X authored would never resolve to it. Neither tells two
  generations of one name apart.

- _Approach:_ record the authoring unit's generation (its uid) on delivery plans and authoring maps, and match on it
  where the store supplies one, or retire a unit's delivery records when it is renamed away and then retired. Decide
  which, and how existing plans read, at design.

- _Candidate home:_ unplaced; whichever unit owns delivery's record identity (`delivery-rebuild-continuity` or the
  `chunked-delivery` cohort). For the PM to place.

- _Captured during:_ the Errand `delivery-rename-store`, author check (Owner, 2026-12-01 7:22 am, deferred from that
  Errand as design).

### `[ ]` **Carry the rename source's condition through delivery's inspection; assert the bound reopen on the store**
- _Shapes:_ `` D4 (member constructor, close-side `rebuild-required`) and D6 (publication reads the attestation) ``
- _Created:_ `2026-12-03`
- _Id:_ `e0d8ddaa`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ off the branch, `GitDeliveryRenameTransitionSource` (`lib/delivery/plan-resolution.ts`) refuses a ref
  without `.arc/system/.internal/transitions`, with the condition ".arc/system/.internal/transitions is absent at
  refs/heads/main; with state off the branch, rename transitions are not read from a branch's tree." Plan resolution
  turns that into `indeterminate`, and `inspectDeliveryEntry` (`lib/delivery/entry-inspection.ts`) refuses
  `evidence-unavailable` with no cause, so a person reads "Resolve the delivery plan, authoring, task-list, and state
  evidence conflict before entering delivery." without the condition. A base without the folder, as every base is after
  the untrack (§ 5.4), sends each delivery inspection there, the reopen permit among them, so `arc reopen` of a bound
  delivery refuses this way rather than through its coherently-bound route. `session-init.e2e`'s bound-delivery reopen
  case asserts that text from `5dd515aa83`; the bound route keeps unit coverage (`unit/delivery/entry-inspection`,
  `unit/handlers/lifecycle-verbs`), and no end-to-end case covers it on the store.

- _Approach:_ pass the source's condition through as the inspection's cause until plan resolution reads the store;
  once it does, assert the coherently-bound reopen end to end on the store and update that case.

- _See also:_ § Errand, "Read delivery's rename history from the store…", would move that read and carry a refusal's
  condition. If it lands first, only the bound reopen's end-to-end case is left here.


- _Captured during:_ `cutover-flip`, Task 3.4.a.3, moving `session-init.e2e` onto the store.

### `[ ]` **Carry a refreshed spec review copy into a delivery's prepared members**
- _Created:_ `2026-12-08`
- _Id:_ `be3bf08d`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ when a convergence attestation re-exports the spec review copy, a single-PR integration commits it
  at integration's entry, but a stacked delivery never publishes it: its members are prepared before publication, and
  with state off-branch `CurrentDeliveryLifecycleContributionPathSource` excludes no lifecycle paths, so committing the
  copy on the work-unit branch afterwards makes `arc delivery publish` refuse `completeness-mismatched` (or `-dropped`
  for a first copy). Deliveries therefore keep whatever copy the members were prepared with, and the refreshed copy
  stays staged in the originating checkout, where integration Step 7's `git rm` of the copy then refuses ("changes
  staged in the index"; reproduced). Found by review of the `prepare-review-copy` Errand (its pass 1, F4; its fix
  check, F8).

- _Approach:_ decide whether the review copy belongs in a delivery member at all; if it does, export it into the
  final member and revalidate that member's target and gate evidence before publication, or treat the copy as a
  lifecycle path in off-branch completeness.

- _Captured during:_ the `prepare-review-copy` Errand's review, 2026-12-07.

### `[ ]` **Carry explicit whole-target review scope through delivery-member admission**
- _Shapes:_ `Scope boundary: proposal-side review scope for a member, which the re-scope must admit`
- _Created:_ `2026-12-08`
- _Id:_ `b082df4c`
- _Routed from:_ 92fd41c5-b9d9-48ae-95d1-395b6aeb93e2 § Inbound

- _Observation:_ delivery-member status currently turns changeset-size attention directly into chunked scope,
  which can exclude hosted sources and select delegated local review even when the Owner would choose coherent
  whole-target review. Unlike the ordinary command path, delivery has no exact-target Owner selection to persist
  and replay through status and admission.

- _Approach:_ design the authority, persistence, stale-target invalidation, and source-capability behavior for an
  explicit whole-target delivery-member choice. Preserve review obligations, convergence evidence, pass ceilings,
  and fail-closed admission; scope choice must not become review exemption or extra-pass authority.

- _Field evidence (2026-09-12):_ private prepublication admitted a default whole-target Frontline run over an exact
  13,381-line delivery member even though the existing sizing resolver returned `consider-chunks`. The workflow
  instruction was bypassable because neither prepublication policy nor `review frontline run` requires the sizing
  result or an exact-target scope decision. The run timed out once, then consumed a second provider invocation before
  the oversized target was recognized. The interim Errand **Guard delivery-member scale before expensive verification
  and review** adds a workflow stop; this WU should consume that field evidence and replace the prose-only rail with
  typed admission shared by private prepublication and public delivery status.

- _Field evidence (2026-09-12):_ private prepublication then selected `standard / chunked / delegated-agent` for an
  exact member and returned `ready / local-prepare`, but supplied no local-review admission. Passing the selected
  private member head to `arc review local prepare` refused `delivery-member-unbound` because authority resolution
  recognizes only an already-public Delivery State member. The required review could run only outside the durable
  local-review operation, leaving exact-target Owner acceptance as the remaining typed terminus. Add a private-plan
  admission carrying the selected deliverable, base/head coordinates, Candidate binding, scope, and source so the
  policy's advertised local action is executable before publication and stale replay still fails closed.

- _Files:_ delivery status composition, delivery local-review admission, governing preparation/integration
  workflows, and end-to-end fan-out coverage.

- _Captured during:_ `planning-grooming-review-exemption` Errand routing follow-up, 2026-09-07.

### `[ ]` **Admit review fixes that correctly land outside a finding's cited file**
- _Shapes:_ `Scope boundary: review-fix authorization at the authoring rebind, which the re-scope must admit`
- _Created:_ `2026-12-08`
- _Id:_ `fc876e9d`
- _Routed from:_ 92fd41c5-b9d9-48ae-95d1-395b6aeb93e2 § Inbound

- _Observation:_ A PR #609 finding cited `.github/workflows/ci.yml:345`, but its approved correction belonged
  in the shared CI budget reporter and its unit test. The stacked-delivery authoring rebind refused
  `authoring-rebind-finding-path-missing` because no changed path equaled the cited workflow file. A truthful
  workflow comment about the new warning was added to satisfy that file-presence check; the actual behavioral
  fix and tests were already committed. The current check proves path overlap, not correction relevance.

- _Approach:_ preserve the exact approved finding, authoring locus, and changed-head checks while allowing a
  source-verified cross-file fix. Assess whether the normal path can establish a bounded relationship from
  changed files and approved disposition evidence, or whether an explicit Owner/operator override should
  authorize the nonlocal correction. Any override should name the exact finding, changed paths, and head
  rather than silently disabling the guard.

- _Boundary:_ delivery review-fix admission only; do not relax review finding provenance, disposition approval,
  or general delivery-member authoring scope.

- _Captured during:_ `test-suite-right-sizing` member 5 correction, PR #609, 2026-09-12.

### `[ ]` **Treat stacked review correction as one resumable control loop**
- _Shapes:_ `The correction continuation: one resumable loop across the stack`
- _Created:_ `2026-12-08`
- _Id:_ `efacf5ba`
- _Routed from:_ 92fd41c5-b9d9-48ae-95d1-395b6aeb93e2 § Inbound

  (2026-09-07); captured during `delivery-native-stack-composition` dogfooding.
- _Concern:_ review correction across a delivery stack repeatedly re-enters member selection, reviewability,
  response, verification, and progression as separate ceremonies, losing the active correction position and
  multiplying manual reconstruction.
- _Fold-in:_ compose one resumable correction loop with an explicit member-reviewability checkpoint and typed
  continuation. The `tier1Reuse` vocabulary cleanup is extracted as an Errand; local-coverage truthfulness remains
  with `review-signal-convergence`.

### `[ ]` **Mark a held review correction on the delivery continuation's stops**
- _Shapes:_ `The correction continuation: a typed mark for a held correction on its stops`
- _Created:_ `2026-12-08`
- _Id:_ `34b2d81e`
- _Routed from:_ 92fd41c5-b9d9-48ae-95d1-395b6aeb93e2 § Inbound

- _Observation:_ under `review-coverage-cadence` D6, while a delivery is bound, a fix that the base-merge check prompts
  lands as a correction task in the owning member's section, under a plan revision, through
  `arc delivery review-fix continue -`. It is authored only when the continuation holds no other correction: no
  unsettled approved review response and no pending verification (`inspectDeliveryEntry`,
  `lib/delivery/entry-inspection.ts`). Until it lands, the member takes no pass request (`request-review`) and no
  landing preparation (`member-discharged` or `settled` with `continue-reconcile`). Today's `review-status-required`
  result (`handlers/delivery-execution.ts`) carries no mark of the correction the continuation holds, nor of an approved
  fix not yet authored, and `arc delivery position` reads neither a pending response nor a pending verification, so only
  the agent holds the member out.

- _Approach:_ a typed mark on the continuation's stops naming a held correction, and a way for the continuation to learn
  of an approved fix the check produced, since the check itself stores nothing; then status and position can refuse the
  pass request and landing preparation themselves.

- _Captured during:_ `review-coverage-cadence` draft-design, 2026-10-16.

### `[ ]` **Decide whether a review fix may land before the Owner's choice at a bound applicability stop**
- _Shapes:_ `The applicability obligations, traced: a fix landing before the choice at a bound stop`
- _Created:_ `2026-12-08`
- _Id:_ `1042abaa`
- _Routed from:_ 92fd41c5-b9d9-48ae-95d1-395b6aeb93e2 § Inbound

- _Observation:_ under `review-coverage-cadence` D6, outside a bound delivery a fix that the base-merge check prompts
  lands first, and the Owner chooses once over the fixed head. While a delivery is bound, the fix takes the delivery's
  correction route, so the Owner chooses first, and that choice governs only until the fix lands. The correction's
  commit then raises a fresh stop over the fixed head, because a stored applicability selection binds its projection and
  residual (`projectionDigest`, `residualDigest`, `review-applicability-resolution.ts`) and an earlier one is found by
  the current head (`earlier-review-applicability.ts`), so the Owner is asked twice. Letting the first choice govern
  past the fix would need a stored link from it to the fix.

- _Approach:_ if the continuation can author and land an approved fix before the applicability choice, a bound stop asks
  once, as outside a delivery. Check it against the correction route's ordering and what the continuation admits while
  an applicability selection is pending.

- _Captured during:_ `review-coverage-cadence` draft-design, 2026-10-16.

### `[ ]` **Start the re-scope from `review-orchestration-right-sizing`'s delivery boundary**
- _Shapes:_ `Scope boundary, and what publication reads as verification evidence`
- _Created:_ `2026-12-08`
- _Id:_ `ffb58c84`

- _Observation:_ on 2026-12-08 the Owner decided that review moves to one head-bound model for an Errand, a singleton
  and a stack member, and that the Candidate record is deleted for every vehicle: `review-orchestration-right-sizing`
  moves the Errand and the singleton, and this unit moves the stack when it rebuilds it. This draft's Purpose (make
  justified Candidate evidence survive a rebuild) rests on the record that decision removes.

- _Approach:_ re-scope from that unit's draft, § Delivery Boundary and § Grooming Status (the Candidate cut). It names
  what the stack reads from the record today: an identity threaded through publication and the terminal claim, the
  recognized head, and the acknowledgement a member's review fix appends. Five entries routed here the same day
  (`b082df4c`, `fc876e9d`, `efacf5ba`, `34b2d81e`, `1042abaa`) carry the stack's review-facing concerns; two of them
  need the re-scope to admit what the present scope boundary excludes.

- _Captured during:_ `review-orchestration-right-sizing` draft-design, 2026-12-08.

### `[ ]` **Review each member of a private delivery plan locally before publication**
- _Shapes:_ `the re-scope: how a stack member is reviewed (a fresh read bound to its head, as for any change)`
- _Created:_ `2026-12-08`
- _Id:_ `7e76ab20`
- _Routed from:_ 2ec064c0-4c0b-4134-b03a-22cd5cace6da § Inbound

- _Observation:_ with local review as the shipped default and no hosted source, a work unit that has a private
  delivery plan is blocked before publication, where today's empty source list lets it publish. `resolveReviewPolicy`
  returns `ready / local-prepare` for the selected member, and `arc review local prepare` refuses a member selector
  without a delivery admission (`LocalPrepareRequestSchema`: `memberHeadObjectId` requires `deliveryAdmission`);
  `validateLocalDeliveryAdmission` needs a stored delivery reservation and a matching status action, neither of which
  exists before the first publication. Without the selector the review binds to the work unit as a whole.

- _Observation:_ reviewing the plan's last member alone would not cover the others. `deriveDeliveryMaterialization`
  sets each member's base to its predecessor's head, so a defect introduced by an earlier member is outside the last
  member's diff, and `selectDeliveryReviewMember` targets the last member whenever no frontline pass is owed.

- _Scope:_ `local-review-default` accepts the block with a remedy and builds nothing else for it: the refusal names
  the setting, and `arc init` says a project that uses delivery plans turns code review off or names a hosted source
  first until this lands. For such a project it is a regression. Traced at `a6cb1bece0`.

- _Captured during:_ `local-review-default` draft-design, design review (fresh loop, pass 1), 2026-12-08.

### `[ ]` **Hold a stack member's review open on an Owner-directed additional pass**
- _Shapes:_ `the review closure a moved stack member reads, in the re-scope from review-orchestration-right-sizing's delivery boundary`
- _Created:_ `2026-12-08`
- _Id:_ `c0af2980`

- _Observation:_ `review-orchestration-right-sizing` holds an Errand's and a singleton's review open while an Owner
  decision for an additional complete pass is unconsumed, wherever closure is read: the publication ask, publication,
  and where the merge is decided (its draft, Design, After the head moves; from `review-evaluator-isolation`'s entries
  `9021e687` and `5d49a058`). A stack member keeps its Candidate until this unit moves the stack. There
  `readReviewReadinessBinding` reads decisions for a `candidate` subject owner, while a private delivery member's
  decision carries a `delivery-member` lineage (`review-evaluator-isolation`'s third design review, read at
  fc3d5274b3), so a member's decision does not hold that member's publication.

- _Approach:_ When the stack moves onto the head-bound model, a member's unconsumed decision holds that member's
  review open at the same points.

- _Scope:_ Stack members only. The Errand and the singleton are `review-orchestration-right-sizing`'s.

- _Captured during:_ `review-orchestration-right-sizing`'s draft design, 2026-12-08; route approved by the Owner at
  4:49 pm CT.

### `[ ]` **Have `arc delivery publish` honor the pre-publication review outcome**
- _Shapes:_ `` the publication step, and local review of each private member before publication (inbound entry `7e76ab20`). ``
- _Created:_ `2026-12-08`
- _Id:_ `3437fad3`

- _Observation:_ The publish arm of `executeDeliveryCommand` admits publication through `executeWithFreshDeliveryEligibility`, which checks the plan, exact refs, lifecycle paths and gate results but reads no review outcome, for any review source list. The work-unit workflow reaches publication only through `arc review pre-publication`, but the delivery verb itself does not require that review to have settled. `local-review-default` makes `delegated-agent` the shipped default and has pre-publication refuse a private delivery member whose standard lane would go local; that refusal stops the workflow, not this verb.

- _Approach:_ Decide whether delivery publication requires a settled pre-publication review for the selected member, as part of reviewing each private member before publication.

- _Captured during:_ `local-review-default` create-spec, spec review fix check round 1 (approved by the Owner, 2026-12-08, 5:14 pm CT).

### `[ ]` **Show a delivery member's review disclosure at publication, and give a rebuilt member a stale route**
- _Shapes:_ `§ What publication reads`
- _Created:_ `2026-12-09`
- _Id:_ `71f74dd2`

- _Observation:_ `review-evaluator-isolation` puts an evaluator's disclosure on a local review's receipt and has
  `arc review lane read` return its line at the stop before publication. It designs that for a work unit and an
  Errand only, since delivery is paused. Two cases are a delivery member's. First, the lane read resolves the work
  unit's vehicle or a member head without a delivery admission (`readResolvedLane`), and `authenticateMember` refuses a
  final-member selector without one, so a publisher cannot read the line of a receipt that belongs to a private
  member. Second, `confirmLocalReviewTarget` verifies a member's two pinned commits and does not rederive its head, so
  a rebuilt member whose pins still resolve reads as current where a work unit would read `stale-target`. Until this
  lands, a stack member's review shows no disclosure line at publication, and a rebuilt member keeps today's route.

- _Approach:_ Needs this unit's re-scope to admit review scope; its scope text excludes it today. If the re-scope does
  not admit it, it returns to the Owner as a scope call (the project manager's read, 2026-12-08, 7:23 pm CT).

- _Captured during:_ `review-evaluator-isolation`'s draft design, 2026-12-08; route confirmed by the Owner at 7:26 pm CT.

### `[ ]` **Give a stack member the head-bound review behavior when the stack is rebuilt**
- _Shapes:_ `The re-scope: the stack on the head-bound model`
- _Created:_ `2026-12-09`
- _Id:_ `9bc698b3`

- _Observation:_ `review-orchestration-right-sizing` leaves a stack member as it is today until this unit's rebuild: it
  keeps the Candidate record, its applicability stop and today's review outcomes (the Owner, 2026-12-09, 7:10 am CT).
  That unit's first spec review (2026-12-08) found three places where its design reached a stack member anyway. B26: its
  fix rules change the minor-fix outcome a stack test expects (`respond-command.test.ts`, "a delivery member's minor
  fix", expects `lane-closes`), while its Testing requires a stack member's tests to pass unmodified. C14: its goals and
  coverage tables promise the accepted-stop and movement behavior a stack keeps until the rebuild. C15: criteria records
  bound to a launch, which a stack member's verification workflow does not have.

- _Approach:_ when this unit moves the stack onto the head-bound model, it takes for a member what
  `review-orchestration-right-sizing` builds for an Errand and a singleton: the movement rule and the Owner-accepted
  stop, the fix and lane-end outcomes, and criteria and verification records bound to a launch. Until then a member
  stays as it is.

- _Captured during:_ `review-orchestration-right-sizing` `create-spec`, after its first spec review (the Owner,
  2026-12-09, 7:10 am CT; the route, 7:42 am CT).

### `[ ]` **Give a moved delivery member's stale saved scope a working re-entry**
- _Created:_ `2026-12-09`
- _Id:_ `440a242b`
- _Routed from:_ personal (andrew) § Errand

- _Observation:_ when a delivery member moves while the root head stays, `arc review pre-publication` refuses because
  the saved scope judgment's target is no longer examined (`handlers/review.ts`, the examined-target check after
  composition). Its remedy cannot work: a retry reloads the pending post-attest continuation's saved judgment, with
  its stale scope target, in place of caller input, so fresh `--change-set`/`--lanes` mismatch
  (`post-attest-judgment-mismatch`) and matching inputs repeat the refusal. The old plain re-entry remedy looped the
  same way. The store test reaches success only by restoring the old member.

- _Approach:_ a recovery route that establishes a fresh scope for the current member while keeping the other saved
  authority, verified by running the returned remedy with the member still at its new head.

- _Files:_ `packages/arc-framework/src/handlers/review.ts` (the pending continuation's saved judgment and the scope
  check), `packages/arc-framework/src/handlers/review-pre-publication-replay.ts`.

- _Captured during:_ `candidate-advance-review` (rank 2), complete pass 2, deferred by the Owner (2026-12-04); delivery
  is paused.

### `[ ]` **Retire the Candidate kind without the version boundary**
- _Shapes:_ `D12, § Stored formats and success criterion 22`
- _Created:_ `2026-12-10`
- _Id:_ `d5a1e19f`

- _Observation:_ On 2026-12-10, 8:13 am CT, the Owner changed `frontline-lane-removal`'s charter: no version boundary, no reset and no
  `store-format-boundary` unit. A change to a stored machine record keeps reading what older builds wrote and tells shapes
  apart by content. What it cannot keep reading becomes a new kind, on paths no existing kind matches, and the old kind
  stays registered with no readers. In-flight records never move or change kind. D12 waits for
  `store-format-boundary` in base and has older Candidate records read as absent through its retired-kind arm. It was not
  asked before the decision, since no session was running.
- _Approach:_ in D12, keep the Candidate kind registered with no readers, and keep `review/evidence`'s `candidate-member`
  binding and `review/integration-boundary`'s `candidateId` readable instead of removing them. Drop the dependency on
  `store-format-boundary` wherever the draft and the meta name it. D12 still follows right-sizing and this unit's own move.
  Say what stays in the code and about how many lines. If keeping the two fields costs more than it looks, return it to
  the Owner.
- _Captured during:_ project-manager.ARC's follow-through on that decision

### `[ ]` **Keep retired Candidate records readable as history in D12**
- _Shapes:_ `D12, § Stored formats and success criterion 22`
- _Created:_ `2026-12-10`
- _Id:_ `a194a0f5`

- _Observation:_ This corrects `d5a1e19f`, which says to keep the Candidate kind "registered with no readers". The Owner
  settled the wording on 2026-12-10, 10:37 am CT: an old kind stays registered, nothing resumes work from it, and what
  reads or counts its records as history still does. The rule covers records that hold work in progress or history; what
  a build can regenerate is still cleared. The `state-storage` register's row on record formats across CLI builds holds
  the full rule. Success criterion 22 still has an older Candidate record read as absent.
- _Approach:_ in D12 and criterion 22, name what still reads a Candidate record as history, archived units included, and
  keep only that. No delivery path resumes from one. The rest of `d5a1e19f` stands.
- _Captured during:_ project-manager.ARC's follow-through on `frontline-lane-removal`'s fourth design review

### `[ ]` **Don't derive a member's reviewed or verified base from the current base in the rebuild**
- _Shapes:_ `what carries a member's review and verification across a moved base`
- _Created:_ `2026-12-10`
- _Id:_ `65e18926`

- _Observation:_ `projectGitCandidateApplicability` measures a Candidate's contribution from the merge base of the
  baseline and the current base. If base takes in the first commits of the change and then reverts them, the proof reads
  `mechanical-reapply` although part of the verified change is gone (`664c2c44`, reproduced 2026-12-10). The review proof
  had the same defect until #1505. `review-orchestration-right-sizing` replaces the check for a singleton and an Errand
  and leaves it in place for a stack member until this unit's rebuild. The Owner chose on 2026-12-10, 12:53 pm CT, not to
  fix it separately; no stack is live.
- _Approach:_ in the rebuild, measure a member from the base its review or verification recorded, as right-sizing's D1.3
  does, and test base absorbing part of a member and then reverting it. If a stack would run before the member's check is
  replaced, return this to the Owner first.
- _Captured during:_ project-manager.ARC's placement of `664c2c44`

### `[ ]` **Keep a delivery's approval across a retry proved to have had no effect (host-strictness audit)**
- _Shapes:_ `when a delivery retry returns to the approval boundary`
- _Created:_ `2026-12-14`
- _Id:_ `2cb2b804`

- _Observation:_ audit of `main` at `2e79aaaa37` (2026-12-14), audit claim, unverified: delivery retries always return
  to approval, even when authoritative evidence shows the failed attempt had no effect (`delivery-execution.ts`).
- _Approach:_ the Owner (2026-12-14, 11:44 am CT): keep the reservation reconciliation, then keep the approval when the
  members, heads, target, method, order and consequences are unchanged; a change to the approved operation re-asks.
- _Captured during:_ `project-manager.ARC`, the host-strictness audit, 2026-12-14.

### `[ ]` **Recurrence evidence for 7e76ab20: a private member's local review before publication**
- _Shapes:_ `the re-scope: how a stack member is reviewed (a fresh read bound to its head, as for any change)`
- _Created:_ `2026-12-15`
- _Id:_ `7d9a4147`

- _Observation:_ `frontline-lane-removal`'s standard code review (pass 1, 2026-12-15, head `823705545a`) found the
  case `7e76ab20` holds again. `prepare-design-unit`'s `ready / local-prepare` step cannot carry the private delivery
  member pre-publication selects into `arc review local prepare -`: a member selector needs a `deliveryAdmission` with a
  reservation the procedure does not supply for that action, and a `policyJudgment` beside it is refused. Without the
  selector, local review binds to the whole Candidate, a different change-set identity. The finding was deferred here
  (Owner, 2026-12-15, 3:21 pm CT), checked by `project-manager.ARC`. Fold it into `7e76ab20` when the unit takes it up.
- _Captured during:_ `frontline-lane-removal`'s pre-publication standard review

### `[ ]` **Resolve an archived unit's delivery plan by its UID when a live unit has reused its name**
- _Shapes:_ `§ Stored formats, the authoring unit's generation on delivery plans and authoring maps; criterion 27`
- _Created:_ `2026-12-18`
- _Id:_ `63677e36`

- _Observation:_ the same defect as entry `64e10f25`, reached another way, with no rename. A slug is free again once its
  holder is archived (`checkCreationAdmission`), which under `archive.cadence: with-integration` is before that unit's
  pull request merges. If a live unit reuses the name and authors a private delivery plan, the archived unit reads as
  having that plan. Reproduced on 2026-12-18 with a temporary integration case, since removed: a checkout marked for a
  completed unit with no plan, beside a live namesake with a private one. `arc candidate applicability resolve` from
  that checkout reached a Candidate read that a unit with no plan never makes.
- _Approach:_ match the UID at one more lookup. `readSingletonPublicationOwner`
  (`src/scripts/review-gate/runtime/singleton-publication.ts`, from commit `9ad3cf837b` on
  `feat/review-orchestration-right-sizing`, not yet on `main`) reads the exact archived owner, then finds its plan by
  slug alone through `RepositoryDeliveryMemberLookup.resolveReservationRecords`. Local review, pre-publication,
  publication and the integration checkpoint choose the Candidate route or the head-bound one by its answer, and the
  selection command will too. That unit adds no rule, stored field or test for this case.
- _Captured during:_ Task 4.1.b of `review-orchestration-right-sizing` (the Owner, 2026-12-18, 5:00 pm CT: covered by
  `64e10f25`, not "Won't fix").

### `[ ]` **Carry a landing approval across a proven no-effect retry**

- _Shapes:_ `§ Scope boundary: the exclusion of host and checkpoint authorization, lifted for this entry alone`
- _Created:_ `2026-12-22`
- _Id:_ `95089e52`
- _Routed from:_ 586e784b-fefd-40b3-a3ec-b83f891187ed § Inbound

- _Observation:_ after an approved delivery-member landing returned a generic refusal, reconciliation proved that no host effect landed, cleared the reservation and required a fresh operation ID. The new preparation described the same member, head, change request, strategy, lock release and consequence, but the earlier approval was lost only because the internal operation identity changed. `host-policy-evidence` settles what an approval binds for a single change request and an Errand and leaves delivery landings to this unit, whose scope boundary excludes redesigning host and checkpoint authorization, so the question has no home unless that exclusion is lifted for it.

- _Approach:_ lift the exclusion for this entry alone, as the draft words its three earlier admissions. Reuse `host-policy-evidence`'s rule for what an approval binds, so a delivery landing has no second rule: a reconcile-proven no-effect retry reuses the approval only while every externally meaningful field is identical. A changed member, head, request, strategy or consequence, an ambiguous or partial effect, or unproved host state requires a fresh interlock. Keep one-shot mutation execution and optimistic operation-state concurrency: approval continuity must not make an old operation ID executable or widen authority to another member or head.

- _Captured during:_ delivery-member landing dogfooding, 2026-09; placed at the retirement of `lifecycle-advancement-provenance`.

### `[ ]` **Two gaps to settle with the stacked-delivery text: an unmarked landing stop and ignored commits**

- _Shapes:_ `` `deliver-stack.md` and planning a stack from a branch ``
- _Created:_ `2026-12-24`
- _Id:_ `8b0a6df3`

- _Observation, the ordinary landing stop:_ in `deliver-stack.md`, the `prepared` result fires its
  `integration-interlock` in a sentence and not in a marked callout, which the authoring strategy asks for.
  `delivery-workflow.test.ts` looks for a callout and finds an earlier one, so it wouldn't notice this stop going
  missing.

- _Observation, ignored commits:_ `deriveTaskAttributions` (`lib/delivery/from-branch.ts`) reads only ARC's own commit
  footer. In a project that has replaced that footer, commits it can't read are left out of the attribution, and nothing
  says so. Read in the code, not reproduced.

- _Approach:_ mark the stop as a callout and test for that one by its place. Have the plan say how many commits it could
  not attribute, and stop or ask when that is all of them.

- _Captured during:_ a read-through of the shipped workflow text on 2026-12-24.

### `[ ]` **Give a Candidate whose owner has no launch one treatment in every review command**

- _Shapes:_ `D11 — The stack on the head-bound model`
- _Created:_ `2026-12-26`
- _Id:_ `cf0308c2`

- _Observation:_ For a stacked-change Candidate whose owner has no live launch record, the merge's discharge reader keeps
  the earlier applicability stop, while `arc review pre-publication` and `arc review respond` answer as if a launch
  governed. A singleton and an Errand no longer reach this path. It matters only for a stack, whose review still runs on
  the Candidate until this unit moves it.
- _Approach:_ When the stack moves onto the head-bound model, use one test for "no launch governs this review" in all
  three commands, or drop the case with the Candidate record.
- _Captured during:_ `review-orchestration-right-sizing`, after Task 7.6; deferred there by the Owner, 2026-12-26

### `[ ]` **Give a member's local reviewer the design, and offer it no rerun it can't run**

- _Shapes:_ `D11, a member is reviewed as any change`
- _Created:_ `2026-12-29`
- _Id:_ `16ff26ab`

- _Observation:_ a local reviewer of one member isn't given the design text, since the payload finds it through a launch
  and a member has none (`local-launch-admission.ts`). When a member's reviewer turns out to have worked on the change,
  the question offers a rerun that needs such a launch (`review-local-continuations.ts`). Found in
  `review-orchestration-right-sizing`'s second complete review, as F65 and F74.
- _Captured during:_ `review-orchestration-right-sizing`'s verification.
