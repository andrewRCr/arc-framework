# Inbound

## Inbound

### `[ ]` **Preserve cold-readable intent when minting planned stubs**

- _Hold:_ `true`
- _Created:_ `2026-09-14`
- _Id:_ `5a062531`
- _Hold rationale:_ `stub-mint-to-launch` is in flight; its owning planning session should assess this creation-side
  contract against its planned-set mint and publication design.

- `WU_Target: stub-mint-to-launch`

- _Observation:_ A planned stub may have only structural meta, `Origin: [internal]`, and `Design: [none]`. A
  conversation-only problem statement then disappears; `arc start` also replaces `Next Action`, so that mutable
  field is not a durable substitute. Someone returning weeks later may know the WU exists but not what concern it
  was meant to address.

- _Approach:_ at stub capture/publication, apply a judgment-based cold-reader check: can a fresh session recover
  the exact problem, its motivation, and currently known considerations from a durable draft, note, spec, or useful
  origin reference? Preserve the substance in the fitting home and make it discoverable at planning entry. Do not
  equate document presence, length, or format with meaningful capture.

- _Boundary:_ creation-side continuity, not a mechanical `start` prerequisite. Keep meta-only planned stubs
  startable and let planning elicit missing context; do not turn the checklist into semantic lint.

- _Captured during:_ `concurrent-integration-characterization` launch and stub-contract discussion, 2026-09-14.

### `[ ]` **Expose a read-only planned startability audit**

- _Hold:_ `true`
- _Created:_ `2026-09-16`
- _Id:_ `22fcb84a`
- _Hold rationale:_ owner adoption — `stub-mint-to-launch` is in flight; its planning session owns whether and how
  this read-only projection fits the launch contract.

- `WU_Target: stub-mint-to-launch`

- _Observation:_ ARC has no non-mutating command that proves whether one planned work unit—or the complete planned
  set—will pass start graduation. `arc status` reports lifecycle state without validating the planning artifact
  tuple, while `arc start --no-input` may execute the full start ceremony. Auditing 96 planned records therefore
  required an ad hoc import of the internal tuple validator; that sweep found both stale design fields and a
  companion-artifact rejection before `integration-lane` could launch safely.

- _Approach:_ expose the shared start preflight through a typed read-only projection for one slug and the planned
  set. Return exact refusal loci without allocating a branch, worktree, claim, or start transaction, and reuse the
  graduation validator rather than duplicating its artifact grammar.

- _Captured during:_ `repair-planned-start-tuples` Errand, 2026-09-09.

### `[ ]` **If stub-mint-to-launch resumes before the flip, design its flow for route-now's `new-stub` too**

- _Hold:_ `true`
- _Created:_ `2026-10-09`
- _Hold rationale:_ owner adoption at housekeep drain (2026-10-09) — `stub-mint-to-launch` is in flight; its owning
  session absorbs this. The anchors cited predate its worktree draft (D1, D6, D8); re-anchor there.

- `WU_Target: stub-mint-to-launch`

- _Shapes:_ its Candidate Shape's first bullet (one flow that mints on an isolated grooming branch and publishes the
  lean planning PR) and its Design Question "a composed CLI verb, a workflow/skill orchestration, or a thin verb plus
  workflow wrapper".
- _Id:_ `d20d8fb4`

- _Observation:_ before the flip, `inbound-routing-method`'s route-now runs a `new-stub` as a route-only Errand whose
  mint and publish legs match that first bullet, ending before launch (`spec-inbound-routing-method.md` D7). At the
  flip this work unit's register row re-scopes the round trip away and route-now mints by a direct `arc stub` write,
  so the two meet only if it resumes before the flip. Then route-now's `new-stub` uses its flow once that ships, a
  second caller that stops before launch.

- _Approach:_ if it resumes pre-flip, settle the Design Question with both callers in view; otherwise nothing.

- _Captured during:_ `inbound-routing-method` draft close, 2026-10-07.

### `[ ]` **Replace stub-mint-to-launch's DTI blocker with its storage-cohort pause**

- _Hold:_ `true`
- _Created:_ `2026-10-09`
- _Hold rationale:_ owner adoption at housekeep drain (2026-10-09) — `stub-mint-to-launch` is in flight; its owning
  session absorbs this. The `session-locus-model` blocker it also names has shipped.

- `WU_Target: stub-mint-to-launch`

- _Shapes:_ its meta's Blockers and Next Action (`plan/stub-mint-to-launch`).
- _Id:_ `c556cf30`

- _Observation:_ the meta reads "Awaiting DTI core" and "Once `decompose-transform-integrity` lands…", but that work
  unit has shipped (archived under `completed/2026-q3/`). The live blocker is unrecorded: it is paused until the
  storage cohort ships (Owner, 2026-10-07), and `cohort-state-storage.md` § Cross-cohort keeps it from running
  alongside the seam.

- _Approach:_ restate the blocker and Next Action as the pause at its next session.

- _Captured during:_ `inbound-routing-method` draft close, 2026-10-07.

### `[ ]` **Name the step that creates a discovered candidate's work unit before create-spec**
- _Shapes:_ `D1. Extend the exact-set grooming substrate with planned-set minting`
- _Created:_ `2026-12-03`
- _Id:_ `f3bdcc09`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ F28 `S5/planning-before-work-unit-birth` (`arc/system/methods/discover-next-work.md:41`), a major
  from the flip's formal review: Discovery sends a new candidate into a workflow that requires an existing work
  unit. The landed design does not hold the decision.

  Route to the unit that owns the surface, or mint one.

