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

