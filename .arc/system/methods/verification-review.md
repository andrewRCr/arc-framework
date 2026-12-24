---
name: verification-review
description: Scoped author criteria validation and its independent advisory companion
arc:
  methods:
    - review-model
    - validate-criteria
    - adversarial-review
related:
  - validate-criteria
  - adversarial-review
  - review-model
override-active: false
---

# Method: verification-review

> - **Workflow:** [verify-design-unit][verify-design-unit] and [process-task-loop][process-task-loop].
> - **When:** Verifying a change against its success criteria.
>
> - **Signature:** `verification-review(scope)` → criteria report and independent-review evidence
> - **Contract:** Run the author's criteria walk and its independent companion over the same selected scope. Return
>   evidence and unresolved findings; criterion marking, quality gates, and lifecycle changes stay with the caller.

## verification-review.override

[No override configured]

## verification-review.default

Apply [review-model][review-model] before running or assessing this review.

### Inputs and return

```yaml
verification-review:
  scope:
    kind:            # delivery-member | design-unit
    criteria:        # selected member group, flat criteria, or recorded member reports plus seams
    diff:            # bounded member diff or complete design-unit diff
    reachability:    # cumulative member tree or complete design-unit tree
```

Under a delivery plan, use the design unit's recorded `Class` for the companion posture and cap. Keep all scope
coordinates together. Return the exact criteria report from the author walk plus the companion's pass record, complete
dispositions, stop reason, and any conditional next-pass decision. An unresolved criterion stays `[ ]`; independent
findings remain advisory until source-verified and dispositioned. This method marks no task-list criterion or task.

The procedure returns this evidence, without creating a shared stored record:

```yaml
criteria-report:      # exact validate-criteria report, including its shared span and entries
independent-review:   # null when declined or skipped; otherwise the retained pass records and approved dispositions
unresolved:           # unresolved criterion loci and finding decisions for the caller
```

### Author criteria walk

Run [validate-criteria][criteria-check] with the supplied scope:

```yaml
validate-criteria:
  scope:            # the caller's complete, unchanged scope value
```

Retain its exact criterion loci, digests, evidence, states, and shared span. Return to the caller with that report
and the independent evidence below; the check owns member-report composition and amendment deltas.

### Independent companion

After the author criteria walk, a fresh-context pass reads the same selected scope. Withhold the walk's report and all
task-list criterion markings from it. The primary compares the returned report with the walk and retains judgment over
every finding.

**On a design unit without a delivery plan** this is the criteria read. It runs by default and is not an offer, and it
starts only from the launch, which binds its head, its design text and its criteria:

- Give the evaluator the launch's head, the design it hands out (`payload.design`, or `payload.reviewerPayload.design`
  from a prepared code read) with both parts of a layered design, the criteria, the change, and the reachable tree. Run
  it beside a local code read, with a brief and a count of its own.
- After approved criteria fixes, their launch admits a read bounded to them: give the evaluator those fixes and the
  criteria their findings concern.
- Keep the result under its launch's ID and return it by the printed step. Its findings share the look's one ask, by
  [review-triage][one-ask].
- Skip it only where no fresh reader can run, by launching with `criteriaReaderUnavailable: true`. The ask then says
  that the marks are the author's alone.

**With a delivery plan,** offer one fresh-context pass over the same selected scope, at member and at design-unit scope,
in the design unit's `Class`-scaled posture: recommend at `Novel`; make a neutral offer at `Light` or `Heavy`.

> [!IMPORTANT]
> `adversarial-review` method — advisory fire-point (`Class`-scaled): recommend at `Novel`; surface a neutral
> offer at `Light` / `Heavy`. Offer the pass and await the call — user decides; decline proceeds normally.

```yaml
adversarial-review:
  rubric:          # the selected success-criteria slice, validated adversarially
  artifacts:       # upstream design + task list with markings withheld + the selected diff and reachable tree
  orientation:
    - AGENT-BRIEF.ARC
    - AGENT-BRIEF.PROJECT
  pass-cap:        # with a delivery plan, per Class — Light 1 / Heavy 2 / Novel 3; otherwise 1
  prior-findings:  # pass two onward; omitted on pass one
```

Each finding names the exact criterion it fails on its `**Fails:**` line; an out-of-scope finding identifies that
boundary instead of becoming a criterion gap.

With a delivery plan, after each returned pass, apply the method's complete-disposition and bounded-continuation
protocol, and present any findings with `arc review report -` under the review kind `criteria`. Retain the complete
source-verified finding/account/action set, the pass number and its cap, stop reason, and any conditional next-pass
decision alongside the criteria report as ordinary closing-task evidence. This advisory evidence creates no
lane-progress record.

---

[review-model]: review-model.md
[one-ask]: review-triage.md#one-ask-for-a-look
[criteria-check]: validate-criteria.md#validate-criteriadefault
[verify-design-unit]: ../workflows/arc/design-unit-lifecycle/verify-design-unit.md
[process-task-loop]: ../workflows/arc/process-task-loop.md
