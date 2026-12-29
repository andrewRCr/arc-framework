---
purpose: Execute tasks from ARC task lists — completion protocol, quality gates, stops, and incidental work routing.
audience: agent
arc:
  methods:
    - classify-review-risk
    - issue-triage
    - review-chunking
    - testing-standards
    - validate-criteria
    - verification-review
---

# Workflow: Task Processing Loop

## Task Implementation

Before implementing the current task, inspect whether an already-bound delivery requires correction routing:

```bash
printf '%s\n' '{"entryMode":"execution"}' | arc delivery entry inspect -
```

Dispatch only on the typed result. `not-applicable` continues below. `correction-routing-required`,
`review-fix-verification-required`, and a correction-owned `resume-bound` invoke the selector-free
`arc delivery review-fix continue -` procedure in [`supplemental/deliver-stack.md`](supplemental/deliver-stack.md).
It derives the exact member, operation, verification, and acknowledgment from
canonical state; dispatch its machine actions and re-enter it without reconstructing a
selector. `canonicalize-provisional` resumes the matching delivery-entry route. `refused` renders
`recommendedActionText` and stops; any other result stops as an execution-entry contract violation.

- **One task at a time:** Each checkbox in the task list is one review increment — a bounded unit of
  autonomous execution between human review points. Complete one, write its completion note, report, and
  **stop** for user approval. Apply the approved task disposition in item 5.

- **Review vocabulary:** In this workflow, "review increment" and "deferred review" name task-interlock scope.
  An evaluator review run during task execution is working review and cannot discharge standard review. That review
  starts at the launch in [`verify-design-unit`][verify-design-unit], or at Candidate preparation for a design unit
  with a private delivery plan, whose task list carries a `## Delivery Plan`.

- **Co-development awareness:** The developer may be editing files or making commits alongside you.
  Treat parallel changes as expected context, not interruptions. If changes conflict with your
  current task, flag the conflict and ask how to proceed.

- **Additional context pointers:** Before implementation, inspect the current task body for a root-level
  `**Additional Context:**` line. Read every listed target unless it is already loaded in this session;
  narrow to the named section when one is provided. If a pointer is vague, missing, or unreachable, resolve the
  closest source you can and surface the gap before relying on the task plan.

