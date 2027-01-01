---
name: review-model
description: Shared pass, fix-check, convergence, and cadence model for agentic review
related:
  - planning-review
  - code-review
  - verification-review
  - adversarial-review
  - review-triage
  - review-response
override-active: false
---

# Method: review-model

> - **Workflow:** [planning-review](planning-review.md), [code-review](code-review.md),
>   [verification-review](verification-review.md), [adversarial-review][adversarial-review],
>   [review-triage][review-triage], and [review-response][review-response].
> - **When:** Running a pass, checking its fixes, or reading the resulting review loop.
>
> - **Contract:** Distinguish complete passes from fix-check rounds, keep approvals separate from recommendations,
>   and read convergence from the latest look's approved dispositions.

## review-model.override

[No override configured]

## review-model.default

### Review family

A site owns lifecycle, quality gates, and approval stops. It calls the review-type method at its review boundary;
the method selects checks and independent vehicles and returns evidence to the site. A check supplies a rubric or
criteria walk; where it runs determines independence. Evidence-only callers may invoke a check directly.

| Layer                     | Members                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sites                     | Planning stages and amendment capture; Errand, pre-publication, integration, and member review; design-unit and member verification boundaries                                                                                                                                                                                                                                                        |
| Review types              | [planning-review](planning-review.md), [code-review](code-review.md), [verification-review](verification-review.md)                                                                                                                                                                                                                                                                                   |
| Author checks and rubrics | [assess-draft-readiness](assess-draft-readiness.md), [assess-design-proportionality](assess-design-proportionality.md), [source-grounding](source-grounding.md), [spec-review](spec-review.md), [task-audit](task-audit.md), [design-audit](design-audit.md), [implementation-audit](implementation-audit.md), [validate-criteria](validate-criteria.md), [code-review-author](code-review-author.md) |
| Independent vehicles      | [adversarial-review](adversarial-review.md), [code-review-standard](code-review-standard.md)                                                                                                                                                                                                                                                                                                          |
| Findings handling         | [review-triage](review-triage.md), [review-response](review-response.md), [disposition-report](disposition-report.md)                                                                                                                                                                                                                                                                                 |
| Routing and scope         | [classify-review-risk](classify-review-risk.md), [review-chunking](review-chunking.md)                                                                                                                                                                                                                                                                                                                |
| Moved-target judgment     | [assess-evidence-applicability](assess-evidence-applicability.md) at a delivery member's stops, informed by its optional check                                                                                                                                                                                                                                                                        |
| Shared model              | `review-model`: passes, fix checks, convergence, cadence, and trend readings                                                                                                                                                                                                                                                                                                                          |

[code-review-author](code-review-author.md) is code review's author check; [code-review](code-review.md#author-check)
owns its findings and approval procedure. Planning and verification can use the same independent vehicle without sharing
code review's lane or stored operation records.

### Passes and fix checks

A **complete pass** searches the whole exact subject against its complete rubric, including defects earlier looks
have not found. A **fix check** attacks approved repairs for closure, grounding, propagation, and new failure, reading
the whole subject for context. A **delta check** covers an eligible ordinary change range. Neither incremental look
is a complete pass. A following complete pass never replaces a fix check.

Number complete passes against their cap or ceiling. Number fix checks as rounds since their complete pass. Code
review's `logicalPass` numbers every attempt for identity and approval binding; it is not the complete-pass count.
A pending or failed invocation spends no completed pass. A complete aggregate invocation counts once, regardless of
its partition count. Standard review counts only completed looks with complete coverage against its ceiling.

A **fold** is a change made to a reviewed artifact before the next look: an approved repair, a grounding correction,
or another approved change. Fix checks inspect those changes. Each round checks the previous round's repairs;
rounds run outside the complete-pass cap and have no round cap.

**A fix's read.** On a design unit without a delivery plan, and on an Errand, each approved code fix gets a fresh read
where the commands' comparison of what would land calls for one, a minor fix included. It covers what the comparison
shows: the fix, less any edit the base already holds, and whatever a base move changed. A code fix the comparison
carries owes no read. An approved criteria fix always gets the criteria reader's read, bounded to that fix, where one
can run. A code fix's read goes to a local source where one can run, and is otherwise a complete hosted pass or an
accepted stop. The review terms already authorize it. Show one counter, complete passes against the ceiling: a hosted
fix read counts there, and other fix reads are listed under their pass and not counted.

