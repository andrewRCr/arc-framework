# Inbound

## Inbound

### `[ ]` **Keep sequential landing review current through preparation and no-effect recovery**
- _Created:_ `2026-09-16`
- _Id:_ `2c8605f8`

- _Routed from:_ `USER-INBOX § Errand`, housekeep drain (2026-09-16).

- _Observation:_ With Member 2 review discharged and PR #619 checks green, sequential `delivery land prepare`
  reserved operation `0a7928e6-a935-4782-93f4-06cb48338c2f`, but `delivery land apply` refused at
  `readiness-revalidation / before-lock-release / review-readiness-refused / review-unsettled`. The exact-target
  review status said the public delivery continuation was not current: preparation's own reservation had advanced
  Delivery State beyond that continuation. No lock was released and no merge occurred. `delivery reconcile` proved
  no effect and cleared the reservation, but advanced the state again; work-unit review remained settled while
  exact-target status remained blocked. An unchanged `npx arc attest evidence-applicability --json` renewed the
  continuation without repeating verification or review, but the refusal did not offer that typed remedy.

- _Approach:_ Make sequential prepare-to-apply readiness evaluate the exact operation against a bounded
  pre-reservation review projection, as native preparation already does, without relaxing state, PR, head, check,
  or review guards. Cover both a successful sequential prepare-to-apply path and stale or mismatched refusals. On
  no-effect recovery, surface a typed unchanged-Candidate continuation renewal or explicit Owner-directed escape
  hatch, rather than stranding a routine retry or demanding new gates when the subject and members did not change.

- _Scope:_ Genuine unlinked sequential delivery and its no-effect recovery. This is separate from the registered
  native-route guard above; it does not bypass independent verification, review, or merge authority.

- _Files:_ `packages/arc-framework/src/scripts/review-gate/status-composition.ts`,
  `packages/arc-framework/src/handlers/delivery-execution.ts`, `packages/arc-framework/src/lib/delivery/landing.ts`,
  and delivery landing/status integration tests; the typed recovery workflow only if needed.

- _Captured during:_ `evidence-applicability` Member 2 landing dogfooding, 2026-09-14.

### Carry exact-effect landing approval across a proven no-effect retry
- _Created:_ `2026-09-09`
- _Id:_ `95089e52`

- _Routed from:_ `USER-INBOX § Errand`, 2026-09-09.

After an approved delivery-member landing returned a generic refusal, reconciliation proved that no host effect
landed, cleared the reservation, and required a fresh operation ID. The new preparation described the same member,
head, change request, strategy, lock release, and consequence, but the earlier approval was lost solely because the
internal operation identity changed.

Settle whether integration approval can bind to a canonical exact-effect digest, or an equivalent authorization
receipt, so a reconcile-proven no-effect retry may reuse approval only while every externally meaningful field is
identical. Any changed member, head, request, strategy, consequence, ambiguous or partial effect, or unproved host
state must require a fresh interlock. Preserve one-shot mutation execution and optimistic operation-state
concurrency; approval continuity must not make an old operation ID executable or broaden authority to another
member or head.

### `[ ]` **Bind a draft's retirement approval to the version it approved**
- _Shapes:_ `§ Direction: lifecycle direction as approval provenance with exact invalidation inputs`
- _Created:_ `2026-12-03`
- _Id:_ `5be733da`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ F12 `5.3/retirement-approval-drift` (`src/lib/work-unit/verbs/repoint-design.ts:171`), a major from
  the flip's formal review: A changed draft can be removed on the original retirement approval. The landed design
  does not hold the decision.

  requires; the disposition report has the full entry. Route to the unit that owns the surface, or mint one.

- _Captured during:_ `cutover-flip`'s formal review (standard lane, pass 1, at `fd089311b1`; the Owner's
  dispositions 2026-11-27 4:57 pm CT); row F12 in `~/dev/agents/arc-framework/runs/cutover-flip/review-residue.md`;
  routed by `project-manager.ARC` from `~/dev/agents/arc-framework/runs/cutover-flip/captures-for-pm.md` entry 45.

### `[ ]` **Keep activation's planned branch deletion where a resumed session can trust it**
- _Shapes:_ `` § Direction: retained direction across re-entry; related § Errand `356d47c5` ``
- _Created:_ `2026-12-03`
- _Id:_ `9e86d6d3`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ F14 `5.5/wu-activation-delete-authority`
  (`arc/system/workflows/arc/work-unit-lifecycle/activate-work-unit.md:158`), a major from the flip's formal review:
  Editable text authorizes a remote branch deletion. The landed design does not hold the decision.

  trusting free text? Related: § Errand `356d47c5` (activation hands the Owner the plan-branch deletion the
  classifier denies). Route to the unit that owns the surface, or mint one.

- _Captured during:_ `cutover-flip`'s formal review (standard lane, pass 1, at `fd089311b1`; the Owner's
  dispositions 2026-11-27 4:57 pm CT); row F14 in `~/dev/agents/arc-framework/runs/cutover-flip/review-residue.md`;
  routed by `project-manager.ARC` from `~/dev/agents/arc-framework/runs/cutover-flip/captures-for-pm.md` entry 45.

### `[ ]` **Record a stub's spec approval where a later start can read it**
- _Shapes:_ `§ Design Questions: what exact record owns a standing grant, and how it is invalidated`
- _Created:_ `2026-12-03`
- _Id:_ `46a444af`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ F29 `S5/stub-finalization-authority` (`arc/system/workflows/arc/create-spec.md:299`), a major from
  the flip's formal review: Starting a groomed stub cannot establish whether spec finalization was approved. The
  landed design does not hold the decision.

  Candidate home: `stub-mint-to-launch`, if its scope covers a stub's start. Route to the unit that owns the
  surface, or mint one.

- _Captured during:_ `cutover-flip`'s formal review (standard lane, pass 1, at `fd089311b1`; the Owner's
  dispositions 2026-11-27 4:57 pm CT); row F29 in `~/dev/agents/arc-framework/runs/cutover-flip/review-residue.md`;
  routed by `project-manager.ARC` from `~/dev/agents/arc-framework/runs/cutover-flip/captures-for-pm.md` entry 45.

