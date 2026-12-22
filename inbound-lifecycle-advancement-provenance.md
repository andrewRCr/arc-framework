# Inbound

## Inbound

### `[ ]` **Carry a landing approval across a proven no-effect retry**
- _Shapes:_ `§ Scope boundary: the exclusion of host and checkpoint authorization, lifted for this entry alone`
- _Created:_ `2026-09-09`
- _Id:_ `95089e52`

- _Routed from:_ `USER-INBOX § Errand`, 2026-09-09.

- _Observation:_ after an approved delivery-member landing returned a generic refusal, reconciliation proved that no host effect landed, cleared the reservation and required a fresh operation ID. The new preparation described the same member, head, change request, strategy, lock release and consequence, but the earlier approval was lost only because the internal operation identity changed. `host-policy-evidence` settles what an approval binds for a single change request and an Errand and leaves delivery landings to this unit, whose scope boundary excludes redesigning host and checkpoint authorization, so the question has no home unless that exclusion is lifted for it.

- _Approach:_ lift the exclusion for this entry alone, as the draft words its three earlier admissions. Reuse `host-policy-evidence`'s rule for what an approval binds, so a delivery landing has no second rule: a reconcile-proven no-effect retry reuses the approval only while every externally meaningful field is identical. A changed member, head, request, strategy or consequence, an ambiguous or partial effect, or unproved host state requires a fresh interlock. Keep one-shot mutation execution and optimistic operation-state concurrency: approval continuity must not make an old operation ID executable or widen authority to another member or head.

- _Captured during:_ delivery-member landing dogfooding, 2026-09; placed at the retirement of `lifecycle-advancement-provenance`.
