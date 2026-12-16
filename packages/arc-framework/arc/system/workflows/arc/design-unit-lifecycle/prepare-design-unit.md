---
purpose: Prepare a verified Candidate for publication through private review, convergence, and the publication transition.
audience: agent
arc:
  methods:
    - code-review
    - classify-review-risk
    - commit-footer
---

# Workflow: Prepare Design Unit for Publication

Prepare a verified Candidate for public integration. Verification remains the final execution task; this workflow
starts from its durable Candidate attestation, settles private review and convergence, then schedules publication.

**When to use:** All tasks in `tasks-{name}.md` are closed, `arc view meta` shows `**State:** Active`, and the
typed integration boundary projects a Candidate locus.

> [!NOTE]
> **No Candidate?** Finish [`verify-design-unit.md`](verify-design-unit.md), including `arc attest`. **Already
> Integrating?** Publication already began; load [`integrate-design-unit.md`](integrate-design-unit.md).

---

## 1) Resolve the Candidate preparation locus

Invoke `arc status {name} --json` and require the Candidate-bearing Active boundary. Session initialization and
recovery project this state as `sessionType: prepublication` with `workflow: prepare-work-unit`; never infer it from
`Current Workflow`, `Next Action`, or the meta's session context.

Before composing review, inspect whether the Candidate has plan-owned private member targets:

```bash
printf '%s\n' '{"entryMode":"prepublication"}' | arc delivery entry inspect -
```

Dispatch only on the typed result. `not-applicable` continues ordinary singleton preparation.
`validate-canonical` carries its exact `planId` into [Deliver Stack][deliver-stack]
§ Prepare private delivery candidates; complete only that bounded authoring and gate-preparation section, then return
here without publishing. `refused` renders `recommendedActionText` and stops. Any other result stops as a
pre-publication entry contract violation.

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
between the attestation and re-entry either, including the review copy the attestation stages; for a single-PR
integration, [`integrate-design-unit.md`](integrate-design-unit.md) Step 1 commits that copy before its first push.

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

Then load [`integrate-design-unit.md`](integrate-design-unit.md). Its Step 1 owns the first push and change-request
creation; do not push from this workflow.

---

## Related workflows

- [`verify-design-unit.md`](verify-design-unit.md) — preceding execution close; attests the Candidate.
- [`integrate-design-unit.md`](integrate-design-unit.md) — begins after `arc publish` at `State: Integrating`.
- [`reopen-design-unit.md`](reopen-design-unit.md) — withdraws public integration back to `Active`.

---

[classify-review-risk]: ../../../methods/classify-review-risk.md
[deliver-stack]: ../supplemental/deliver-stack.md

[code-author-check]: ../../../methods/code-review.md#author-check
[code-convergence]: ../../../methods/code-review.md#convergence
[code-successor-decision]: ../../../methods/code-review.md#successor-decision
[code-coverage-selection]: ../../../methods/code-review.md#coverage-selection
[code-chunk-gate]: ../../../methods/code-review.md#chunk-gate
[code-ceiling-override]: ../../../methods/code-review.md#ceiling-override
[code-findings-round]: ../../../methods/code-review.md#findings-round
[code-local-operation]: ../../../methods/code-review.md#local-operation
