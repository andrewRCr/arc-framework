---
purpose: Integrate a published work unit — push, change request, hosted review, composition, checkpoint, merge, and cleanup.
audience: agent
arc:
  methods:
    - code-review
    - assess-evidence-applicability
    - review-chunking
    - commit-footer
    - pull-request-format
---

# Workflow: Integrate Work Unit

Integrate a publicly scheduled WU through the single merge-to-main moment. Private Candidate preparation has already
settled; this workflow pushes the published branch, opens and reviews the change request, composes the final
candidate tail, checkpoints, merges, and cleans up.

**When to use:** `arc view meta` shows `**State:** Integrating`, or a shipped candidate still has an incomplete merge
tail.

> [!NOTE]
> **WU still Active?** If it carries a Candidate, run
> [`prepare-work-unit.md`](prepare-work-unit.md). Without a Candidate, finish
> [`verify-work-unit.md`](verify-work-unit.md).

**Two timing phases inside one PR:**

1. **Phase 1: Open + iterate** — push, open the change request, and settle hosted review. Composition and archival
   do **not** fire here.
2. **Phase 2: Compose + archive + ship** — post-review-approval, final-form composition, the review copy's removal,
   and, by cadence, archival complete before merge.

---

## Phase 1: Open and iterate

### 1) Push the branch and open the PR

`Integrating` is a suspendable point: a session can enter after `arc publish`, hand off across the review wait,
and a later session or machine re-enters here. Resolve the current state with
`arc status {name} --json`. An `active` result has not crossed the publication boundary and returns to
[`prepare-work-unit.md`](prepare-work-unit.md); `integrating` resumes this workflow; `shipped` can be an
already-swept candidate whose PR or post-merge tail remains incomplete.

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
correction procedure in `deliver-stack.md`; do not enter whole-WU verification, frontline review, or singleton
prepublication. `candidate-verification-required` leaves this workflow for Candidate verification closeout; it
synthesizes no attestation or review action. `correction-route-ambiguous` stops after rendering `recommendedActionText`.
The seam has separated a work-unit branch carrying non-lifecycle content from an outstanding non-terminal member review,
and it attributes that content to neither route. Obtain the Owner's selection between the two returned routes and enter
the selected one unchanged; never infer it from branch movement, task-cursor position, or commit prose.
`candidate-renewal-required` invokes its exact `attestationAction`, requires `unchanged`, then re-runs this entry
inspection; attestation alone revalidates and refreshes the public delivery continuation without replaying verification
or leaving `Integrating`. `canonicalize-provisional`, `validate-canonical`, `continue-publication`, and `resume-bound`
leave this workflow and enter the matching route in [`supplemental/deliver-stack.md`](../supplemental/deliver-stack.md);
that workflow owns publication, state binding, member pull requests, and the landing window. `refused` stops after
rendering `recommendedActionText`; any other route also stops as an integration-entry contract violation. Do not perform
this entry dispatch on the `shipped` tail, which has already crossed initial publication.

Set `{branch}` to the `context.branch` that `arc locus --json` reports on the row whose subject is this work unit;
activation can keep a linked branch whose name is not `{type}/{name}`. When no row holds the unit or its branch is null,
stop and report that the unit's branch link is missing, and never construct the name. Resolve the branch head, then
invoke `arc review change-request resolve --head-ref {branch} --head-sha {head-sha}`. Follow its typed state:

| Resolver and change-request state              | Demonstrably already ran     | Resume at                                                      |
| ---------------------------------------------- | ---------------------------- | -------------------------------------------------------------- |
| `integrating`; `none`                          | publication transition       | Step 1, from the idempotent **push** action                    |
| `integrating`; `open`                          | transition, PR open          | Step 2 (review iteration), then candidate tail                 |
| `integrating`; `closed-unmerged`               | transition, former PR        | Reopen the request, then Step 2                                |
| `shipped` in `completed`; `open`               | transition, PR open, archive | Step 8 recovery, then Step 10                                  |
| `merged-at-head`                               | transition, PR open, merge   | Verify Phase 2 products; when complete, resume at Step 10 tail |
| `merged-stale-head`, `ambiguous`, or `blocked` | unresolved                   | Stop; follow any emitted remedy text                           |

For a `shipped` resume whose resolver returns `ambiguous` with `headAhead: true`, use Step 10's exact PR-head
lookup, then dispatch on the resolved state above.

Resolve worktree/branch presence with `git worktree list` and `git branch --list {branch}`. Within the
suspendable review cycle, resume the first incomplete candidate-tail step. Preserve composition already written
into the meta's archive-phase sections. For a persisted archive, use the recovery route in Step 8 to finish
publication and any outstanding cohort Closeout. Steps 10–11 are individually re-runnable.

