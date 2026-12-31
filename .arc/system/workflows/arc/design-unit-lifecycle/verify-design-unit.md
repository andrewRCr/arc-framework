---
purpose: Verify a completed design unit and, when it has no delivery plan, settle its reviews and publish it.
audience: agent
arc:
  methods:
    - code-review
    - verification-review
    - commit-footer
    - review-chunking
    - route-discovered-work
    - classify-review-risk
---

# Workflow: Verify Completion

Every task list ends with a verification phase containing a single task that points here. Delivery-member closing tasks
fire criteria validation as member-scope verification tasks without loading this workflow. They remain distinct from the
sole terminal design-unit verification task. The terminal task description is intentionally thin — this workflow is the
authoritative protocol.

Steps 1 and 2 serve every design unit. The task list decides what follows:

- **No Delivery Plan.** The design unit is a _singleton_: it lands as one pull request. Steps 4–6 compose its notes,
  settle the reviews it owes before publication, and publish it. The verification task stays open through those reviews
  and their fixes, and closes at the publication ask. [integrate-design-unit][integrate-design-unit] starts once
  publication is claimed. A singleton has no Candidate, so never attest one.
- **A Delivery Plan.** Step 3 writes the single verification task's [verification record](#verification-record), closes
  the task, and attests the Candidate. [prepare-design-unit][prepare-design-unit] then takes its private review and
  publication.

**Resuming a singleton.** Nothing prints the step, so take it from `integrationBoundary.locus` in
`arc status {name} --json`:

- **None yet:** Step 1.
- **`review-pending`:** Step 5's command, which says what review is owed. A design unit reopened with no task starts
  here too. After a reopened task, the rework needs verifying first, although the verification task is already closed:
  run Steps 1 and 2 over the new head, Step 4 where the rework changed what ships, then Step 5. Do the same with Step 2
  when the command still asks for the first launch.
- **`publication-ready`:** Step 5's command again, then the ask in Step 6. After a reopen, publication is always asked
  again.
- **`publication-claimed`:** [integrate-design-unit][integrate-design-unit].

A criteria result lost before it was recorded can't be recovered: run that read again under the launch that admitted it.
The code read's recorded result stands.

Pass `--json`, where it is offered, to every review and landing command whose fields a step reads, retries and printed
commands included. [Following a printed step][code-printed-step] says how to run what a result names. Save each result
as it arrives: the landing report takes its measures from them.

## Step 1 — Clean, Check the Work, and Run the Merge Quality Gate

Run `arc inbox personal --target {name} --json` for every capture that still names this design unit, and
`arc inbox <list> --json` for its inbound list, where `<list>` is `{name}`, or the design unit's UID when `{name}` is
`personal` or `project`; `--target` always takes `{name}`. The personal listing is empty when it reports `clear`, and
the inbound one when it reports `listed` and `pending.count` is zero. On a failed or refused listing, surface the
diagnostic and apply its reported remedy. If the remedy completes the listing, use its result to establish whether
entries remain. Otherwise rerun the listing after repair. Route named captures and pending inbound entries through the
Owner's pass below before cleanup. With a Delivery Plan, then list both again and require them empty. On a singleton,
Step 5's launch checks that itself.

**Method fire-point** · [`route-discovered-work`][route-discovered-work]:

```yaml
route-discovered-work:
  entry: each inbound entry, and each listed capture
  door: owner's planning pass
  host: this design unit
```

