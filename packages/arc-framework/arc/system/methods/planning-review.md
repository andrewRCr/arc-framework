---
name: planning-review
description: Planning stage author checks, independent review, findings, and final reread
arc:
  methods:
    - review-model
    - assess-draft-readiness
    - assess-design-proportionality
    - source-grounding
    - spec-review
    - design-audit
    - task-audit
    - adversarial-review
related:
  - adversarial-review
  - review-model
override-active: false
---

# Method: planning-review

> - **Workflow:** [draft-design][draft-design], [create-spec][create-spec], [generate-tasks][generate-tasks], and
>   [amend-design][amend-design].
> - **When:** Reviewing a planning artifact at its stage gate, including a bounded amendment footprint.
>
> - **Contract:** Run the artifact's author checks, offer an independent pass at the resolved posture, settle its
>   findings and fix checks, and reread the settled artifact immediately before the caller's save. Return review
>   evidence and unresolved decisions; lifecycle changes and approval gates remain with the caller.

## planning-review.override

[No override configured]

## planning-review.default

Apply [review-model][review-model] before running or assessing the review.

### Signature and inputs

```yaml
planning-review:
  artifact:        # draft | spec | task-list | amendment
  artifacts:       # exact artifact or footprint + upstream chain + neutral key-file pointers
  class:           # Light | Heavy | Novel
  form:            # spec only: resolved brief | outline | detailed
  depth:           # amendment only: low | medium | high
  prior-findings:  # recorded history; fresh-loop pass one takes ended-loop findings, not folds, as context
```

