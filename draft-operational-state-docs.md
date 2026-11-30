# Draft: Managed Operational-State Document Model

- **State:** Draft — pre-PRD. Spawned by ADR-022 as its implementation substrate. Re-scoped at the
  `state-storage` re-cut (2026-09-28) as the storage program's records-engine follow-on (§ Re-scope); the
  2026-07-02 decomposition cut-map (§ Decomposition) predates that and is re-derived before `decompose-work-unit`
  runs. The inbound buffer distributes to members rather than integrating into this body.
- **Created:** 2026-05-27
- **Origin:** [internal] — ADR-022 (`adr-022-managed-operational-state-documents.md`).

---

## Re-scope — the records engine

At the `state-storage` re-cut (2026-09-28) this work unit became the storage program's records-engine follow-on.
It runs after `storage-cutover`; `storage-contract` tags it core or deferred.

- **File-as-record (Owner, 2026-09-25).** A managed document's fields are parsed from the file, which is itself
  the record, and validated when written back. Rendering is only for derived views — ROADMAP and the `STATUS.*`
  surfaces. This replaces ADR-022's record-authoritative model, which renders markdown from the record and
  reconciles one editable region back. This work unit carries the ADR-022 amendment when it designs the records
  work.
- **What survives.** The structured schemas and the round-trip harness. The render-and-reconcile engine and the
  reconciled-editable-region primitive give way to parse-and-validate, and the notes-synced wiring is rebuilt on
  the store (storage analysis § 8).
- **Where the parsers meet the contract.** Under the storage contract every reader asks for a document's fields
  through its record family's parser, never by path or placement, and the query cache indexes the parsed fields.
  This work unit later changes what sits behind each parser without moving storage.
- **Independent slice.** `corpus-conformance-gate` validates the stored corpus and does not depend on storage;
  it can be cut out and run ahead of the cutover.

## Purpose

Build the cross-cutting substrate that realizes ADR-022's structured-record model for the managed
operational-state document class (`meta-*`, `SESSION-NOTES`, `WORKING-MEMORY`, `USER-INBOX`, the shared
backlog inbox (`ATOMIC-INBOX`), `ROADMAP` / `STATUS.PROJECT`, `STATUS.USER`). No existing work unit owns this
substrate today; the surfaces are otherwise built piecemeal, each coining its own partial field-set.

## Scope

- **Structured schemas** for the managed-doc surfaces `cli-substrate-adoption` does not cover. (CSA covers
  the meta record, the session-init envelope, the audit log, and `arc-config`; this WU covers `SESSION-NOTES`,
  `WORKING-MEMORY`, `USER-INBOX`, the shared backlog inbox (`ATOMIC-INBOX`), and the `STATUS.*` views.) The
  inbox schemas adopt the slug-keyed managed-entry grammar — including the `WU_Target` field, the `§ Atomic`
  reminder flag (`_Remind:_` + its `_Created:_` aging date), and the `§ Atomic` retain flag (`_Hold:_`, set by
  the housekeep drain), with parsed field values backtick-delimited, `work-routing-discipline` set on current
  names — so the structured-record swap is a clean lift, not a regrammar. The interim markdown readers
  (`session-init/managed-field.ts`, regex-extracting these backtick-delimited values for the inbox-state and
  reminder probes) are the recovery/import path this WU's structured model **supersedes**, not a layer to extend.
  `arc-inbox`'s deterministic managed-write CLI (`arc inbox add`) is this WU's backend: `work-routing-discipline`
  ships `arc-inbox` model-first over hand-managed markdown against the grammar this WU's CLI later emits (the
  `ROADMAP`-before-its-renderer pattern).
- **Render + reconcile projection engine** — renders the markdown projection from a record and reconciles a
  designated free-text editable region back into the record's `text` field on save/handoff (ADR-022 §5's
  write-path constraint: reconciled editable region, never argv-per-field).
- **The reconciled-editable-region write primitive**, shared across the prose-bearing members.
- **The `structural_contract` classification annotation** plus its manifest wiring — closes the
  untracked-template gap and reclassifies `ROADMAP` / `STATUS.PROJECT` off `Scaffolded`.
- **Round-trip test harness** (render ↔ parse) so structural drift is a loud, immediate failure.
- **Migration** of the current markdown-canonical documents to the model.

Subsumes the `USER-INBOX` "structured-storage + routed-write" capture (Move B for `WORKING-MEMORY` /
`USER-INBOX`) and `cli-substrate-adoption`'s "Complete-Migration" placeholder for the managed-doc surfaces.

## Decomposition (cut-map, settled 2026-07-02)

The concern exceeds one WU on the orthogonality discriminator, not size alone: the inbound buffer's ~17 pending
entries sort into distinct concern families with independent deliverable boundaries, and each surviving family
independently clears the WU floor. `assess-cohort-fit` verdict: **cohort of three**, delivered as a stack.
`decompose-work-unit` (backlog-stub-source arm, its own `chore/decompose-*` branch) consumes this map; the
origin WU retires into the cohort, its draft content and buffer distributing per the routing below.

**Members** (cohort `operational-state-docs`):

