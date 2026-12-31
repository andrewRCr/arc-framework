---
name: review-triage
description: Source-verified severity and disposition contract for review findings
arc:
  methods:
    - review-model
    - disposition-report
related:
  - disposition-report
override-active: false
---

# Method: review-triage

> - **Workflow:** [code-review](code-review.md), including its non-producer author check.
> - **When:** Agent processes findings from any code review
>
> - **Contract:** For every finding, verify it independently against source, record severity and disposition, and
>   include it in one complete disposition set. Present that set for approval before any fix or other mutation.
>   Findings are never accepted, ignored, or applied solely on reviewer authority.

## review-triage.override

[No override configured]

## review-triage.default

Apply [review-model][review-model] before running or assessing this review.

Process the complete finding set in three ordered legs.

### 1. Verify against source

Before verifying findings from a review lane, run `arc review lane read -`, deriving its request from
`arc review lane read --schema`. For a delivery member, supply its exact head as `memberHeadObjectId`. Follow a refusal's
remedy before continuing. Compare each new finding with the lineage's earlier rejections and check whether each
applicable rejection's reason still holds against current source. Keep the returned rejections, reasons, and earlier
verdicts in the primary agent's triage context; withhold them from the evaluator. Author self-review outside any lane
does not run this read.

Where an earlier rejection's reason still holds, and the finding's code, trigger, and grade are unchanged since, that
check is its verification: don't reproduce it again. Reject it for the same reason, and cite the earlier finding in
`report.earlierFindings` with `declineHolds: true`. Where any of those changed, triage it afresh and leave the mark out.

Verify every finding against source using the primary agent's own judgment. Record whether the finding is valid and
the evidence that supports that decision. An invalid or misunderstood finding still receives an explicit `reject`
disposition with rationale.

For each valid finding, search the reviewed change for other instances of the same defect — the same missing check,
wrong assumption, or misused interface at another call site — before proposing its disposition. A reviewer reports the
instance it saw, and the rest otherwise surface one at a time across later passes. Name every instance in the finding's
`recommendation`, so the approved fix covers the defect rather than one site, and say in its `rationale` where the
search ran. An instance outside the reviewed change is not this round's fix: name it for the approver and route it as
discovered work.

Then look across the verified set by [review-model § Shared causes][shared-causes], at a fix check's disposition as
at a complete pass's: a sibling or propagation gap the reviewer reports there names the earlier repair's rule as a
cause.

### 2. Classify two independent axes

For each producer-backed finding, retain the producer's observation separately from ARC's source-verified judgment.
The response command copies `reportedSeverity` and optional `reportedNit` from the durable producer; callers supply
neither. Triage supplies `sourceVerification`, explicit nullable `verifiedSeverity`, optional `verifiedNit`, and the
verification references. `not-supported` requires `verifiedSeverity: null` and a `reject` disposition rather than an
invented ARC grade.

Then record:

- disposition: `fix | defer | reject`
- optional code-review-only `verifiedNit: true` for pure-polish findings

Severity measures materiality:

- `critical` — correctness, safety, authority, or contract failure that independently prevents completion.
- `major` — substantive correctness, coherence, compatibility, or verification gap that must settle before
  completion unless an explicitly approved durable deferral applies.
- `minor` — low-materiality defect or improvement that does not independently invalidate the change.

Disposition records the approved action:

- `fix` — correct it in the current bounded review-fix increment.
- `defer` — leave the target unchanged and record the authorized durable destination and rationale.
- `reject` — leave the target unchanged because the finding is invalid, conflicts with governing standards, or is
  real but not worth fixing.

Before proposing a valid finding's disposition, name its trigger, what must happen in real use for the case to occur,
and class it:

- **seen** — it happened, or stored data already holds the shape.
- **normal use** — ordinary use reaches it.
- **unusual** — it needs one hand edit, odd configuration, or crash at a bad moment.
- **contrived** — it needs another process acting inside one command's window, an input shape the project's own code
  never writes and no stored data holds, or several unusual conditions at once.

When a trigger fits more than one class, take the first that fits. Then weigh how bad it would be where it would really
land, whether it is worse than before the change, and what the fix adds, and recommend one response:

- **fix** — a `fix` that handles the case. Recommend it for a seen or normal-use trigger.
- **fix smaller** — a `fix` that refuses the case with a clear error and its remedy, or removes what makes the case
  possible, instead of handling it. For an unusual trigger, recommend it or won't fix, unless the full fix is a line or
  two.
- **won't fix** — a `reject` for a finding that is real and not worth fixing. Its `recommendation` starts `Won't fix:`
  and names the case, its likelihood, and the loss; it makes no capture. Recommend it for a contrived trigger.
- **defer** — a `defer` for a finding outside the change, naming its home: the design unit that owns it, or else an
  inbox. A finding outside the change gets won't fix only where it would get won't fix inside it.

Only severe harm overrides an unusual or contrived trigger: lost saved work or commits, a durable record silently wrong,
or authority passing to someone who did not already have it, which a process that can already write the checkout never
gains. For such harm, recommend the smallest fix that fails closed. A fix that adds a rule, state, or guard layer needs
a seen or normal-use trigger, severe harm, or behavior the work's purpose names. A minor finding in the change worth
fixing is fixed in it, not deferred. A won't fix never drops behavior the work's purpose names, and a shorter review is
never the reason. When unsure of an unusual or contrived trigger, say what is uncertain and recommend won't fix;
otherwise, when unsure, say so and recommend the fix.

`reportedNit` and `verifiedNit` are legal only with their respective `minor` grades. Neither is a severity or a
disposition. A verified nit is always record-only. Other verified minor findings follow `minorGating: blocking |
record-only`; the package default is `record-only`. Any unresolved verified `critical` or `major` remains blocking.
Unsupported findings are record-only regardless of the reported grade. Record-only triage does not override a
carrier-native blocking state, required conversation, or host requirement.

### 3. Materialize and approve before mutation

For a producer-backed set, include the caller's effective severity-gating policy as `proposal.severityGatingPolicy` in
the first `arc review respond -` request, with the complete author-owned judgments. With a delivery plan, add one
proposed verification scope, `targeted | focused | full`: a recommendation until the approver accepts the immutable set,
which does not itself skip or narrow any verification. A look on a design unit without one, or on an Errand, takes no
scope, since the checks follow from what a fix changes. Return that request to the governing caller. The command
resolves the durable producer, applies the input policy to each finding's canonical `gating`, constructs the set, and
returns `payload.proposal` with `payload.dispositionReportText` and `payload.dispositionEvidenceText`. The returned
`payload.proposal` does not repeat the input-only `severityGatingPolicy`; its exact canonical finding gates and
`policyVersion` are part of the approval binding.

Supply the separate `report` beside `proposal`: one `tags` entry per fix (`new-design` or `local-correction`), one
`fails` anchor per finding, one `triggers` entry per valid finding with its trigger's `class` (`seen`, `normal-use`,
`unusual`, or `contrived`), the `successorRecommendation`, and one of [review-model's trend readings][trend-reading]
with its rationale, which says where the review stands. Key tags, anchors, and triggers by finding identity. Lift a
local reviewer's `Fails:` line from its referenced report; for a hosted source, supply the rubric anchor while
verifying it. Use the supplied rubric's item name alone, or `none` with a short reason; the anchor closes the
finding's status line. These judgments are advisory and outside the canonical set's identity. The approved call
carries the same tags again; only those tags are stored, as an immutable advisory note beside the set. Verified-fix
and settlement replays read that note. The Trigger column and the status line's trigger show in the proposal's report
alone; the `recommendation` keeps the trigger and its class on record.

When a `new-design` fix lands in work a spec governs, ask whether the spec settles that design. When it does not, the
fix would change the design record: it enters [`amend-design`'s entry gate][amend-design-gate] at triage, so its
amendment is proposed inside the set and the record changes only once the set is approved.

Author each finding's narrative so the report stands without the raw review:

- `title` — the issue in a phrase; it names the finding in the decision table and heads its section.
- `issue` — the reviewer's claim in plain words, before any judgment of it: what is wrong and why it matters.
- `recommendation` — the proposed action and its boundaries, and for a valid finding its trigger and class.
- `rationale` — how the finding was verified: the source check, probe, or search behind the verdict.
- `openQuestions` — what remains for the approver, when anything does.

Give the verified findings one cause explains ([review-model § Shared causes][shared-causes]) the same `cause`: a short
lowercase key, such as `cohort-selection`, on each of its instances in the set. A look's trend counts a cause's critical
and major instances as one finding, and each instance's status line shows the key. Leave it out where no cause is
shared.

The command renders `payload.dispositionReportText` and `payload.dispositionEvidenceText` in the
[disposition-report][disposition-report] shape. Emit the report verbatim unless a configured `disposition-report`
override replaces or extends presentation. Show it as text in your reply to the approver — never a file path, link, or
summary in its place — because approval binds to the report the approver read. Emit the evidence text verbatim when the
approver asks for it; its references are part of the canonical set the approval binds, and once approved the durable
disposition record holds them. A code-review report names any proposed verification scope in its approval ask, and adds
the producer source to each evidence line, between the locus and ARC's own verification references:

```markdown
- F{number} · <locus> · <native label, when available> · source #{sourceOrdinal} · <originating reference> · verified at <ARC source-verification references>
```

The command labels each finding by the number that ends its ID, or the whole set in reported order where a number is
missing or shared, so cite a finding by the label the report shows. Labels remain the same in the proposal, approved
report, and replay. Tags forecast what a fix implies; they are stored as the agent's reading beside the set, never as
an approved judgment. Keep them distinct from observed fix-round signals. Producer-native labels, capture ordinals,
and references remain beside the report-local labels.

The report's header names the review kind, the lane's position, the source that ran it, and the verified counts, as
`Standard code review — complete passes N of M, Codex (hosted)` or `Standard code review — fix check, round R, complete
passes N of M, delegated agent (local)`. That one counter is complete passes against the limit, with `(limit reached)`
or `(over limit)` once it binds. Its Decisions block leads with your `successorRecommendation` under `Recommended:`,
then carries the step the fixed head needs, naming each look it admits, then open questions. The approver looks for the
recommendation first, and the report shows its first sentence in bold, so make that sentence the action you recommend
and give the reasons after it. The command states the step and the label: write a sentence or two, without a label or
restating the step or its authorization. Recommend the step or stopping, never a look the step does not name.
Where the step leaves the next look to review status at the fixed head, recommend provisionally, say that the fixed head
decides, and recheck the recommendation against that head's lane read `nextLooks` before any look is dispatched. Supply
a clear recommendation from expected signal and cost, including at the ceiling. When a fix requires a fix check or
complete pass, the recommendation covers that activity, as spend the approver may decline. Emit the composed report
without adding a second header, Decisions block, or approval question. Once the lane has two or more looks, its Trend
sets your reading over the CLI's counts at each look; it is advice, never admission or convergence evidence.

A fix check verifies repairs and a complete pass looks for what remains undiscovered. Disposition approval and each next
activity's authorization remain distinct, even when one reply grants both. Follow
`approval-required / obtain-ceiling-override` for a complete pass beyond the ceiling. Fix and delta checks spend no
complete-pass allowance and neither consume nor inherit a conditional complete-pass authorization.

With a delivery plan, recommend the fix check on the approved fixes' merits, even when a complete pass follows. Converge
the rounds before a successor complete pass; `full-final` stays open after a converged fix check, while incremental
closure requires the policy's proved chain. A decline leaves the approved set unchanged; the governing caller honors the
Owner's accepted terminus at the new head, confirmed there once before any pass is dispatched. Without one, and on an
Errand, the read each approved fix gets was authorized by the review terms, so it is reported and not asked for; what is
left to recommend is another complete pass or the [accepted stop][stop-line].

Obtain complete-set approval over the report and canonical identity before the caller's second `arc review respond -`
invocation. Approval records the exact target, producer result, policy/rubric context, proposing actor, any verification
scope, complete dispositions, approving actor, and approval time. Conversational approval need not recite the digest.
Any changed finding, judgment, scope, disposition, narrative, target, or newly surfaced mismatch requires a new proposal
and approval. A partial approval may never be widened, and no path may apply an individual fix early.

For a set with a `fix`, the complete-set approval is the fix round's structured gate ([DEV-RULES.ARC § Review-Increment
Invariant][review-increment-invariant]). The command closes the report with the one approval question, naming what
approval releases under the caller's `arc.commitInterlock` and `arc.pushInterlock` settings, and only that — for example
`Approve: 3 fixes → focused verification → commit → push → settle 2 threads?`. It never names the next pass, which stays
a decision. After the round, report the fix, its commit, the settled threads, and the next pass as information, not a
gate. The round returns to the approver when the performed fix exceeds the approved scope, a verification or gate
failure has no in-scope fix under [Quality gate failure][quality-gate-failure], host state is ambiguous, or a new
finding arrives.

Author self-review and a run that was not recorded are non-producer paths. On a design unit without a delivery plan, the
author check's fixes take the in-scope path of [code-review's author check][code-author-check] and need no report.
Otherwise identify the standalone report as what it is: author self-review, an author's run, a run whose runner was not
established, a separation failure that was not accepted, or a replaced chunk or seam report. Render it with
`arc review report -`, whose `run` names which, by [disposition-report][disposition-report]. Omit rather than fabricate
a provider grade, native label, producer ordinal, source receipt, or producer-bound identity. Preserve an
initial/revised author grade distinction when one exists without implying a separate evaluator. Its governing caller
obtains complete-set approval directly and does not invoke the response command.

#### One ask for a look

On a design unit without a delivery plan, and on an Errand, a look ends in one ask that also says what follows its
fixes.

- **Both reads share it.** Where the launch gave the same head a criteria read, wait for both, verify both sets of
  findings, and submit them together: the printed step asks for `criteria.record`, and for `criteria.findings`, empty
  where that read found nothing. Judge each criteria finding as you judge a code one, in the fields `arc review report`
  takes for a finding, with the success criterion it fails as its `fails`. The report shows the two counts apart. Never
  ask about the criteria read a second time. A criteria read with no code findings beside it has its own request, as the
  printed step gives it: `source.record`, `source.findings`, and any `groups` at the top level, with no `proposal`,
  `report` or `policyRequest`.
- **Group a large set** with `report.groups`, by chunk for a chunked change and otherwise by fix area. Cite a finding an
  earlier look already reported with `report.earlierFindings`, naming that look.
- **The reply is by reference.** `reply` carries the ask's `reference` and `revision`. `approve` names every group, and
  no fix starts until each is answered. `revise` changes one disposition and returns the ask's next revision with the
  rest kept: show that one, and take the approval on it.
- **A design unit's fix made after publication** adds two questions to the ask: does it change a shipped outcome, and
  does it add a deferral. Give the Owner's answers in `reply.postPublicationFixAnswers`.
- **A recurring cause** the report lists stops for its own decision. Recommend by [review-model's recurrence
  stop][recurrence]. Use the cause keys from `payload.provisionalPassAssessment.recurrenceStops` to list the Owner's
  choices in `reply.approval.restartCauses`.
- **An accepted stop or another complete pass** in the report is the Owner's to take in the same reply: record the stop
  by [code-review's stop line][stop-line], and give the pass, within the ceiling or past it, in the members the printed
  step's `supply` names for it. [Review-response][review-response] says how it is held. Where the reply takes no
  complete pass, the choice's `completePass.authorizationCommand` names the follow-up command under
  `payload.provisionalPassAssessment.laneOffer` or `payload.laneOffer`.

After the ask, return to the Owner only for what `code-review` § Findings round names, or where a fix's read finds its
finding unresolved, loses the reader the ask named, needs a complete pass past the ceiling, or came back a separation
failure.

After approval, `review-response` performs the selected author leaf. Preserve every approved fate in the
audience-visible record supplied by the caller. For a producer-backed fix commit, its body records
`Review disposition set: <identity>` and summarizes each included finding as
`<identity>: <verified severity or not-supported> / <disposition> — <rationale>`; the approved set remains the
authority when a channel has a richer durable record. For a standalone report, use the canonical `(code review)`
context footer from [code-review's author check][code-author-check]; its report-local labels do not create a producer
disposition-set identity.

---

[disposition-report]: disposition-report.md
[review-increment-invariant]: ../rules/DEV-RULES.ARC.md#review-increment-invariant
[quality-gate-failure]: ../rules/DEV-RULES.ARC.md#quality-gate-failure

[review-model]: review-model.md
[shared-causes]: review-model.md#shared-causes
[amend-design-gate]: ../workflows/arc/supplemental/amend-design.md#entry-gate
[code-author-check]: code-review.md#author-check
[stop-line]: code-review.md#stop-line
[review-response]: review-response.md

[trend-reading]: review-model.md#trend
[recurrence]: review-model.md#recurrence
