---
purpose: Prepare a verified Candidate of a design unit with a delivery plan for publication, and carry its member
  reviews and Candidate actions during integration.
audience: agent
arc:
  methods:
    - code-review
    - classify-review-risk
    - commit-footer
    - assess-evidence-applicability
---

# Workflow: Prepare Design Unit for Publication

Prepare the verified Candidate of a design unit with a Delivery Plan for public integration. Verification remains the
final execution task; this workflow starts from its durable Candidate attestation, settles private review and
convergence, then schedules publication. A design unit without a Delivery Plan never comes here: it publishes from
[`verify-design-unit.md`](verify-design-unit.md).

**When to use:** Steps 1–3 need all tasks in `tasks-{name}.md` closed, `**State:** Active` in `arc view meta`, and a
Candidate locus from the typed integration boundary. The two sections after them serve
[`integrate-design-unit.md`](integrate-design-unit.md) once the design unit is `Integrating`. Enter one only from the
step there that names it, and go back to that step when it is done. Neither starts preparation again.

> [!NOTE]
> **Active with no Candidate?** Finish [`verify-design-unit.md`](verify-design-unit.md), including `arc attest`.
> **Already Integrating, and not sent here by integration?** Publication already began; load
> [`integrate-design-unit.md`](integrate-design-unit.md).

Pass `--json`, where it is offered, to every review and landing command whose fields a step reads, retries and printed
commands included.

---

## 1) Resolve the Candidate preparation locus

Invoke `arc status {name} --json` and require the Candidate-bearing Active boundary. Session initialization and
recovery project this state as `sessionType: prepublication` with `workflow: prepare-work-unit`; never infer it from
`Current Workflow`, `Next Action`, or the meta's session context.

Before composing review, inspect whether the Candidate has plan-owned private member targets:

```bash
printf '%s\n' '{"entryMode":"prepublication"}' | arc delivery entry inspect -
```

Dispatch only on the typed result. `not-applicable` means the design unit has no Delivery Plan: leave for
[`verify-design-unit.md`](verify-design-unit.md), which publishes it. `validate-canonical` carries its exact `planId`
into [Deliver Stack][deliver-stack] § Prepare private delivery candidates; complete only that bounded authoring and
gate-preparation section, then return here without publishing. `refused` renders `recommendedActionText` and stops. Any
other result stops as a pre-publication entry contract violation.

Re-enter every review operation only through the public typed protocol in Step 2. Retain any returned operation ID
and follow its last `state` / `nextAction`: resume local work with `arc review local resume -`, and re-invoke the
owning idempotent verb for response, reduction, or pre-publication composition. When no public action can advance,
leave the Candidate in `Active` and state the exact source change or direction required for re-entry.

## 2) Settle pre-publication review

From the local Candidate branch, compose the change-set routing facts — content kind, risk, determinacy,
ownership, and surface authority — as the author judgment the repository cannot read. The lane routing target, the
routed `standardReview` projection, the design unit's `Class`, and the effective author self-review activity are
composed from repository state by the command below. Use those values as returned.

**Method fire-point** · [`classify-review-risk`][classify-review-risk]: Load and apply it to set the risk fact.

