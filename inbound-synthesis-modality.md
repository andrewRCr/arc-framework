# Inbound

## Inbound

### `[ ]` **Extend modality selection through the planning terminus**
- _Created:_ `2026-07-13`
- _Id:_ `fe4bcc72`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-07-13); captured from the
  `reviewed-lane-review-gate` planning-terminus spikes.
- _Concern:_ empirical unknowns can crystallize after spec and tasks are drafted but before finalization. Decide
  whether modality remains selectable through that boundary or a final "empirical assumptions validated?" check
  may trigger a bounded spike. Preserve the distinction: unknowns that reshape implementation spike before it;
  rollout probes select among pre-built fallback paths.

### `[ ]` **Record compaction-recovery as a prototype-modality live instance**
- _Created:_ `2026-06-30`
- _Id:_ `07567bc5`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: synthesis-modality`), housekeep drain (2026-06-30);
  captured during the between-WU post-mortem after `compaction-recovery` shipped.
- _Concern:_ `compaction-recovery` was planned through the normal document-first draft/spec/tasks path, but its
  original design failure surfaced only during late live e2e verification of the harness compaction path. That is
  a concrete instance where the dominant unknown was empirical rather than purely conceptual: whether the harness
  hooks and post-compaction recovery carrier behaved the way the design assumed.
- _Approach:_ use this as a live motivating example for selecting prototype or hybrid modality during pre-spec
  synthesis. Signal: when a design depends on harness behavior, external tool lifecycle events, or a live e2e
  integration seam, run a bounded spike before declaring the design settled. This complements, rather than
  replaces, `planning-iteration-mechanics`' open-question and writable-task checks.

### `[ ]` **Settle what a spike that hardens into an executable model keeps, and for how long**
- _Created:_ `2026-09-30`
- _Id:_ `8f071101`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: synthesis-modality`), housekeep drain (2026-09-30); captured
  during `delivery-rebuild-continuity` create-spec Gate 1, 2026-09-23.
- _Observation:_ `delivery-rebuild-continuity`'s create-spec Gate 1 grew its scratch spikes into an executable model
  of the design's git algebra (about 45 bash scripts) with about forty topology cases and recorded outcomes, and it
  settled design questions the documents alone could not. The draft's disposition lifecycle has no clear place for
  it: Throwaway discards a working oracle the implementation could be checked against, and Reference ("archived on
  a non-merging branch or tag; main implementation rewritten fresh") covers the archive but not that use.
- _Approach:_ the established idiom is a reference model, or test oracle — a golden model in hardware verification,
  model-based and differential testing, TLA+ specs kept beside the code — whose cases become acceptance tests.
  Decide whether the Reference disposition names that use and its limits (a lifetime bounded by the implementation
  it checks; the spec stays the authority; a disagreement between model and implementation is a finding, not a win
  for the model), and whether create-spec or generate-tasks routes a spike's case catalogue into the spec's Testing
  section so the cases reach test-first tasks.
- _Worked example:_ `delivery-rebuild-continuity` carries its cases into its spec's Testing section and keeps the
  model on a non-merging branch through implementation, retired at archive.

### `[ ]` **Register deliberately kept branches so residue detection can tell them from leftovers**
- _Shapes:_ `§ Disposition lifecycle, the Reference disposition (code archived on a non-merging branch); inbound "Settle`
- _Created:_ `2026-10-15`
- _Id:_ `c1b5de8a`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: synthesis-modality`), housekeep drain (2026-10-15); homed at the
  drain.

  what a spike that hardens into an executable model keeps, and for how long".

- _Drain note:_ `operational-advisory-registers` was the other candidate home (residue re-emitted every session); the
  registration is what makes a Reference disposition legible to residue detection, so it homes here.

- _Observation:_ `arc errand check` and status report a `branch-residue` warning for every branch with no Errand
  record or active work-unit meta, including branches kept on purpose: `spike/delivery-rebuild-continuity-model` is
  the executable model `delivery-rebuild-continuity` keeps as a spike input while it is held at Planning, and it is
  reported on every run.

- _Approach:_ give a deliberately kept branch a canonical registration — a spike or reference model ARC knows is
  intentional, with its owner and the work unit it serves — so residue detection skips it and status can say what it
  is. A registration is a stored record, so it belongs under the storage seam; check where `synthesis-modality`'s
  "Settle what a spike that hardens into an executable model keeps, and for how long" was routed (its Reference
  disposition keeps a model on a non-merging branch) before placing it.

- _Captured during:_ Errand `main-underwrap-sweep`, 2026-10-13; split from its Errand capture ("Keep branch residue
  out of the pre-commit in-flight advisory, reporting only staged overlaps") on 2026-10-14.

### `[ ]` **Own the disposal of throwaway spike code, now that `graduation-cleanup` is gone**

- _Shapes:_ `the spike-code dispositions and the durable-record paragraph.`
- _Created:_ `2026-12-21`
- _Id:_ `8a5b7663`

- _Observation:_ the draft's dispositions table and its ADR paragraph both send throwaway spike code to the
  `graduation-cleanup` ceremony to be dropped. That unit is abandoned: planning state no longer lives on branches, so
  its planning-commit cleanup has nothing left to do. Spike code is still code on a branch, and nothing now drops it
  before a merge, although throwaway is this design's default disposition.
- _Approach:_ name the step that drops spike code inside this unit, and what checks that it ran before the
  implementation merges. A squash or a planning-commit rewrite is not needed for it.
- _Captured during:_ the inbox drain that abandoned `graduation-cleanup`.