- **Test-first execution:** When a task has a ``Build `test-first` (one behavior at a time):`` marker
  (per the [testing-standards method][arc-methods-ts]), execute as vertical slices — one behavior at a time:
    1. **RED:** Write one test for one behavior listed in the task → run it → confirm it fails
    2. **GREEN:** Write minimal code to make it pass
    3. **REFACTOR:** Review the code you just wrote. If you see duplication, unclear naming, or an
       abstraction emerging — refactor now (all tests must stay green). If the code is clean, move on.
    4. Next behavior → repeat from RED

  Test cases listed in the task are behaviors to cover, not an execution sequence — let each cycle
  inform the next.

  **Batching judgment:** When behaviors are tightly coupled (single function, shared setup, no
  independent discovery value), batching tests before implementing is a pragmatic alternative to
  strict one-at-a-time slicing. When you batch rather than slice, note the rationale briefly in
  your completion report to the user (e.g., "behaviors tightly coupled, single-pass
  implementation") — not in task list completion notes. This makes the decision visible during
  review without bloating the persistent record.

- **Testing discipline:** Before implementing, if the task writes or modifies tests, apply the
  [testing-standards method][arc-methods-ts] — its assertion / mocking discipline plus any project override
  (boundaries, fixtures, tier specifics). Fires on every test-touching task, marker or not, so test-after work
  is covered too.

- **Issue triage:** When you encounter pre-existing issues in files you're modifying,
  follow the [issue-triage method][arc-methods-it] for severity assessment and fix-vs-defer decisions.

- **Completion protocol:**

  1. When you finish a **single task** (one checkbox item):
     - **First**: Prepare the task's completion note; finish it in item 4 after any coherent-unit and
       delivery-member checks have completed. Keep task markers unchanged for the task verbs in item 5.
       - Update task description to reflect actual work done (not just original plan)
       - **No inline dates**: Don't add completion dates to individual tasks (e.g., "Completed: 2025-11-02"). Inline
         dates become temporal noise during archival. The design unit's completion date lives on the completion doc's
         `**Completed:**` field; no task list or per-task date stamp is expected.
       - **Completion notes — content discipline.** At completion, **`_Goal:_`, every `_Retired in:_ Phase N`
         detail bullet, and every `_Amended in:_ X.R (An)` detail bullet are preserved verbatim**.
         **Replace** pre-completion peer descriptors (`_Note:_`, `_Rationale:_`, `_Approach:_`,
         `_Context:_`, `_Shape:_`) and all other Goal-children (description bullets, Build test-first lists)
         with a single `_Outcome:_` bullet at root — peer to Goal, **placed after the subtasks** (Goal opens;
         Outcome closes from below). Don't accumulate plan AND outcome.

         **Add an Outcome only when it earns signal** — one of: **synthesis** (emerges from the
         union of subtasks; not in any one subtask's notes), **verification** (non-trivial closure
         of the Goal loop, not a hollow mirror), or **cross-cutting impact** (downstream consequence
         spanning subtasks). Test: would a reviewer lose anything they couldn't derive from subtask
         notes or Goal? No → skip.

         **Granularity:** at most one Outcome per closing cascade, at the deepest parent whose
         scope matches the work carried by this commit. Ancestors that close by cascade take no new
         Outcome.

         See [strategy-task-list-formatting § Goal/Note Lines][strat-tlf] for full pre/post shape.

         **Include:** what changed (key files/symbols when not obvious from the title); decisions worth
         preserving — only when the choice would surprise a reader; cross-references to the commit, ADR, or
         `notes-{name}.md` for deeper context.

         **Exclude:** quality-gate outcomes (the close already implies they passed; metrics like "840/840 tests" are noise);
         per-decision rationale already in the commit body or `notes-{name}.md` (link, don't restate); test-batching /
         sequencing narrative (mention only if deviating from project default); process narration (what was tried,
         debugging steps, mid-task discoveries); forward planning
         (belongs in next task entry or Next Action).

         **Soft cap:** ~3 lines for atomic subtasks, ~6 lines for parent tasks summarizing rolled-up scope.
         Longer content belongs in `notes-{name}.md`, written for [its reader][notes-purpose].

         **Per-subtask outcome content:** the indented description bullet under each subtask shifts from plan
         to outcome at completion. Same shape, no label change — the indent under a closed task already signals
         "what got done." A `_Retired in:_ Phase N` or `_Amended in:_ X.R (An)` detail bullet stays verbatim instead
         of shifting.
       - **Deferred or superseded tasks**: When a task is intentionally skipped, write a brief outcome note explaining
         why (e.g., "Deferred to design unit 3", "Superseded by ADR-011"). Check the note with the increment in item 4
         and report the proposed deferral by ID at the approval stop.
       - **Do not update the meta at this step.** See [DEV-RULES.ARC][dev-rules-arc] § Commit Discipline.
     - **Second**: Verify the task work before the boundary checks below.

     **Segment-verifier scenario (conditional).** A task carrying the `— validate exit criterion at segment scope`
     role suffix closes its segment by running that segment's exit-criterion scenario and recording the outcome as
     its ordinary completion note. A scenario that did not pass is not a completion: leave the task `[ ]`, stop,
     and enter [`amend-design`][amend-design] over the failure — its [entry gate][amend-design-gate] decides what
     the failure changes. When the miss is a timing or performance bound, first take the free rerun in
     [DEV-RULES.ARC][dev-rules-arc] § Quality gate failure; unless a rule the user already gave makes a passing rerun
     the verdict, stop with every result. Never patch it inline, and never hang the corrective work under the
     verifier, which re-runs its scenario to close. The key is the task in hand, never list-wide state.

     **Deferred-review policy for item 4:** When the user explicitly requests continuation through a specific set
     of tasks (e.g., "work through tasks 5.2-5.4 while I'm away"), the mandatory stop between
     those tasks is deferred. The user defines the scope — the agent never self-invokes this.
     The deferral changes only item 4's task-interlock cadence. Delivery-member and design-unit verification methods,
     including any advisory companions they invoke, still fire at their ordinary boundaries.
     Complete only the specified work — write each task's completion note and run the quality request after it, then
     continue without waiting for approval. Leave the completion notes written, quality gates passing, and changes
     uncommitted (user decides commit boundaries when they return). The range's tasks stay open until
     item 5 applies their approved closes and deferrals. The cursor stays on the first open task and the notes carry
     the progress. Under
     `arc.commitInterlock ∈ {on-task-approval, on-workflow}`, deferred review
     safe-accumulates by default — no per-task commit release within the deferred range. See
     [strategy-session-operations][session-ops] § Deferred-Review × Commit-Interlock Release for the explicit
     opt-in syntax.

     **Agent-proposed batch (atomicity-keyed).** A deferred-review scope may also originate from an agent
     _proposal_, not only a user request — without breaking "the agent never self-invokes": the agent
     proposes the scope, the user approves, and that approval is the invocation. At a parent task's entry,
     weigh whether its subtasks form one increment:

     - **Propose batching** when the subtasks will land as **one atomic commit** — one concern decomposed
       for _planning_, not _delivery_; the review boundary should track the commit boundary. Secondary
       signals: shared-artifact rework whose intermediate states are individually incoherent;
       cross-subtask interdependence.
     - **Keep per-leaf** when a subtask carries a design decision needing course-correction before the
       next, or each leaf is independently revertable / shippable.

     When the signals fire, surface a one-line proposal naming the scope ("4.2's subtasks a–d land as one
     commit — review 4.2 as a single increment?") and await approval; on approval, run them as a
     deferred-review batch closing at the parent. The proposal is **signal-gated and fires once per
     parent** — independent subtasks draw none, so there is no per-task approval tax. The default stays
     per-leaf and is never silently widened; the user may **pre-authorize** a standing "batch when it
     makes sense" for zero approvals.

     Stop when the specified scope is complete, or earlier if a stop condition is met:

     - **Must stop:** quality gate failure with neither an auto-fix nor an in-scope fix, blocking dependency
       on another task or external input, unanticipated design decision that needs user input,
       or scope significantly exceeding expectations for the task
     - **Continue with note:** auto-fixable lint issues (fix and note), an in-scope fix (make it, note it on the
       task it serves, and re-run), including one for a confirmed finding from your own review of the unfinished
       work ([DEV-RULES.ARC][dev-rules-arc] § Review finding mutation guard), task taking longer than expected but
       progressing, minor deviation from plan that doesn't change outcomes

     Stop conditions are not suspended by deferred review — a gate failure with neither an auto-fix nor an
     in-scope fix ends the deferred scope early and surfaces the issue to the user.

     An unanticipated design decision enters [`amend-design`][amend-design] at that stop rather than being settled
     inside the increment; its [entry gate][amend-design-gate] returns that the design holds where only the
     derivation was incomplete.

  2. **Coherent unit completion:** If the task you just finished completes a coherent unit of work —
     the last incomplete subtask under a parent, a standalone task that modifies
     cross-cutting code (shared services, middleware, configuration, API contracts), or
     the last task assigned to a delivery member — follow this additional sequence. Note: phase headers are
     organizational groupings, not trackable items — phase completion is implicit when all tasks
     within the phase are complete.

    - **First**: Ensure new code has appropriate test coverage for new or modified logic
    - **Second**: Verify completion before reporting (use pre-report checklist below)

  3. **Delivery-member boundary (conditional):** When this is the last task assigned to a delivery member, run the
     member's criteria walk after the coherent-unit checks and before completing or reporting the task. Record the
     returned evidence as the task's ordinary completion outcome and leave every Success Criteria checkbox unchanged
     for terminal verification. If the report contains an unresolved `[ ]`, dispatch to item 4's unresolved branch;
     otherwise dispatch to its resolved completion branch.

     **A closing task that already carries a preserved boundary report does not re-walk.** For a `_Work:_ none`
     amendment awaiting this verifier, run [validate-criteria's amendment-delta procedure][criteria-deltas] over the
     changed criteria and amendment span; record the bounded delta in this verifier's own evidence, keyed by the
     amendment row id.

     Compose the effective report from the preserved report and its deltas. If any criterion remains `[ ]`, dispatch to
     item 4's unresolved branch; otherwise close with a completion note citing the delta subtask, or the verifier and
     amendment id for a work-free delta, and dispatch to the resolved branch. The key selecting this branch is the
     preserved report on the task being executed, never list-wide state.

     Before a fresh member criteria walk or its first independent reviewer, invoke `arc review changeset resolve -`
     over the bounded member diff, including local edits, using `validate-criteria` § Verification subject for its
     exact coordinates. Dispatch on the resolver's typed state/action pair:

     - `disabled / none`, `below-threshold / continue-review`, or `scope-selected / continue-review` — continue.
     - `consider-chunks / select-review-scope` — render `recommendedActionText`, then apply
       [`review-chunking`][review-chunking]. Select bounded scopes or an explicit capable whole-target route before
       launch; keep the selected criteria and verification rubric unchanged.
     - `delivery-bound / continue-review` — use the bound scopes as seeds, assess this member's attention burden
       under `review-chunking`, and resolve uncovered verification scope before launch.
     - `evidence-unavailable / continue-review`, command failure, or an unsupported result — preserve the diagnostic
       and resolve the missing measurement or scope evidence before launch; never treat it as below threshold.

     Retain the target, state, metrics when supplied, and scope disposition with the criteria evidence. Reuse an
     unchanged exact-subject result. This check leaves the independent companion's offer intact; the committed-span
     check below still closes the member's final span.

     ```yaml
     verification-review:
       scope:
         kind: delivery-member
         criteria: member group in the task list's Success Criteria section
         diff: bounded diff for this member
         reachability: cumulative tree through this member
     ```

     Run [verification-review][verification-review] over that scope, including its [author criteria
     walk][verification-walk] and [independent companion][verification-companion].

     Before advancing beyond the member, close its scale-attention result against the exact committed member span.
     When the closing task's changes do not yet have their approved commit head, defer this scale step through item 4
     and obtain the commit in item 5, then return here before starting the next task. Under
     `arc.commitInterlock: manual`, approval does not authorize delivery-member advancement or the missing commit;
     item 5 stops for the developer's explicit commit invocation. Invoke `arc review changeset resolve -` with the
     member's bounded `{ kind, baseRef, diffBaseSha, headSha }` target and any existing exact-target scope selection.

     - `disabled / none` records the returned exact target, state, and disposition; its typed envelope carries no
       metrics.
     - `below-threshold / continue-review` and `scope-selected / continue-review` record the returned exact target,
       state, metrics, and disposition. Require metrics when the resolver supplies them.
     - `consider-chunks / select-review-scope` renders `recommendedActionText`, then applies the
       [`review-chunking` method][review-chunking]. Record the selected bounded-review route or explicit capable
       whole-target choice before continuing. An unbound coherent member re-cut remains an Owner decision.
     - `evidence-unavailable / continue-review` and every malformed or unsupported result stop before member
       advancement; absence of a measurement is not a below-threshold result.

     Add the result and disposition to the closing task's outcome before advancing: item 5's save persists that edit,
     or, for a closeout deferred past the commit, a save of its own. This completed-span result does not claim later
     work cannot enlarge the member; private materialization performs a fresh exact-target check.

  4. **Report and stop:** Use the resolved completion branch when item 3 does not apply or reports no unresolved
     criterion. Use the unresolved member-report branch only when item 3 returns an unresolved `[ ]`. Then stop
     through the shared interlock.

     The quality request is `arc check increment`. For the task carrying the
     `— validate exit criterion at segment scope` role suffix, use `arc check segment` instead.

     **Unresolved member-report branch:** When item 3 returned an unresolved `[ ]`, leave the closing task `[ ]`.
     Preserve the report as boundary evidence, but do not cascade parent completion or apply the completion-only
     checklist. Run the quality request once after recording the preserved report.
     Report its result with the unresolved criteria and evidence span as the branch's verification status,
     then end with `Member criteria unresolved: <details>. Fix now or amend/defer?`. Do not execute the resolved
     completion branch.

     Every answer — `Fix now`, `amend`, and `defer` alike — enters [`amend-design`][amend-design]; its
     [entry gate][amend-design-gate] decides what the chosen answer changes. Corrective work takes a revision parent of
     its own; it never lands inside the verifier's increment. An amendment with `_Work:_ none` needs no corrective
     parent: the covering verifier records its bounded delta as verification evidence through the preserved-report path
     above. This task closes only on a resolved effective report.

     **Resolved completion branch:** Finalize the task completion and report it through the ordinary task interlock.

     - **First**: Finish the prepared completion or deferral note. When item 3 fired, include the returned criteria
       evidence and span in that outcome.
     - **Quality request**: Run the request once over the final edits, including this completion note.
       Report feedback failures; failed enforcement holds the increment and follows the quality-gate-failure prompt
       below. Re-run after obvious fixes. If the segment request remains red, remove this task's completion note
       alone, leave the segment open, and skip the completion-only checklist. Whichever answer
       the failure prompt receives, it does not close the segment; this gate failure uses the ordinary failure path,
       while a failed verifier scenario still enters `amend-design` as above.
     - **Delivery correction acknowledgment (conditional):** When the delivery continuation returned
       `verification-required`, complete the scoped result, close this task with `arc task close <id>`, since
       delivery has already committed its correction, and invoke its `resumeAction` with only that result added as
       `verification`. Dispatch the returned exact acknowledgment action, re-enter the same continuation, invoke its
       Candidate-renewal authority action and require `status: unchanged`, then re-enter and require the
       retained hosted-review authority action. Any refusal, malformed action, other attestation result, or other
       continuation route stops. Never reconstruct or refresh a locator, and never substitute verification of the whole
       design unit or generic prepublication.
     - **Second**: Verify completion against the pre-report checklist.

     **Pre-Report Checklist** (verify before generating the completion report):

     ```
     - [ ] Quality request completed; enforcement passed and feedback failures reported
     - [ ] Completion note written and description updated to reflect actual work
     - [ ] Member report recorded and Success Criteria unchanged (when item 3 applied)
     - [ ] Prompt's prefix read from the resolved `arc.commitInterlock`: `Proceed` or `Commit and proceed`
     - [ ] Ready to report completion to user
     ```

     - **Third**: **REPORT** completed work to the user with a summary of changes. When this approval would leave only
       the verification task open, a deferred range's or a batch's approval included, show the
       [review terms](#review-terms) with the report.
     - **Fourth**: ⛔ **MANDATORY STOP** - Wait for user approval before proceeding.
       - **The commit waits for the answer:** whatever the commit setting, commit only after the user replies to this
         report. Staging may come first, since some checks read the staged files.
       - **Structured prompt** — end the completion report with `<Prefix> <Target>?`:
           - **Prefix:** `Proceed` (default — `arc.commitInterlock: manual`) or
             `Commit and proceed` (when `arc.commitInterlock ∈ {on-task-approval, on-workflow}`).
           - **Target:** `to the required delivery-member commit` when item 3 awaits an exact commit; otherwise
             `to Task X.Y` (next task in phase) · `to Phase N+1, Task N+1.1` (current task ends the phase) · with a
             private delivery plan, `to prepare-design-unit` (verification complete — execution end). Do not name later
             work while the member scale closeout remains deferred.
       - **Response semantics:** Short affirmative ("y", "yes", "ok") as first word advances.
         Under `Commit and proceed`, the affirmative covers both halves; `y; <redirect>` keeps
         the commit and replaces only the advancement target (handoff, deferred range, and, with a private delivery
         plan, prepare-design-unit are all valid retargets). A redirect that questions just-finished work
         (`y; hold the commit`, `y; revisit X first`) breaks the bundle — pause and ask.
       - **Implied permission:** User approval ("looks good", "proceed") implies permission to
         continue to the next task UNLESS explicitly stated otherwise. Address any stated concerns
         before moving on.

     If any checklist item is unchecked, complete it before reporting. For quality gate failures: fix obvious issues
     (lint, type errors), make an in-scope fix ([DEV-RULES.ARC][dev-rules-arc] § Quality gate failure), and re-run.
     Diagnose any other failure before posing it, then end the completion report with
     `Quality gates failed: <details>. <cause>. Fix now or defer? (fix / defer)`. If diagnosis reaches no cause, say
     so and ask for direction.

> [!IMPORTANT]
> `task-interlock`: Stop after reporting task completion. Surface verification status and await
> approval before advancing.

  5. Await user instructions on how to proceed. User may choose to commit changes or request modifications. After
     approval, omit tasks item 4 already closed from subsequent close calls.

     **Approved deferrals.** Run `arc task defer <id>` for each approved skip. Exclude deferred IDs from all close
     calls for the batch. If the increment contains only deferrals or tasks already closed, go directly to the save
     below.

     **Approved completions.** Close each approved completion whose work changed no tracked file with
     `arc task close <ids> --state-only`, naming those IDs, and leave them out of every commit's close. When no approved
     completion remains, go directly to the save below. When the rest of the increment needs a commit, follow the commit
     interlock. Under `arc.commitInterlock: manual`, committing remains an explicit user-invoked action. Under
     `on-task-approval` (or `on-workflow`, which subsumes it), the commit-interlock releases on task approval per
     [Configurability Architecture Strategy][config-arch] § Session interlocks. Invoke the
     [arc-commit skill][arc-commit-skill] for its simple-vs-complex path decision and format methods.

     **The commit closes the task.** Where `taskCommit` routes to the wrapper, commit with `arc release commit --close`,
     which commits and then closes the cursor's task. Name the IDs (`--close=<ids>`) for a deferred range, a batched
     parent, or a noncursor task. Name only the approved completions the commit carries if the batch included any
     deferrals or state-only closes. Put the flag on a split's last commit when using default capture. Default capture
     records every commit on the branch that no task has captured yet, so use it only when those are exactly this
     increment's commits; when an earlier commit, such as an incidental one, is still uncaptured, commit without the
     flag and run `arc task close <ids> --commit <sha>` for each commit the tasks own. On the raw route, close right
     after the commit the same way: `arc task close <ids>` when default capture fits, `--commit <sha>` otherwise. Follow
     the complex path's capture instructions when it applies. When the wrapper's commit lands and its close fails, retry
     only the `arc task close <ids>` it names. When a close lists earlier commits it took, or a commit another task also
     holds, and one is not these tasks' work, remove it with `arc task uncapture <ids> --commit <sha>`. Capture it to a
     closed task with `arc task close <its task> --commit <sha>`. For an open task, name it with `--commit` when that
     task closes, since default capture now skips it. Then save the increment's state:

     ```bash
     arc save
     ```

     If close or save refuses, surface the condition and apply the reported remedy. Continue when the remedy completes
     that step or the command succeeds on retry. A successful save can still leave a file's edit unstored, so inspect
     `arc status --json` after it. Require a ready projection with no `files` or `copies` entries for the task list or
     any notes edited in the increment, and no unresolved ARC conflict blocks in those files. Report outstanding
     conditions, finish pending edits, and apply any reported remedies. Recover the intended edits from each aside copy
     before removing it. Resolve conflict blocks in place and remove their markers and any resolve-by-hand line. Then
     repeat the save and the status check; the step is complete only when the task list's edit is stored.

     A deferred delivery-member scale closeout is the bounded exception to ordinary advancement. In manual mode, stop
     for the explicit commit invocation. In an auto-fire mode, commit on approval. After that commit lands, return to
     item 3, record the scale result and disposition, and run `arc check increment`. Report feedback failures and
     handle failed enforcement as in item 4. Once enforcement passes, save with `arc save` and start the bundle's named
     target without re-prompting. Complexity criteria still bump to manual-with-prompt.

     **Atomicity check (before staging):** Do all changes serve one logical concern? When in
     doubt, split and ask. See [Commit Discipline][dev-rules-arc].

## Crash Recovery

On session resume after a suspected agent crash mid-cascade, run the recovery scan. Read the meta's `**Next Action:**`
workflow-step pointer and session-init's freshness note, which lists each change to the design unit's records and its
cohort's record since the handoff's state version with the verb that wrote it (a record created and removed in between
is not listed); list the state edited since the last save with `arc selection --changed`; and read the commits no task
has closed yet, `arc locus --json`'s `active.context.unclosedTaskCommits`. Then inspect `git status --porcelain`,
`git diff --cached --stat`, and recent commits (`git log --oneline -n 10`). Surface any mismatch between the workflow
pointer, the state, staged changes, and commit history, and prompt the user to continue the interrupted cascade or roll
it back.

On continue, reconcile the listed SHAs with the approved task IDs and commit plan. Resume the remaining commits of an
unfinished split before closing its tasks. Once the planned final commit for those tasks is confirmed, run
`arc task close <ids>` with the approved completion IDs. If the default capture set differs from the plan, supply
each task's matching `--commit <sha>` arguments in a separate close. If you cannot establish the approved scope,
leave the tasks open and recover it from the previous approval or ask the user to confirm it before retrying the
close. Full per-mode recovery procedures live in [Session Operations Strategy][session-ops] § Failure-Mode Recovery.

## Review Terms

The last implementation approval of a design unit with no private delivery plan shows how its review will run. The terms
are project policy as it should apply, subject to what can run when review starts. They add no question. The reads they
describe, those of approved fixes included, run without another ask, and the terms come back to the user only where
review would leave them. From `arc config status --json` and the change itself, state:

- **Sources:** `review.standard_sources`, in its order, or that code review is off.
- **Reads:** the criteria read, which runs by default, and the code read when a source is configured. Both read the
  finished head before publication. When a hosted source is first in the order or the only one, the code read runs on
  the pull request instead.
- **Routing:** apply [`classify-review-risk`][classify-review-risk] to the whole change. It takes `full-final` when it
  is sensitive or reaches a surface that is not ordinary: design authority, constitutional, derived content that can't
  be verified, or one whose authority is unknown. It takes `incremental` otherwise. Under either, the lane ends when its
  last complete code pass found nothing critical or major and its fixes read clean. Short of that, `incremental` can
  also close on clean local reads of the fixes, while `full-final` needs another complete pass or an accepted stop.
- **Fixes:** each approved fix gets a fresh read where its change calls for one, from a local source that can run.
  Without one, that is a complete pass on the pull request or an accepted stop.
- **Ceiling:** `review.standard_max_passes` complete code passes. Local reads of fixes do not count toward it, and going
  past it is the user's choice.

## Verification Phase

Every task list ends with a verification phase — a single task that points to the
verification workflow. Load the workflow and follow it; the task description is a pointer,
not a standalone instruction.

**→ [verify-design-unit.md](design-unit-lifecycle/verify-design-unit.md)** ← Load and follow for the verification task

That workflow sets the task's stops and its close in place of the completion protocol above. With no private delivery
plan, the task stays open through the reads and their fixes and closes at the publication ask.

## Next Step

With no private delivery plan, the last implementation task leads to the verification task, and its workflow runs through
the publication ask. Once publication is claimed, continue in
[`integrate-design-unit.md`](design-unit-lifecycle/integrate-design-unit.md), which also takes over after a task done
while the design unit is already `Integrating`.

**With a private delivery plan:** When all tasks are marked complete and the verification phase has passed, proceed to
Candidate preparation:

**→ [prepare-design-unit.md](design-unit-lifecycle/prepare-design-unit.md)** — Private review, convergence, and the
publication transition. Public integration follows through `integrate-design-unit.md` after `arc publish`.

## Incidental Work Management

When work surfaces mid-task that should be fixed, route it by urgency × isolation — fix inline (same concern), message
a live design unit's session (its concern), run an Errand (work outside the design unit), or capture through `arc-inbox`
for later. See [DEV-RULES.ARC][dev-rules-arc] § Discovered Work Routing for the full decision table: the
atomic-vs-multi-step call, capture routing, and where captures drain.

### Atomic Task Completion

An atomic task from an inbox runs as an Errand, and closing the Errand with `arc errand close <slug>` completes it.
Under full protection, the close archives the Errand's description, which holds the entry its start took from the
inbox. Under partial protection, leave the version-bound origin entry unmarked and in its inbox until close. The close
removes it by ID and version, reporting if another session already removed it. Take the next execution offer from
the first eligible entry in the person's Errand queue.

### Incidental Commit Discipline

Off-workflow / incidental commits follow the review-increment invariant ([DEV-RULES.ARC][dev-rules-arc]
§ Review-Increment Invariant): surface what landed (file list, summary, or diff
sample), then end with the structured prompt — `Commit and proceed to <next-target>?`
(releasing) or `Proceed?` (manual). The affirmative covers both work AND commit.
Informal mid-discussion approval ("ok", "looks good") does not release commit.

## Task List Maintenance

### Session-Scoped Tracking vs Task List Files

Ephemeral task tracking tools (e.g., TodoWrite) are **not a substitute for task list markdown
updates**. Always update the task list file before reporting completion.

### Updating Task Lists

- Add new tasks as they emerge during work
- Track file changes via git (no need to manually maintain file lists)

---

[config-arch]: ../../../reference/strategies/arc/strategy-configurability-architecture.md
[dev-rules-arc]: ../../../system/rules/DEV-RULES.ARC.md
[arc-methods-ts]: ../../methods/testing-standards.md
[arc-methods-it]: ../../methods/issue-triage.md
[verification-review]: ../../methods/verification-review.md
[verification-walk]: ../../methods/verification-review.md#author-criteria-walk
[verification-companion]: ../../methods/verification-review.md#independent-companion
[criteria-deltas]: ../../methods/validate-criteria.md#amendment-deltas
[review-chunking]: ../../methods/review-chunking.md
[classify-review-risk]: ../../methods/classify-review-risk.md
[verify-design-unit]: design-unit-lifecycle/verify-design-unit.md
[arc-commit-skill]: ../../.internal/skills/arc-commit/SKILL.md
[session-ops]: ../../../reference/strategies/arc/strategy-session-operations.md
[strat-tlf]: ../../../reference/strategies/arc/strategy-task-list-formatting.md
[amend-design]: supplemental/amend-design.md
[amend-design-gate]: supplemental/amend-design.md#entry-gate
[notes-purpose]: ../../methods/planning-review.md#the-design-units-notes