On confirmation, carry out each outcome; no outcome holds the capture in this design unit. A capture that folds here
moves into the inbound list first, with `arc route` at its listed version; if that is refused, fold nothing from it and
list again, or take the binding's step for queued entries when the code is `entry-queued`. After the moves, list each
moved entry again, since a move gives it a new version, and take back to the pass any that no longer says what was
decided. Every other entry keeps the version it was decided at. A `fold` enters [`amend-design`][amend-design] over the
entry. When it changes the spec's scope or technical choices, rerun [create-spec's alignment checks][create-spec-rerun]
before it is saved. Any work it adds returns to the task loop before verification resumes. Before removing anything,
record each rejection or dismissal, with its reason, in the verification record's `_Captures:_` category, save it with
`arc save`, and confirm the edit is stored with the `arc status --json` check Step 3 describes. Then remove each entry
the pass settled here, whether folded, rejected, or dismissed, with
`arc entry remove <id> --from <personal | list> --expected-version <version> --as <kind> --reason <text>`, taking the ID
and version from its listed row and the kind and reason from its outcome. An entry that moved elsewhere has already left
its list. An entry approved as an Errand for later goes where the binding's capture vehicles say, and an inbound entry
whose home is undecided again moves by its ID to the personal inbox. A capture of that second kind stays there and drops
this unit's name, with `arc entry edit <id> --in personal --expected-version <version> --clear WU_Target`. A refused
removal or edit means the entry changed or left: refresh the listing and settle what it says now. With a Delivery Plan,
list both again as above.

Then clean the design-unit content, before anything is sized, reviewed, or attested:

- If `notes-{name}.md` exists, it stays with the design unit through its archive: follow [`clean-design-unit.md`][clean]
  `§ Notes File Consolidation` unless it is already reference-ready.
- Apply [`clean-design-unit.md`][clean] `§ Task List Temporal-Noise Pass` when the task list carries temporal markers,
  ad-hoc inline status, or accumulated scratchpad content.

