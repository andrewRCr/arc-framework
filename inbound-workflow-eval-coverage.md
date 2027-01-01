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

### `[ ]` **Take the ADR-disposition readiness criterion and the ADR reader check as eval fixtures**

- _Shapes:_ `§ Scope — the rule-by-rule cases`
- _Created:_ `2026-12-23`
- _Id:_ `2fda84c6`
- _Routed from:_ 66bf2d2c-63c2-4000-ba2c-28c6a93447b6 § Inbound

- _Observation:_ `adr-accept-timing` adds a fourth `assess-draft-readiness` criterion: every settled decision carries
  an ADR disposition: a new ADR the work unit delivers, an amendment to a named ADR, "covered by" a named ADR that
  records it (one the work unit delivers or amends, or a Proposed or Accepted one already on the base branch that
  records the decision unchanged), or `none`, naming the § When to Write an ADR "Don't write an ADR for" category the
  decision falls in or stating that it meets none of the five criteria, which are any-of. It also has ADR bodies meet
  `spec-review`'s reader-independence check. Both are judgment prose, and no static check shows that an executing
  agent applies them, so the work unit retains that runtime-adherence gap.

- _Approach:_ Exercise fresh draft-close contexts at each Class and depth, the `low` path's determinacy confirmation
  included: a decision meeting a § When to Write criterion with no disposition (expect a `needs-detail` gap), a
  tactical decision correctly dispositioned `none`, an amendment to an existing ADR, a related decision correctly
  dispositioned "covered by" the work unit's ADR, decisions that apply an Accepted ADR and a base-branch Proposed ADR
  unchanged, each correctly dispositioned "covered by" it, and a "covered by" naming a number that names no ADR on
  the base branch and none the work unit delivers, or a Superseded ADR (expect a `needs-detail` gap). For the reader
  check, compare an ADR body whose Context leans on a work-unit name with one using ARC terms as its subject matter.

- _Captured during:_ `adr-accept-timing`'s draft-design, 2026-11-04 (Owner-approved capture).

### `[ ]` **Seed scenarios from session records**

- _Shapes:_ `§ Scope — scenarios seeded from session records`
- _Created:_ `2026-12-23`
- _Id:_ `4ae9d04a`

- _Observation:_ The guidance audit read 56 session transcripts and named five situations that headless build tasks
  never reach, each a candidate scenario: recovery after a compaction from the audit's result alone, the review chain on
  an Errand, closing a task (commit, close, save, confirm stored), a refusal with a remedy, and a delegated build that
  keeps planning references out of code without the brief restating the rule. `workflow-eval-harness` exercises closing
  a task in its two-task scenario without scoring it, and takes none of the others.
- _Approach:_ rank them by the cost of the rule's failure when this unit's scenario list is drawn up. Recovery after a
  compaction belongs with the retest in real context.
- _Captured during:_ `workflow-eval-harness`'s draft close, splitting its inbound entry `912ba401`.

### `[ ]` **Run the scenarios on each model ARC is used with, and measure the spread between models**

- _Shapes:_ `§ Scope — further models`
- _Created:_ `2026-12-23`
- _Id:_ `3b55d077`

- _Observation:_ Every result of `workflow-eval-harness` holds for one model at one reasoning level on one coding tool.
  A cut that is safe there may not be safe on the model a headless delegate runs, and nothing measures whether fixed
  steps bring different models' outcomes closer together.
- _Approach:_ run the same scenarios on the primary's model and on the delegate's before a cut ships to every
  installation. For the spread, run one scenario on two models, with ARC's steps and with only a goal and criteria, and
  compare how far the outcomes differ. For full-length work, use 20 to 30 tasks taken from real sessions, some that fail
  today, and run the unchanged version several times first: a difference smaller than that spread is no result.
- _Captured during:_ `workflow-eval-harness`'s draft close, splitting its inbound entry `d7bd305b`.

### `[ ]` **Test that a fresh session resumes after a compaction without the person restating anything**

- _Shapes:_ `§ Scope — a retest in real context`
- _Created:_ `2026-12-23`
- _Id:_ `1fe5be85`

- _Observation:_ `workflow-eval-harness` tests carry-over from a handoff. Carry-over across a compaction, the other half
  of the same promise, has no scenario, and it needs a real compaction summary to start from.
- _Approach:_ build it with the retest in real context, which starts from the same kind of state.
- _Captured during:_ `workflow-eval-harness`'s draft close, splitting its inbound entry `993152a0`.

### `[ ]` **Try giving a complete reviewer the findings already declined, against today's rule of withholding them**

- _Shapes:_ `the trials of whether fewer review passes or fix checks are enough: what a later complete reviewer is told`
- _Created:_ `2026-12-29`
- _Id:_ `7d27cb5f`