**Size every call before it runs.** Before the initial invocation and before invoking each carrier,
run [code-review's chunk gate][code-chunk-gate] and carry its selected scope as `standard.scopeMode` in `--lanes`. The
initial invocation saves that scope mode in the Candidate boundary as author judgment, so size it over the exact
target the command composes: `kind: change-set`, `baseRef` the configured `branch.base`, `diffBaseSha` the sole
merge base of `refs/heads/<branch.base>` and `HEAD`, and `headSha` `HEAD`. Size each carrier over the envelope's exact
`target` (below), chosen coverage, and any correction scope.

Invoke `arc review pre-publication <design-unit>` with the routing facts in `--change-set` and the scope mode, any
one-run invocation override, and any approved ceiling override under `standard` in `--lanes`. Carry a completed author
self-review as `--self-review settled` only when the effective method is active and ran; omit the option when the
method is inactive. An explicit Owner selection of a configured standard source is
`lanes.standard.invocation: { mode: "force", sourceId: "<source-id>" }`; configured order remains the default when it is
absent.

After the Owner of the active design unit explicitly accepts the current review terminus, give
`arc review pre-publication <design-unit> --lanes -` this JSON request on stdin:

```json
{ "standard": { "terminus": { "mode": "owner-accepted" } } }
```

When the scope must be named, include `scopeMode` beside `terminus` inside `standard`. When the procedure asks for new
author judgment, as after a verified fix advances the Candidate, also supply `--change-set`, and `--self-review settled`
when the effective method is active and ran. The command authenticates that Owner and records the acceptance, returning
its `terminus` key; that record never means clean, converged, no-op, or evaluator-satisfied. Follow the returned next
action, which may first ask for the author check. The Owner's decision is the authorization, so do not ask for a second
confirmation while the exact Candidate remains current.

Follow the typed pre-publication continuation across a re-root. Inherited complete standard-review passes still count
toward the ceiling, while older producer evidence remains bound to its original target.

Apply [code-review's convergence procedure][code-convergence] to each concluded look or eligible plain commit.
For an explicitly authorized additional complete pass, carry the exact authorization as
`lanes.standard.additionalPassAuthorization` in `--lanes`.

Supply `--change-set`, `--lanes`, and `--self-review` on the initial invocation and whenever the procedure explicitly
requests new author judgment. After each review operation, re-enter through the envelope's typed pre-publication
continuation: `nextAction.command`, or, where that command is `arc review respond -`, the envelope's
`nextAction.resumeCommand`, retained and run once the response completes. The opaque resume carries judgment the
repository cannot recover. It drops `standard.terminus` after `candidate-fix-pending`, because the response changes
the reviewable Candidate subject and requires fresh Owner direction. Once `owner-accepted` lands, the durable boundary
carries it through convergence; do not restate it. For a canonical delivery, each re-invocation examines every exact
member in plan order and recomposes the last. Follow the returned exact target and policy action; never enumerate
members or preserve a separate review cursor in prose.

A `candidate-unexplained-delta` refusal names the Candidate's continuation. When it carries `applicability`, the
current subject holds a delta no recorded response explains: render `applicability.selectionOfferText`,
`applicability.recommendedActionText`, and `applicability.selectionPromptText` verbatim, then stop for the named
authority's explicit `covered`, `targeted-check`, or `changed` choice. Do not infer a selection from the
recommendation. Compose the strict input from `applicability.resolutionSelector`, adding `selectedBy` (the selecting
actor) and `choice`; for `targeted-check`, also add `targetedEvidenceRef`, the completed check's evidence reference.
Then invoke `arc candidate applicability resolve {name} -` with that input. For `covered` or `targeted-check`,
`resolved / continue` and `exact-replay / continue` mean the selection is recorded; re-enter pre-publication. Only
`resolved / establish-new-root` or `exact-replay / establish-new-root`, produced by an explicit `changed` choice,
follows ordinary scope selection, completed verification, and `arc attest {name} --new-root --json` before
re-entry. Every stale, conflicting, invalid, or unavailable resolution follows its typed next action without
substituting a selection in prose. A refusal without `applicability` renders `remedy.text` and invokes `remedy.argv`
unchanged once the condition it names is met.

The envelope's `target` is the exact target every exact-target operation below binds against. A null `target`
means the checkout could not compose one; resolve the returned advisory before invoking any operation. The lane
`target` inside `policy` routes the standard lane and does not identify a review.

At `candidate-fix-pending` with `nextAction.command: arc review respond -`, the pass may already be `pass-complete`,
`owner-accepted`, or `coverage-required`, but its current findings response is still unfinished. Use
`nextAction.responseOperationId` and `nextAction.responseSource` to resume that exact producer through the typed `arc
review respond -` action and [code-review's findings round][code-findings-round]. Reconstruct a lost proposal from this
bound source and obtain any approval still required; continue an existing approved response from its durable
disposition. Re-enter pre-publication through the retained `nextAction.resumeCommand` only after durable response
completion. The pass conclusion does not authorize publication while this response remains pending.

**After a converged fix check.** Before `arc review local prepare` or a hosted request admits the next look, and when a
non-null `reservation` appears at convergence verification or publication, run [code-review's successor
decision][code-successor-decision]. This caller's available stop re-enters with
`lanes.standard.terminus: { mode: "owner-accepted" }`; keep an unchanged accepted decision on re-entry.

The non-null `reservation` is the driver's `awaiting-change-request / open-change-request` continuation. Retain the
hosted-first reservation when continuing review and follow the envelope through `candidate-publish-ready`.

A null `policy` means no lane operation is open — follow the envelope's `nextAction.kind`, one of
`run-self-review`, `run-convergence-verification`, or `publish-candidate`. Otherwise follow only the `policy`
state/action pair:

For `run-self-review`, run [code-review's author check][code-author-check] before re-entry. Carry
`--self-review settled` only when the effective enabled check ran; omit it when inactive.

For `run-convergence-verification`, use only the typed action's `nextAction.requiredScope`: `focused` requests
`arc check gate push --range --force`; `full` requests `arc check gate merge --force`. Retain
`nextAction.verificationKind`, obtain a fresh verification evidence reference — a commit, a CI run ID, or a check and
its result at the named head, never a local path — replace only the `{verificationEvidenceRef}` operand in
`nextAction.attestArgv`, and invoke that exact argv. Never select a verification scope in prose or substitute the
Candidate root task-list reference. Complete the final forced merge check without an intervening commit. Commit nothing
between the attestation and re-entry either, including the review copy the attestation stages.

- `no-op | pass-complete / none` — lane complete.
- `owner-accepted / none` — standard lane complete by the design unit's Owner explicitly accepting the risk.
- `ready / local-prepare` — invoke `arc review local prepare -`, carrying the chunk gate's selected scope as
  `policyJudgment.scopeMode`, as well as in the procedure's `--lanes` on re-entry.
- `coverage-required / select-coverage` — apply [code-review's coverage selection][code-coverage-selection] with
  `policy.payload.responseRequired` and this caller's Owner-stop continuation.
- `findings / respond` — enter the disposition protocol below.
- `approval-required / obtain-ceiling-override` — apply [code-review's ceiling override][code-ceiling-override],
  retaining this procedure's exact lane request and continuation.
- `chunk-pending / continue-chunks` — continue the selected local chunk series.
- `stale-target / select-scope` — rerun chunking against the current target.
- `blocked | unavailable | invalid-override / stop` — surface diagnostics and stop.

When local prepare returns `coverage-required / select-coverage`, apply [code-review's coverage
selection][code-coverage-selection], including its range measure and selected lane scope.

Apply [code-review's local operation][code-local-operation] to launch and attest, resume and reduce, and follow
command remedies. Retain the pre-publication command's opaque resume and exact operation bindings.

For every durable producer findings action, run [code-review's findings round][code-findings-round] with its exact
source and the following Candidate-owned verification/authoring continuation.

When an approved fix includes authored state text the Markdown checks read, run `arc check increment` before its
commit; ordinary corrections and spec-changing amendments use this same request.

Approved fixes request `arc check gate commit`. Before their `verifiedFix` replay, a `focused` scope also requests
`arc check gate push --range --force`, and `full` requests `arc check gate merge --force` over the new target; Candidate
convergence verification repeats it. Disclose applicability from the actual delta: `targeted` for confidently narrow
non-interacting record/lifecycle changes, `focused` for a bounded interaction, and `full` for behavioral, authority,
contract, materially interacting, or uncertain changes. The approved scope does not select fewer checks.

The shared committed `verifiedFix` replay must return `candidate-advanced / continue-review` or idempotent
`candidate-current / continue-review`. When it reports `design-exported`, commit the re-exported review copy as
`taskCommit` under the same approved increment before any Candidate-currentness or delivery-preparation read.

After an approved fix changes the Candidate, rerun Step 1 and repeat [Deliver Stack][deliver-stack]
§ Prepare private delivery candidates when directed before re-invoking pre-publication review.

Proceed only from `candidate-publish-ready`; its durable boundary carries any hosted-first reservation or exact
Owner-accepted terminus into publication without classifying either as settled, no-op, or clean.

## 3) Schedule publication

> [!IMPORTANT]
> `workflow-interlock`: Stop before publication unless the Owner has already explicitly approved this Candidate's
> transition. Present the design unit, its `candidate-publish-ready` Candidate ID and subject digest, and the
> `Active → Integrating` transition. Close with `Approve publication?` and await approval before invoking the
> verb. If the Candidate changes before invocation, return to this gate for the new Candidate.

```bash
arc publish {name} --json
```

The verb reads `Next Action` from the boundary it writes. Supply `--action "{pointer}"` only when that read refuses or
is wrong.

The executor fires `Active → Integrating` in one write, with the composed orientation and the publication boundary
and any reservation. An advisory-only reconcile stops before transition; edit, run `arc check increment`, save with
`arc save`, and rerun `arc publish`, or obtain explicit direction to retain all advisories and use
`--allow-advisories`.

Then load [`integrate-design-unit.md`](integrate-design-unit.md). Its Step 1 routes the delivery's publication and first
push; do not push from this step.

## Member reviews during integration

Called only from [`integrate-design-unit.md`](integrate-design-unit.md) Step 2, for a design unit with a Delivery Plan.
Go back to its Step 3 once the conjunction below is settled. Step numbers in this section and the next are
integration's.

Read `integrationBoundary.reservation` from the typed status projection. A null reservation means the standard lane
already settled or was a typed no-op before submission; do not invent a post-PR obligation. A carried reservation
must match the current Candidate and carries the ordered sources and exact obligation. Dispatch only on
`integrationBoundary.nextAction.kind`:

- `resolve-delivery-status` requires a delivery reservation. Execute `integrationBoundary.nextAction.command`. The
  public status reducer for the design unit joins the current delivery bindings and durable review progress, selects the
  first outstanding retained member, observes that member's exact change request and checks, and returns a top-level
  `deliveryCursor`, the complete supporting conjunction, and the driver's next action. Only an exact
  `review-hosted-request` result authorizes provider work. Do not invoke generic prepublication, private source
  selection, or a fallback at design-unit scope.

Every other boundary action stops. Dispatch only on `nextAction` from the status result; `continue-pre-publication`
carries the boundary's own pre-publication `action`, so handle it as that boundary action, never as a review request.

Throughout this iteration, **re-enter status** means execute the design unit's boundary command, an `arc review status`
call, again in the same status scope. Append an authorized judgment option; never narrow a delivery-status action to an
agent-reconstructed member target.

Before source dispatch, run [code-review's successor decision][code-successor-decision] with the returned exact subject;
a selected delivery member uses `deliveryCursor.currentMember.target.headSha` as `memberHeadObjectId`. The design unit's
delivery route supplies its `terminusAction`.

`select-coverage` applies [code-review's coverage selection][code-coverage-selection] to the returned offer and this
caller's stop capability. Re-enter the same status scope through its returned command; retain the resulting admission.

`stop` renders the refusal's `reason`, `detail`, and `remedy.text` verbatim. A supplied `terminusAction` also offers the
exact Owner stop; render its `offer.interactionText` and follow the acceptance procedure below on explicit acceptance.
Otherwise stop, preserve the structured remedy, and follow its exact command after repair.

At `obtain-ceiling-override`, apply [code-review's ceiling override][code-ceiling-override] with this exact status scope
and any supplied member terminus. Carry an approved consequence through `--ceiling-override` on the same status command.

A `review-hosted-request` or `review-local-prepare` result may also carry `terminusAction` after an earlier complete
pass. Surface it as an optional Owner alternative. The successor decision's recommendation above determines whether to
stop for that choice; otherwise, absent explicit acceptance, execute the returned review action unchanged.

Apply [code-review's convergence procedure][code-convergence] to the concluded look and returned applicability. An
authorized additional complete pass is exact JSON in `--additional-pass` on the same status command.

Apply [code-review's chunk gate][code-chunk-gate] before either carrier, using status's returned measure.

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
arc review local prepare - --json
```

Keep the returned member head and driver admission through preparation.

When `action.scopeSelection.mode` is `chunked`, apply [code-review's chunk gate][code-chunk-gate] to the prepared exact
target before launching the local operation. Then apply [code-review's local operation][code-local-operation] and
re-enter the same status scope, retaining the admitted member head.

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

A `ready-to-fix / apply-fix` response never substitutes for the delivery-owned controller.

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
private policy. Only complete coverage counts toward the standard ceiling; fix checks run outside it.

- `clean / complete` and `rate-limited | transient-unavailable / try-next-source` — re-enter status. An unavailable
  source does not consume the pass.
- `findings / triage` — enter [code-review's findings round][code-findings-round], using this caller's required
  verification and delivery/Candidate authoring route. Its committed verified-fix replay precedes push; use the
  remaining [hosted settlement][code-hosted-settlement] phases before re-entering this same status route.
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

Then go back to integration's Step 3.

## Candidate actions at the integration checkpoint

Called only from [`integrate-design-unit.md`](integrate-design-unit.md) Step 10, for a design unit with a Delivery Plan.
In this section **this step** is that Step 10: to restart it, go back to it from its first action.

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
change to the review copy as [`verify-design-unit.md`](verify-design-unit.md) Step 3 does, even when `designExport` is
absent, and commit and push it when one is staged:

> [!CAUTION]
> `push-interlock` release — `workflowPush`: `origin {branch}`.

After the carried review finishes, restart this step at the review-copy check. Ordinary review and publication
settlement remain authoritative; Candidate applicability supplies neither verdict.

`candidate-publication-required / refresh-shipped-delivery` renders `payload.recommendedActionText` verbatim and invokes
`payload.attestArgv` unchanged. Require its unchanged `delivery-status-required` locus, then restart this step at the
review-copy check. A `blocked / establish-new-root` result has no locus: render its `recommendedActionText` and `delta`,
then stop. When the change is not intended, set it aside from both the index and the working tree, for example with
`git stash`, then restart this step; an intended change is not a refresh and stops for direction. This continuation
does not enter private pre-publication review or invoke `arc publish`.

`terminal-rebind-required / reconcile-delivery-state` invokes its supplied `remedy.argv` with `remedy.stdin`
unchanged. `rebound / rerun-checkpoint` restarts this step; every other typed result stops.
This reuses ordinary delivery reconciliation and adds no new operation.

`candidate-convergence-pending / run-convergence-verification` uses only the supplied `action.requiredScope`:
`focused` requests `arc check gate push --range --force`; `full` requests `arc check gate merge --force`. Retain
`action.verificationKind`, obtain a fresh verification evidence reference, never a local path, replace only the
`{verificationEvidenceRef}` operand in `action.attestArgv`, invoke that exact argv, then restart this step. Never
invoke the argv with its placeholder or substitute the Candidate root verification reference.

`blocked` with `retarget` or `reopen-and-retarget` renders the returned reason and remedy, then stops for explicit
direction to apply that exact remedy. On direction, invoke `remedy.argv` with `remedy.stdin` unchanged.
`remedied / terminal-checkpoint` restarts this step. `remedied / teardown-member` returns to the delivery teardown
path with its exact `selectedDeliverableId`. `blocked / trigger-ref-restore-required` renders its exact ref/head and
stops for Owner approval before restoring only that missing ref, then reruns the same remedy. Every other result
stops.

---

## Related workflows

- [`verify-design-unit.md`](verify-design-unit.md) — preceding execution close; attests the Candidate.
- [`integrate-design-unit.md`](integrate-design-unit.md) — begins after `arc publish` at `State: Integrating`, and calls
  the two sections above.
- [`reopen-design-unit.md`](reopen-design-unit.md) — withdraws public integration back to `Active`.

---

[classify-review-risk]: ../../../methods/classify-review-risk.md
[assess-evidence-applicability]: ../../../methods/assess-evidence-applicability.md
[deliver-stack]: ../supplemental/deliver-stack.md

[code-author-check]: ../../../methods/code-review.md#author-check
[code-convergence]: ../../../methods/code-review.md#convergence
[code-successor-decision]: ../../../methods/code-review.md#successor-decision
[code-coverage-selection]: ../../../methods/code-review.md#coverage-selection
[code-chunk-gate]: ../../../methods/code-review.md#chunk-gate
[code-ceiling-override]: ../../../methods/code-review.md#ceiling-override
[code-findings-round]: ../../../methods/code-review.md#findings-round
[code-local-operation]: ../../../methods/code-review.md#local-operation
[code-hosted-await-and-settlement]: ../../../methods/code-review.md#hosted-await-and-settlement
[code-hosted-settlement]: ../../../methods/code-review.md#hosted-settlement