- _Captured during:_ `cutover-flip`'s formal review (standard lane, pass 1, at `fd089311b1`; the Owner's
  dispositions 2026-11-27 4:57 pm CT); row F28 in `~/dev/agents/arc-framework/runs/cutover-flip/review-residue.md`;
  routed by `project-manager.ARC` from `~/dev/agents/arc-framework/runs/cutover-flip/captures-for-pm.md` entry 45.

### `[ ]` **Merge the `claims/groom` purpose with a rollout step: live checkouts merge base**
- _Created:_ `2026-12-09`
- _Id:_ `7c52831e`

- _Observation:_ `frontline-lane-removal` traced on 2026-12-09 what an older build does with a claim it cannot parse:
  `acquireStoreClaims` counts it as missed, and the locus checks refuse an incomplete inventory (`marker-occupancy.ts`,
  `unbound-marker.ts`, `derived-evidence.ts`, `store-terminal-basis.ts`). Claims belong to a person and all of that
  person's checkouts read them on different builds, so the version boundary's cross-owner skip does not reach them.
  While a claim with this unit's new `claims/groom` purpose exists, every older checkout of that person that resolves
  its locus stops until it merges base; in this repository that is every worktree behind `main`. It fails closed, so
  nothing is lost, but the stop is wide.
- _Approach:_ The Owner decided (2026-12-09, 7:49 am CT, on FLR's recommendation) that a claims-store addition may land,
  and takes the boundary's rollout step: when it merges, project-manager.ARC tells live sessions to merge `main` before
  their next locus-resolving command. Plan this unit's merge for that step: say it in the landing handoff, and time the
  merge when few units are mid-review. A narrowing of the claims store waits for the boundary. FLR's draft, Details
  decided, has the rule.
- _Captured during:_ project-manager.ARC's relay of FLR's claims-store decision, 2026-12-09.

### `[ ]` **Decide how an exact claim lookup treats a `claims/groom` record it cannot parse**
- _Shapes:_ `the claims/groom purpose addition and its rollout.`
- _Created:_ `2026-12-10`
- _Id:_ `cefb5f75`

- _Observation:_ An older build fails closed on a claim it cannot parse when it lists claims (`acquireStoreClaims`, the locus checks), but the exact lookup does not: `storedClaimId` in `lib/store/ref/lookup-claims.ts` parses the claim without a format check and returns no ID when it cannot, so the claim looks like no match. Once `claims/groom` gains a purpose an older build's parser rejects, one person's older checkout can read its newer claim as not its own. `frontline-lane-removal`'s draft states this as a limit and names this unit, the first to add to a claims kind, to decide it: for example, keep the addition readable by the older parser, or have the lookup refuse on a claim it cannot parse before the addition lands. It goes beyond the rollout step in `7c52831e`, which tells live checkouts to merge `main`.
- _Captured during:_ `frontline-lane-removal`'s third design review (finding F14; action approved by the Owner, 2026-12-10, 8:13 am CT).

### `[ ]` **Re-derive stub launch from ordinary lifecycle status**

- _Shapes:_ `D4. Consume DTI's closed decomposition publication`
- _Created:_ `2026-12-21`
- _Id:_ `0fb9ee23`
- _Routed from:_ personal (andrew) § Work Unit

- _Hold rationale:_ owner adoption at housekeep drain — `stub-mint-to-launch` is in flight; its owning session must
  integrate this concern against the live design.

- _Observation:_ `decompose-transition-record` retires `arc decompose <origin> --handoff` and the
  `LandedDecompositionHandoff` payload, but `draft-stub-mint-to-launch.md` still requires that command and its
  selected-readiness/blocker vocabulary. Implementing the draft unchanged would target a deleted contract.

- _Approach:_ Re-plan the decomposition-entry arm around ordinary `arc status` lifecycle and ready/blocked facts,
  preserving the existing asynchronous PR, base-sync, and idempotent re-entry requirements without recreating a
  parallel readiness or launch-advice vocabulary.

- _Files:_ `.arc/backlog/planned/stub-mint-to-launch/draft-stub-mint-to-launch.md` and its eventual task/spec
  artifacts.

- _Scope:_ Required compatibility follow-through from the handoff removal, routed rather than edited here because
  `stub-mint-to-launch` is concurrently owned in its planning worktree. Settle before that WU reaches
  implementation.

- _Captured during:_ `decompose-transition-record` local standard review, 2026-08-09.

- _Live failure (2026-09-08):_ `arc start local-ci-capacity-qualification` refused a planned Light stub at
  `meta-local-ci-capacity-qualification.md#Design` with `planning-tuple: design-mismatch`. The meta carried
  `Design: [none]`, which is also the value `arc stub` deliberately emits, so the producer-supported tuple is not
  consumable by graduation. The same stub carried a `notes-*` companion; after the design mismatch, the current
  exact-family validator would reject that companion even though `init-work-unit` promises to relocate notes and
  other companions.

- _Guard:_ add producer-to-consumer coverage that feeds every supported `arc stub` planning tuple through the
  shared `arc start` graduation core, including absent design and companion-bearing variants. Preserve D7's
  derivation of `draft-design` from absent design and make the accepted artifact family match the lifecycle
  relocation contract rather than maintaining two independent shape lists.

- _Resolved facet (2026-10-03):_ `84841770a` admits the producer-supported meta-only planned tuple and notes
  companions; the current producer/graduation tests pass. The decomposition-entry re-plan remains for
  owner adoption, so this broader capture stays held. The separate re-verification capture is dismissed.