`artifact` selects the author checks and independent rubric below. `artifacts` bounds the exact subject, including
an amendment's affected surrounding contract. `class` sets the cap: Light 1, Heavy 2, Novel 3. `form` scales the spec
check without lowering its common reader checks; `depth` selects the amendment offer. `prior-findings` supplies only
recorded review history under [adversarial-review's context rules][review-context], never the author's focus list.

**Return schema:**

```yaml
artifact:          # exact reviewed artifact or footprint
primary-checks:    # checks performed and their evidence
independent:       # declined | omitted | completed, with pass-record reference when available
stop-reason:       # adversarial-review's returned reason, or not-run
unresolved:        # findings or decisions still requiring the caller
post-settle:       # reread result, returned when the caller reaches its pre-save fire-point
```

This is advisory evidence. It creates no lane-progress record, Candidate, or approval authority.

### Author checks

At the stage gate, select by `artifact`; checks inside the caller's authoring loop remain there.

- **Draft:** run [assess-draft-readiness][draft-readiness]. On a draft-producing path, run
  [source-grounding][source-grounding] over the finished draft outside `## For the spec`, and its upstream chain, at
  artifact scope. Fold local corrections through the caller's iteration; surface any decision at its existing capture
  gate. A determinacy confirmation has no draft to ground.
- **Spec:** rerun [assess-design-proportionality][proportionality] over the saved spec. Continue only on
  `proportionate`; route `revise` through the caller's in-place correction or upstream design route. Run
  [spec-review][spec-review] over the complete specification or accessible complementary set, with coherence and
  grounding scaled to the resolved form, including one minimal pass at `brief`. Retain both common reader checks.
- **Task list:** no additional author check at this gate; the caller already ran each phase's audit and the final
  suite-coherence pass.
- **Amendment:** run [spec-review][spec-review] over the written specification delta and affected surrounding
  obligations and definitions at every depth, including `low`. If the body is unchanged, keep the affected-element
  grounding scope. Retain both common reader checks and the slices selected by the amendment depth.

A finding that reopens design returns to the caller's re-entry or amendment ceiling; never patch an unshaped
direction into a gate result.

### Independent offer

For a draft, spec, or task list, recommend the independent pass at Heavy and Novel; offer neutrally at Light.
For an amendment, omit at `low`, offer neutrally at `medium`, and recommend at `high`. Class still sets its cap.

> [!IMPORTANT]
> `adversarial-review` method — advisory fire-point: present the resolved offer and recommendation; await the
> Owner's call before invoking a reviewer. Decline proceeds normally with the author's evidence.

When accepted, select the independent rubric by artifact:

- draft: [assess-draft-readiness][draft-readiness] divergence, [assess-design-proportionality][proportionality],
  [design-audit][design-audit], and [source-grounding][source-grounding], with `## For the spec` as context only;
- spec: proportionality, design-audit, and spec-review at the resolved form;
- task list: [task-audit][task-audit], grounding and executability at full depth, over the spec and finished suite;
- amendment: the original finalization rubric, minus nothing, over the footprint: proportionality, design-audit,
  spec-review's coherence and grounding slices, and task-audit's grounding floor over affected tasks. Supply the
  design unit's recorded prior findings as context and keep untouched elements outside the review footprint.

Invoke [adversarial-review][adversarial-review] with the selected inputs:

```yaml
adversarial-review:
  rubric:          # selected artifact rubric above
  artifacts:       # exact artifact/footprint + upstream chain + neutral key-file pointers
  orientation:
    - AGENT-BRIEF.ARC
    - AGENT-BRIEF.PROJECT
  pass-cap:        # resolved from Class
  fold-verification: on
  prior-findings:  # recorded history under the context rules, including the fresh-loop exception
```

For a large subject with a stable, contract-closed authored partition, consider
[adversarial-review's authored-partition mode][authored-partition]. Use one whole-target reviewer when no such
partition exists or seams are dense. Fresh reviewers receive the method's rubric and artifact context, never the
primary's conclusions or private loop controls.

### Findings and pass record

After each returned look, apply [adversarial-review's complete-disposition and continuation protocol][exit-gate]. Beside
every disposition set carrying a fix, offer its [fix check][fold-verification] after author grounding, before a
successor pass or the final reread. Decide each round on the fixes alone under review-model. For a draft, author
grounding and the fix check leave what sits under `## For the spec` ungraded, except to check that moving a detail there
took no decision with it; say so in the fix check's rubric.

Before proposing a valid finding's disposition, name its trigger, what must happen in real use for the case to occur,
and its class: seen (it happened, or stored data holds the shape), normal use, unusual (one hand edit, odd
configuration, or crash at a bad moment), or contrived (another process acting inside one command's window, an input
shape the project's own code never writes and no stored data holds, or several unusual conditions at once). When a
trigger fits more than one class, take the first that fits. Give both in the finding's action, and the class as the
finding's `trigger` when `arc review report -` [renders the set][exit-gate].

For a draft, first ask whether a decision in it would change were the finding's detail different, by [what a draft
holds][draft-holds]. A finding that a decision is missing, contradicts another, or can't work as stated stays in the
draft. When no decision would change, write the strongest case, in one sentence, that one would. If a careful reader
could accept that case, the finding stays. Otherwise recommend leaving it to the spec, naming the detail, the decision
that stands without it, and that case: a `reject` whose action starts `Leave to the spec:`. When the draft's own text
should change, use instead a `fix`, graded `minor` and tagged `local correction`, that only corrects the detail, cuts
it, or moves it under `## For the spec`. For a finding that stays, go on to the next question.

For a seen or normal-use trigger, ask whether the plan must settle it: it is hard to undo once built, two competent
builders would build materially different things, the approach fails if it is wrong, or the build would miss it.
Settle such a finding now. Otherwise recommend leaving it to the build: a `reject` whose action starts
`Leave to the build:` and names the case, its likelihood, and the loss; it makes no capture. When unsure, say so and
recommend settling it.

For an unusual trigger, recommend a smaller settlement, such as refusing the case with a remedy, or won't fix, unless
settling it fully takes a line or two. For a contrived trigger, recommend won't fix: a `reject` whose action starts
`Won't fix:` and names the case, its likelihood, and the loss; it makes no capture. When unsure of an unusual or
contrived trigger, say what is uncertain and recommend won't fix. Only severe harm overrides an unusual or contrived
trigger: lost saved work or commits, a durable record silently wrong, or authority passing to someone who did not
already have it, which a process that can already write the checkout never gains. For such harm, recommend the smallest
settlement that fails closed. A settlement that adds a rule, state, or guard layer needs a seen or normal-use trigger,
severe harm, or behavior the unit's purpose names. Defer a finding outside the unit to its home, the design unit that
owns it or else an inbox; it gets won't fix only where it would get won't fix inside the unit. Leaving a point to the
spec or the build, or marking it won't fix, never drops behavior the unit's purpose names, and a shorter review is never
the reason.

For a determinacy confirmation without a stored draft, settle and return the findings without recording an adversarial
pass. For other planning passes, record each pass with `arc review adversarial record` following
[Pass record][pass-record], including for a stub groomed before its start.

An accepted return to shaping ends the loop as `re-entered`; the caller owns authoring, readiness, and the fresh loop.

### The design unit's notes

`notes-{name}.md` is for someone who wants to understand the work, during it or years later: what was decided and why,
what was tried and didn't work, what was measured, and the known limits. How the work was run doesn't belong in it: who
approved what and when, review rounds, session events, scratch paths, or file hashes. An approval still in force, such
as a deferred review or an [execution relaxation][sub-agent-scope], stays until it ends.

**While a review runs, its history is the exception.** Keep each pass's number, approved dispositions and their
accounts, fix-check findings and decisions, stop reason, and scratch report paths under one heading in the notes.
Persist the notes and reports with `arc save` at the caller's save point. To resume, read the unit's notes with
`arc view notes --for <slug>` and consult the scratch reports when available.

**When the review ends, cut that history.** Once each pass that takes a record has one and no pass or round is offered
or running, leave only the decisions it settled, each with its reason, the options it rejected, and any risk accepted
when it stopped. Drop what the artifact itself now says. Two things wait:

- a loop that ended as `re-entered` keeps its findings until the fresh loop's first pass has taken them as
  `prior-findings`, or until that loop is declined;
- a fix-check round that no pass record holds keeps its findings and answers until the [notes cleanup][notes-cleanup],
  since a written record takes no additions.

A later review that needs earlier findings, such as an amendment's, takes them from the [kept reports][pass-record].
Where those are out of reach, as after a handoff to someone else, it runs without them and says so.

### Post-settle reread

At the caller's last step before its save, reread after all folds and iteration amendments have settled:

- draft: when folds followed readiness, reread the settled draft against the readiness bar's coherence check;
- spec: when folds followed the author check, rerun spec-review's coherence slice over the settled specification;
- task list: after renderer replacement and any folds, rerun the caller's [suite-coherence pass][suite-coherence] over
  the settled task list;
- amendment: when a pass folded anything, rerun spec-review's coherence slice over the amended footprint on every
  arm, retaining both common reader checks and the affected surrounding contract without widening the footprint.

Return corrections and unresolved decisions to the caller's existing iteration and approval flow before the save.

---

[draft-design]: ../workflows/arc/draft-design.md
[create-spec]: ../workflows/arc/create-spec.md
[generate-tasks]: ../workflows/arc/generate-tasks.md
[amend-design]: ../workflows/arc/supplemental/amend-design.md
[review-model]: review-model.md
[draft-holds]: ../workflows/arc/draft-design.md#what-a-draft-holds
[draft-readiness]: assess-draft-readiness.md
[proportionality]: assess-design-proportionality.md
[source-grounding]: source-grounding.md
[spec-review]: spec-review.md
[design-audit]: design-audit.md
[task-audit]: task-audit.md
[adversarial-review]: adversarial-review.md
[review-context]: adversarial-review.md#context-provisioning
[authored-partition]: adversarial-review.md#authored-partition-carrier-mode
[exit-gate]: adversarial-review.md#exit-gate
[fold-verification]: adversarial-review.md#fold-verification
[pass-record]: adversarial-review.md#pass-record
[sub-agent-scope]: ../rules/DEV-RULES.ARC.md#sub-agent-scope
[notes-cleanup]: ../workflows/arc/supplemental/clean-design-unit.md#notes-file-consolidation

[suite-coherence]: ../workflows/arc/generate-tasks.md#final-suite-coherence-pass-once-after-all-phases