Before selecting the merged-PR tail, verify the meta contains Completion Notes and any applicable Release Notes. Under
`with-integration`, the resolver reports `shipped` in `completed`. A merged PR proves only that the merge ran, not that
composition or archival ran. If a required product is absent, preserve the branch and worktree and do not invoke
`arc teardown`. Write the missing composition into the meta and save it with `arc save`, running `arc check increment`
first while the meta is not yet archived, and run [`archive-work-unit.md`][archive-work-unit] under `with-integration`
when the archive has not run. Under `manual`, the archive awaits its own invocation, as Step 11 describes. Before a
merged `with-integration` resume enters the Step 10 tail, use Step 8's archive recovery route if completion of archive
publication or cohort Closeout is unconfirmed.

The push action starts with the review copy. In the checkout that has `{branch}` checked out, check for a staged
modification of the review copy that local HEAD already tracks:

```bash
git diff --cached --name-only --diff-filter=M HEAD -- .arc/specs/{name}/spec-{name}.md
```

When it lists the copy, commit only that path as [`verify-work-unit.md`](verify-work-unit.md) Step 3 does, even when no
attestation reported `designExport`, and take `{head-sha}` from the resulting branch head.

> [!CAUTION]
> `push-interlock` release — `workflowPush`: `-u origin {branch}`.

**Push the WU branch upstream.** Re-entry from the no-PR resume row starts at the review-copy check above; pushing an
unchanged branch is idempotent, so both transitioned-but-unpushed and pushed-but-uncreated interruptions use this same
resume action.

Invoke `arc review change-request resolve --head-ref {branch} --head-sha {head-sha}`. `none /
create-change-request` continues below; `open / reuse-change-request` proceeds to Step 2; `closed-unmerged /
reopen-change-request` reopens before Step 2; `merged-at-head / complete` enters the merged tail. Every other typed
action stops. This resolver call is the pre-create exact-head validation.

Immediately before creation, re-resolve the current head with:

`arc review change-request resolve --head-ref {branch} --head-sha {head-sha} --require-remote`. Continue only from
`none / create-change-request`; every other typed action dispatches as above. This exact replay requires the remote
branch itself to carry the creation head.

Invoke `arc merge lock resolve -` with the exact tree root. Follow only its typed action: `locked / open-locked`
creates the PR locked; `none / open-plain` creates it plain; `blocked / stop` halts creation before any PR exists.

Before creation, load [pull-request-format][pull-request-format] and follow its title and body guidance. Compose
from the diff, design, and verification, not release notes. Open the single PR on the resolved action:

```bash
gh pr create --base {base-branch} --head {branch}            # open-plain
gh pr create --base {base-branch} --head {branch} --draft    # open-locked
```

### 2) Review iteration

Bind the open PR from the resolver's returned `candidate` — the reuse and reopen arms carry it, and the creation
path uses the request Step 1 just opened.

Before spending a hosted pass on a branch already behind its base, read `arc base drift --json`. Keep `clean` and
regenerable-only drift silent and surface substantive or uncertain interaction as review context. This read is
advisory only: it authorizes no merge, commit, push, or target recomposition. Base mutation belongs exclusively to
Step 10's authoritative checkpoint planner and its typed base-merge arm.

Read `integrationBoundary.reservation` from the typed status projection. A null reservation means the standard lane
already settled or was a typed no-op before submission; do not invent a post-PR obligation. A carried reservation
must match the current Candidate and carries the ordered sources and exact obligation. Dispatch only on
`integrationBoundary.nextAction.kind`:

- `resolve-delivery-status` requires a delivery reservation. Execute `integrationBoundary.nextAction.command`. The
  WU-scoped public status reducer joins the current delivery bindings and durable review progress, selects the first
  outstanding retained member, observes that member's exact change request and checks, and returns a top-level
  `deliveryCursor`, the complete supporting conjunction, and the existing driver's next action. Only an exact
  `review-hosted-request` result authorizes provider work. Do not invoke frontline review, generic prepublication,
  private source selection, or a whole-work-unit fallback.
- For an ordinary singleton with a carried reservation, an exact open PR at the current head completes the
  `publication-pending / continue-publication` handoff. Resolve its `targetRef` and invoke
  `arc review status --target '{targetRef}'`. That status binds the reservation and durable pass progress to the
  open PR and returns the complete hosted request action; pass it unchanged to `arc review hosted request -` when
  status selects `review-hosted-request`. Do not repeat settled frontline review or build a provider request from
  pre-publication policy fields.
