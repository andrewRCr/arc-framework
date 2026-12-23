## Inbound

### `[ ]` **Take `amend-design` as an early eval fixture**

- _Shapes:_ `§ Scope — the rule-by-rule cases`
- _Created:_ `2026-12-23`
- _Id:_ `27e9c9fe`
- _Routed from:_ 66bf2d2c-63c2-4000-ba2c-28c6a93447b6 § Inbound

- _Observation:_ The procedure-evolution check-doc names evals as the judgment layer's only correctness
  instrument, peer to typecheck and lint. `amend-design` is about to ship as the largest new judgment surface the
  corpus has added — an outcome-keyed five-step decision tree, three arms with distinct authority, a depth ladder,
  and a ceiling — reached from five detection sites plus a skill door. Nothing statically checks any of it, and its
  failure mode is quiet: a wrong arm costs either ceremony on a trivial fix or an unreviewed design change.

- _Approach:_ use it as an early fixture rather than a later one. The tree's steps are keyed to outcomes and are
  meant to be exclusive, which makes them unusually testable for judgment prose: a case that matches two steps, or
  none, is a defect in the tree rather than in the reviewer.

- _Captured during:_ `plan-amendment` task generation, forward-compat check against the procedure-evolution
  check-doc, 2026-09-11.

### `[ ]` **Take the spec reader standard as a behavioral eval fixture**

- _Shapes:_ `§ Scope — the rule-by-rule cases`
- _Created:_ `2026-12-23`
- _Id:_ `743de999`
- _Routed from:_ 66bf2d2c-63c2-4000-ba2c-28c6a93447b6 § Inbound

- _Observation:_ The spec reader standard changes authoring/review judgment: a spec must be understandable without
  planning history while retaining every binding obligation and settled design decision. Static checks and
  adversarial design review do not establish whether executing agents follow that instruction. The evaluation
  harness is still planned, so this work explicitly retains the runtime-adherence evidence gap.

- _Approach:_ Exercise fresh authoring/review contexts against the reader standard's representative cases: foreign
  planning dependencies; own notes supplying hidden requirements; technical identifiers and section references;
  header and amendment tracking; an accessible layered PRD/RFC; and an explicitly unshipped prerequisite or ARC
  artifact name used as actual subject matter. Check reader independence and preservation of binding obligations.
  Include a grounding-only low-depth amendment invocation so selecting one review slice cannot skip the common
  reader check, a task-generation spec correction, and decomposition that authors a new member spec outside
  `create-spec`. Include extraction that retains a requirement while allocating away its required definition;
  check the prospective retained contract and exact finish preview before apply. Check the shared review over
  the affected footprint before the native approval boundary, without widening a local correction into an unrelated
  whole-spec review. Judge agent outputs rather than merely matching instruction text.

- _Files:_ `spec-spec-reader-standard.md`, archived with `spec-reader-standard`, carries the reader contract and
  example judgments. Package `create-spec`, `generate-tasks.template`, `decompose-work-unit`,
  `amend-design`, `spec-review`, and the four spec templates carry the resulting instructions after implementation.

- _Scope:_ Fixture candidate for the existing evaluation-harness work; no mechanical reference detector or new
  evaluation framework in the spec-reader work unit.

- _Captured during:_ `spec-reader-standard` draft-design, procedure/knowledge strategy check, 2026-10-03.

### `[ ]` **Take the rules whose wording pins retire as candidate eval cases**

- _Shapes:_ `§ Scope — the rule-by-rule cases`
- _Created:_ `2026-12-23`
- _Id:_ `efa7dd9a`
- _Routed from:_ 66bf2d2c-63c2-4000-ba2c-28c6a93447b6 § Inbound

- _Observation:_ `prose-test-realignment` retires the tests that pin shipped guidance wording verbatim
  (`softWrappedProse(...)` and literal `toContain` phrase assertions across about 190 Markdown-reading test files).
  Those pins were the corpus's only guard on whether a reviewed rule survives an edit, and they never tested whether
  an agent follows it. The rules they pinned are a ready list of judgment-layer behaviors with no instrument.

- _Approach:_ at grooming, take that work unit's retired-pin inventory as candidate cases, ranked by the cost of the
  rule's failure; neither work unit waits on the other.

- _Captured during:_ `quality-gate-hooks` task generation, Pass 3 grounding audit, 2026-10-08.
