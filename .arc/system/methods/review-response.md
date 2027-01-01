---
name: review-response
description: Provider-neutral author response contract for normalized review findings
arc:
  methods:
    - review-model
related:
  - review-triage
override-active: false
---

# Method: review-response

> - **Workflow:** [code-review](code-review.md).
> - **When:** A local or hosted review returns normalized findings
>
> - **Contract:** Given an exact review target, normalized findings, effective routing result, and caller
>   capabilities, return the approved dispositions, verification and persistence evidence, old/new exact targets,
>   and explicit blocking status. Provider commands, host handles, and channel-private state never enter this method.
> - **Related:** [review-triage](review-triage.md) — supplies the complete source-verified disposition set and exact
>   approval required before mutation

## review-response.override

[No override configured]

## review-response.default

Apply [review-model][review-model] before running or assessing this review.

The caller supplies:

- the exact current target and source-normalized findings with immutable loci;
- the effective review-routing decision;
- the effective severity-gating policy as `proposal.severityGatingPolicy` (`minorGating: blocking | record-only`);
- the strict disposition state — absent, complete proposed set, or exact approved set, including, with a delivery plan,
  its approved `proposedVerification` scope;
- candidate-target, verification, and persistence evidence when fixes have run; and
- capability availability for approval, mutation, persistence, caller-owned closure, and rerouting.

The typed response planner emits exactly one state with precomposed next-action text and only the capabilities legal
in that state:

- `awaiting-approval` — present the complete disposition set; mutation is unavailable.
- `ready-to-fix` — apply only the approved `fix` set as one bounded increment.
- `ready-to-persist` — persist the committed, verified candidate; reached only inside the verified-fix replay.
- `ready-to-close` — return unchanged-target dispositions to the caller.
- `reroute` — return the persisted changed target for re-routing.
- `blocked` — stop because an exact binding, evidence item, or required capability is absent.

Every result returns the approved disposition state when one exists, verification references, the old target, an
explicit nullable new target, and `blocking: true | false`. `ready-to-fix` additionally returns one single-use
authorization over the old target, approved-set identity, and approved fix findings; it never predicts the resulting
target. With a delivery plan it also carries `approvedVerification`: carried authority, not permission to skip or narrow
verification. A design unit without one and an Errand carry no verification scope for a fix, since `arc check` selects
what the fix's content needs. Past-tense finding actions are settlement evidence, not approval state. The planner does
not choose a provider, compose a provider command, or infer authority from host state.

Another complete pass that the approval takes, within the ceiling or past it, is held for the change on a design unit
without a delivery plan and on an Errand. The step printed after the fixes is then that pass, in place of a read of the
fixes. Later steps and sessions read it from the store, so nothing is carried, and only its conclusion or a stop that
names it ends it. The next two paragraphs are for a delivery plan.

When the response captures a conditional next pass, its envelope returns `conditionalPassAuthorizationId` and the same
identity inside `payload.policyRequest.ceilingOverride`. Retain that policy request unchanged through response
performance and target rerouting. At the named next-pass admission, a hosted request carries that ceiling override as
`ceilingOverride` with its `target` replaced by the request's own target, since a fix moves the head the override names;
its lane, counts and `conditionalPassAuthorizationId` stay as returned. A local request carries its
`exhaustedPassCount`, `nextPass` and `conditionalPassAuthorizationId` as `policyJudgment.ceilingOverride`, since the
local composition supplies the target and lane. Never reconstruct the identity or treat it as authority for another
admission. The lane owner consumes it before dispatch.

When the governing approver retracts that unconsumed authority, or the performed fix exceeds the approved scope,
submit the original source plus `conditionalNextPassWithdrawal` through `arc review respond -`. Copy its exact
`conditionalPassAuthorizationId` and disposition-set identity, and name the withdrawing approver; do not resubmit the
approved response or edit its disposition set. Only `conditional-authority-withdrawn` confirms withdrawal, with
`payload.replayed` distinguishing an exact replay. A stale-disposition, foreign, consumed, or superseded refusal
stops. Withdrawal preserves the invalidated capture as audit evidence and can never create authority for another pass.