1. **`managed-record-substrate`** (est. `Heavy`) — the keystone: structured schemas as a model (incl. the
   `identifier-list` cardinality axis and band-varying required-field sets), the render + reconcile projection
   engine, the reconciled-editable-region write primitive, the round-trip harness, `structural_contract`
   annotation + manifest wiring, migration of the markdown-canonical members — with the **session-surface
   re-homes as its migration phase** (dep-edge discharge, slug resolver, cohort-membership resolution, errand
   record v2 + live-PR read: zero-reshape lifts too thin for a standalone member, per the lower rail). Owns the
   ADR-022 alignment edits and the Accepted flip at its activation.
2. **`corpus-conformance-gate`** (est. `Light`) — corpus-wide schema validation wired to a gate
   (timing-independent, closes the concurrent-merge drift gap), the cohort-doc-presence extension plus the
   mandatory-vs-doc-iff-coordinating convention settle, the write-path-enforcement framing (CLI-mutate +
   consistency-hook), the cohort-membership validator fix (condition c), and VECTOR slug-ref validation as those
   surfaces land. **Orthogonal to the projection engine** — validation over the stored corpus, deliverable
   before or parallel to the substrate; its schema source is CSA's zod meta record, so it sequences after CSA,
   not after the substrate.
3. **`user-surface-records`** (est. `Heavy`) — the USER-INBOX / WORKING-MEMORY / ATOMIC-INBOX record family:
   slug-keyed entry identity decoupled from rendered headers, tombstones as non-projected record fields + the
   TTL config knob, the wrapped-header silent-drop hardening, `arc inbox add` paired with the shipped remove
   half, and the `§ Atomic` flag schema (`_Awaiting:_`; sequenced after `shared-inbox-model`'s `_Hold:_` →
   `_Queued:_` call).

**Dependency edges:** `managed-record-substrate` ← `cli-substrate-adoption`; `corpus-conformance-gate` ←
`cli-substrate-adoption`; `user-surface-records` ← `managed-record-substrate`.

**Buffer routing map** (consumed at the decompose ceremony; entries listed by heading):

- → `managed-record-substrate`: compaction seed projection; `parseMetaRecord` fallback; dep-edge reframe;
  title-keyed→slug-keyed _grammar codification_ (the schema half; the inbox writer half → user-surface);
  `identifier-list` valueClass; slug-resolver reframe; cohort-membership reframe (re-home portion); errand
  record + live-PR read; errand tip SHA; `VECTOR.*` membership (schema half); `session-state` method audit;
  ADR-022 re-point (rides the ADR alignment set).
- → `corpus-conformance-gate`: corpus-wide conformance gate; write-path enforcement framing; cohort-doc
  presence; cohort-membership validator fix (condition c); `VECTOR.*` ref-validation ask.
- → `user-surface-records`: slug-keyed parser reconcile + field ordering (writer half); `_Awaiting:_` flag;
  tombstones out of rendered files; tombstone TTL config; WORKING-MEMORY parser drops; `arc inbox add` pairing;
  entry-identity decoupling.

## Kickoff (first action)

**Flip `adr-022` Proposed → Accepted.** The ADR's flip trigger (ADR-022 Status) — post-decomposition this rides
`managed-record-substrate`'s activation, as the first action before substrate work begins.

## Dependencies and Sequencing

- **`cli-substrate-adoption`** (hard, upstream) — provides the zod substrate and the meta record schema this
  WU extends to the remaining surfaces.
- Coordinates with `roadmap-tooling` (the `STATUS.*` renderer is an instance of the render engine),
  `storage-contract` (the record-family parsers and where each surface is stored), and
  `partial-push-marker` (transport hardening for notes-synced members).
- **`knowledge-lint`** (boundary, settled at its 2026-07-02 grooming) — standing consistency enforcement over
  `.arc/` splits by document class: this WU owns record-schema conformance (round-trip harness + corpus gate)
  over the managed class; `knowledge-lint` owns the durable prose corpus no schema governs. Resolve-don't-store
  means rendered projections need no lint coverage — this WU shrinks that WU's surface by construction. The
  corpus conformance gate may surface as a check family under its `arc lint` umbrella; coordinate the
  family-registration seam at spec time.
- **`composable-workflows`** (downstream consumer, 2026-07-02 grooming) — its agenda-compiler invalidation rule
  shrinks as this WU makes session fields (e.g. the SESSION-NOTES `Session Type:` override) CLI-readable record
  fields the compiler consumes — a real dependency edge; its generated-from-types envelope-schema pilot applies
  ADR-022's managed-records philosophy to documentation and coordinates with this WU's schema-home question.
- Forward-compat self-check against `strategy-storage-evolution`: the record layer stays storage-agnostic so
  records lift to the backend tier without reshaping.

## Open Questions

- Schema-home convention (shared with `cli-substrate-adoption`'s open question).
- The reconciled-region delimiter and the recovery behavior on a malformed region.
- Per-member migration order and interim coexistence with markdown-canonical readers.
- ADR-022's managed-doc member list still names `BACKLOG-INBOX`; `work-routing-discipline` retired that
  surface, so verify at execution whether the list needs the removal — a role-based reconciliation, not
  rename-driven (ADR-022 is rename-agnostic).
