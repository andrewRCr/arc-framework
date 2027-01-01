---
name: code-review
description: Shared procedures for reviewing a change set through its caller's typed lane actions
arc:
  methods:
    - review-model
    - code-review-author
    - code-review-standard
    - implementation-audit
    - review-triage
    - review-response
    - review-chunking
    - pull-request-format
related:
  - review-model
  - review-triage
  - review-response
override-active: false
---

# Method: code-review

> - **Workflow:** [run-errand][run-errand], [prepare-design-unit][prepare-design-unit],
>   [verify-design-unit][verify-design-unit], [integrate-design-unit][integrate-design-unit],
>   [deliver-stack][deliver-stack].
> - **When:** Reviewing a change set, including a fresh target after approved repairs.
>
> - **Contract:** Execute only the caller's typed review action over its exact target. Shared procedures preserve
>   source verification, complete-set approval, performed-fix evidence, and separate authority for each next look.
>   The caller owns lifecycle state, its CLI dispatch, verification requests, and re-entry.

## code-review.override

[No override configured]

## code-review.default

### Signature and inputs

`code-review(action, exact target, caller continuation) → typed result + evidence | explicit stop`

Inputs are the returned action and immutable target/source bindings, the governing change-set intent and scope,
effective lane and method activity, caller-owned verification and commit context, and the exact re-entry command. Return
the selected verb's result unchanged, with any producer and disposition references, residual or refusal. Each section
below is an independent entrypoint; apply [review-model][review-model] when using any.

Follow the CLI's selected action for [standard code review][code-review-standard] and apply
[implementation-audit][implementation-audit] as its intent-and-implementation rubric.

### Following a printed step

**Signature:** On a singleton or a full Errand, take the result of any review or landing command; leave the step it
names done and the calling step re-entered.

A singleton is a design unit without a delivery plan, and a full Errand has full branch protection. Run the command a
result prints, with its input; never rebuild a request from memory. Add `--json` wherever you read a result's fields,
retries and printed commands included. A refusal prints its result too, so read standard output on a nonzero exit.
`arc review changeset resolve`, `arc review merge-method resolve` and `arc review report` always print JSON and refuse
the flag.

- `continuation` is the step, and `remedy` a refusal's or a blocked result's step. Run its `argv` with its whole
  `stdin`.
- `supply` lists what only you can add. Set each member at its `path` and change nothing else.
- `awaits` names the Owner's decision the step records. Obtain it first.
- `reference` names the ask or fix round the step answers, and its `lifetime` says what ends it.
- `retry` is the return once the step is done. Where its text offers another choice instead, the Owner picks.
- `findingsRemedy` replaces `remedy` when the criteria read that returned has findings.
- **A step that names its own command** has a condition to meet first. Do what its text says, then run it.
- **No `awaits` is no approval.** Publication and the merge keep their asks whatever a result prints.
- **A hosted request or await,** printed or in a status `action`, goes whole by [hosted await and
  settlement][hosted-await]. Where a result names a held pass and no request, take one from `arc review status` or
  `arc review resolve`. Await a request already sent by its handle.
- **A singleton's local read named by status** starts `arc review local prepare -` from `action.request`. Add the
  evaluator, the routing facts and the launch.
- **Other status results:** `run-review` is the calling workflow's review step at this head. At
  `decide-review-continuation`, ask the Owner its `decision.interactionText`, then send `decision.hostedAction` or take
  the [stop line][stop-line]. At `checks-pending`, wait for the checks it names. At `base-moved`, run the checkpoint it
  names, or reconcile the base.
- **A moved head, or marks the refusal calls missing,** needs sizing at the current head: run
  `arc review changeset resolve -` with `forLaunch: true`, mark the criteria the refusal names, and give the launch the
  returned `payload.sizedAt`.
- **Keep the calling step.** A verdict or a recorded receipt ends that one read only: take its findings through the
  [findings round][findings-round], then return and let the calling command say what is owed. When a judgment changed on
  the way, such as a reader lost or a pass chosen, return with the new one.

A failing required check or a blocking host review is the host's, and no result here clears it. A delivery member's
caller sends its own typed actions to the sections below.