### Shared causes

A reviewer reports the instances it saw, and fixing each where it stands leaves the rest of its cause for later looks to
find one at a time. Before proposing dispositions, look across the verified findings for a shared cause: one rule,
decision, or module, or one earlier fix, behind two or more of them. Look too at any finding whose rule is implemented
in several places, since its siblings break the same way. Name the cause in each finding's rationale, give its instances
one `cause` key in a code-review response, and propose the fix at the cause: every implementation of the rule, or one
implementation in place of copies that diverge. A site outside the reviewed change is named for the approver and routed
as discovered work. Where no cause is shared, this adds nothing.

A shared cause can also be a contract the design never states: findings whose repairs each patch a different
participant of one property no rule defines, such as which records a prepared write guards against changing before it
lands. Repairs one participant at a time cannot close that set, since nothing says where it ends. The fix at the cause
is stating the contract and enforcing it where it is decided, which is new design: propose that as those findings'
disposition and put it to the Owner as a design question, not another per-site repair. Code review asks whether the spec
needs `amend-design`, and its findings stay open until the code enforces the contract the Owner approves; planning
review folds the contract into the design.

Run this look at every look's disposition, fix checks included, over every verified finding the lane has
dispositioned, not only the latest look's. One or two findings a look rarely form a set on their own, and an earlier
conclusion that nothing was shared holds only for the findings it saw. For each candidate cause, ask whether fixing it
would have prevented the earlier findings; those it would have prevented are its instances, whichever look found them.

A fix check can name a cause without the author. When it reports a material finding as a sibling an earlier repair
missed, or as a gap in a repair's propagation, that repair fixed a site rather than its rule: the rule is a cause, and
the earlier finding and this one are its instances, whether or not the author named it. Name it in the new finding's
rationale, citing the cause's earliest instance and, where it differs, the repair this finding escaped, leaving those
approved records unchanged, and propose the fix at the cause, not another per-site repair of the sibling.

### Convergence and permission

**Completeness** means every finding has an approved disposition, including unsupported findings. **Convergence**
means the latest look's approved set fixes no verified material finding: zero findings, minor-only findings, and
material findings deferred or rejected can converge. Fixing a verified major or critical finding withholds that look's
convergence. Performing its fixes does not retroactively change the result.

**On a design unit without a delivery plan, and on an Errand, a code lane ends at a bar:** a complete pass with no
critical or major finding, and clean reads of its fixes.

- Once the bar is met the lane ends by itself, wherever the ceiling stands, and that pass stands for the moved head.
  Nothing is asked.
- Under `full-final`, a pass that found something critical or major leaves two choices for its look's ask: another
  complete pass or an accepted stop. At the last allowed pass that is the ceiling choice.
- Under `incremental`, clean local reads of the fixes close the lane. The ask says so and shows the pass's critical and
  major count; recommend another complete pass when that count warrants one.
- Each read counts its own findings, so a criteria finding never moves the code lane. A hosted completion the command
  refused neither meets the bar nor clears a pass still owed, whatever it found.
- A clean read of a fix means the fix holds. A finding it shows unresolved is a new one, and is disposed again.

The rules below govern adversarial passes, and a code lane under a delivery plan.

A cap alone never authorizes an invocation or settles a finding. A recommendation is not authorization.
Adversarial successor passes need explicit approval naming the activity and pass; code-review successors follow their
caller's disposition approvals and ceiling rules. Every fix-check round runs only with approval. Conditional successor
permission waits for complete response performance, including the offered fix check's resolution, and is consumed only
by its named complete-pass admission. A fix check neither spends nor inherits it.

Recommend a fix check, and another round, whenever the last look's approved fixes include a material one. Decline it
only on the fixes' own merits, such as an accepted re-entry or pending rewrite that will supersede them; a following
pass, approved or under the cap, is never a reason to decline. Minor-only fixes converge the look and end fix checking,
unless one is a cut-back in a planning review (§ Successor passes) or they were approved at the `full` verification
scope, which marks behavioral, authority, contract, materially interacting, or uncertain changes. A finding's grade need
not match its repair's risk, so such a look offers a fix check of its repairs. Recommend that check where no complete
pass will follow, because the ceiling is reached or the Owner has set a stop; otherwise weigh it beside the coming
complete pass. Where the subject requires a successor after any fix, run the look that its policy names. Converge the
rounds before launching the successor pass. § Successor passes decides whether a complete pass follows, and a complete
pass never replaces a fix check that material fixes require.

