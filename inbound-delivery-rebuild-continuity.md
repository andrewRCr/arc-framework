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

