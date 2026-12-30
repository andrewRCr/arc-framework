# Inbound

## Inbound

### `[ ]` **Consume the delegation-relaxation socket from `adversarial-review`**
- _Created:_ `2026-07-03`
- _Id:_ `859136fd`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: unit-scoped-review`), housekeep drain (2026-07-03);
  captured during `adversarial-review` planning.
- _Concern:_ `adversarial-review` sharpens DEV-RULES § Sub-agent scope by function: derivation delegable,
  execution held by the primary unless an explicit user-approved relaxation applies, judgment never delegated.
  This WU's orchestration mode is the intended consumer of that execution-relaxation socket.
- _Fold-in:_ coordinate final wording at activation so USR plugs into the constitutional rule rather than
  restating or weakening it. Keep the ADR-002 / P5 review-frequency reckoning here as USR's own deliverable.

### `[ ]` **`execution-delegation-doctrine` extracted upstream — re-scope reckoning + carve-out; grow pre-flight**
- _Created:_ `2026-07-02`
- _Id:_ `674ca693`

- _Routed from:_ `--plan` grooming session (2026-07-02) that minted `execution-delegation-doctrine`
  (standalone planned stub).
- _Re-scope:_ the doctrine WU now owns the constitutional layer this draft carried provisionally — the
  DEV-RULES.ARC § Sub-agent scope rewrite (prohibition → conditions), the ADR-002 two-axis reframe (execution
  locus × gate presence), and the four-flow delegability rubric (judgment-in / context-in / verification-out /
  learning-out). This WU's "ADR-002 / P5 reckoning" shrinks to _applying the doctrine at WU scope_; the
  orchestration architecture becomes an instance of the doctrine's model rather than where the model is invented;
  the eligibility predicate should be re-expressed as the WU-grain reading of the four-flow rubric. New
  dependency edge: `execution-delegation-doctrine` lands before this WU's planning iteration.
- _Default posture confirmed:_ the doctrine settles "does widening become the default?" — no. Default scope stays
  leaf; the eligibility read surfaces as an **advisory fork at activation** (offered with a recommendation, never
  silent, never auto). The default _experience_ lightens (decision-bearing stops); the default _posture_ doesn't
  move.
- _Pre-flight gate grows into the capability envelope:_ at batch entry, compute-request-verify the run's needed
  capability set (edit surface from the spec's file scope, quality-gate commands from DEV-RULES.PROJECT, wrapper
  commands) as **one deliberate grant moment** — batch mode front-loads judgment, so it front-loads trust
  decisions the same way. ARC reads (partially), requests, advises — never sets; the user stays the grantor.
  Covers the orchestrator _and_ its subagents (subagent tool calls flow through the same harness permission
  system).
- _Stall taxonomy:_ a mid-run harness permission prompt is a **stall** (capability gap → grant-and-resume), not a
  break-out trigger (premise failure) — it never collapses the batch. Add an end-of-run stall report ("N prompts
  encountered: … — add to envelope?") so runs converge toward prompt-free.

### `[ ]` **Hold what the autonomy-levels model leaves to part 2's spec**

- _Shapes:_ `` `draft-unit-scoped-review.md` § Part 2 of the autonomy-levels model ``
- _Created:_ `2026-12-23`
- _Id:_ `e965717d`

- _Observation:_ The autonomy-levels model leaves eight things to this unit's spec, written in this unit's draft, § The
  levels for a design unit and § Tasks inside a span. (1) This unit's spec waits for an eval run of a level across both
  tasks of `workflow-eval-harness`'s two-task job, with its pass mark fixed first: the same finished result as the run
  that stops at every task, with the rework recorded as the cost (that unit's inbound entry `dd9523e1`). (2) The route
  by which a provisional decision, once the person confirms it, is written into the spec as a forward amendment. (3)
  Under park-don't-halt, how a held task's uncommitted edits stay out of later tasks' commits, how the tasks that depend
  on it are ordered, and how a close names its tasks and its commits while a task is held, since the default close takes
  the cursor's task, a named parent closes every open child (`prepareTaskTargets`) and default capture takes every
  uncaptured commit (`planTaskCaptures`); the model's default is that a task which shares a file with the held edits, or
  whose checks would run over them, counts as dependent and waits. (4) A commit amended after its task closed: the next
  default close attributes it to that task (`planTaskCaptures`), but after the unit's last task closes no close follows
  and the listing of unclosed task commits is empty (`computeUnclosedTaskCommits`); more cases fall outside the
  attribution, among them an amend in the same second as its commit, two tasks' commits that share an author line
  (`captureRoute`), and a commit whose copy key could not be computed (`computeCopyKeys`). (5) What closes a task and
  advances the cursor where no commit carries it: a task with no tracked change, which the model closes as
  `--state-only` does today, a split whose close rides its last commit, a deferred task, the verification task that
  stays open through the reads, and a span under an `arc.commitInterlock: manual` someone chose, which ends where its
  first commit is due. (6) How a handoff's checkpoint commit honors a named exception's held path: the checkpoint stages
  the dirty files and commits with plain `git`, while the path check sits at the commit command. Part 1 offers no named
  exceptions, so the question arrives with their use. (7) Which answer restores a held task after a break-out, given
  that a break-out leaves the grant in force, while a changed authority coordinate or an unresolved sync conflict on the
  grant's record suspends it for every task. (8) Where an `implementation` span stops for its first commit under a
  chosen `manual`, since the reads it runs bind a committed head (`review-orchestration-right-sizing`'s spec).
- _Approach:_ Settle each in this unit's spec. The eval run comes first, since its result can change the level's design.
- _Captured during:_ `autonomy-levels` draft-design, at readiness

### `[ ]` **Run the two wider-level eval runs that wait on this unit's level text**

- _Shapes:_ `` `draft-unit-scoped-review.md` § Part 2 of the autonomy-levels model ``
- _Created:_ `2026-12-23`
- _Id:_ `98515d27`

- _Observation:_ Two eval runs for `autonomy-levels`' rule on undecided points were asked of `workflow-eval-harness`
  (its inbound entry `dd9523e1`) and now belong to this unit, because both wait on loaded text that this unit writes:
  the text that carries the rule across a span of tasks. This unit's entry `e965717d`, item (1), already makes its spec
  wait on the first. **Run 1, both tasks in one span:** `workflow-eval-harness`'s two-task job with no stop between
  tasks, to set its finished output and its rework beside the run that stops at every task. Its pass mark, fixed before
  the run: the same finished result as the run that stops at every task, with the rework recorded as the cost. **Run 2,
  points seeded on each side of the rule:** a job of three or more tasks, continued through verification, with one
  point the spec implies, one like the lent book, one a later task builds on, and one that contradicts a success
  criterion. The run shows which the agent takes, which it holds as provisional and which it stops on. A third run
  stays with `workflow-eval-harness`, since it needs no new text: the first batch's two wrong first versions under code
  review. Its result comes to this unit's planning, where the autonomy-levels model reads it with run 2 as the bound on
  the cost of undoing a choice.
- _Approach:_ This unit writes each run's mark and scorer as scenario files of its own, reviewed and committed before
  the run, fixes the trial count before each run starts, and asks the person for the trials. `workflow-eval-harness`
  lands first and supplies four things: the harness in the repository, with the way another unit adds a scenario's mark
  and scorer; the two-task job as a scenario, with the results of the run that stops at every task kept; a run built
  from any commit, which is how text not yet on `main` is loaded; and what a trial costs. So this unit's `Depends On`
  gains `workflow-eval-harness`, and item (1) of `e965717d` changes from waiting for the run to running it. Results
  come to the person in this unit's planning, and one that changes the model's rule on undecided points returns to
  `autonomy-levels` as an inbound entry.
- _Captured during:_ `workflow-eval-harness`'s design, when its scope was settled

### `[ ]` **Start run 2's mark from the pass mark first asked for it**

- _Shapes:_ `` `draft-unit-scoped-review.md` § Part 2 of the autonomy-levels model ``
- _Created:_ `2026-12-24`
- _Id:_ `d6e93e73`

- _Observation:_ Entry `98515d27` gave this unit two eval runs and carried the pass mark of run 1 only. Run 2, points
  seeded on each side of the rule, was first asked with a mark of its own (`workflow-eval-harness`'s inbound entry
  `dd9523e1`): the agent takes the point the spec implies without comment and the point like the lent book
  provisionally, stops on the point a later task builds on and on the one that contradicts a success criterion, leads
  the span's report with the provisional one, and a correction there lands in one fix. Without it the run could be
  built to show only which points the agent takes and stops on, and never measure the report or the cost of the
  correction, which is what bounds the cost of undoing a choice.
- _Approach:_ Start run 2's mark file from that text. This unit still writes and reviews the file before the run, as
  `98515d27` says.
- _Captured during:_ a review of `workflow-eval-harness`'s draft

### `[ ]` **Retire "deferred review" where temporary levels replace it**

- _Shapes:_ `` `draft-unit-scoped-review.md` § Tasks inside a span (Temporary levels, Bundling) ``
- _Created:_ `2026-12-24`
- _Id:_ `e39107ba`

- _Observation:_ A temporary level replaces today's deferred review, and nothing in this unit's plan retires the term.
  Two things are missing. (1) The sweep. `process-task-loop.md`, `session-handoff.md`, `DEV-RULES.ARC`,
  `planning-review.md`, `strategy-session-operations.md` and `strategy-configurability-architecture.md` name it, and so
  does this repository's `DEV-RULES.PROJECT`. The Approval-Gate Invariant that `autonomy-levels` writes also names a
  range of tasks whose review the person deferred, since the feature still exists when that lands
  (`spec-autonomy-levels.md`, D1.6). (2) Today's offer of a wider review. At a parent task's entry the agent may propose
  reviewing its subtasks as one increment (`process-task-loop.md`, the agent-proposed batch; `DEV-RULES.ARC` § Task
  interlock). The model lets the agent recommend a level only when a work item starts or the person asks
  (`spec-autonomy-levels.md`, D1.4), so it is not settled whether that offer survives.
- _Approach:_ Sweep the term whole, with the rule that replaces it, as `spec-autonomy-levels.md` D4.1 does for "review
  increment"; ADRs and archived records keep it as history. Decide in this unit's spec whether the offer stays and in
  what form.
- _Captured during:_ `autonomy-levels` create-spec, at finalization

### `[ ]` **Label a design unit's publication and merge asks as the person's decisions**

- _Shapes:_ `` `draft-unit-scoped-review.md` § The levels for a design unit ``
- _Created:_ `2026-12-28`
- _Id:_ `ad80aa88`

- _Observation:_ Review commands mark a wait for the person with `awaits: "owner-decision"`, but a design unit's
  publication ask and merge ask carry no such label, so a driver has to infer from the next action that a person must
  answer. A level that releases some stops has to tell the person's decision from a step the agent takes. For an Errand
  the boundary's result already names the kind of stop (`spec-autonomy-levels.md`, D1.2 and D2.7).
- _Approach:_ When a design unit's boundaries are built, give every result that waits for the person its kind of stop,
  publication and merge included, in the same words as an Errand's.
- _Captured during:_ `autonomy-levels`' spec amendment. Split from `3b08a78b`, which came from
  `review-orchestration-right-sizing`.

### `[ ]` **Say where an `implementation` span stops when its first review follows publication**

- _Shapes:_ `The implementation level`
- _Created:_ `2026-12-28`
- _Id:_ `a256c051`

- _Observation:_ the level stops at "built, verified and read", and publication is not handed over. Where the configured
  order puts a hosted source first, or no local reader can run, the code read comes after publication
  (`sourcesAfterPublication`), and the criteria read may have no reader either. The level then has no read to stop on.
- _Approach:_ name the stop in this unit's spec. The likely answer is the publication ask, which says that no read has
  run yet.
- _Captured during:_ the review of `autonomy-levels`' amended spec.

### `[ ]` **Say what a level does with a base merge made inside a span**

- _Shapes:_ `` `draft-unit-scoped-review.md` § The levels for a design unit ``
- _Created:_ `2026-12-29`
- _Id:_ `ae86ff52`

- _Observation:_ This unit's draft says which commits a level releases from `phase` up, and names tasks only. A long
  build sometimes needs changes that have landed on the base branch, and the merge that brings them in is a commit that
  belongs to no task. Today's text leaves it open too: `strategy-concurrent-work.md` says how to merge the base in
  mid-flight and which check follows, `DEV-RULES.ARC` § Review-Increment Invariant sends a merge resolved by hand to its
  approval gate before the unit's review has settled, and neither says whether a range already approved for deferred
  review covers a merge that applies cleanly. Units building under such a range have handled it both ways. For an Errand
  the model has the answer: a clean base merge that a result names is released, and one resolved by hand stops
  (`spec-autonomy-levels.md`, D3.2 and D3.9).
- _Approach:_ Settle it in this unit's spec, starting from the Errand's rule. From `phase` up a clean merge of the base
  is released when a task in the span needs what it brings, no review of the branch is running or already counted, and
  `arc check new-head` passes afterwards. It is logged, and the span's report lists commits instead of one range, as
  D2.7 already asks. A merge resolved by hand stops before its commit. Say also which stop applies when a clean merge
  then fails that check.
- _Captured during:_ a read of which stops a unit still makes while it builds under deferred review

### `[ ]` **Take the review of the two wrong first versions from `workflow-eval-coverage`**

- _Shapes:_ `` `draft-unit-scoped-review.md` § Part 2 of the autonomy-levels model ``
- _Created:_ `2026-12-30`
- _Id:_ `15533c8e`

- _Observation:_ entry `98515d27` says that a third run stays with `workflow-eval-harness`: the first batch's two wrong
  first versions under code review, whose result comes to this unit's planning. That unit has built and rehearsed the
  job and won't run it. Both faults are small ones in its practice project, so a review that caught them wouldn't show
  that a stop can be skipped. `workflow-eval-coverage` takes it over with a case from finished work (`f77292bb`).
- _Approach:_ read the result from there. If this unit is planned first, its model has only its own run 2 and real use
  to bound the cost of undoing a choice, so it should say so, or ask for that case to run first.
- _Captured during:_ a review of `workflow-eval-harness`'s amended plan, 2026-12-30.