- `continue-pre-publication-review` remains the singleton continuation while a pre-publication action is still owed.
  Invoke `integrationBoundary.nextAction.command` and apply [code-review's successor decision][code-successor-decision]
  to its converged-fix-check continuation, including a hosted-first reservation before convergence verification or
  publication. That private continuation carries explicit acceptance through `lanes.standard.terminus`. After it settles
  and the exact PR is open, re-enter the singleton status route above.

Every other boundary action stops. Dispatch only on `nextAction` from the status result; `continue-pre-publication`
carries the boundary's own pre-publication `action`, so handle it as that boundary action, never as a review request.

Throughout this iteration, **re-enter status** means preserve the same status scope: execute the WU-scoped boundary
command again for a delivery, or use the exact `targetRef` command for an ordinary singleton. Append an authorized
judgment option; never narrow a delivery-status action to an agent-reconstructed member target.

Before source dispatch, run [code-review's successor decision][code-successor-decision] with the returned exact
subject; a selected delivery member uses `deliveryCursor.currentMember.target.headSha` as `memberHeadObjectId`.
This work-unit delivery route supplies its `terminusAction`; the published singleton supplies its explicit stop limit.

`select-coverage` applies [code-review's coverage selection][code-coverage-selection] to the returned offer and this
caller's stop capability. Re-enter the same status scope through its returned command; retain the resulting admission.

`stop` renders the refusal's `reason`, `detail`, and `remedy.text` verbatim. On the work-unit delivery route, a supplied
`terminusAction` also offers the exact Owner stop; render its `offer.interactionText` and follow the acceptance
procedure below on explicit acceptance. Otherwise stop, preserve the structured remedy, and follow its exact command
after repair.

At `obtain-ceiling-override`, apply [code-review's ceiling override][code-ceiling-override] with this exact status
scope and any supplied member terminus. Carry an approved consequence through `--ceiling-override` on the same
WU-scoped status command for delivery, or `arc review status --target '{targetRef}'` for an ordinary singleton.

A `review-hosted-request` or `review-local-prepare` result may also carry `terminusAction` after an earlier complete
pass. Surface it as an optional Owner alternative. The successor decision's recommendation above determines whether to
stop for that choice; otherwise, absent explicit acceptance, execute the returned review action unchanged.

Apply [code-review's convergence procedure][code-convergence] to the concluded look and returned applicability.
A delivery's authorized additional complete pass is exact JSON in `--additional-pass` on the same WU-scoped status
command. The ordinary singleton's discharge takes no additional-pass authorization and status returns `settled`;
this scope cannot launch an additional pass by supplying that option.

Apply [code-review's chunk gate][code-chunk-gate] before either carrier. Delivery uses status's returned measure;
the singleton supplies its exact change-set range and carries selected scope as `policyJudgment.scopeMode`.

When the Owner accepts any returned delivery-member terminus, add `judgment: { "mode": "owner-accepted" }` to
`terminusAction` and pass the resulting envelope unchanged to:

```bash
arc review terminus accept -
```

`recorded / continue`, `exact-replay / continue`, and `refused / rerun-status` create no new head and re-enter status
directly; the refused arm does not reuse the stale offer. Every other result stops. The terminus records explicit
Owner authority only; never report the member clean or converged from it.

`review-hosted-request` enters [code-review's hosted await and settlement][code-hosted-await-and-settlement]
with the returned action unchanged.

`review-local-prepare` returns the exact standard-review driver admission. Pass its `action` unchanged as
`deliveryAdmission` in the ordinary local prepare request:

```bash
arc review local prepare -
```

Keep the returned member head and driver admission through preparation.

`review-singleton-local-prepare` supplies an ordinary work-unit request seed in `action.request`. Add
`evaluatorIdentity` and the work-unit `routingFacts`, then submit that request to `arc review local prepare -`.
Local prepare binds the Candidate lineage and reserved obligation from the submission boundary.

For the singleton's plain commit, apply [code-review's convergence procedure][code-convergence] to the returned
delta check or review-applicability stop. If ordinary local prepare asks for coverage, apply
[code-review's coverage selection][code-coverage-selection], completing this singleton's chunk measure before re-entry.

When `action.scopeSelection.mode` is `chunked`, apply [code-review's chunk gate][code-chunk-gate] to the prepared
exact target before launching the local operation.

For either local action, apply [code-review's local operation][code-local-operation], then re-enter the same status
scope. Retain delivery's admitted member head and the singleton's exact Candidate request seed.

`review-local-resume` applies [code-review's local operation][code-local-operation] to the returned resume action,
then re-enters this caller's same status scope.

`respond-to-findings` applies [code-review's findings round][code-findings-round] to `responsePlan`'s exact target,
source, and findings, with this caller's verification and authoring continuation below. Re-enter the same status scope
only after the durable response completes.

`delivery-correction-required / continue-delivery-correction` is the delivery-owned member fix route. Execute any
before-fix settlement first, then pass `payload.correctionAction` unchanged. Author only after the driver returns
`authoring-required`, and edit only its exact `authoring.checkoutPath` and `authoring.ref` under the returned
`authoringAuthorization`; resume only through `resumeAction`. A missing, stale, or different locus stops before
authoring.

A Candidate-bound private-member fix instead returns `ready-to-fix / apply-fix` with `payload.authoring`. Author
only at that exact active work-unit checkout, ref, and head; follow the Candidate response path in
[`prepare-work-unit.md`](prepare-work-unit.md), and reconstruct the delivery suffix only after Candidate advance as
the returned `deliverySuffixReconstruction` directs. A `ready-to-fix` response without `authoring` remains the
ordinary singleton route and never substitutes for the delivery-owned controller.

The action already carries the selected source, exact opened target, requested coverage, and any delivery-member
vehicle. When `resolve-review-applicability` carries `terminusAction`, surface that exact Owner alternative first.
Explicit acceptance follows the terminus path above and re-enters status without resolving applicability. Absent
explicit acceptance, render `selectionAction.interactionText`.

**Method fire-point** · [`assess-evidence-applicability`][assess-evidence-applicability]: At this pre-reconcile
`resolve-review-applicability` stop, apply the method to each supplied review projection whose applicability carries
`judgmentRequired: true`. Show its `supplemental | fresh` recommendation, with whether to run the movement check
first, before the Owner's choice, and the check's findings when the Owner chooses it. A `judgmentRequired: false`
result is final; `merge-safety` never fires the method.

Obtain the Owner's typed choice and submit the returned `selectionAction` unchanged as `offer` beside that
`selection` to:

```bash
arc candidate applicability resolve {workUnitId} -
```

Outside a driven delivery correction, re-enter through `arc review status`; when the correction driver supplied the
applicability stop, resume it with its repository and remote resume input. `continue` retains the earlier attempt;
`request-review` re-enters status and receives the ordinary hosted request action. Applicability reruns, base
movement, and pending checks return to their typed checkpoint; `upgrade` and every `stop` remain stops.

For `requested / await` and either pending result, apply [code-review's hosted await and
settlement][code-hosted-await-and-settlement] with the returned action unchanged.

Hosted delivery-member request and await operations persist their admitted attempt in durable lane progress. Re-enter
through status after each concluded result; do not reconstruct `completedPasses` or route the public member back through
private policy. For the ordinary singleton continuation, retain `policy.payload.pass` as the authorizing
`completedPasses` input. A completed review advances that logical coordinate; pending chunk series and non-pass outcomes
retain the prior count. Only complete coverage counts toward the standard ceiling; fix checks run outside it.

- `clean / complete` — a delivery member re-enters status; an ordinary singleton feeds the returned `attempt`
  unchanged to `arc review resolve -`. Its `reviewOperationId` identifies the producer, while `hostedResultId`
  identifies the result content.
- `findings / triage` — enter [code-review's findings round][code-findings-round], using this caller's required
  verification and delivery/Candidate authoring route. Its committed verified-fix replay precedes push; use the
  remaining [hosted settlement][code-hosted-settlement] phases before re-entering this same status/resolve route.
- `rate-limited | transient-unavailable / try-next-source` — a delivery member re-enters status; an ordinary
  singleton feeds that safe outcome to the same driver call. The outcome does not consume the pass.
- Any ambiguous delivery, stale target, malformed output, source failure, or terminal failure stops. Never replay
  an uncertain request.

After any concluded attempt, invoke the same boundary status action again. The CLI selects the next retained target and
source; only `settled / continue-reconcile` with the typed discharge conjunction advances to Phase 2.

While a hosted await is live, speculative drafting of Completion Notes, Release Notes, and the cleanup plan is
allowed when useful. Do not save, commit, push, archive, or destructively clean from that draft before
`review-settled`.

After every target movement, re-enter through `arc review status` and dispatch its typed action. Do not classify
movement or choose review scope from prose; follow the applicability procedure above when its typed stop is returned.

Before any review-fix commit, run `arc check increment` when the fix includes authored state text the checks read;
completed-only repairs remain exempt.

Request `arc check gate commit` after every review-driven change. Before an approved fix's `verifiedFix` replay,
which attests the approved scope as performed, a `focused` scope also requests `arc check gate push --range --force`
and a `full` scope `arc check gate merge --force` over the new target. A new target invalidates clearance and merge
authorization; never rewrite a prior exact-target result as if it ran on the new head.

The WU stays in `**State:** Integrating` throughout this phase. Composition and archival do not fire here.

---

## Phase 2: Compose, archive, ship

### 3) Confirm review coordination

Confirm the public open-PR review protocol has reduced the routed WU obligation to `review-settled` — the
candidate-entry state, never merge readiness, and never established by a raw local clean report, a launched review
pass, or an unattested result. Candidate assembly begins only after that reduction. Every mutation- or
disposition set must already be approved for its exact target. An approved no-action record-only set may retain its
idempotent channel settlement for the checkpointed final transition, but it cannot remain merely proposed. This is
not the final-head checkpoint; base freshness belongs only to Step 10, after candidate composition.

Only that protocol's settled reduction establishes `review-settled`. Any pre-composition direction to merge once
review settles authorizes autonomous advance through candidate assembly to the final integration interlock; it is
not prospective merge authority over the candidate's not-yet-known head.

Candidate assembly now advances without another proceed turn. Stop only for a material alignment disagreement,
failed quality gate, base conflict, or unexpected state.

### 4) Spec-presence + alignment checks

Read the named work unit's `**Design:**` field with `arc view meta --for {name}`. Locate its projection using
`arc view meta --for {name} --path`, then confirm that every declared spec file is readable beside that meta.
Require `spec-{name}.md` for a single spec or both `spec-{name}-prd.md` and `spec-{name}-rfc.md` for a layered
design. If the declaration is incomplete or a file is missing or unreadable, stop and name the missing or
unreadable part. Restore the declared design in the work unit's projection, then repeat this check.

Bind alignment and composition to the canonical settled WU change set, completed task outcomes, spec intent and
non-goals, success-criteria disposition, and verification evidence. The alignment checks below are soft; rarely
block if [`create-spec.md`][create-spec]'s alignment checks passed. Stop on material disagreement with final reviewed
scope; correct the source of truth before recomposing.

#### PROJECT-PRD

Always evaluated. Surface conflicts between final reviewed scope and PROJECT-PRD Principles / Out of Scope.

#### TECHNICAL-OVERVIEW

Fires only when the PRD touched technical surfaces (tech stack, architecture, runtime, dependencies,
infrastructure). Independent of the PROJECT-PRD check — scope distinction is the trigger.

### 5) Compose Release Notes Entry

Compose a public entry into the meta's archive-phase `## Release Notes Entry` section. Describe only
shipped reader/operator-visible outcomes supported by the exact candidate diff. Never include WU names or slugs,
task or phase references, branches, roadmap pointers, internal review or provider machinery, other internal
development jargon, or planned-but-unshipped work. Publicly supported review concepts and configuration may be
named when they are the shipped outcome.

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

Omit the entire section when nothing reader/operator-visible ships; otherwise size it to what shipped. Step 7 saves
the edit.

### 6) Compose Completion Notes

Compose narrative Completion Notes into the meta file's archive-phase `## Completion Notes` section. Distinguish
delivered scope, material deviations or supersessions, and verified evidence. Synthesize the result; never repeat
the task list's verbatim record or git history. Size it to what there is to say. Always present — not omittable,
unlike Step 5's Release Notes. Step 7 saves it.

### 7) Save completion content and remove the review copy

Request `arc check increment` and stop on failure, then save the composition with `arc save`.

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

See [DEV-RULES.ARC][dev-rules-arc] § Commit format and the [`commit-footer` method][commit-footer].

### 8) Cadence dispatch — `archive.cadence`

Read `archive.cadence` from [`arc-config.yml`][arc-config]:

- **`with-integration`** (default): Invoke [`archive-work-unit.md`][archive-work-unit] inline. Its `arc archive`
  write flips `Integrating → Shipped`, moves the work unit's records to their dated archive placement, records the
  logical `Branch → [none]` and the `PR URL` / `Completed` finalize facts (sourcing the PR URL from this ceremony's
  open PR), and closes any cohort this work unit completes. Physical branch/worktree teardown is **not** archive's:
  it is Step 11's post-merge cleanup below. Returns; resume at Step 9.
- **`manual`**: Skip inline invocation and proceed to Step 9. The archive then awaits its own invocation after landing;
  Step 11 does not run it.

**Persisted archive recovery:** When the same work unit is already Shipped in completed placement, enter the
recovery route in [`archive-work-unit.md`][archive-work-unit]. Require a successful archive report and save any
outstanding Closeout at each reported cohort path before resuming. An open PR returns to Step 10. A merged PR
returns to the merged-at-head tail below.

### 9) Final push

Push the candidate tail: Step 7's review-copy removal, under either cadence.

> [!CAUTION]
> `push-interlock` release — `workflowPush`: `origin {branch}`.

After push, this is a provisional integration candidate, never merge readiness. Recompose its exact target, invoke
`arc review changeset resolve -` with `{ kind, baseRef, diffBaseSha, headSha }`, apply
[`review-chunking`][review-chunking] when its typed action requests selection, and make Step 2's review applicability
judgment. Only Step 10's exact-head integration authorization can release the merge.

### 10) Behind-base reconcile gate and merge

Apply the current WU's exact reconcile before composing a checkpoint:

```bash
arc wu reconcile {name} --apply --json
```

`pending` surfaces every advisory reference immediately and requires direction to retain them or a correction and
rerun. After correcting authored text the checks read, run `arc check increment` and save the correction with
`arc save` before rerunning reconcile; completed-only corrections need no check.

`conflict` stops on its typed reason. `clean` continues to the checkpoint below, and so does `applied`, whose
dependent-owned repairs the reconcile has already written.

On every entry, inspect the index, local HEAD, and current PR head for the exact review copy
`.arc/specs/{name}/spec-{name}.md`. Use the Step 1 resolver at the local branch head to confirm the open PR.
For `ambiguous` with `headAhead: true` and one open candidate, follow the exact PR-head lookup below.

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

Invoke the checkpoint:

```bash
arc integrate checkpoint {name}
```

Invoke the checkpoint once per entry. Dispatch only on its typed `state` / `nextAction`, render the supplied next
action and presentation or remedy, and do not reconstruct movement, provider, eligibility, or review policy from its
payload.

The checkpoint reduces machine-proved `applicable` currentness internally, with no attended step. Follow every
surfaced Candidate-applicability action exactly:

- `candidate-applicability / rerun-checkpoint` invokes its supplied remedy and restarts this step.
- `candidate-applicability / stop` and `candidate-applicability / upgrade` render the typed result and stop. These
  arms never offer an authority selection.
- `candidate-applicability / request-authority` renders `payload.selectionOfferText`,
  `payload.recommendedActionText`, and `payload.selectionPromptText` verbatim, then stops for the named authority's
  explicit choice. Do not infer a selection from the recommendation.

**Method fire-point** · [`assess-evidence-applicability`][assess-evidence-applicability]: On this post-reconcile
route, when `payload.applicability.judgmentRequired: true`, load and apply the method to the supplied bounded
review or verification residual. Show its `supplemental | fresh` recommendation before the existing authority
selection; only the recorded selection acts. A `judgmentRequired: false` result is final, and `merge-safety` never
fires the method.

After an explicit `covered`, `targeted-check`, or `changed` choice, compose the strict input from
`payload.resolutionSelector`, adding `selectedBy` (the selecting actor) and `choice`. For `targeted-check`, also add
`targetedEvidenceRef`, the completed check's evidence reference; the review movement check runs at most once for a
movement. Other evidence kinds retain their ordinary bounded verification. Then invoke
`arc candidate applicability resolve {name} -` with that input. For `covered` or `targeted-check`,
`resolved / continue` and `exact-replay / continue` mean the selection is recorded; restart this step. Only
`resolved / establish-new-root` or `exact-replay / establish-new-root` — produced by an explicit `changed` choice —
follows ordinary scope selection, completed verification, `arc attest {name} --new-root --json`, and the ordinary
attestation commit and push contracts before a checkpoint rerun. Every stale, conflicting, invalid, or unavailable
resolution follows its typed next action without substituting a selection in prose.

`candidate-publication-required / resume-pre-publication` renders its supplied reason, detail, coordinates, and
`payload.recommendedActionText` verbatim and invokes `payload.attestArgv` unchanged. A returned `publication-pending` or
`hosted-review-pending` locus keeps publication. A `blocked / establish-new-root` result has no locus: the staged
subject is not the recognized Candidate. Render its `recommendedActionText` and `delta`, then stop. When the change is
not intended, set it aside from both the index and the working tree, for example with `git stash`, then restart this
step; for an intended change, follow ordinary scope selection, completed verification, the returned `continuation.argv`,
and the ordinary attestation commit and push contracts, then continue with the locus it returns. For any other locus,
invoke the returned `locus.nextAction.command` and follow that ordinary pre-publication procedure. At
`candidate-publish-ready`, invoke `arc publish {name} --json`; require its idempotent `unchanged` result, then complete
the already-open Step 2 review for any carried reservation. After an attestation on this route, check for a staged
change to the review copy as [`verify-work-unit.md`](verify-work-unit.md) Step 3 does, even when `designExport` is
absent, and commit and push it when one is staged:

> [!CAUTION]
> `push-interlock` release — `workflowPush`: `origin {branch}`.

After the carried review finishes, restart this step at the review-copy check. Ordinary review and publication
settlement remain authoritative; Candidate applicability supplies neither verdict.

`candidate-publication-required / refresh-shipped-delivery` renders `payload.recommendedActionText` verbatim and invokes
`payload.attestArgv` unchanged. Require its unchanged `delivery-status-required` locus, then restart this step at the
review-copy check. A `blocked / establish-new-root` result has no locus: render its `recommendedActionText` and `delta`,
then stop. When the change is not intended, set it aside from both the index and the working tree, for example with
`git stash`, then restart this step; an intended change is not a refresh and stops for direction. This shipped
continuation does not enter private pre-publication review or invoke `arc publish`.

`terminal-rebind-required / reconcile-delivery-state` invokes its supplied `remedy.argv` with `remedy.stdin`
unchanged. `rebound / rerun-checkpoint` restarts this step; every other typed result stops.
This reuses ordinary delivery reconciliation and adds no new operation.

`recompose-required / rerun-checkpoint` invokes its supplied remedy and restarts this step.

`candidate-convergence-pending / run-convergence-verification` uses only the supplied `action.requiredScope`:
`focused` requests `arc check gate push --range --force`; `full` requests `arc check gate merge --force`. Retain
`action.verificationKind`, obtain a fresh verification evidence reference, replace only the `{verificationEvidenceRef}`
operand in `action.attestArgv`, invoke that exact argv, then restart this step. Never
invoke the placeholder-bearing argv unchanged or substitute the Candidate root verification reference.

`blocked / stop` renders its supplied reason, detail, and structured remedy, then stops. The delivery-native
`queue-not-atomic` refusal remains a stop and follows its supplied action. `ready / request-approval` continues at the
ready checkpoint below.

`blocked` with `retarget` or `reopen-and-retarget` renders the returned reason and remedy, then stops for explicit
direction to apply that exact remedy. On direction, invoke `remedy.argv` with `remedy.stdin` unchanged.
`remedied / terminal-checkpoint` restarts this step. `remedied / teardown-member` returns to the delivery teardown
path with its exact `selectedDeliverableId`. `blocked / trigger-ref-restore-required` renders its exact ref/head and
stops for Owner approval before restoring only that missing ref, then reruns the same remedy. Every other result
stops.

`reconcile / reconcile-base` and `reconcile / reconcile-regenerable` enter the base-merge arm by invoking the
checkpoint's supplied `remedy.argv` unchanged. The remedy binds the checkpoint's exact movement observation and
Candidate head. `base-moved / rerun-checkpoint`, `head-moved / rerun-checkpoint`, and
`head-contained-by-base / rerun-checkpoint` restart this step. `blocked / stop` and `conflict / stop` stop before every
later fire point, except a base conflict (`blocked / stop` with reason `conflict`, or `conflict / stop`). Before
stopping, render the supplied semantic reason, detail, decisive coordinates, and `continuation` remedy or terminal
explanation. `skipped-clean / continue-reconcile` restarts this step without a push. On `merged / run-quality-gates`,
request `arc check new-head --from <pre-merge head>`, using the returned `expectedHead`; when the result's
`dependencyChange` is not null, reinstall the project's dependencies first. Make no applicability or review judgment
before the checkpoint classifies the exact target.

Resolve a base conflict by hand: merge the base without rebasing and resolve it. Commit without a prior approval unless
the resolution is a design question, with more than one defensible resolution differing in something a user, a test or
another unit would see; whether it combines both sides or lets one yield does not decide that. Name in the commit body
each alternative set aside and why it is strictly worse; where you cannot, stop for approval before committing. Then
request `arc check new-head --from <pre-merge head>`, push, and restart this step; the applicability stop that follows
reads the resolution.

For `merged / run-quality-gates` only, push the reconciled head.

> [!CAUTION]
> `push-interlock` release — `workflowPush`: `origin {branch}`.

Restart this step. The checkpoint now owns Candidate applicability, ordinary publication settlement, delivery
rebind, review status, and final readiness over the pushed exact head. No checkpoint approval carries across the
overlapping base-merge arm, and review carries across it only as the typed applicability result decides;
disjoint movement follows the typed applicability result without a fresh review by default.
Advisory receipts are not merge authority.

On `ready / request-approval`, render `payload.interlockSurface.machineEvidence.text` verbatim.

No commit or push may occur after `ready`.

Re-enter status once over the checkpointed head, in Step 2's status scope, and surface its `hostReview`, the host's
own review verdict — a merge blocker the ready evidence does not clear. `changes-requested` names each blocking
review's author, ID, and reviewed commit; the host refuses the merge while one stands, so obtain Owner direction to
dismiss it or request re-review before merge. To dismiss a review service's review on that direction, pass
`{ "schemaVersion": 1, "target": <target>, "review": <blocking review> }` to `arc review hosted dismiss -`, with the
exact `{ repository, pullRequest, headSha }` target and the blocking review unchanged. It refuses a person's review or
one whose service still has an unresolved thread, and writes the dismissal message itself. `approval-required` names
a host approval still missing. On `unavailable` or a status refusal, surface the detail and inspect the PR's native
review on the host instead.

> [!IMPORTANT]
> `integration-interlock`: Stop after the ready evidence and `hostReview` read. Surface each,
> the candidate-tail diff with the removed review copy named rather than diffed, the composed Release Notes entry and
> Completion Notes, the review applicability calls and targeted verification retained from Step 2,
> the approved responses already performed there and the final dispositions carried by the checkpointed settlement
> plan, and the Owner direction obtained for any `hostReview` blocker.
> State that completed responses are not re-approved at this gate; approval executes the exact remaining plan,
> settles the review-response channel — hosted settlement already ran at Step 2 — ends review, and authorizes merge
> of the checkpointed head. Approval authorizes that exact request; it does not satisfy required checks and is not
> an instruction to invoke merge this turn while those checks are pending. Close with `Approve (or redirect)?`.

If direction requests a composition correction instead of merge authorization, keep the candidate unmerged. Edit
the requested correction into the meta, in place once it is archived, and save it with `arc save`, running
`arc check increment` first while the meta is not archived. A correction to tracked files instead appends a commit —
never amend or rewrite the pushed head — then reruns affected gates and routing and pushes through the configured
release route. Rebuild the checkpoint over the resulting head.

Retain the authorized checkpoint until closeout and cleanup succeed. After approval, if the interlock surfaced
required checks as not green, do not invoke merge this turn. Re-enter once they are green. If required checks were
green at the interlock, invoke:

```bash
arc integrate merge {name} --checkpoint {payload.checkpointHandle}
```

On `merged / complete`, check `payload.landingLink.state` before closeout. For `written` or `not-applicable`,
retain the result for the exact landed head and proceed to delivery closeout. For `not-written`, surface
`payload.landingLink.detail` and keep the branch and checkout. After repairing the reported condition, invoke
`payload.landingLink.remedy.argv` unchanged. Continue after the retry reports `merged / complete` with the link
`written`.

`awaiting-checks / retry` keeps the checkpoint and draft lock; surface `payload.observationKind`, `payload.checks`, any
`payload.diagnosticFailures`, and `payload.detail` when present, then end the foreground attempt. Do not re-invoke
recursively. A later retry invokes `payload.retry.argv` unchanged; the verb revalidates the exact approved target and
lifecycle, so the prior approval carries only while both remain unchanged. `invalidated / checkpoint` returns to the
checkpoint. `invalidated / reconcile-base` invokes the supplied `remedy.argv` unchanged; the remedy carries the
planner-observed `--expected-base` and approved `--expected-head`. When settlement reports `fix-not-performed`, complete
the approved fix and submit its exact `verifiedFix` response at the approved verification scope before re-checkpointing
the resulting head; the prior merge approval does not carry to a changed head. Dispatch the typed base-merge result
through the same result arms above, including the new-head check, push, checkpoint, and approval after
`merged / run-quality-gates`. `blocked / stop` stops. Render the merge result's supplied `nextAction` and remedy or
terminal explanation on every non-success arm rather than deriving a continuation from its evidence fields.
The integration interlock is the sole merge authority.

On a `merged-at-head` resume, confirm the landing-link result for the exact request and landed head before closeout.
Use the retained `written` or `not-applicable` merge result for that target or replay the retained approved checkpoint with
`arc integrate merge {name} --checkpoint {handle}` after confirming it binds this repository, PR number, and head. Apply
the same landing-link result check to the replay. If the result is unconfirmed and the checkpoint is unavailable,
surface the missing evidence and keep the checkout. Recover the exact approved handle or completed merge result
for the landed request, then resume here. For a delivery, the checkpoint's typed arm has already
bound the exact terminal claim, landed heads, residual, top target, and member-review conjunction before the integration
interlock.

Invoke delivery closeout with the exact current change-request repository bound as `repositoryRef` in Step 1:

```json
{"workUnitId":"{name}","repository":"{repositoryRef}","remote":"origin"}
```

```bash
arc delivery closeout -
```

`closed-out` renders `recommendedActionText` and continues. `blocked` renders `recommendedActionText` and stops;
every other typed result stops. The call is idempotent and returns `closed-out` with no plan IDs for an ordinary
non-delivery work unit.

### 11) Post-merge worktree cleanup

Under `manual`, the archive awaits its own invocation: stop after delivery closeout, keeping the checkout, and report
that [`archive-work-unit.md`][archive-work-unit] runs when it is invoked for this work unit; that workflow resumes here
at teardown once the archive and any reported cohort Closeout are complete. Under `with-integration`, archival completes
before merge.

After archival and delivery closeout succeed, run `arc teardown <wu-name>` under the pre-merge
`integration-interlock` approval. This is the **physical** branch/worktree teardown the archive (Step 8) leaves: it
runs post-merge, since a merged branch can only be reaped once its PR has landed. The verb resolves the shipped
WU's branch and composes the cleanup deterministically, presence-guarded throughout — a resume that re-enters
after a partial teardown skips what is already done:

- reaps the merged branch with a **merged-safe** delete, containment-checked against the upstream — so squash and
  rebase ships are handled where a reachability-from-base delete would refuse, and never a force delete;
- deletes the live remote head too when the branch has provably landed in the base (a plain merge leaves it to
  linger; a host's delete-on-merge already removed it — the idempotent no-op). When only the upstream copy proves
  preservation, the remote head is left intact and surfaced;
- from outside a distinct linked worktree, removes it after the existing clean and user-surface guards;
- from inside that worktree, preflights cleanliness, preservation, and every user-surface reconciliation before
  detaching `HEAD`; the personal `arc.selfTeardownMode` preference defaults to `husk`, leaving an unlocked,
  stamped terminal husk after reaping refs. With `remove`, the CLI moves to primary and removes the checkout;
- keeps the primary/in-place arm unchanged — switch away from the WU branch and reap refs without husking;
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

---

## Related workflows

- [`reopen-work-unit.md`](reopen-work-unit.md) — the inverse; Integrating → Active (withdraw from review).
- [`prepare-work-unit.md`](prepare-work-unit.md) — preceding private-review ceremony; Active → Integrating.
- [`archive-work-unit.md`](archive-work-unit.md) — cadence-invariant archival; invoked inline under
  `with-integration` or explicitly under `manual`.

---

[review-chunking]: ../../../methods/review-chunking.md
[assess-evidence-applicability]: ../../../methods/assess-evidence-applicability.md
[commit-footer]: ../../../methods/commit-footer.md
[pull-request-format]: ../../../methods/pull-request-format.md
[archive-work-unit]: archive-work-unit.md
[session-handoff-finalize]: ../session-lifecycle/session-handoff.md#same-session-finalize-pass
[create-spec]: ../create-spec.md
[arc-config]: ../../../arc-config.yml
[dev-rules-arc]: ../../../../system/rules/DEV-RULES.ARC.md

[code-convergence]: ../../../methods/code-review.md#convergence
[code-successor-decision]: ../../../methods/code-review.md#successor-decision
[code-coverage-selection]: ../../../methods/code-review.md#coverage-selection
[code-chunk-gate]: ../../../methods/code-review.md#chunk-gate
[code-ceiling-override]: ../../../methods/code-review.md#ceiling-override
[code-findings-round]: ../../../methods/code-review.md#findings-round
[code-hosted-await-and-settlement]: ../../../methods/code-review.md#hosted-await-and-settlement
[code-hosted-settlement]: ../../../methods/code-review.md#hosted-settlement
[code-local-operation]: ../../../methods/code-review.md#local-operation