### Successor passes

A review's bar is a complete pass that finds no critical or major finding. Until one does, the engineering
recommendation once the rounds converge is another complete pass. A fix check reads only its repairs, so its convergence
speaks to them alone, and a material finding it deferred can still mark a repair incomplete. It says nothing about what
the complete pass missed elsewhere. The last complete pass's own critical and major count is the best evidence of that,
as in inspection re-review criteria and capture-recapture estimates: a pass that found many likely missed more. Read the
complete passes' counts in sequence for what the next may find. A falling series expects little; a high or flat one says
the defects come from the change itself, so apply § Shared causes and say whether splitting the change or reworking its
design would serve better than another pass. Complete coverage shows that a pass read the whole subject, not that the
subject holds; only what the pass found speaks to that.

**Read a planning review's series by origin** before you read it as defects in the design. Sort each look's material
findings into four kinds: a wrong decision or missing case in text an earlier look also read; a defect in new design
written since the last look; a defect in a local correction written since; and detail the next stage pins. The first
kind staying high says the design is unsettled. Read the second by [adversarial-review's sustained
non-convergence][exit-gate]. Where a look's findings are mostly the third or fourth kind, recommend consolidating the
text, never shrinking the scope.

The bar does not grow or shrink with an artifact's size, and a planning stage closes when its design holds, which need
not wait for a complete pass to come back clean. Two recommendations end the repair rounds on a cause, not the review:

- **A cut-back** removes over-specified text, never capability. Reworking a design is not narrowing it. Dropping
  behavior the work's purpose names is a separate scope decision: put it to the Owner as one, and say where that
  behavior goes. Whether another complete pass follows is decided as after any other fix, and § Convergence and
  permission covers its fix check.
- **A finding that only adds one more member to a list** a stated rule governs is fixed by naming the rule as what
  decides membership, or by completing the list from a search for everything the rule covers. Recommend stopping there,
  even where the fix removes the list, since each further round finds one more member.

Recommend on engineering grounds first, beside the last complete pass's critical and major count, then name any cost,
time, or ceiling constraint separately for the Owner to weigh. Use your own judgment within this default: you may
recommend stopping before a complete pass converges, with a reason specific to the change, such as a single local
correction at the end of a series that has fallen to it. Say what the reason is. No such reason stands where the
re-inspection test holds. The Owner may stop for any reason, and may set the stop ahead, such as one more complete pass
and then stop. That decision ends this default: follow it, report the count beside it, and do not recommend or re-ask
for a pass it rules out. The stop accepts the residual risk and is never convergence.

Under `incremental`, a proved converged fix-check chain closes the lane by policy; a further complete pass runs only as
an additional one the Owner directs.

### Tags and the re-inspection test

A fix's tag describes what it implies: **local correction** corrects an existing decision where it stands;
**new design** adds a concept, rule, type, field, or decision beyond the finding's locus. Tags guide proportionality,
display order, and recommendations; severity still decides materiality. In code review tags are advisory notes outside
the approved set's identity. Planning review retains its tagged folds in its own pass record.

The re-inspection test holds when the changes make the last complete assessment cease to hold, especially when new
design reaches beyond a repair's locus, or a repair changed a rule that sites outside its fix range also implement.
Then another complete pass is due however little the last one found. State a cost-and-signal rationale, including at
the cap, and obtain the separate approval before invoking a pass.

### Cadence and records

Planning artifacts are small enough for a complete pass each time. Large code changes use complete passes on their
policy's cadence with fix checks between. Under a delivery plan, a full-final lane remains open after a converged fix
check until a complete pass closes it, and incremental closure requires the policy's proved chain. Human review follows
agentic review out of band and is never a pass.

Keep each family's records separate: adversarial review retains its `review/adversarial-pass` record; code review uses
its exact producer results, disposition sets, and lane progress. Shared vocabulary introduces no shared record or
approval authority.