The proposal's separate `report` inputs render the agent's rubric anchors and trend reading without entering the
approved set. The first approved call repeats the fix `tags`; it stores only those advisory tags beside the set, outside
its identity. Later advances preserve them unchanged. Approved, verified-fix, and settlement reports read them and use
the reduced shape: approved-set header with any verification scope, tagged table and, in a look of 25 findings or fewer,
sections, without rubric anchors, Trend, or Decisions. A record without stored tags renders in canonical order.

With a delivery plan, a fix-check round and a successor complete pass are separate decisions under
[review-model][review-model]. Never decline a repair check because a complete pass follows. Human review follows closed
agentic review out of band and is never a pass.

### Correct an approved disposition before response performance

New source evidence or fix verification may disprove an approved judgment while its fix increment is still
uncommitted. Use the canonical two-call supersession through `arc review respond -`; never edit the approved set or
repair Git-common state directly. An approval of criteria findings alone has no disposition set to supersede: take the
criteria route under [the next heading](#a-fix-that-grows-past-its-approval).

1. **Proposal call:** resubmit the original `source`, add `supersedes.predecessorDispositionSetId`, and list only the
   authorized dirty paths in `supersedes.expectedFixPaths`. Supply a fresh, complete `proposal` covering every source
   finding, with the separate `report` inputs from [review-triage][review-triage]. Only `awaiting-approval` yields
   the canonical successor proposal and report for fresh human approval.
2. **Approval call:** on a singleton or an Errand, run the printed step with the reply, as for a first approval. It
   carries `source` and `supersedes`, and the reply holds any answers about a fix after publication. A pass already held
   stays owed. With a delivery plan, resubmit that same `source` and `supersedes` with the lane's own `policyRequest`,
   and supply the exact freshly approved successor as `dispositions` and its advisory fix `tags` again. A conditional
   complete pass approved again needs its fresh `conditionalNextPassAuthorization`, since predecessor authority never
   transfers implicitly.

On success, consume `payload.supersession` as the transition receipt. `status: published | replayed` distinguishes a
new successor from idempotent re-entry; `successorDispositionSetId` is the new current set. For hosted findings,
preserve `carriedFindingIds` without repeating their compatible exact settlement and perform only the returned
`reopenedFindingIds` through `payload.hostedSettlementPlan`. The response planner may return the corrected fix,
settlement, or close leaf; execute only that selected leaf.

`supersedes` belongs to this transition alone. Re-entering the approval call before the fix is committed keeps it;
every later call for the response, including the committed verified-fix replay, carries the approved successor
without it.

Expected fix dirt is an allowance, not a target rewrite: a changed reviewed head, an unrelated dirty path, consumed
authority, ambiguous hosted settlement, stale predecessor, or conflicting successor returns `supersession-refused`.
Stop on that result. Do not edit the record, retry with a different predecessor, or perform direct Git-common surgery;
correct the stated condition and replay the same canonical call when the refusal permits it.

When building the disposition set, copy `reportedSeverity` and optional `reportedNit` from the producer while triage
supplies explicit nullable `verifiedSeverity` and optional `verifiedNit`. Derive gating only from the verified lane plus
project policy: `critical` and `major` are blocking, a verified nit is record-only, and an ordinary verified `minor`
uses `minorGating`. A `not-supported` finding has no ARC grade, must be rejected, and remains record-only. Keep every
finding in the set. What then ends the lane is [review-model][convergence]'s to say, independently of gating. Fix and
delta checks are outside the complete-pass ceiling; a conditional next-pass authorization names only its complete pass.
Carrier-native requested changes and required conversations remain independent blockers outside this planner, so ARC's
record-only result cannot weaken host authority.

A `fix` whose correction would change the design record or its derivation enters [`amend-design`][amend-design]
before the set is approved. Its [entry gate][amend-design-gate] returns either that the ordinary fix path carries
the correction and writes no record, or an amendment whose record row is proposed inside this disposition set, so
the approved set already binds the amended target.

### A fix that grows past its approval

Stop when performing a fix would take more than the approver read: a wider change, a new decision, or work outside the
change. No line count decides it. Say what grew and why, recommend one of these, and let the Owner choose:

- **Approve the wider fix.** Submit a successor disposition by the calls above, with [`amend-design`][amend-design]
  first where the unit's recorded design has to change. Where only criteria findings were approved, those calls refuse.
  If the approved fix is still worth making, make it, and its own read reports what is left for a new ask. Otherwise
  offer [a stop][stop-line] whose `withdrawals` name that criteria pass and its finding IDs. Once it is accepted, launch
  the criteria walk again, and once more where that launch carries the earlier result and admits no read. Then ask about
  the read.
- **Reject the growth** as outside the change, and make the fix as approved.
- **Defer it** to a design unit, named as the finding's home.
- **Promote the Errand** to a design unit by [its promotion path][promote-errand]. The Errand's review ends there: its
  looks become history, its pull request is closed, and the unit starts its own review. Ask which approved fixes not yet
  made the unit keeps, and give `arc errand promote` both lists of finding IDs, as `--keep-fixes` and
  `--withdraw-fixes`.

### Execute only the selected author leaf

Follow the planner state; do not infer or combine transitions:

- For `awaiting-approval`, return the canonical proposal and report to the governing caller. That caller already owns
  `review-triage`, presentation, and complete-set approval; do not invoke triage again or mutate the target.
- For `ready-to-fix`, require the planner's exact unconsumed authorization before the first mutation, apply exactly the
  approved `fix` findings as one review increment, run the caller's review-fix request, and return the candidate target
  plus the verification evidence. With a delivery plan, return the actual verification scope too: it must equal or
  exceed `approvedVerification`, a floor that never chooses fewer checks. Do not persist the candidate inside this
  method: return control to the caller, whose commit the complete-set approval releases where `arc.commitInterlock`
  allows; under `manual` it stops at the commit interlock ([DEV-RULES.ARC § Review-Increment
  Invariant][review-increment-invariant]). Once the fix is committed and the worktree is clean, the caller runs the
  printed step, or with a delivery plan replays the exact approved request, with `verifiedFix`
  (`reentryCommand: respond-verified-fix`), leaving out any `supersedes`: the fix commit moved the reviewed head that
  supersession requires, so carrying it returns `supersession-refused`. A replay over an uncommitted fix refuses with a
  remedy that names this commit-then-replay continuation.
- `ready-to-persist` is reached inside that replay. The replay binds the authorization consumption to the actual old/new
  target, applying actor, and verification references, so run it before any push interlock can release. With a delivery
  plan, preserve `approvedVerification` in the changed-target response continuation.
- For `ready-to-close`, return the exact approved unchanged-target dispositions to the caller. Do not author replies
  or resolve conversations here.
- For `reroute`, return the persisted changed target to the coordinator; do not choose or invoke a retrigger.
- For `blocked`, report the planner's next action and stop without mutation.

The cycle contains at most one fix increment. Any changed head re-enters through `reroute`; it never loops, selects a
review source, persists, or performs adapter-owned closure within this method.

### Keep response etiquette at the channel boundary

- **Local:** The approved disposition report is the complete audience-visible terminal record. Emit no synthetic
  reply or closure surface.
- **Hosted:** The caller may reply or resolve only when its adapter supplies an authoritative address and declares
  the operation supported. A finding without that capability produces no hosted response; never create a roll-up
  comment. A finding with `settlement: not-applicable` is always in this no-response class: `fix`, `defer`, and
  `reject` alike produce no reply, resolution, or compensating disposition comment. For supported settlement, use the
  returned plan's canonical `actorIdentity` unchanged; never translate a provider login or infer the provider's ID.

Conversation state remains host-owned. Approval and an agent-authored explanation do not manufacture a host
capability or satisfy a carrier-native review requirement.

---

[amend-design]: ../workflows/arc/supplemental/amend-design.md
[amend-design-gate]: ../workflows/arc/supplemental/amend-design.md#entry-gate
[review-increment-invariant]: ../rules/DEV-RULES.ARC.md#review-increment-invariant

[review-model]: review-model.md
[convergence]: review-model.md#convergence-and-permission
[promote-errand]: ../workflows/arc/design-unit-lifecycle/planning/init-design-unit.md#promote-errand-to-design-unit-path

[review-triage]: review-triage.md
[stop-line]: code-review.md#stop-line
