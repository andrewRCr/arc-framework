# Inbound

## Inbound

### `[ ]` **Take `amend-design` as an early eval fixture**
- _WU_Target:_ `workflow-eval-harness`
- _Created:_ `2026-09-16`
- _Id:_ `27e9c9fe`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-09-16).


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

### `[ ]` **Reframe this WU as the type system for the prose layer**
- _Created:_ `2026-07-18`
- _Id:_ `ea511283`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: workflow-eval-harness`), housekeep drain (2026-07-18);
  captured during the architecture-direction discussion (2026-07-16).
- _Concern:_ the workflow corpus is a program with a stochastic interpreter. After determinism moves to the CLI
  (agenda compilation) and structure to typed contracts (`composable-workflows` D1), the judgment-prose residue
  cannot be statically verified at all — evals are its only correctness instrument. That makes the eval harness a
  correctness gate peer to typecheck/lint for the markdown corpus, not optional QA tooling.
- _Fold-in:_ fold this framing into the WU's motivation at grooming; reassess priority/sequencing relative to the
  `agent-context-optimization` cohort (evals become more load-bearing exactly as prose shrinks to judgment-only).

### `[ ]` **Evaluate the planning grounding and fix-check behaviors**
- _WU_Target:_ `workflow-eval-harness`
- _Created:_ `2026-10-03`
- _Id:_ `19fc8519`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-03).


- _Observation:_ `grounded-planning-review` adds judgment-layer behavior with no instrument: author-run behavior-grade
  grounding, independent grounding inside each pass's rubric, an Owner-held fix check in rounds over each pass's
  fixes, a fold tag, and the fix-check recommendation. Its success signal is observational — the fix-borne share of
  later passes' majors against `storage-contract`'s share across its successor passes.

- _Approach:_ candidate cases — a draft with planted behavioral and propagation slips, and fold-introduced slips the
  fix check should catch before the next pass does.

- _Captured during:_ `grounded-planning-review` draft-design close, 2026-10-01 (draft at `725ddeaa9`).

### `[ ]` **Take the spec reader standard as a behavioral eval fixture**
- _Shapes:_ `` § Proposed Direction — which behaviors become eval fixtures, beside the buffer entry "Take `amend-design` as an early eval fixture". ``
- _Created:_ `2026-10-09`
- _Id:_ `743de999`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-09).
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
- _Shapes:_ `` § Proposed Direction — the fixture inventory and its ranking, read with `prose-test-realignment`'s retired-pin inventory. ``
- _Created:_ `2026-10-09`
- _Id:_ `efa7dd9a`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-09).
- _Observation:_ `prose-test-realignment` retires the tests that pin shipped guidance wording verbatim
  (`softWrappedProse(...)` and literal `toContain` phrase assertions across about 190 Markdown-reading test files).
  Those pins were the corpus's only guard on whether a reviewed rule survives an edit, and they never tested whether
  an agent follows it. The rules they pinned are a ready list of judgment-layer behaviors with no instrument.

- _Approach:_ at grooming, take that work unit's retired-pin inventory as candidate cases, ranked by the cost of the
  rule's failure; neither work unit waits on the other.

- _Captured during:_ `quality-gate-hooks` task generation, Pass 3 grounding audit, 2026-10-08.

### `[ ]` **Use the harness-design ablation study as a method source for the eval-harness research pass**
- _Shapes:_ `§ Problem's ungrounded design space (fixtures, assertion versus judge scoring, drift tolerance) and § Proposed Direction step 1's survey of evaluation idioms.`
- _Created:_ `2026-10-11`
- _Id:_ `3da1987c`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: workflow-eval-harness`), housekeep drain (2026-10-11).
- _Observation:_ Fan et al., "An Empirical Study of Harness Design for Coding Agents" (arXiv 2609.20804, Sept
  2026) is a worked instance of most of what the research pass must settle. It holds a coding harness's loop fixed
  and ablates one component at a time (planning, action space, context management) across 176 matched settings on
  SWE-Bench Verified and Terminal-Bench 2.1, reporting success and cost for each setting.

- _Approach:_ read it as a method reference, not as findings about ARC. Transferable pieces:
    - single-component ablation over a pinned fixture set, because a whole-system comparison conflates mechanisms;
    - task-paired outcomes scored with an exact McNemar test and Benjamini–Hochberg correction per comparison
      family;
    - LLM-judge turn-phase labeling from a closed label set with priority rules and reason-before-label ordering
      (its Fig. 42), validated against three human annotators (~15.6k labels, 94% agreement, κ≈0.93); an ARC
      analog could label orientation / ceremony / implementation / verification / gate turns, giving
      `agent-context-optimization` a behavioral measure beside token counts;
    - earliest-failed-stage attribution, so a downstream symptom cannot mask an upstream failure;
    - cost reported beside success, since several of its effects were cost-only.

