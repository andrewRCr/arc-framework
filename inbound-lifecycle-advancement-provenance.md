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

### `[ ]` **Carry a landing approval across a proven no-effect retry**
- _Shapes:_ `§ Scope boundary: the exclusion of host and checkpoint authorization, lifted for this entry alone`
- _Created:_ `2026-09-09`
- _Id:_ `95089e52`

- _Routed from:_ `USER-INBOX § Errand`, 2026-09-09.

- _Observation:_ after an approved delivery-member landing returned a generic refusal, reconciliation proved that no host effect landed, cleared the reservation and required a fresh operation ID. The new preparation described the same member, head, change request, strategy, lock release and consequence, but the earlier approval was lost only because the internal operation identity changed. `host-policy-evidence` settles what an approval binds for a single change request and an Errand and leaves delivery landings to this unit, whose scope boundary excludes redesigning host and checkpoint authorization, so the question has no home unless that exclusion is lifted for it.

- _Approach:_ lift the exclusion for this entry alone, as the draft words its three earlier admissions. Reuse `host-policy-evidence`'s rule for what an approval binds, so a delivery landing has no second rule: a reconcile-proven no-effect retry reuses the approval only while every externally meaningful field is identical. A changed member, head, request, strategy or consequence, an ambiguous or partial effect, or unproved host state requires a fresh interlock. Keep one-shot mutation execution and optimistic operation-state concurrency: approval continuity must not make an old operation ID executable or widen authority to another member or head.

- _Captured during:_ delivery-member landing dogfooding, 2026-09; placed at the retirement of `lifecycle-advancement-provenance`.
