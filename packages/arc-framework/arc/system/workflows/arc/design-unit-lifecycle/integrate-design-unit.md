---
purpose: Integrate a published design unit — push, change request, review on it,
  checkpoint, merge, archive, and cleanup.
audience: agent
arc:
  methods:
    - code-review
    - review-chunking
    - commit-footer
    - pull-request-format
---

# Workflow: Integrate Design Unit

Integrate a publicly scheduled design unit through the single merge-to-main moment. It starts from a claimed
publication: it opens the change request, settles the reviews owed there, checkpoints, merges, archives, and cleans up.

**When to use:** `arc view meta` shows `**State:** Integrating`, or a shipped candidate still has an incomplete merge
tail.

> [!NOTE]
> **Design unit still Active?** A singleton returns to [`verify-design-unit.md`](verify-design-unit.md). One with a
> Delivery Plan runs [`prepare-design-unit.md`](prepare-design-unit.md) once it carries a Candidate, and finishes
> verification until then.

A _singleton_ has no Delivery Plan and lands as one pull request. This file carries it whole. A design unit with a
Delivery Plan takes the steps marked for it, and reads its member reviews and Candidate actions in
[prepare-design-unit][prepare-design-unit], which returns it to the calling step here.

Pass `--json`, where it is offered, to every review and landing command whose fields a step reads, retries and printed
commands included. On a singleton, [Following a printed step][code-printed-step] says how to run what a result names.
Save each result as it arrives, for [the landing report](#report-the-landings-measures).

---

## Phase 1: Open and review

### 1) Push the branch and open the PR

On entry or after handoff, run `arc status {name} --json`. An `active` unit goes back as the note above says. On a
resume, name the unit by its UID, found as [`archive-design-unit.md`][archive-design-unit] Step 1 describes, in this
step's `arc status` and `arc view` commands and in Step 11's teardown.

On interruption, re-enter delivery status only through the public typed protocol. Resume an operation with its
self-contained handle; never reconstruct status from workflow prose or narrative meta fields.

When the status result is `integrating`, classify delivery intent before resolving a singleton change request or
performing any push:

```bash
printf '%s\n' '{"entryMode":"integrating"}' | arc delivery entry inspect -
```

Dispatch only on the returned route. `not-applicable` continues ordinary singleton integration below.
`resolve-delivery-status` resumes at Step 2's provider-neutral delivery-status reduction with its exact
`deliveryStatusAction`; only a downstream explicit review action represents review work; do not resolve a singleton
change request or enter delivery publication / position reconciliation. `review-fix-verification-required` invokes
`arc delivery review-fix continue -` with only the repository and remote identities, then follows the resumable
correction procedure in `deliver-stack.md`. Do not enter verification of the whole design unit or singleton
prepublication. `candidate-verification-required` leaves this workflow for Candidate verification closeout; it
synthesizes no attestation or review action. `correction-route-ambiguous` stops after rendering `recommendedActionText`.
The seam has separated a design-unit branch carrying non-lifecycle content from an outstanding non-terminal member
review, and it attributes that content to neither route. Obtain the Owner's selection between the two returned routes
and enter the selected one unchanged; never infer it from branch movement, task-cursor position, or commit prose.
`candidate-renewal-required` invokes its exact `attestationAction`, requires `unchanged`, then re-runs this entry
inspection; attestation alone revalidates and refreshes the public delivery continuation without replaying verification
or leaving `Integrating`. `canonicalize-provisional`, `validate-canonical`, `continue-publication`, and `resume-bound`
leave this workflow and enter the matching route in [`supplemental/deliver-stack.md`](../supplemental/deliver-stack.md);
that workflow owns publication, state binding, member pull requests, and the landing window. `refused` stops after
rendering `recommendedActionText`; any other route also stops as an integration-entry contract violation. Do not perform
this entry dispatch on the `shipped` tail, which has already crossed initial publication.

Set `{branch}` to the `context.branch` that `arc locus --json` reports on the row whose subject is this design unit;
activation can keep a linked branch whose name is not `{type}/{name}`. When no row holds the unit or its branch is null,
stop and report that the unit's branch link is missing, and never construct the name. Resolve the branch head. The
exception is a `shipped` unit whose merge is recorded, which has no branch there: take `{branch}` and `{head-sha}` from
the `PR URL` that `arc view meta --for {name}` shows, with `gh pr view {pr-url} --json headRefName,headRefOid`, and stop
only when that URL is missing too.

**Pick up where the unit stands.** An `integrating` singleton, whose `integrationBoundary.locus` in that status is
`publication-claimed`, goes to the push below, whatever its pull request's state, and from there to its first unfinished
step. For a `shipped` unit, or one whose pull request may have merged, run
`arc review change-request resolve --head-ref {branch} --head-sha {head-sha} --json`:

- `shipped` in `completed`; `open` — Step 8 recovery, then Step 10. With no pull request, Step 8 opens one.
- `shipped`; `ambiguous` with `headAhead: true` — use Step 10's exact PR-head lookup first, then continue as above.
- `merged-at-head` — Verify Phase 2 products; when complete, resume at Step 10 tail.
- `closed-unmerged` — the opening below reopens it.
- `merged-stale-head`, `ambiguous`, or `blocked` — stop; follow any emitted remedy text.

Resolve worktree/branch presence with `git worktree list` and `git branch --list {branch}`.
Preserve saved composition and resume the first incomplete candidate-tail step. For a persisted archive, use
Step 8 recovery. Steps 10–11 can run again individually.

Before selecting the merged-PR tail, verify the meta contains any applicable Release Notes, and Completion Notes where
[they are owed][verify-completion-notes]. Under `with-integration`, the resolver reports `shipped` in `completed` once
the archive has run. A merged PR proves only that the merge ran, not that composition or archival ran. If a required
product is absent, preserve the branch and worktree and do not invoke `arc teardown`. Write the missing composition into
the meta and save it with `arc save`, running `arc check increment` first while the meta is not yet archived, and run
[`archive-design-unit.md`][archive-design-unit] under `with-integration` when the archive has not run, which on a
singleton waits for Step 10's tail. Under `manual`, the archive awaits its own invocation, as Step 11 describes. Before
a merged `with-integration` resume enters the Step 10 tail, use Step 8's archive recovery route if completion of archive
publication or cohort Closeout is unconfirmed.

**Push the design-unit branch upstream.** Start from the publication command, never from a bare push. It reads the
reviews and the base again:

```bash
arc review pre-publication {name} --json
```

`act-ready / push` names the opening. Anything else is owed first, and a conflict found before the first push follows
[verification's rule for it][verify-base-conflict]. A walk still owed after a criteria fix is [recorded
now][verify-re-mark].

Load [pull-request-format][pull-request-format] and follow its title and body guidance. Compose from the diff, design,
and verification, not release notes, and write the title and the body to two files. Then run the opening as printed,
with those paths and every `--source` it carries:

```bash
arc review change-request open --head-ref {branch} --head-sha {head-sha} --title-file <path> --body-file <path> --json
```

It finds, reopens, or creates the pull request, and settles its draft lock. At `push-required / push`:

> [!CAUTION]
> `push-interlock` release — `workflowPush`: the printed push. Where it runs the release wrapper, first confirm that
> `{branch}` is still at `{head-sha}`.

Then run its `retry`. At `closure-open / finish-review`, a repeat alone changes nothing: finish the review it names from
the publication command. `open / review` continues at Step 2.

### 2) Review iteration

Before spending a hosted pass on a branch already behind its base, read `arc base drift --json`. Keep `clean` and
regenerable-only drift silent and surface substantive or uncertain interaction as review context. This read is
advisory only: it authorizes no merge, commit, push, or target recomposition. Base mutation belongs exclusively to
Step 10's authoritative checkpoint planner and its typed base-merge arm.

**With a Delivery Plan,** settle the member reviews by [prepare-design-unit § Member reviews during
integration][member-reviews]. It returns here at Step 3 once its typed discharge conjunction is settled.

**On a singleton,** run the status command the opening named, and follow what it returns:

```bash
arc review status --target '{targetRef}' --json
```

- **A review owed on the pull request** comes as a whole `action`. Send it unchanged through [code-review's hosted await
  and settlement][code-hosted-await-and-settlement].
- **Findings** go to the Owner in one [findings round][code-findings-round]. The reply also says, for each fix, whether
  it changes a shipped outcome and whether it adds a deferral. Those answers decide Steps 4–6.
- **A criteria read still unfinished after publication** is named with the command that records it, under the approval
  that called for it. Run the read first where it never ran. Its findings go to the round instead.
- **An approved fix** is made and checked as [before publication][verify-settle], then pushed by Step 1's publication
  command and opening, with no second publication ask. Where a local source can read it, that read comes first. Where
  the read needs the pull request, the printed launch at the fixed head comes first, and the read follows the push.
- **A complete pass past the ceiling** needs the Owner, by [code-review's ceiling override][code-ceiling-override].
  Carry the approved consequence with `--ceiling-override` on the same command. [An accepted stop][code-stop-line] is
  the other way to end review.
- **After every verdict and every response,** run the status again. A confirmed result ends that one read and nothing
  else; resume a local read the status says is unfinished. `settled / continue-reconcile` continues at Step 3.

After a fix, [mark the criteria again][verify-re-mark] once its reads are recorded, and update the pull request's
description where the fix made it wrong.

**A fix that no finding asked for,** such as one for a failed CI run, takes its ordinary approval and commit, and that
approval's ask puts the same two questions for it. After the commit, request
`arc check new-head --from <previous head> --json` and give the answers to the fix's follow-up launch as
`postPublicationFixes: [{ fixId, shippedOutcomeChanged, addsDeferral }]`. Then continue as for an approved fix.

**Checks** run on the published head. To wait here on a singleton, run:

```bash
arc review checks await --repository <owner/repo> --pull-request <number> --head-sha {head-sha} --for-merge --json
```

On `settled / complete`, continue at Step 10 for the checkpoint. With a Delivery Plan, omit `--for-merge`. `green`,
`not-required`, and `unreported` with its note are finished.

---

## Phase 2: Compose, ship, archive

A singleton composed its notes before publication, so it goes from Step 3 to Step 7. Steps 4–6 run for it only when a
fix after publication changed a shipped outcome or added a deferral, even where notes already exist. The checkpoint
lists those fixes in `reviewFacts.landingFixes`. A design unit with a Delivery Plan runs every step here.

### 3) Confirm review coordination

A singleton is ready when Step 2's status says so; the checkpoint reads its reviews again. With a Delivery Plan, confirm
that the public open-PR review protocol has reduced the routed obligation to `review-settled` — the candidate-entry
state, never merge readiness, and never established by a raw local clean report, a launched review pass, or an
unattested result. Every mutation- or disposition set must already be approved for its exact target. An approved
no-action record-only set may retain its idempotent channel settlement for the checkpointed final transition, but it
cannot remain merely proposed.

Any earlier direction to merge once review settles authorizes autonomous advance to the final integration interlock; it
is not prospective merge authority over the candidate's not-yet-known head. Stop only for a material alignment
disagreement, failed quality gate, base conflict, or unexpected state. Base freshness belongs to Step 10.

### 4) Spec-presence + alignment checks

Run [verification's alignment checks][verify-alignment] over the final reviewed scope.

### 5) Compose Release Notes Entry

Compose or update it by [the release-notes rules][verify-release-notes], against the exact candidate diff. On a
singleton, bring the pull request's description into line with it.

### 6) Compose Completion Notes

Compose or update them by [the completion-notes rules][verify-completion-notes]. They are owed here in every case that
runs this step.

### 7) Save completion content and remove the review copy

When Steps 4–6 ran, request `arc check increment` and stop on failure, then save the composition with `arc save`.

When the branch tracks the spec's review copy `.arc/specs/{name}/spec-{name}.md`, remove that file under the
provisional-candidate exception; this commit does not make the branch merge-ready:

```bash
git rm .arc/specs/{name}/spec-{name}.md
```

> [!CAUTION]
> `commit-interlock` release — commit as `workflowCommit`:

```text
chore(arc): remove the review copy of spec-{name}

Context: meta-{name}.md (integration)
```

See [DEV-RULES.ARC][dev-rules-arc] § Commit format and the [`commit-footer` method][commit-footer]. With no tracked copy
there is nothing to remove or push: go to Step 10.

### 8) Persisted archive recovery

An `integrating` unit has no archive yet: proceed to Step 9. The archive follows the merge, in Step 10.

For a Shipped unit in completed placement, run [`archive-design-unit.md`][archive-design-unit]'s recovery. Require its
successful report and save outstanding Closeout at each reported cohort path.

- **No PR:** Use Step 1's push and opening for the resolved branch and head. Honor its typed actions and interlocks.
  Once the PR is open, follow the next bullet.
- **Open PR:** If the archived meta has `PR URL` set to `[none]`, have the Owner save and verify the PR URL as
  [archive Step 2][archive-design-unit] describes. Resume at Step 10.
- **Merged at head:** Resume at the merged-at-head tail.

### 9) Final push

Push the candidate tail: Step 7's review-copy removal, under either cadence. On a singleton, run Step 1's publication
command and opening again at the new head, which stop for this push. The removal owes no review.

> [!CAUTION]
> `push-interlock` release — `workflowPush`: `origin {branch}`.

After push, this is a provisional integration candidate, never merge readiness. With a Delivery Plan, recompose its
exact target, invoke `arc review changeset resolve -` with `{ kind, baseRef, diffBaseSha, headSha }`, apply
[`review-chunking`][review-chunking] when its typed action requests selection, and make the review applicability
judgment [Member reviews during integration][member-reviews] describes. Only Step 10's exact-head integration
authorization can release the merge.

### 10) Behind-base reconcile gate and merge

Apply the current design unit's exact reconcile before composing a checkpoint:

```bash
arc design-unit reconcile {name} --apply --json
```

`pending` surfaces every advisory reference immediately and requires direction to retain them or a correction and
rerun. After correcting authored text the checks read, run `arc check increment` and save the correction with
`arc save` before rerunning reconcile; completed-only corrections need no check.

`conflict` stops on its typed reason. `clean` continues to the checkpoint below, and so does `applied`, whose
dependent-owned repairs are already written.

On a singleton still `Integrating`, follow Steps 7 and 9 first when local HEAD tracks the review copy, then go to the
checkpoint: it reads the published head itself. In every other case, on every entry, inspect the index, local HEAD, and
current PR head for the exact review copy `.arc/specs/{name}/spec-{name}.md`. Use the Step 1 resolver at the local
branch head to confirm the open PR. For `ambiguous` with `headAhead: true` and one open candidate, follow the exact
PR-head lookup below.

- With `headPublished: true`, surface the host lag and retain `remedy.argv` to retry the exact pushed head
  once the host catches up. End this attempt while the host still reports the earlier head.
- Otherwise resolve the candidate's `headRefOid` to confirm the open PR before any pending push.
  If that returns `blocked / head-mismatch`, resolve the original head again and dispatch on the fresh result,
  including the host lag route if the remote now carries that head.

Inspect the tree at the confirmed open PR head. If the PR has merged, return to Step 1's merged dispatch.
For any other unresolved result, surface the condition and follow its remedy before proceeding. Complete any review
that needs a renewed export before removing it again.

- If the copy is staged as an addition and absent from local HEAD, clear it with
  `git restore --source=HEAD --staged --worktree -- .arc/specs/{name}/spec-{name}.md`. Still check the PR head
  for a removal that needs pushing.
- If local HEAD tracks the copy, repeat Step 7's removal and commit, then follow Step 9 for the push and
  applicability check. If removal is already staged, start at the removal commit.
- If removal is already committed locally and the PR head still tracks the copy, follow Step 9 using the removal
  commit. If the local head cannot safely update the PR head, reconcile to the current PR head and repeat this check.

After a cleanup push, restart the exact lookup at the pushed head. Require the confirmed PR head to exclude the copy
before checkpointing.

Invoke the checkpoint once per entry:

```bash
arc integrate checkpoint {name} --json
```

Dispatch only on its typed `state` / `nextAction`, render the supplied next
action and presentation or remedy, and do not reconstruct movement, provider, eligibility, or review policy from its
payload.

**With a Delivery Plan,** the `candidate-applicability`, `candidate-publication-required`,
`candidate-convergence-pending`, `terminal-rebind-required`, `retarget` and `reopen-and-retarget` results are carried
out by [prepare-design-unit § Candidate actions at the integration checkpoint][candidate-actions], which restarts this
step.

**On a singleton,** the checkpoint reads the reviews, the publication and the notes itself, and its remedy names what is
missing. Finish an open review, from Step 2's status where the text only names a held pass. Publish a moved head by Step
1's push. Compose missing notes by Steps 4–6, which never archives. Do that also where `reviewFacts.landingFixes` lists
a fix the notes do not cover yet. Then restart this step.

On a singleton, clear the printed `host-rules-unmet` findings and run the checkpoint again. If unfinished checks are the
only findings, use Step 2's `arc review checks await --for-merge` wait first, as where they are all that a
`composition-unavailable` stop names. Obtain Owner direction before you dismiss a review that requested changes, request
another review from its author, or settle a thread that is not ARC's own. The finding's `blockingReviews` holds each
review for the dismissal request under `ready / request-approval` below. On `host-pending`, run the checkpoint again.
For `host-state-unrecognized` or `rebase-unavailable`, follow the printed remedy. Only a person marks a pull request
ready on GitHub: for `pull-request-draft`, or a check that waits for it, show the Owner the remedy and stop.

`recompose-required / rerun-checkpoint` and `replan-required / rerun-checkpoint` invoke the supplied remedy and restart
this step. Any other `blocked / stop` renders its supplied reason, detail, structured remedy, and any `reviewFacts`, then
stops, except a base conflict, resolved by hand below. The delivery-native `queue-not-atomic` refusal remains a stop and
follows its supplied action.

**Base movement.** On a singleton the checkpoint makes a clean base merge itself, in the unit's own checkout. A conflict,
one in regenerable files alone included, is resolved by hand below. `reconciled / run-quality-gates` reports the merge,
made and not yet pushed: when `payload.dependencyChange` is not null, reinstall the project's dependencies, then run
`payload.release` in order. That is its `check`, its `review`, the push through the opening that names, and its
`reenter`.

With a Delivery Plan, `reconcile / reconcile-base` and `reconcile / reconcile-regenerable` enter the base-merge arm by
invoking the checkpoint's supplied `remedy.argv` unchanged. The remedy binds the checkpoint's exact movement observation
and Candidate head. `base-moved / rerun-checkpoint`, `head-moved / rerun-checkpoint`, and
`head-contained-by-base / rerun-checkpoint` restart this step. `blocked / stop` and `conflict / stop` stop before every
later fire point, except `conflict / stop`, resolved by hand below. Before stopping, render the supplied semantic
reason, detail, decisive coordinates, and `continuation` remedy or terminal explanation.
`skipped-clean / continue-reconcile` restarts this step without a push. On `merged / run-quality-gates`, request
`arc check new-head --from <pre-merge head> --json`, using the returned `expectedHead`; when the result's
`dependencyChange` is not null, reinstall the project's dependencies first. Make no applicability or review judgment
before the checkpoint classifies the exact target.

Resolve a base conflict by hand, merging the base without rebasing. By [DEV-RULES.ARC][dev-rules-arc] § Review-Increment
Invariant, commit without a prior approval only where all three hold:

- The review had settled at the head you merge into.
- The host's admission evidence is complete: the result's `payload.observation.admission.state` is not `unresolved`, or
  its `condition` is `stale-base-test-merge`.
- The resolution is not a design question, with more than one defensible resolution differing in something a user, a
  test or another unit would see; combining both sides or letting one yield does not decide that. Name in the commit
  body each alternative set aside and why it is strictly worse; where you cannot, it is that question.

Otherwise show the Owner the resolution and the alternatives, and commit once they approve. Then reinstall dependencies
if the merge changed a lockfile, and request `arc check new-head --from <pre-merge head> --json`. Show the resolution
and the alternatives at the next ask.

**Push the merged head.** On a singleton, run Step 1's publication command at it first. Where the merge is owed a review
and a local source can read it, that read comes before the push. Otherwise the opening pushes it, and the pull request's
review or [an accepted stop][code-stop-line] settles it. With a Delivery Plan, push the reconciled head:

> [!CAUTION]
> `push-interlock` release — `workflowPush`: `origin {branch}`.

Restart this step. The checkpoint now owns Candidate applicability, ordinary publication settlement, delivery
rebind, review status, and final readiness over the pushed exact head. No checkpoint approval carries across the
overlapping base-merge arm, and review carries across it only as the typed applicability result decides;
disjoint movement follows the typed applicability result without a fresh review by default.
Advisory receipts are not merge authority.

On `ready / request-approval`, render `payload.interlockSurface.machineEvidence.text` verbatim. No commit or push may
occur after `ready`.

With a Delivery Plan, re-enter status once over the checkpointed head, in Step 2's status scope, to read `hostReview`.
`changes-requested` names each blocking review's author, ID, and reviewed commit; the host refuses the merge while one
stands, so obtain Owner direction to dismiss it or request re-review before merge. To dismiss a review service's review
on that direction, pass `{ "schemaVersion": 1, "target": <target>, "review": <blocking review> }` to
`arc review hosted dismiss - --json`, with the exact `{ repository, pullRequest, headSha }` target and the blocking
review unchanged. It refuses a person's review or one whose service still has an unresolved thread, and writes its own
dismissal message. `approval-required` names a host approval still missing. On `unavailable` or a status refusal,
surface the detail and inspect the PR's native review on the host.

> [!IMPORTANT]
> `integration-interlock`: Stop after the ready evidence and, with a Delivery Plan, the `hostReview` read. Surface the
> ready evidence, the candidate-tail diff with the removed review copy named rather than diffed, the composed Release
> Notes entry and any Completion Notes, and any base merge or accepted stop not yet disclosed. On a singleton, add
> `payload.landingReads`: each criterion's mark, whether every criterion is owed a new one, each read's
> result, state or reason for being skipped, and from `code.earlierDesign` any earlier design the standing code review
> was given. Name each review `payload.closure` lists in `retired`, and each approved set of fixes in
> `skippedCodeFixReads`, whose own read was skipped, with its reason. With a Delivery Plan, surface `hostReview` and the
> Owner direction obtained for any `hostReview` blocker. Add Step 2's review
> applicability calls and targeted verification, the approved responses already performed there and the final
> dispositions carried by the checkpointed settlement plan. State that completed responses are not re-approved at this
> gate; approval executes the exact remaining plan, settles the review-response channel — hosted settlement already ran
> at Step 2 — ends review, and authorizes merge of the checkpointed head and, under `with-integration`, the archive that
> follows the confirmed merge. Close with `Approve (or redirect)?`.

The Owner may take another complete pass here instead. On a singleton, record that choice as [verification's publication
ask][verify-publish] does, then settle the pass by Step 2.

If direction requests a composition correction instead of merge authorization, keep the candidate unmerged. Edit
the requested correction into the meta, in place once it is archived, and save it with `arc save`, running
`arc check increment` first while the meta is not archived. A correction to tracked files instead appends a commit —
never amend or rewrite the pushed head — then reruns affected gates and routing and pushes through the configured
release route. Rebuild the checkpoint over the resulting head.

Retain the authorized checkpoint until closeout and cleanup succeed. On a singleton, invoke the merge after approval.
With a Delivery Plan, if required checks at the interlock are still short of green, end the turn and re-enter once
they are green. `unreported` with its note counts as green. Use:

```bash
arc integrate merge {name} --checkpoint {payload.checkpointHandle} --json
```

**Archive at the merge.** Read `archive.cadence` from [`arc-config.yml`][arc-config] once the merge is confirmed, by any
`merged` result, or by Step 1's `merged-at-head` into the project's base branch:

- **`with-integration`** (default): Run [`archive-design-unit.md`][archive-design-unit] inline. The merge's approval
  covers it. On a singleton, finish the merge's effects below first: only then does the result read `merged / archive`
  and name the command, and the archive returns at Step 11. With a Delivery Plan, run it before the landing-link check,
  where it returns. On a `merged-at-head` resume whose archive already ran, use Step 8's recovery instead. Require its
  successful report before teardown.
- **`manual`**: The archive awaits its own invocation, as Step 11 describes.

Never archive on any other merge result: the unit stays `Integrating`, and the merge is retried, corrected, or
withdrawn from there.

**Finish the merge's effects.** The merge writes the landing link and closes delivery out, and reports both. At
`merged / retry` one of them is unfinished: surface its `detail` and keep the branch and checkout. After repairing the
reported condition, run its `continuation` unchanged, which finishes the effect without merging again. Continue at
`merged / archive` or `merged / complete`.

With a Delivery Plan, `awaiting-checks / retry` keeps the checkpoint and draft lock. Surface `payload.observationKind`,
`payload.checks`, any `payload.diagnosticFailures`, and `payload.detail` when present, then end the foreground attempt.
A later retry invokes `payload.retry.argv` unchanged while the approved target and lifecycle hold.

On a singleton, a merge `retry` keeps the approval and checkpoint handle. Clear the reported condition, then run the
printed command. For `review-closure-open`, finish the review by Step 2 first. If the command is for the draft lock, run
the merge again with the same handle after it, even if the lock command refuses. The exception is
`base-reconcile-required`: its base merge, by the steps below, makes a new head that is asked for again.

`invalidated / checkpoint` ends the approval. Follow the remedy back to the checkpoint and ask again. On a singleton, if
the change it names is undone, such as a meta edit or a new target branch, run the merge again with the same handle
instead.

`invalidated / reconcile-base` and a `base-reconcile-required` retry invoke the supplied `remedy.argv` unchanged; it
carries the planner-observed `--expected-base` and approved `--expected-head`, or returns a conflict in regenerable
files to the checkpoint. When settlement reports `fix-not-performed`, complete the approved fix
and submit its exact `verifiedFix` response at the approved verification scope before re-checkpointing the resulting
head; the prior merge approval does not carry to a changed head. Dispatch the typed base-merge result through the result
arms above, including the new-head check, push, checkpoint, and approval after `merged / run-quality-gates`.
`blocked / stop` ends the attempt. For every non-success result, render its supplied `nextAction` and remedy or terminal
explanation. The integration interlock is the sole merge authority.

On a `merged-at-head` resume, confirm the landing-link result for the exact request and landed head before closeout. Use
the retained `written` or `not-applicable` merge result for that target or replay the retained approved checkpoint with
`arc integrate merge {name} --checkpoint {handle} --json` after confirming it binds this repository, PR number, and
head. Finish the replay's effects the same way. If the result is unconfirmed and the checkpoint is
unavailable, surface the missing evidence and keep the checkout. Recover the exact approved handle or completed merge
result for the landed request, then resume here. A singleton merged on the host before any checkpoint was approved has
neither, and no link to confirm: run the closeout below, then the archive, which confirms that merge itself. For a
delivery, the checkpoint's typed arm has bound the exact terminal claim, landed heads, residual, top target, and
member-review conjunction before the integration interlock.

Only where no merge result reports the closeout, as after a merge made on the host, invoke it with the exact
change-request repository:

```json
{"workUnitId":"{name}","repository":"{repositoryRef}","remote":"origin"}
```

```bash
arc delivery closeout -
```

`closed-out` renders `recommendedActionText` and continues. `blocked` renders `recommendedActionText` and stops; every
other typed result stops.

### 11) Post-merge worktree cleanup

Under `manual`, the archive awaits its own invocation: stop after the merge's effects are finished, keeping the
checkout, and report that [`archive-design-unit.md`][archive-design-unit] runs when invoked for this design unit; it
resumes here at teardown once the archive and any reported cohort Closeout are complete. Under `with-integration`, Step
10 archived the unit when its merge was confirmed.

After archival and delivery closeout succeed, run `arc teardown <design-unit-name>` under the pre-merge
`integration-interlock` approval. The verb resolves the shipped design unit's branch and composes the cleanup
deterministically, presence-guarded throughout — a resume after partial teardown skips completed steps:

- reaps the merged branch with a **merged-safe** delete, once its commits have provably landed in the base — so squash
  and rebase ships are handled where a reachability-from-base delete would refuse, and never a force delete. A copy on
  the remote is not proof, since the remote can delete it, so a branch whose landing cannot be confirmed is kept and
  surfaced;
- deletes the live remote head too when its own latest commit has provably landed in the base (a plain merge leaves it
  to linger; a host's delete-on-merge already removed it — the idempotent no-op). A remote head whose landing cannot be
  confirmed is left intact and surfaced;
- from outside a distinct linked worktree, removes it after the existing clean and user-surface guards;
- from inside that worktree, preflights cleanliness, preservation, and every user-surface reconciliation before
  detaching `HEAD`; the personal `arc.selfTeardownMode` preference defaults to `husk`, leaving an unlocked,
  stamped terminal husk after reaping refs. With `remove`, the CLI moves to primary and removes the checkout;
- keeps the primary/in-place arm unchanged — switch away from the unit's branch and reap refs without husking;
- prunes the stale remote-tracking ref a deleted remote branch left behind.

Interpret a self-teardown result explicitly:

- **Husk created:** Report that the folder remains, whether its branch was reaped, and the verb's exact outside
  removal command. Never reuse a husk for new work. If ref cleanup failed, retain the verb's exact retry route.
  From primary, `arc teardown` previews stamped husks and `arc teardown --yes` removes eligible ones, listing
  every removed or retained path with its reason. Unstamped and externally managed checkouts remain untouched.
- **Checkout removed:** Report that the invoking shell or agent session is now in a deleted directory; run all
  subsequent commands from the reported primary checkout. On Windows, `remove` falls back to a husk with a notice.
- **Cannot husk:** Dirty tree, unproven preservation, and blocked user-surface reconciliation are atomic refusals —
  the worktree remains branched and unchanged. Resolve a dirty tree or user-surface block and re-run. If preservation
  cannot be proven in place, inspect and dispose from outside the worktree. Stop at this step until the refusal is
  resolved.

An outside re-run may physically remove only a clean stamped husk whose live `HEAD` still equals its stamp. A dirty
or moved-`HEAD` husk is refused. The no-argument sweep refuses to run from inside a husk.

Then run the [same-session finalize pass][session-handoff-finalize] to catch any other PR this session opened that
merged outside an attended ceremony. The pass is a no-op when there are no candidates.

#### Report the landing's measures

Report these once the unit has landed, from the results you saved and this session's transcript. Count each measure's
`identity` once, however often a result repeats it, and give an unavailable one its reason in place of a zero.

- From results: a merge approval asked again (`approvalAskedAgain`), an overlapping reconcile (`overlappingReconcile`),
  base merges between two fix rounds (`baseMergesBetweenFixRounds`), and the minutes of each local `arc check new-head`
  run on a tree that `payload.statusSummary.hostRuns` says the host also checked.
- From the transcript: machine waits, commands and repeats, output size, head changes after review, complete against
  partial passes, Owner asks by kind with release stops apart from review decisions, attended time, and any ask shown
  twice.

---

## Related workflows

- [`reopen-design-unit.md`](reopen-design-unit.md) — the inverse; Integrating → Active (withdraw from review).
- [`verify-design-unit.md`](verify-design-unit.md) — a singleton's preceding workflow, through its claimed publication.
- [`prepare-design-unit.md`](prepare-design-unit.md) — a Delivery Plan's preceding ceremony, and its actions here.
- [`archive-design-unit.md`](archive-design-unit.md) — cadence-invariant archival; invoked inline under
  `with-integration` or explicitly under `manual`.

---

[review-chunking]: ../../../methods/review-chunking.md
[commit-footer]: ../../../methods/commit-footer.md
[pull-request-format]: ../../../methods/pull-request-format.md
[archive-design-unit]: archive-design-unit.md
[prepare-design-unit]: prepare-design-unit.md
[member-reviews]: prepare-design-unit.md#member-reviews-during-integration
[candidate-actions]: prepare-design-unit.md#candidate-actions-at-the-integration-checkpoint
[verify-settle]: verify-design-unit.md#step-5--settle-the-reviews
[verify-publish]: verify-design-unit.md#step-6--publish
[verify-re-mark]: verify-design-unit.md#mark-the-criteria-again-after-a-fix
[verify-base-conflict]: verify-design-unit.md#when-the-base-conflicts-first
[verify-alignment]: verify-design-unit.md#alignment-checks
[verify-release-notes]: verify-design-unit.md#release-notes
[verify-completion-notes]: verify-design-unit.md#completion-notes
[session-handoff-finalize]: ../session-lifecycle/session-handoff.md#same-session-finalize-pass
[arc-config]: ../../../arc-config.yml
[dev-rules-arc]: ../../../../system/rules/DEV-RULES.ARC.md

[code-printed-step]: ../../../methods/code-review.md#following-a-printed-step
[code-ceiling-override]: ../../../methods/code-review.md#ceiling-override
[code-findings-round]: ../../../methods/code-review.md#findings-round
[code-hosted-await-and-settlement]: ../../../methods/code-review.md#hosted-await-and-settlement
[code-stop-line]: ../../../methods/code-review.md#stop-line