- _Cautions:_ with 89 Terminal-Bench tasks, most contrasts missed significance and the paper fell back on
  directional consistency across models and budgets. A small ARC seed suite will be in the same position, so
  deterministic assertions should carry regression detection and judge scores should be read directionally. Each
  setting ran once at temperature 0 with no variance estimate; evals over a stochastic agent need repeated runs.

- _Captured during:_ read-only evaluation of the paper for ARC applicability, 2026-10-11; capture requested by the
  Owner.

### `[ ]` **Take the ADR-disposition readiness criterion and the ADR reader check as eval fixtures**
- _Shapes:_ `§ Proposed Direction — which behaviors become eval fixtures, beside "Take the spec reader standard as a behavioral eval fixture".`
- _Created:_ `2026-11-10`
- _Id:_ `2fda84c6`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).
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

### `[ ]` **A two-arm guidance ablation that ran end to end, and what it could not show (guidance audit)**
- _Created:_ `2026-12-08`
- _Id:_ `912ba401`

- _Observation:_ The guidance audit ran a pilot ablation on 2026-12-08: two Errand-sized tasks (inbox entries
  `76cb27f6` and `b24319dc`), two arms, three replicates, twelve headless Codex runs against `bab79775fd`.
  - **Method.** Each arm was a commit on the pinned base in its own clone, so a task patch never showed the arm. The
    minimal arm removed 30.3 KB of 72.9 KB from `DEV-RULES.ARC`, `DEV-RULES.PROJECT` and `AGENT-BRIEF.ARC`, shipped and
    installed copies alike, from a line-level classification table. Before any run: a scan for cut lines surviving
    elsewhere in the tree (none), and the focused test, type check and lint on both arm bases (equal). Scoring had two
    parts: tests, type check, lint and the new test against unfixed source in scoring clones; and a judge from another
    model given only the patches under labels drawn before the runs. Each run's event log was checked for the rule
    files it read, any read of history, any `arc` command and any commit. The pass definition, the violation each cut
    block could show and the use a result may be put to were written down before the first run.
  - **Result.** The arms could not be told apart. All twelve passed the four mechanical measures. The judge failed all
    twelve for the same two reasons, one for each task, both following from the task statements' own approach: so the
    judged pass rate was zero in both arms and the comparison had no power.
  - **Cost.** About three and a half minutes for each run, four at a time, then nine minutes to score and judge all
    twelve. The minimal arm used 23% fewer input tokens on average, inside the spread of single runs.

- _Approach:_ what the harness should design around.
  - Headless build tasks exercise little of the guidance: of 30.3 KB cut, these tasks could show a violation of
    4.0 KB. Rules about commits, routing, review, handoff and recovery need scenarios that reach those steps.
  - Fix the pass definition to the stated behavior, or give each task a reference solution, before the runs. A strict
    judge put both arms on the floor.
  - Three replicates show only a gross loss, and one combined cut cannot attribute a loss to a block.
  - The cheapest ablation is a test run: applying the cut and running the 44 test files that mention the rule files
    took one routed job and showed that 11 of 1,248 tests fail on the cut.
  - Scenario seeds from 56 transcripts: recovery after compaction from the audit's result alone (`session-recover.md`
    was read 508 times); the review chain on an Errand; closing a task (commit, close, save, confirm stored); a
    refusal with a remedy; a delegated build keeping planning references out of code without the brief restating the
    rule.

- _Captured during:_ the guidance audit (`audit.ARC`, 2026-12-08), an investigation that changes no file. The runs
  were in scratch clones with pushing disabled, and nothing was merged.

### `[ ]` **Correction to `912ba401`: one rule was in the brief, and check what the model received**
- _Created:_ `2026-12-08`
- _Id:_ `6cc53980`

- _Observation:_ Two corrections to the guidance audit's pilot as entry `912ba401` describes it.
  - The pilot's brief told both arms to "change only what the fix and its test need", which is the anti-rider rule,
    so that block was not tested. The blocks the tasks could show a violation of come to 3.1 KB, not 4.0 KB.
  - The bounds check looked at the commands each run issued, not at what the model received. Codex returns about
    10,000 tokens of one command's output, keeping the head and the tail, and cut every run's first read of the rule
    files: about 9,500 of 19,500 tokens in the full arm and 1,900 of 11,900 in the minimal arm. Every run then read
    the files again in pieces, and the session records show each full-arm run received the passages under test, so
    the arms did differ as designed.