Run [code-review's author check][code-author-check] over the aggregate diff before the merge gate below. With a Delivery
Plan, its approved fixes must land before this verification's evidence is gathered. On a singleton the task is still
open, so fix an in-scope finding in place, with no approval round of its own ([DEV-RULES.ARC][dev-rules-arc] § Review
finding mutation guard); the approval at the end of this step covers its commit. Bring a finding you would not fix, or
one that reaches past the unit's scope, to the next ask.

When the task list carries a Delivery Plan, inspect every member-close scale-attention result before the terminal
merge quality gate. Each completed member must record the resolver's exact target, state, and disposition, plus metrics
when the resolver supplies them. A `disabled / none` result is complete without metrics because its typed envelope
carries none. A `consider-chunks / select-review-scope` result is resolved only by a selected bounded-review route or an
explicit capable whole-target choice under the [`review-chunking` method][review-chunking]. Missing evidence, an
unresolved attention result, or an unbound member re-cut stops and returns to the delivery-member boundary in
[`process-task-loop.md`][process-task-loop]. Member-close evidence covers its completed span only; it never replaces the
exact post-materialization recheck.

With a Delivery Plan, request `arc check gate merge --force` before the final local attestation. On a singleton, run
`arc check gate merge`. Never force it: a pass already recorded for the same content counts.

**A singleton whose verification changed tracked files,** the author check's fixes included, commits them now, since the
reads need a committed head:

> [!IMPORTANT]
> `task-interlock`: Stop only when this step changed tracked files. Show the changes and the checks that passed, and use
> the [task loop's structured completion prompt][process-task-loop] with `to the reviews` as the target. Await approval
> before committing.

After approval, commit by the task loop's `taskCommit` route without its `--close`, so the task stays open. Keep each
commit's SHA for Step 6. Otherwise verification adds no stop here.

## Step 2 — Validate Success Criteria at Design-Unit Scope

**Size the change before the criteria walk.** `arc review changeset resolve -` measures it, and always prints JSON.

On a singleton, size the committed head. The command works out the head and the merge base itself:

```json
{"schemaVersion": 1, "forLaunch": true}
```

Keep `payload.sizedAt` for Step 5's launch. It binds the head, the task list and the design, and the launch refuses it
once one of them changes, so finish those edits first. At `consider-chunks / select-review-scope`, render
`recommendedActionText` and choose the scope by [`review-chunking`][review-chunking]. Resolve a measurement it could not
make before the launch. Every other result continues.

With a Delivery Plan, size the complete design-unit diff before the criteria walk or its first independent reviewer,
including local edits, using `validate-criteria` § Verification subject for its exact coordinates. Dispatch on the
resolver's typed state/action pair:

- `disabled / none`, `below-threshold / continue-review`, or `scope-selected / continue-review` — continue.
- `consider-chunks / select-review-scope` — render `recommendedActionText`, then apply
  [`review-chunking`][review-chunking]. Select bounded scopes or an explicit capable whole-target route before launch.
  Keep the selected criteria and verification rubric unchanged.
- `delivery-bound / continue-review` — use the bound member scopes as seeds, assess the selected member or seam's
  attention burden under `review-chunking`, and resolve any uncovered verification scope before launch.
- `evidence-unavailable / continue-review`, command failure, or an unsupported result — preserve the diagnostic and
  resolve the missing measurement or scope evidence before launch; never treat it as below threshold.

Retain the returned target, state, metrics when supplied, and scope disposition with the criteria report. Reuse an
unchanged exact-subject result. This check creates no review evidence and leaves the independent companion's offer
intact; the committed member-close and post-materialization checks retain their own boundaries.

Inspect the task list for a Delivery Plan, then run the criteria walk at design-unit scope with exactly one of these
criteria shapes.

Without a Delivery Plan:

```yaml
verification-review:
  scope:
    kind: design-unit
    criteria: task list's complete flat Success Criteria section
    diff: complete design-unit diff
    reachability: complete design-unit tree
```

With a Delivery Plan:

```yaml
verification-review:
  scope:
    kind: design-unit
    criteria:
      member-groups: recorded delivery-member criteria reports
      seams: task list's Cross-member seams group
    diff: complete design-unit diff
    reachability: complete design-unit tree
```

With a Delivery Plan, run [verification-review][verification-review] over the selected scope, including its [author
criteria walk][verification-walk] and [independent companion][verification-companion]. On a singleton, run only the
author criteria walk. It gives each criterion a mark, one evidence pointer and any named deviation, with no report in
prose. Offer no companion: Step 5's launch admits the independent criteria read.

Mark each criterion in the task list's Success Criteria section (see [task-list-formatting
strategy][task-list-formatting] § Success Criteria Section for format) using the three-state model. On a singleton,
write the marks there after Step 5's launch records them, since the sizing binds the task list as it was. Change only
the checkboxes, since the launch knows each criterion by its text; a note goes in the mark's `deviation` and the
[verification record](#verification-record) instead.

- `[x]` — **Met.** Criterion satisfied as planned, or addressed differently (add a
  **Deviation** note).
- `[~]` — **Superseded.** Intentionally dropped, deferred, or made irrelevant by a design
  decision during implementation (add a **Superseded** note).
- `[ ]` — **Not met.** A genuine gap that needs discussion before the work is complete.

If the combined report contains any `[ ]` criterion, stop. Leave the terminal design-unit verification task incomplete
and do not enter Step 3 or launch a review until the gap is fixed, deliberately superseded (including an approved
deferral), or otherwise resolved; then rerun the criteria walk against the current design-unit subject.

Enter [`amend-design`][amend-design] over the gap at that stop; its [entry gate][amend-design-gate] decides what
the gap changes, and the corrective work takes a revision parent of its own rather than being patched in here. The
rerun above is what closes it.

**Criterion text is immutable.** Never rewrite a criterion to match what was built. The
original text preserves intent; annotations capture reality.

**Key convention:** Success criteria are only marked during this verification phase, not during implementation.
Implementation tasks get checked as work progresses; success criteria get checked when this walk holds them against
implementation evidence.

Before closing the criteria pass, verify delivery integrity:

- At least one executable check fails when the composed system misses the design unit's top-level intent. If proof
  is possible only after deployment, record the forcing event and owning follow-on design unit explicitly.
- Present-tense architecture and completion claims distinguish implemented behavior from behavior proven live.
- Every deferred part of original intent has a correctly classified, sufficiently specified owner; essential
  unproven intent never rests on an assumed Errand or an unowned note.

## Step 3 — Attest the Candidate

Only for a design unit with a Delivery Plan. A singleton goes to Step 4.

Complete the verification task's success-criteria marks and its verification record, run `arc check increment`, and save
them with `arc save`. A successful save can still leave a file's edit unstored, so inspect `arc status --json` after it.
Require a ready projection with no `files` or `copies` entries for the task list, and no unresolved ARC conflict blocks
in it. Report outstanding conditions and apply any reported remedies, then repeat the save and the status check; the
record counts as saved only when the task list's edit is stored.

> [!IMPORTANT]
> `task-interlock`: Stop after saving the checked verification record. Present the verification report and use
> the [task loop's structured completion prompt][process-task-loop] with `to prepare-design-unit` as the target.
> Await Owner approval before closing the task.

After approval, run `arc task close <id> --state-only` when verification left no tracked change. When verification
changed tracked files, follow the task loop's configured closing-commit route (`arc release commit --close`,
`taskCommit`).

After task closure succeeds, run `arc attest {name} --json`. It attests the staged subject as a Candidate, leaves
lifecycle `State` unchanged, and returns the typed pre-publication locus. It requires the canonical task list to
be readable, structurally valid, and closed with `no-open-task`. An open, missing, unbound, unreadable, or malformed
task list refuses before Candidate authority is written. It also refuses while verified reviewable content is absent
from the staged subject, naming what is missing. A repeated invocation over the same subject is a no-op.

After successful attestation, check for a staged change to the review copy when spec tracking is enabled, even when
`designExport` is absent. Use its reported path when present or the exact spec export path shown below.

```bash
git diff --cached --name-only HEAD -- .arc/specs/{name}/spec-{name}.md
```

Require a successful diff. If it lists the copy, commit only that path. If the index matches HEAD for the copy,
continue directly to Candidate preparation.

> [!CAUTION]
> `commit-interlock` release — commit as `workflowCommit`:

```text
chore(arc): export the review copy of spec-{name}

Context: meta-{name}.md (prepublication)
```

Dispatch only on the typed result. `attested` and `unchanged` complete the review-copy check above before Candidate
preparation. At this closeout point, `blocked / establish-new-root` follows freshly completed Steps 1 and 2 plus
structural task-list closure. For that result, execute its exact `continuation.argv`, then require
`attested / re-root` and complete the same review-copy check. A missing or malformed continuation, any other action
or result, or a blocked result reached without fresh full verification stops. Use only the supplied re-root command.

This Step 3 invocation is the initial Candidate attestation or an explicitly requested new root. A later convergence
attestation belongs to `prepare-design-unit`.

## Step 4 — Release notes and completion notes

A singleton composes both here, before its reviews, so a clean landing writes nothing after them. A design unit with a
Delivery Plan composes both after its reviews, where [integrate-design-unit][integrate-design-unit] says. Every later
update follows the same rules.

### Alignment checks

Run these first when the criteria walk named a deviation, a supersession or a deferral, and when a fix after publication
changes a shipped outcome or adds a deferral. With a Delivery Plan, always run them. Otherwise go to the release notes.

Read the named design unit's `**Design:**` field with `arc view meta --for {name}`. Locate its projection using
`arc view meta --for {name} --path`, then confirm that every declared spec file is readable beside that meta.
Require `spec-{name}.md` for a single spec or both `spec-{name}-prd.md` and `spec-{name}-rfc.md` for a layered
design. If the declaration is incomplete or a file is missing or unreadable, stop and name the missing or
unreadable part. Restore the declared design in the design unit's projection, then repeat this check.

Bind alignment and composition to the design unit's complete change set, completed task outcomes, spec intent and
non-goals, success-criteria disposition, and verification evidence. Both checks are soft; they rarely block if
[`create-spec.md`][create-spec]'s alignment checks passed. Stop on material disagreement with the scope that ships;
correct the source of truth before recomposing.

- **PROJECT-PRD.** Always evaluated. Surface conflicts between that scope and PROJECT-PRD Principles / Out of Scope.
- **TECHNICAL-OVERVIEW.** Fires only when the PRD touched technical surfaces (tech stack, architecture, runtime,
  dependencies, infrastructure), whatever the PROJECT-PRD check found.

### Release notes

Compose a public entry into the meta's archive-phase `## Release Notes Entry` section. Describe only shipped
reader/operator-visible outcomes supported by the exact diff. Never include design-unit names or slugs, task or phase
references, branches, roadmap pointers, internal review or provider machinery, other internal development jargon, or
planned-but-unshipped work. Publicly supported review concepts and configuration may be named when they are the shipped
outcome.

Write one summary paragraph, then `### <Category>` headings for nonempty categories in this order: Added, Changed,
Removed, Fixed, Infrastructure, Deprecated, Security. Start one or more list items with a dash and one space under each
heading; indent continuation lines at least two spaces. Use Infrastructure only for an externally meaningful operational
change. An optional `### Breaking Changes` heading comes last and names the affected stability contract and required
migration. For example:

```markdown
## Release Notes Entry

The CLI now gives clearer guidance when an operation needs a retry.

### Added

- A status command that reports the current operation.

### Fixed

- Retry instructions retain the selected target.
  A changed target requires a fresh decision.
```

Omit the entire section when nothing reader/operator-visible ships; otherwise size it to what shipped.

### Completion notes

A singleton owes Completion Notes when the criteria walk named a deviation, a supersession or a deferral, or a fix after
publication changed a shipped outcome or added a deferral. Without one they are optional: the archive reads the criteria
marks and the pull request's description. A design unit with a Delivery Plan always has them.

Compose them as narrative into the meta's archive-phase `## Completion Notes` section. Distinguish delivered scope,
material deviations or supersessions, and verified evidence. Synthesize the result; never repeat the task list's
verbatim record or git history. Size it to what there is to say.

Then request `arc check increment`, stop on failure, and save both sections with `arc save`.

## Step 5 — Settle the reviews

**Enter.** On the design unit's branch, write your judgments to two files outside the checkout:

- The change set: `changeSetState: "known"` with `contentKind`, `reviewRisk`, `changeDeterminacy`, `ownership` and
  `surfaceAuthority`. The repository cannot read these five. One left out routes as unestablished.
- The lane: `{"standard": {"scopeMode": "whole-target"}}`, or `chunked` where Step 2 chose chunks. Add
  `invocation: { mode: "force", sourceId: "<source-id>" }` only for a source the Owner chose.

**Method fire-point** · [`classify-review-risk`][classify-review-risk]: Load and apply it to set `reviewRisk`.

```bash
arc review pre-publication {name} --self-review settled --change-set <file> --lanes <file> --json
```

Leave out `--self-review settled` when the author check is inactive. Then follow each printed step. Keep this command's
`retry`: every step below returns through it, and it replays these judgments. When a judgment changes, enter with new
files instead.

**Launch with the walk.** The first step prepares the code read or records the launch by itself. Give either one the
sizing and the marks:

```json
{"locus": "Success Criteria > 1", "state": "[x]", "evidence": "<one pointer>", "deviation": null}
```

The launch records the marks and admits both reads. Then write the marks into the task list. When a configured reader
cannot run, only you know it: record the launch yourself with `arc review launch - --json`, adding
`localCodeReaderUnavailable: true`, `criteriaReaderUnavailable: true`, or both. A missing reader never means review is
off. A routed code read that no reader can run ends only in [an accepted stop][code-stop-line].

**Run both reads together,** at that head, each in a fresh context with its own brief, result and count:

- The code read follows [code-review's local operation][code-local-operation]. When its source reads on the pull
  request, it is owed there after publication, and only the criteria read runs here.
- The criteria read follows the [independent companion][verification-companion]'s brief, with no offer. Give it the
  design the launch or the prepared read returned, both parts of a layered one. Only a missing reader skips it; the ask
  then says that only the walk verified the criteria.

**Ask once for the look.** When both have returned, put everything they leave to decide to the Owner in one [findings
round][code-findings-round], with any finding the author check left for the Owner. When neither leaves anything, there
is no ask here: return through `retry`, and send the clean criteria result with the command the refusal names.

**Fix.** Make only the approved repairs. Run `arc check increment` first when one includes authored text the checks
read, commit them by the round's release without closing the verification task, and keep each SHA. The printed
`arc check new-head` is the round's check of the fixed head. Run the read each fix gets, at the fixed head. Nothing is
pushed before publication. A fix that changes what ships updates Step 4's notes.

### Mark the criteria again after a fix

A fix, or any other change that got a read, leaves the marks standing for the earlier head, and every criterion is owed
a new one once the change's reads are done. A code fix the comparison carries gets no read and keeps the marks. The
result each ask reads says so with `landingReads.criteriaMarksOwed`, and a launch may say it sooner, with
`criteriaMarks` at `re-mark-after-read` or `re-mark-required`. Where the head still needs a launch to record a read that
no reader can run, make that launch first. Size the current head, walk every criterion again, and record the walk with
`arc review launch - --json`:

```json
{"schemaVersion": 1, "purpose": "marks-only", "sizedAt": "<payload.sizedAt>", "marks": ["<one for each criterion>"]}
```

- Record it as soon as the reads it follows have their results recorded, before you return for the publication ask.
- A criteria fix's clean read is recorded only by publication. Show the new marks at the ask, and record them once
  publication is claimed, before the push.
- Where an accepted stop took the fixes, keep the earlier marks, and say at the ask that they are unconfirmed.

A criterion that is now `[ ]` stops as in Step 2.

### When the base conflicts first

This holds until the first push, a resumed one included. When a result says the base must be reconciled, follow its
remedy and never rebase. A conflict resolved by hand goes to the Owner before its commit: show the resolution, and each
alternative you set aside with why it is strictly worse. After the approved commit, request
`arc check new-head --from <pre-merge head> --json` and run Step 5's command again. It says whether the merge is owed a
read, which comes before the push where a local source can read it. A publication approval given earlier does not cover
the new head: ask again as in Step 6. Once publication is claimed the command names the push instead, and that push
waits for the answer.

## Step 6 — Publish

`act-ready / publish` means the reviews are settled. Finish the [verification record](#verification-record), request
`arc check increment`, and save it with Step 3's save and status check before you ask.

> [!IMPORTANT]
> `workflow-interlock`: Stop before publication. Show the design unit and its head; from `landingReads`, each
> criterion's mark, evidence and deviation, whether every criterion is owed a new mark, and each read's result, its
> state where it has none, its reason for being skipped, or that the code read is still owed on the pull request; the
> composed notes; and the `Active → Integrating` transition. Use `code.earlierDesign` to say when the standing code
> review was given an earlier design and report what is known about the pull-request copy. Name each review `closure`
> lists in `retired`, and each approved set of fixes in `skippedCodeFixReads`, whose own read was skipped, with its
> reason. Say that approval closes the verification task. Close with `Approve publication?` and await approval.

The Owner may choose another complete pass instead. Enter Step 5's command again with the lane file's
`standard.additionalPassAuthorization` set to `headSha`, `precedingProducerId` from `closure.creditedLook.producerId`,
`completedPasses` and `nextPass`, which is one more or the number a refusal names. After an accepted stop that no read
followed there is no `creditedLook`: give
`basis: { "kind": "accepted-stop", "decisionKey": <closure.acceptedStop.decisionKey> }` in place of
`precedingProducerId`. Give any clean criteria result not yet recorded in the same call, through `--criteria-result -`.
That is not an approval to publish.

**On approval,** finish the verification task and publish:

1. **Close the task,** unless the printed publish takes `--criteria-result`, which closes it. Where
   `verificationTask.closeArgv` is present, run `arc task close <id> --commit <sha>` with every commit this workflow
   made for the task, or the printed `--state-only` close when it made none. Where `verificationTask` reports the task
   missing or unavailable, follow its `repair`.
2. **Run the printed `arc publish`.** Where it takes a criteria result, add `approval.approvedBy` and
   `approval.approvedAt`.
3. **Capture the remaining commits.** When the publish closed the task, or it was closed before this workflow ran, run
   the `arc task close <id> --commit <sha>` form for the commits this workflow made. Capture each commit once, however
   often publication is retried.

Read `status`, since a stop can exit 0. `commit-required` means the review copy of the design is staged and publication
is not claimed, as it is wherever the project's commit interlock is not `on-workflow`:

> [!CAUTION]
> `commit-interlock` release — run the printed `continuation`, which commits that one path as `workflowCommit`.

Then run the printed `retry`. `reconcile-pending` needs a correction, checked with `arc check increment` and saved
before the rerun, or the Owner's direction to keep every advisory with `--allow-advisories`. Any other result that is
not `published` or `unchanged` names its remedy.

`published` and `unchanged` claim publication. Record any walk still [owed after a criteria
fix](#mark-the-criteria-again-after-a-fix), then load [integrate-design-unit][integrate-design-unit]. Its Step 1 opens
the pull request and makes the first push; do not push from here.

## Verification Record

Before closing the verification task, write a verification record that makes the task self-documenting — a reader
of the archived task list should understand what was verified without loading this workflow. The verification task
uses italic descriptor bullets in lieu of the single `_Outcome:_` rule (per
[strategy-task-list-formatting § Goal/Note Lines][task-list-formatting] — verification-task exception). Cover both of
the first two, and the third when Step 1 rejected or dismissed a capture:

- _Quality gates:_ what ran and the outcome (e.g., "md lint, code lint, typecheck,
  42 tests, build — all passed")
- _Success criteria:_ summary disposition (e.g., "8 criteria: 7 met, 1 superseded
  with annotation")
- _Captures:_ each capture Step 1 rejected or dismissed, with its reason

Name each check by what the session that ran it did, using [source-grounding][source-grounding]'s runner labels. A
session that did not work on the change is not its author, whoever is accountable for it.

---

[verification-review]: ../../../methods/verification-review.md
[verification-walk]: ../../../methods/verification-review.md#author-criteria-walk
[verification-companion]: ../../../methods/verification-review.md#independent-companion
[task-list-formatting]: ../../../../reference/strategies/arc/strategy-task-list-formatting.md
[clean]: ../supplemental/clean-design-unit.md
[review-chunking]: ../../../methods/review-chunking.md
[route-discovered-work]: ../../../methods/route-discovered-work.md
[classify-review-risk]: ../../../methods/classify-review-risk.md
[source-grounding]: ../../../methods/source-grounding.md#runner
[dev-rules-arc]: ../../../rules/DEV-RULES.ARC.md
[create-spec]: ../create-spec.md
[create-spec-rerun]: ../create-spec.md#rerun-on-amendment
[prepare-design-unit]: prepare-design-unit.md
[integrate-design-unit]: integrate-design-unit.md
[amend-design]: ../supplemental/amend-design.md
[amend-design-gate]: ../supplemental/amend-design.md#entry-gate
[process-task-loop]: ../process-task-loop.md

[code-author-check]: ../../../methods/code-review.md#author-check
[code-printed-step]: ../../../methods/code-review.md#following-a-printed-step
[code-local-operation]: ../../../methods/code-review.md#local-operation
[code-findings-round]: ../../../methods/code-review.md#findings-round
[code-stop-line]: ../../../methods/code-review.md#stop-line