### Author check

**Signature:** Before verification or at `run-self-review`, take the aggregate diff and effective author activity;
leave a completed author check or its explicit inactive result before the caller advances.

If [code-review-author][code-review-author] is effectively active, execute it over the aggregate diff against the base
branch and verify each finding at source by [review-triage][review-triage]. What a finding needs next depends on the
vehicle:

- **A singleton** takes [DEV-RULES.ARC's in-scope path][mutation-guard], since the check is the session's own review of
  unfinished work: make each fix that path allows, with no approval round, and name it in the ask that follows. Take any
  finding you would not fix to that ask with its proposed disposition: the look's, or publication's where the look
  leaves nothing to decide.
- **An Errand, or a design unit with a delivery plan,** presents the findings as a standalone non-producer report,
  rendered by `arc review report -`, and obtains complete-set approval before applying fixes. That approval is the
  author fix round's structured gate under [DEV-RULES.ARC's review-increment invariant][review-increment-invariant].

Request `arc check increment` once over the fixes. Do not invoke the producer-backed response command or fabricate a
producer, receipt, or lane result. On a singleton the commit waits for the approval that ends the caller's step. Commit
with the caller's canonical `(code review)` context, reserving lifecycle footers for ceremony commits:

> [!CAUTION]
> `commit-interlock` release — commit the check's fixes as `taskCommit`:

```text
<type>(<scope>): <what the fixes change>

Context: <the caller's context> (code review)
```

The caller records `--self-review settled` only when the enabled check ran; the verification caller runs this section
before its merge gate so fixes precede verification evidence.

### Local operation

**Signature:** At a ready local action, resume, reduction, or operator repair, take the immutable operation and caller
continuation; leave its public typed result or explicit stop.

Launch only from `ready / launch-review`. When no fresh context can run the evaluator, never skip the lane: report that
the review could not run, and stop. On a singleton or an Errand, give `localCodeReaderUnavailable: true` in the printed
step's input (`--local-code-reader-unavailable` on `arc review status`), which routes the read to another source or
offers the stop. Only the project turns standard review off, with `review.standard_sources: []`.

When the returned instructions name earlier findings to re-examine, hand the evaluator each one's text word for word
from the report that raised it, and nothing of your own about them: no summary, title, disposition, or reason for the
fix. Where you no longer have that report, hand over nothing in its place; the instructions give each location.

An evaluator in a separate session starts in the returned review root. It returns its status, result, findings, run
identity, disclosure, and the `targetId` its instructions name to the caller, which submits them unchanged to
`arc review local attest -` from its own checkout, whatever the outcome. Other runtime-owned bindings come from the
immutable operation. Each finding names the report that explains it by `reviewRunId`, not a path, and its `findingId`
ends in its reviewer's number, as `pass-2-F4`, which labels it in the findings report. Until its findings are answered,
keep each returned report outside the review root, where that `reviewRunId` finds it, with no copy in the root. Resume
with `arc review local resume -` and reduce with `arc review reduce -`, preserving the caller's exact target and
admitted source/scope. A chunked action first follows the [chunk gate][chunk-gate]. A command error carries no
dispatchable state without a remedy: render `remedy.text` and continue only through `remedy.argv` with any
`remedy.stdin` unchanged.

Read each returned disclosure. Attest records a result whose disclosure shows an independent run, or a separation
failure the Owner accepted; otherwise it returns one of three stops and records nothing:

- `disclosure-missing / complete-disclosure`: ask the evaluator for the missing answers and attest its result again
  with them; rerun only where it cannot give them. Where a chunked review's disclosure does not account for its pass,
  follow the stop's continuations instead.
- `author-run / rerun-review`: rerun with an evaluator that did not work on the change. No acceptance applies.
- `separation-failure / accept-or-rerun`: the caller's reasoning reached the evaluator, so the result counts only by the
  Owner's word. Show the Owner the stop's `disclosureLine` and ask whether to accept this result or rerun; never choose
  either yourself. On a singleton or an Errand the printed step puts that choice in the look's one ask and records the
  reply by reference. For a delivery member, attest the same accepted result again with `acceptance`: `acceptedBy` as
  the active local identity, `acceptedAt`, and the stop's `resultDigest`.