### Trend

Once a lane has two or more looks, report its material trend: the critical and major findings at each look, counting a
cause's instances once (§ Shared causes), each complete pass followed by its fix checks and named with its review kind
(for example `Standard pass 1: 6 → 2`), or one line when no look found a critical or major finding. Give one reading,
and say in a sentence or two where the review stands and where what remains comes from. The reading compares complete
passes; fix checks show only whether repairs hold, except in the count for `sustained non-convergence`, which reads
every look. Origins, tags, and change signals inform the reading and stay out of the report. Each reading points to a
decision:

- **`baseline`** — no trend yet: the first look, or a first complete pass that found few while its fix checks have not
  converged. Decide the fixes and their next round from the latest look's own signal. A report shows no Trend at the
  first look; once a fix check follows, it shows the counts with this reading.
- **`converging`** — across complete passes, material counts fall, findings come from earlier folds, adjacent repair
  code, or siblings of a known defect class, and fixes are mostly local corrections; or a first complete pass found few,
  and its fix checks converged. This expects the next complete pass to find little, and supports stopping once one finds
  no critical or major finding.
- **`discovering`** — a complete pass finds new material defect classes in code or text earlier looks already read,
  rather than in folds, or a first complete pass finds many. A new instance of a cause § Shared causes has already
  named or a fix check has reported is not a new class. This supports another complete pass after fix checks, however
  they converge. It takes precedence over `baseline` and `converging` wherever both readings fit.
- **`sustained non-convergence`** — most material findings originate in earlier new-design folds and need new design
  again, or one cause has produced material findings in three looks, whether the author named it or a fix check
  reported its instances as siblings or propagation gaps of an earlier repair (§ Shared causes). Stop for the Owner's
  decision: planning review offers the stage's re-entry or shaping route; code review asks whether the spec needs
  `amend-design`. Another round must not silently become design authoring, nor another per-site repair stand in for
  that decision. The three looks must share one cause, named or reported, not merely a count of findings. Count every
  look that found one of its material instances, fix checks included, from the first, even when the cause was
  recognized later. The stop composes with any review stop the Owner has set: whichever is reached first applies.
  Once the Owner decides on a cause, count its looks afresh from that decision. It takes precedence over every other
  reading.

A fix check reads its repairs, so a clean round shows those repairs hold, not that a rule repaired at one site holds at
its others. Material findings that are siblings an earlier repair missed show the repair fixed a site rather than its
rule: apply § Shared causes to that rule before giving any reading, `baseline` included. A single complete pass
otherwise keeps the reading at `baseline` while its rounds repair one sibling after another.

Planning review derives the counts, origins, and tags from its pass record. In code review, keep the CLI's ordered
material trend separate from advisory interpretation: read the per-round change signals from `arc review lane read`
beside the tags each round's fixes carried and the tags being proposed. A tag forecasts what the proposed repair
implies; the signals describe what the performed round changed. Whether findings fall in an earlier fix range is the
agent's own reading. Neither a falling count nor a tag alone settles the trend reading, convergence, or authorization.

### Recurrence

**One cause that draws a finding in three consecutive looks stops its repair rounds,** at any grade and whatever was
approved in between. This sits beside the trend, which counts every look with a material instance of a cause,
consecutive or not.

- Approving a repair does not restart the count. Only the Owner's explicit decision on the cause does; in a code review
  the approval records each restarted cause in `restartCauses`.
- **A cause that draws a finding again after a cut-back stops at that finding,** although the decision to cut restarted
  its count. The commands don't list this stop, so watch for it yourself.
- The commands count a code review's causes by `cause` key and list one that reaches three in the look's ask. A fix's
  read that does not draw the cause leaves its count standing, and a complete pass without it ends it.
- Count for yourself what has no key: a planning review, a criteria read, and the earlier instances of a cause you
  recognize late.

At the stop, recommend cutting over-specified text back to what the code does, or putting the design question underneath
to the Owner, and not another repair. After a cut-back, recommend only the design question. It stops repairs of that
cause, not the review: § Successor passes says which look follows a cut-back.

---

[adversarial-review]: adversarial-review.md
[exit-gate]: adversarial-review.md#exit-gate
[review-triage]: review-triage.md
[review-response]: review-response.md