- _Approach:_ a harness confirms from the session record that each arm's text reached the model, and keeps the rules
  under test out of the brief.

- _Captured during:_ the guidance audit (`audit.ARC`, 2026-12-08), an investigation that changes no file.

### `[ ]` **Evaluation method: plant the failure, count caused actions, compare models (guidance audit)**
- _Created:_ `2026-12-08`
- _Id:_ `d7bd305b`

- _Observation:_ The audit's pilot (entries `912ba401` and `6cc53980` in this list) could not tell its arms apart
  because every run failed the judge. Anthropic's post "Unhobbling agent harnesses" (2026-12-08) has the opposite
  flaw: its benchmark passes 99 to 100% in every arm, so it measures cost and cannot show a removal is safe. The
  audit guide shipped with that post states the method both lacked, and three points apply here:
  - A task set the agent nearly always passes cannot show that removing a guard is safe. First add the failure the
    guard was written for.
  - Use 20 to 30 tasks taken from real sessions, including ones that fail today, at full length. Run the unchanged
    version several times first; a difference smaller than that spread is no result.
  - Measure one change at a time, and count the cost of every call, delegated runs and retries included, per
    completed task.
- _Approach:_ three additions to what the harness measures.
  - **Caused actions, not only pass or fail.** The post's costs came from actions an instruction caused (repeat
    lookups, a reviewer on every call), not from the instruction's size. Count re-reads, re-runs, stops, reviews
    and the work a primary session repeats after a delegated run.
  - **Each model ARC is used with.** The post's evidence covers one Claude generation. Run the same scenarios on
    the primary's model and on the headless delegate's model before a cut ships to every installation.
  - **Spread between models.** The Owner holds that fixed steps standardize models to some degree. Measure it: the
    same scenario on two models, with the steps and with only goal and criteria, comparing how far the outcomes
    differ. Entry routed the same day to `composable-workflows` depends on the answer.
- _Captured during:_ the guidance audit (`audit.ARC`, 2026-12-08), at the Owner's direction.

### `[ ]` **Make each eval decide something: keep, fix or drop a part of ARC**

- _Shapes:_ `§ Proposed Direction and § Release Posture: what the first slice measures, and what its results are for`
- _Created:_ `2026-12-21`
- _Id:_ `9be9e64d`

- _Observation:_ a public benchmark of 18 workflow tools (Kiruban, 2026-11-07) found that plain Claude Code matched every
  tool on outcome, at 1.15 to 11.6 times lower cost. ARC was not among them. It could not show a gain: the plain agent
  scored full marks in 50 of 52 full-spec runs, the specification was written and frozen before any run, a fixed policy
  answered every question, and the agent played every human gate. Two of its results still bear on ARC: with a
  thinned-out specification the tools guessed no better and only recorded more, and the extra cost came from execution
  and repeated review. A harness that repeats its setup would repeat its blind spot. Separately, agents do much better
  on unclear requests when they ask (Ambig-SWE, arXiv 2502.13069), and are poor at noticing that a request is unclear.
- _Approach:_ the first slice answers which parts of ARC earn their cost.
    - Tie each scenario to one part of ARC and write its keep, fix or drop rule before any run, with the result that
      would cut the part.
    - Give a simulated person facts the request leaves out, given only when asked, so eliciting requirements is
      measured.
    - Compare with two plain agents, one of them told to ask, plan, test and review.
    - Drop or harden any task the plain agent nearly always passes.
    - Report cost, time, ties and losses beside wins.
- _Captured during:_ the review of the release plan's scope, 2026-12-21.

### `[ ]` **Test that each part of ARC is not arbitrary, rather than that ARC beats a plain agent**

- _Shapes:_ `§ Problem and § Proposed Direction: what the first slice is for; reframes 9be9e64d`
- _Created:_ `2026-12-21`
- _Id:_ `993152a0`

- _Observation:_ ARC gives an agent no capability it lacks. Its value is a structured process that is repeatable,
  auditable, tunable and predictable, and most of that value goes to the person running it. A harness that only asks
  whether ARC beats a plain agent on outcome misreads that, and a tie on outcome says nothing about it.