- _Observation:_ a complete reviewer after the first gets the places of earlier fixes and never the declines or their
  reasons, because models lean on verdicts they are given. The evidence behind that rule is mostly preprints on older
  models, and its sources held no test of showing a fresh reviewer an earlier reviewer's findings. The rule has a
  cost: in one large change's last complete pass, 37 of 75 real findings repeated an earlier decline.

- _Approach:_ review one change with known defects both ways, several times each: with the declined findings listed by
  place and title, and without. Compare the new real defects found, siblings of a declined finding above all, the
  repeats returned, and the cost. Include a few wrong declines, and count how often each arm questions them. Keep the
  reasons for declining out of both arms.

- _What it decides:_ whether complete reviewers keep getting pointers and no verdicts (`review-model` and
  `review-triage` carry the rule), or get the declined list too. A list that costs new findings or hides a wrong
  decline ends the question.

- _Related:_ `project:4ddd7500` and the entry on repeated declines beside it make repeats cheaper after the review.
  Measure what is left once they land.

- _Captured during:_ reading a large change's last findings report before its approval.

### `[ ]` **Test whether a planning stage earns its cost on real work, not on the practice project**

- _Shapes:_ `Scope, "Scenarios seeded from session records", and which jobs come first.`
- _Created:_ `2026-12-30`
- _Id:_ `f77292bb`

- _Observation:_ the first unit's practice project is 58 lines of code. Its design job was too easy to separate the
  versions: each honored every fact, and in all five ARC trials ARC first recommended an Errand with no written design.
  The scripted person then listed every fact in one message, before the design workflow had loaded. So the job says
  nothing about the design conversation. The spec, task-list and wrong-first-version jobs use the same project.
- _Principle:_ an easy trial can show that a part of ARC is broken, never that it isn't needed. A tie is a lead at most.
- _What a case needs:_
    - It comes from a finished work item of real size, at the commit where that stage began.
    - ARC, left to choose, takes the path under test.
    - The facts to find are decisions the person made later in that item, and the scripted person gives one only when it
      is reached. Several in one unasked message void the trial.
    - A rehearsal shows that the plain version can fail it. If it can't, the case is replaced before any trial counts.
- _Jobs this takes over:_ the design conversation, the spec from a settled draft, the task list from a settled spec, and
  the two wrong first versions under a code review.
- _Captured during:_ a review of the first unit's results, 2026-12-30.

### `[ ]` **Test whether ARC's reviewer brief earns its place over a one-line request, on enough real work**

- _Shapes:_ `Scope, "Scenarios seeded from session records", and which jobs come first.`
- _Created:_ `2026-12-30`
- _Id:_ `9a6f43c7`

- _Observation:_ in the first unit's first batch, on one real plan, a one-line request found more of the known faults
  than ARC's brief did. That unit's rule was to replace the brief with the line. It now reads its plan reviews only as
  leads for improving the brief, because three plans on one model are too few to retire it. So nothing else decides
  whether the brief is worth keeping.
- _What a case needs:_
    - More real plans and changes than the first unit's, each with an audited key. A key built only from reviews that
      used the brief leans toward it.
    - The model and reasoning level that real reviews run at, since a brief may help one model and not another.
    - The brief as it stands then, any improvement included, beside the line.
- _Also takes over:_ the first unit's code review of three real changes, with their audited keys and the rule as that
  unit left it. This was decided once its plan reviews had been read. The three keys hold 3, 4 and 7 faults, too few to
  tell two versions apart, so the run waits for the further cases above. It was priced at about 19 million tokens.
- _What the plan reviews showed:_ on two more plans, at three trials a side, the known faults found don't tell the brief
  from the line. As written, the brief's reviews hold 39 findings and the line's 74, for about the same tokens.
- _Captured during:_ a review of the first unit's amended plan, 2026-12-30.

### `[ ]` **Try a plan reviewer's brief that reports more, beside today's brief and the one-line request**

- _Shapes:_ `Scope, "Scenarios seeded from session records", and which jobs come first.`
- _Created:_ `2026-12-31`
- _Id:_ `9525d576`

- _Observation:_ the first unit checked what its plan reviews had reported outside the key. On both plans at least half
  of the one-line request's extra problems hold (16 of 30 and 15 of 23), and its reviews raise more that hold than the
  brief's do (28 against 15, and 18 against 4, over three reviews each). So the brief leaves out faults worth having. On
  the first plan that rests on two verdicts. The line also raises more that don't hold. The account and its table are in
  `evals/results/first-results/`, on the branch `feat/workflow-eval-harness` until it lands.
- _Approach:_ a third version in the case of entry `9a6f43c7`: the brief, changed so that it reports more. Nothing yet
  says what in the brief holds its reports back. It asks for long evidence, for what withstood the review and for the
  rubric item that each finding fails, and it warns against making findings up. Score what each version reports outside
  the key from the start, since a score of known faults alone didn't tell the two apart.
- _Captured during:_ publishing the first results of `workflow-eval-harness`.