For a rerun by a fresh evaluator of the same kind, call `arc review local prepare -` again: it returns the pending
review with its stored instructions. For another kind of evaluator, cancel the review and prepare it again. On a
singleton or an Errand, a cancelled pass the Owner chose has one replacement on that approval, by the same evaluator on
the same terms: run the printed prepare with a new launch and, where it asks, the cancelled one's ID as
`retryOfLaunchId`. Another evaluator for it needs fresh approval.

A recorded result returns its `disclosureLine`, as do resume for an ended review and reduce. The line names anything the
evaluator read that may hold the author's notes, or a review it was not assigned, and is otherwise null. With a delivery
plan, show one that is not null with the findings report and beside a clean result; elsewhere the look's report carries
it. The receipt keeps the whole disclosure.

A run that was not recorded (a stopped run that was rerun, or a chunk or seam report replaced before attest) has no
producer, and its findings are still observed defects. Keep its report until no review is in flight and no further pass
is prepared, since a fix committed under a pending review moves its target. Then verify each at source against the head
as it stands, and present those the recorded result did not also report as a standalone report, rendered and approved as
a complete set, as the [author check](#author-check) does, with no response command. A child report the recorded
aggregate incorporated is triaged once, through the aggregate.

Invoke the caller's opaque resume command only after the selected operation's typed protocol completes.

### Convergence

**Signature:** At a concluded standard look or a moved target, take its typed policy and coverage; leave the exact
next admission or the caller's completed-lane result.

**A singleton or an Errand** follows the lane its results report. The comparison of what would land decides whether a
moved head carries its review or owes a read; never judge a head covered, and never offer to. The lane ends when
[review-model's bar][convergence] is met, with nothing asked. The Owner's choice of another complete pass belongs to the
change: it holds across heads until such a pass concludes or an accepted stop names it, so ask for it once.

**With a delivery plan,** apply [review-model's convergence and permission rules][convergence]. Under `full-final`, only
a converged complete pass closes the standard lane; a converged fix check continues to a complete pass by configured
rank. Incremental closure requires the policy's proved chain. A pending or failed invocation spends no completed pass.
The standard ceiling counts only completed passes with complete coverage.

After a material fix, follow the driver's `delegated-agent` action even when hosted sources rank first. Fix and delta
checks run locally; never force a hosted incremental request. After a converged look, configured rank selects a complete
successor. When the look's minor fixes were approved at the `full` verification scope, the driver also offers their
local fix check and selects it at the ceiling; weigh it by [the convergence rule][convergence] before the complete
successor runs. A local complete alternative carries `coverageAdmission: { requestedCoverage: "complete" }` without
correction scope. Never infer an incremental basis or carry an earlier review to a new head by agent judgment. For a
plain commit after convergence, follow the returned delta check without a coverage question: under `incremental` it may
close the same checkpoint-advanced Candidate, and under `full-final` a complete pass follows. A bound member follows its
typed applicability route.

An Owner-directed additional complete pass needs the exact target, preceding producer, logical completed-attempt count,
and next ordinal, carried in the caller's own authorization fields; the same decision covers its named ceiling override.
A status scope that admits none reports that limit. The Owner may direct one to void a run that counted, for what its
disclosure line shows. The voided run's findings are still triaged by [review-triage][review-triage].

### Successor decision

**Signature:** After a converged fix check under `full-final`, before the next look is admitted, take the exact lane
subject and available Owner-stop continuation; leave a recommendation and the selected continuation, without launching
a reviewer.

This serves a unit with a delivery plan; a singleton or an Errand chooses in the look's own ask.

Convergence follows [review-model's rule][convergence], not a clean result alone. `arc review local prepare` admits a
local look as a hosted request admits a hosted one; decide before either runs. After a fix check, a `ready` policy
result with `payload.coverage: complete` means the next look is a complete pass, so this decision comes first.

Run `arc review lane read -`, deriving the request from `arc review lane read --schema`, with a member's exact head as
`memberHeadObjectId` or the caller's Candidate subject. Follow a refusal's remedy. Recommend only stopping or a look
`payload.nextLooks` admits: its `incremental` look when it names one, or a complete pass, which at `ceiling-decision`
needs § Ceiling override. A `disabled` lane or a `refusal` admits no look; surface which. When `payload.lastLook` has
`coverage: incremental`, the fix checks have converged, which says nothing about code the fixes did not touch. Apply
[review-model's successor passes][successor-passes] to `payload.facts`, weighing the last complete pass's critical and
major count, the complete-pass series, and [the re-inspection test][re-inspection]. Prefer a different source for a
successor pass. Say what would change the recommendation. A complete pass never replaces a required fix check.

Honor an existing decision for this exact successor. Otherwise, when recommending stopping, use the [stop
line][stop-line] first. An unavailable stop is a disclosed limit, never a clean result or an invented terminus. The
pre-publication caller also runs this check when a non-null hosted-first `reservation` appears, retaining it when review
continues.

### Coverage selection

**Signature:** At `coverage-required / select-coverage` or `select-coverage`, take the typed response obligation and
listed choices; leave one selected coverage admission or the caller's accepted stop.

**On a singleton or an Errand** the review terms already cover this read, so ask nothing: supply `coverageAdmission` as
the listed choice the look's ask settled. Take the bounded read of the difference unless a complete pass is owed, held
or chosen.

**With a delivery plan,** complete the [findings round][findings-round] first while `payload.responseRequired` is true,
including a converged fix check's minor fixes. Then recommend a listed choice from the latest confirmed signal and exact
correction. Offer an available Owner stop beside it, disclosing when approved material fixes have not been re-examined.
A decline leaves the approved set unchanged and follows the caller's stop continuation.

Before publication, invoke ordinary `arc review local prepare -` for its question. Render
`payload.coverageSelectionAction.interactionText` and the listed choices verbatim. For a published member, status owns
that question: render `coverageSelectionAction.interactionText` and carry its returned admission unchanged into prepare.

> [!IMPORTANT]
> `workflow-interlock`: Stop at the coverage offer. Await the Owner's listed choice or explicit acceptance of an
> available exact stop before continuing review.

Re-enter the same offer/request with the listed choice, as `coverageAdmission` for local prepare or through status's
returned command for that pair. Complete the [chunk gate][chunk-gate] after coverage is known and before the call
carrying the selection. Carry `policyJudgment.scopeMode` and the procedure's lane scope when required. Dispatch the
returned state again; only `ready / launch-review` admits evaluation. Never ask again after status selected it, infer
coverage from a finding count, or combine it with next-pass authorization.

### Chunk gate

**Signature:** Before a carrier runs, take its exact chosen review range and any bound scope selection; leave a
resolved attention disposition and the selected scope or a stop.

An Errand stays whole-target and takes no chunk action. Every other route sizes what the pass will read:

- **A singleton** takes the sizing its launch names, `arc review changeset resolve -` with `forLaunch: true`. A read the
  comparison orders is sized by that comparison, returned as `payload.reviewDifference`: the difference between its two
  trees, and every conflicted path, even one the difference doesn't show. Those same two trees, and every path in
  `payload.coveragePaths`, bind the selection, each chunk's brief, the seam and the aggregate; refuse a partition that
  leaves one out. Give the launch its `scope` and that `sizedAt`; once the difference changes, size and choose again.
- **A published delivery member** uses status's measure of the selected pass at the moved head, without an additional
  whole-member measure for a fix check.
- **A delivery-planned unit before publication** measures once coverage is known: a first or complete review uses the
  whole target; a fix check uses `diffBaseSha: correctionScope.predecessorHeadSha` and the current head with the
  target's kind and base ref. A private member's retained whole-member selection serves only complete review.

Keep a recorded `stays one design unit` decision silent while its evidence is semantically unchanged. Otherwise invoke
`arc review changeset resolve -` with the exact range and its bound `scopeSelection`. `disabled / none`,
`below-threshold / continue-review`, `scope-selected / continue-review`, and `evidence-unavailable / continue-review`
continue without attention text. `delivery-bound / continue-review` renders its action, so the caller follows it and
uses the bound plan without also offering chunks. At `consider-chunks / select-review-scope`, render
`recommendedActionText` verbatim and apply [review-chunking][review-chunking].

No carrier runs with unresolved exact-target attention. A bounded selection must return `scope-selected`; an explicit
capable whole-target choice closes attention while retaining `consider-chunks`. Delivery's action must carry its exact
chunked selection or the exact forced hosted whole-target invocation selected by the Owner. A stale or missing selection
returns to the owning route before any carrier. Carry selected scope through local prepare and caller re-entry. For a
chunked action, run contract-closed chunks, the dedicated seam, and a fresh aggregate against the returned review root
and rubric; attest only the aggregate result, never partial chunks or seam reports.

A chunked pass never becomes a whole-target hosted one by itself. Where a launch returns `payload.chunkedCodeRead`, its
local reader cannot run: recover that reader, or have the Owner choose a whole-target pass by a listed `hostedSources`
source or an [accepted stop][stop-line].

### Ceiling override

**Signature:** At `obtain-ceiling-override`, take the exact consequence and lane subject; leave one explicit named
admission authorization or the caller's stop, without requesting a pass.

On a singleton or an Errand the last allowed pass carries this choice in its own ask, so take this section there only
where a result returns the state itself. Recommend from the counts that result carries.

For a delivery-planned unit, run the schema-derived lane read with the same exact subject and member selector. Follow a
refusal's remedy. From `payload.facts`, show `completePasses` against `ceiling` and `fixChecksSinceLastComplete` rounds.
Recommend another complete pass or stopping by [review-model's successor passes][successor-passes]. An incremental look
that `payload.nextLooks` names runs outside the ceiling and needs no override. The ceiling bounds autonomous spending,
not advice, and the recommendation grants no pass authority.

Render the exact consequence and any supplied `terminusAction.offer.interactionText`, then stop. Only explicit
approval of that consequence admits its one complete pass. Re-enter the caller's same target/lane or status scope with
the returned consequence serialized unchanged; use only a lane admission that caller supports. With a delivery plan,
keep `conditionalPassAuthorizationId` and its returned `payload.policyRequest` unchanged through performance and
rerouting. Fix and delta checks neither spend nor inherit complete-pass authority.

### Findings round

**Signature:** At a producer-backed findings action, take its exact source, findings, target, and caller verification
route; leave a durably performed response and re-entry or the selected explicit stop.

If a durable approved response is already pending, resume its exact selected author leaf from the retained
producer and approved set. Reconstruct a lost proposal only from that bound source and obtain approval still owed;
never reapprove or replay a new producer merely to resume. Otherwise:

Run [review-triage][review-triage] to verify source and compose the complete proposal, including effective
`proposal.severityGatingPolicy` and separate advisory `report` inputs. With a delivery plan, also recommend
`proposal.proposedVerification`. Submit it through the first `arc review respond -` call. Emit
`payload.dispositionReportText` verbatim unless the effective triage override changes presentation; it carries the
choices, the recommendation, and what approval releases. Obtain complete-set approval over the exact report and
canonical set before any mutation or commitment. A complete no-action record-only set also needs approval for its exact
target.

**A singleton's or an Errand's look has one ask.** Where the launch gave the same head a criteria read, wait for both
reads and give this response both. Record the reply through the second call by the ask's `reference`. The printed step
carries the lane's request as `reply.policyRequest`: add only the Owner's choices and a lost reader, where its `supply`
asks for them. Commit the approved fixes with the returned `commitMessage`, then run the printed step:
`arc check new-head`, whose result returns with the `fixRound`, or for criteria findings alone their read's launch,
which takes the sizing and marks and replaces the `verifiedFix` call. No fix carries a verification scope or a merge
gate of its own. The result names each fix's read, which the review terms authorize; start it with no ask.

**With a delivery plan,** submit the exact approved set and its advisory fix tags through the second call, with the
lane's resolve request as `policyRequest`: set its lane, target, scope mode and `completedPasses` as the first call's
`payload.approvalPolicyBinding` gives them, and end its attempts in that binding's findings attempt.

Either way, follow only the returned action through [review-response][review-response].

That approval is the fix round's structured gate under [DEV-RULES.ARC's review-increment
invariant][review-increment-invariant]. Apply only the approved fixes and, with a delivery plan, preserve
`approvedVerification` through re-entry and changed-target continuation; the scope never selects fewer checks. Then run
the caller's review-fix quality request and verification over the actual new target. Clearance and merge authority never
carry to a moved head. By that invariant, a changed scope, a failure with no in-scope fix, ambiguous host state, or a
new finding returns to the approver. For a bound delivery, execute its typed correction/authoring continuation rather
than substituting manual writes or another checkout. Complete any [before-fix settlement][hosted-settlement] before
changing the head.

With a delivery plan, run the commit and push gates between fix rounds plus the tests that exercise each fix, and record
the local evidence each round rests on. Dispatch the project's hosted CI once, at the converged head to be verified or
published. A later code change requires a new qualification; a cancelled or infrastructure-failed run may be retried at
the same head under the project's retry rules, keeping both attempts. Isolate a failure by bisecting the fix rounds. A
singleton or an Errand dispatches nothing: its pull request's own run is the hosted witness.

Commit the verified fixes atomically where the configured interlock releases them:

> [!CAUTION]
> `commit-interlock` release — commit the approved fixes as `taskCommit`:

```text
<type>(<scope>): <what the approved fixes change>

Review disposition set: <identity>
- <finding identity>: <verified severity> / <disposition> — <rationale>

Context: <caller's task-list filename or standalone> (code review)
```

Once the fix is committed and the worktree is clean, submit the approved `arc review respond -` request again with
`verifiedFix`: the `checkResult` the printed step asks for, or with a delivery plan the approved applicability and
actual verification evidence, leaving out `supersedes`. Each evidence reference names a commit, a CI run ID, or a check
and its result at a named head, never a local path, since the record that keeps it is shared. Require the caller's exact
advanced/current response state before any push interlock releases. An uncommitted replay follows its commit-then-replay
remedy. When a Candidate response reports `design-exported` and the review copy is staged, commit only that copy as
`taskCommit` under the same approved increment before Candidate-currentness or delivery-preparation reads. With no
staged review copy, continue directly. The typed delivery controller owns any machine commits.

Then push when the caller's route requires it and the configured interlock releases:

> [!CAUTION]
> `push-interlock` release — `workflowPush`: `origin <caller's reviewed branch>`.

Perform the remaining [hosted settlement][hosted-settlement] when supplied, including description upkeep after the
pushed fix. Retain any returned conditional policy request unchanged for its named admission. A response with no fix
returns `settled | already-settled / continue-review`; use its `payload.policy` when present. Re-enter through the
printed step, or the caller's own status/resolve continuation, and never feed the same findings to the driver a second
time.

### Hosted await and settlement

**Signature:** At a hosted request, await, or settlement action, take its exact handle and response plan; leave the
returned typed continuation or explicit stop without inventing host authority.

Pass `review-hosted-request` actions unchanged to `arc review hosted request -`. Pass `requested / await` actions
unchanged to `arc review hosted await -`. `pending / await` retains the newly returned `action` unchanged for one more
bounded call, without an agent polling schedule. Repeat only this typed continuation until `inspect-or-extend` or a
terminal outcome. `pending / inspect-or-extend` retains the request for the diagnostic below, then stops. Submitting it
unchanged checks once; explicit direction may add `continueAfterAttention: true` for one more bounded call. Neither
requests another review or records a provider outcome.

On a singleton or an Errand each await result reports the head's `requiredChecks` and `hostReview` itself, so run the
diagnostic only where those checks read `failed`, for their logs. Otherwise, for either pending result, run one short
exact-head diagnostic before continuing or stopping:

```bash
arc review checks await \
  --repository <action.handle.target.repository> \
  --pull-request <action.handle.target.pullRequest> \
  --head-sha <action.handle.target.headSha> \
  --timeout-ms 10000 \
  --poll-interval-ms 10000
```

Surface failed required `checks` and `diagnosticFailures`. Begin read-only diagnosis by inspecting every returned
`failureLogs.logs[].path`; surface `failureLogs.failures` when retrieval is partial or unavailable.
`unavailable / retry` surfaces `cause`, `detail`, current checks and diagnostics, retains the same hosted action, and
ends this foreground attempt. `pending / await`, `green / complete`, `not-required / complete`, and
`unreported / complete` retain that action; only it re-enters hosted await. The last is a finished check state too: show
its note, and don't wait on it again. `failed / stop`, stale or mismatched targets, and blocked reads stop with the
action intact. This observation neither settles review, feeds the driver, moves the head, nor releases the draft lock.
It reports checks, not whether a merge can go through. Before any head-moving push while the action is pending, conclude
hosted await and handle its findings so they join that push. At `inspect-or-extend`, only explicit Owner direction may
push while giving up that result.

Feed clean and safe-unavailability outcomes through the caller's retained driver/status route. Findings enter the
[findings round][findings-round]. `reviewOperationId` identifies the producer; `hostedResultId` identifies content. The
caller retains the authorizing logical pass coordinate for ordinary resolve; delivery progress persists admitted
attempts and re-enters status. Ambiguous delivery, stale targets, malformed output, source failure, and terminal failure
stop; never replay an uncertain request. On a singleton or an Errand a completion the command refuses names its own next
request, and a request that ended in terminal failure is not clean but bars no [accepted stop][stop-line].

#### Hosted settlement

**Signature:** At an approved settlement plan or pushed-PR description update, take the exact request and any
supplied immutable actor/phase entries; leave completed upkeep and exact settlement or its retained retry/stop.

With no settlement plan, perform only the description upkeep below.

Follow [review-response's channel boundary][channel-boundary]. For `reply-and-resolve`, invoke
`arc review hosted settle -` for each active phase ID with `payload.hostedSettlementPlan.actorIdentity` unchanged.
Write each `reply` as the account's owner, under [pull-request-format's rule for posted text][posted-text].
Complete every `beforeFixFindingIds` entry against the unchanged originating `target` and `fixTarget: null` before
any approved fix changes the head. Return control to the ongoing [findings round][findings-round] for its approved
fix, verification, commit, verified-fix replay, and push; never restart its proposal. After-fix settlement waits for
that performed response.

After a pushed fix, load [pull-request-format][pull-request-format] before editing the open description. Update every
section and qualifying decision the fix made inaccurate. For a design link, run `git diff --quiet <pinned> HEAD --
<paths>` over every linked path of a layered design, and `git merge-base --is-ancestor <pinned> HEAD`. Re-pin when
either test fails; diagnose command errors instead of treating them as successful checks. With no design link, skip
those tests. On GitHub, use `gh pr edit <n> --body-file <path>` before review re-entry. The delivery caller also applies
this upkeep to the terminal request after a delivery-owned pushed correction and before its next action.

Then settle every `afterFixFindingIds` entry against the originating `target` plus the verified changed `fixTarget`.
A `beforeFixFindingIds` entry missed before the push settles the same way: its `stale-target / retry` carries that
request as `remedy.stdin`, passed unchanged through `remedy.argv`. For a delivery member, require
`delivery-member-advanced` or idempotent `delivery-member-current` and pass `payload.hostedFixTarget` unchanged;
never derive it from the checkout.

A `not-applicable` finding appears in neither phase: no hosted settle, reply, resolution, or compensating summary. At
`head-pending / retry`, surface `remedy.text` and end this attempt; later re-entry passes `remedy.stdin` unchanged
through `remedy.argv`. `already-settled / complete` advances the durable attempt only after the verb verifies the exact
approved reply, actor, comment, and resolved thread with no host mutation; every stop remains a stop. Follow the
approved response continuation only after all required phases complete.

### Stop line

**Signature:** When the Owner would end review short of its bar, take the current head, the approved fixes and any held
pass; leave a recorded accepted stop, or review continuing.

An accepted stop ends a singleton's or a full Errand's review on the Owner's word. It is recorded as accepted risk and
never reads as a clean result. The Owner can give one at any point, before the first pass and before a pull request
included. Where no reader can run a routed review, it is the only way on.

1. **Offer it** where a printed step does, where a look's ask carries one, or where the Owner asks to end review or
   declines a read. With nothing printed, run `arc review stop - --json` with `{"schemaVersion": 1, "action": "offer"}`,
   plus `terms` where the stop settles anything: the approved `fixes` that get no read, the `withdrawals`, and the
   `heldPass` it ends. A code withdrawal names its whole approved set.
2. **Show it** as the look does. Read the terms in `payload.stopOffer` or `payload.stopPreview` and
   `payload.stopUnconfirmedCriteria`. For a standalone stop use `payload.offer` and `disclosure` to explain the head,
   base, waived reads, unconfirmed criteria, held pass and later review options. Recommend by
   [review-model's successor passes][successor-passes].

   > [!IMPORTANT]
   > `workflow-interlock`: Stop at the offer. Await the Owner's explicit acceptance of it before recording anything; an
   > earlier approval to fix, commit or run a pass is not that answer.

3. **Record it** with the printed acceptance, giving `judgment.covers` and `judgment.reason` in the Owner's own words,
   and any unlaunched `fixRound` a covered approval returned. An offer carried by a look's ask prints no acceptance: once
   the reply is recorded, send
   `{"schemaVersion": 1, "action": "accept", "offerReference": "<it>", "judgment": {"mode": "owner-accepted", …}}` with
   the `offerReference` in `payload.stopOffer.payload`. Add any `payload.fixRound` the reply returned as `fixRound`.
4. **Return** to the calling step, which reads the stop from its record.

The stop ends what review owes, not what was approved. Findings already returned still need dispositions, approved fixes
are still made unless the Owner withdrew them, and the gates still run. The commands decide whether it holds: it
survives its fixes and any movement after which the same content would land. Report such movement at the merge ask, and
ask again only when a result says the stop ended. A finding posted later on the pull request does not end it and is not
taken in. A required check, a blocking review or a required conversation still holds the merge, and clearing one takes
the Owner's own direction.

**A design unit with a delivery plan** records its stop through its caller. Complete an unfinished response first.
Surface the latest pass, its approved dispositions and settlement, the change since that pass, its verification and the
outstanding risk, then await explicit acceptance. Before publication carry
`lanes.standard.terminus: { mode: "owner-accepted" }`. At status, use the supplied `terminusAction` and its exact
acceptance continuation. A member target without one takes no new Owner stop: state that limit and follow its typed
action.

---

[run-errand]: ../workflows/arc/supplemental/run-errand.md
[prepare-design-unit]: ../workflows/arc/design-unit-lifecycle/prepare-design-unit.md
[integrate-design-unit]: ../workflows/arc/design-unit-lifecycle/integrate-design-unit.md
[deliver-stack]: ../workflows/arc/supplemental/deliver-stack.md
[verify-design-unit]: ../workflows/arc/design-unit-lifecycle/verify-design-unit.md
[review-model]: review-model.md
[convergence]: review-model.md#convergence-and-permission
[re-inspection]: review-model.md#tags-and-the-re-inspection-test
[successor-passes]: review-model.md#successor-passes
[code-review-author]: code-review-author.md
[code-review-standard]: code-review-standard.md
[implementation-audit]: implementation-audit.md
[review-triage]: review-triage.md
[review-response]: review-response.md
[review-chunking]: review-chunking.md
[pull-request-format]: pull-request-format.md
[posted-text]: pull-request-format.md#other-text-posted-under-the-account
[channel-boundary]: review-response.md#keep-response-etiquette-at-the-channel-boundary
[review-increment-invariant]: ../rules/DEV-RULES.ARC.md#review-increment-invariant
[mutation-guard]: ../rules/DEV-RULES.ARC.md#review-finding-mutation-guard
[stop-line]: #stop-line
[findings-round]: #findings-round
[chunk-gate]: #chunk-gate
[hosted-await]: #hosted-await-and-settlement
[hosted-settlement]: #hosted-settlement