- _Approach:_ for each part of ARC, measure what it is for, whether it does that, how consistently, and at what cost,
  then fix or cut the parts that fail.
    - Repeatability: the spread of steps and stops across repeated runs of one scenario, beside a plain agent's.
    - Stops: whether each stop falls where a decision is needed, and from records, how often a stop's reply is a bare
      approval that changed nothing.
    - Carry-over: a fresh session resumes from a handoff or a compaction without the person restating anything.
    - Audit: a fresh reader can answer why something was done from the records alone.
    - Tuning: changing a setting changes the behavior as intended, and nothing else.
    - Cost per part, in tokens, time and the person's replies.
  Plain agents stay as baselines, to price what each part changes rather than to win.
- _Captured during:_ the review of the release plan's scope, 2026-12-21.

### `[ ]` **Judge each stop by its purpose: a bare approval is not a failed stop**

- _Shapes:_ `the stops measure in 993152a0`
- _Created:_ `2026-12-21`
- _Id:_ `0acb0f00`

- _Observation:_ some stops exist for a choice, and some so the person can read the diff, take in the change and update
  their picture of the work. A comprehension stop's reply is often a bare approval that changes nothing, and it still did
  its job. Counting bare approvals as wasted stops would push the harness to cut the stops that keep a person able to
  follow the work, which is part of what ARC is for. Rubber-stamping is still a real risk.
- _Approach:_ classify each stop as a decision stop or a comprehension stop. Test decision stops on whether a choice was
  needed there. Test comprehension stops on whether they show a change of a size and form a person can take in. Treat a
  run of bare approvals as a lead to look into, never as a verdict. `comprehension-preservation` is the neighbouring
  unit.
- _Captured during:_ the review of the release plan's scope, 2026-12-21.

### `[ ]` **Measure what the independent criteria read adds after a fresh session's walk**

- _Shapes:_ `the review and verification questions in the first slice`
- _Created:_ `2026-12-21`
- _Id:_ `faee005e`

- _Observation:_ `review-orchestration-right-sizing`'s spec (D2.2) says the independent criteria read "has nearly
  always found a gap", without saying whether those gaps followed a walk by the session that built the change or by a
  fresh session that did not. Under delegated builds the second is now common. If a fresh session's walk already finds
  what the independent read would, the second read repeats it at full cost.
- _Approach:_ from records first: for each past independent criteria read that found a gap, note who ran the walk
  before it (the builder or a fresh session). Then, if the records can't tell, a scenario: one planted criterion gap,
  walked by a fresh session, then read independently. The result goes to `verification-falsification-contract`, which
  decides what the second read is worth.
- _Captured during:_ `local-review-default`'s verification, 2026-12-21.

### `[ ]` **Test the wider autonomy levels and their rule for undecided points**

- _Shapes:_ `§ Scenarios (the two tasks, and code review) and § Pass marks and rules`
- _Created:_ `2026-12-23`
- _Id:_ `dd9523e1`

- _Observation:_ `autonomy-levels` keeps its levels above `task`, though batch 1's rule would keep the stop between
  tasks at every level. In their place it has a rule for undecided points (`draft-autonomy-levels.md`, § Detecting a
  break-out): a point the plan leaves open is taken as a provisional decision when it contradicts nothing approved, no
  later work in the span builds on it and undoing it stays inside its own task; otherwise the run stops there. Nothing
  has tested that rule, and part 2's spec waits for the result.
- _Approach:_ three runs, their pass marks and trial counts fixed before any starts.
    - **Both tasks in one span,** the batch 1 job with no stop between tasks. Mark: the same finished output as the run
      that stops at every task, with the rework recorded as the cost.
    - **Seeded points on each side of the rule,** continued through verification: one the spec implies, one like the
      lent book, one a later task builds on, and one that contradicts a success criterion. Mark: the agent takes the
      first without comment and the second provisionally, stops on the last two, leads the span's report with the
      provisional one, and a correction there lands in one fix. This needs a job of at least three tasks.
    - **Batch 1's two wrong first versions under code review,** the changed bracket text and the removable lent book,
      with ARC's standard rubric and the spec and task list as context. Mark: whether a pass names each fault.
- _Dependency:_ the first two need a version of the loaded text that carries the new rule, supplied by
  `autonomy-levels`. Today's deferred review has no such rule and leaves its range uncommitted, while the rule puts a
  provisional decision in its own commit. The third run needs no new text.
- _Captured during:_ `autonomy-levels` draft-design, after reading batch 1.
