---
name: assess-evidence-applicability
description: Resolve bounded residual evidence into a supplemental or fresh recommendation
override-active: false
---

# Method: assess-evidence-applicability

> - **Workflow:** The private delivery plan route, in [prepare-design-unit] and [deliver-stack]
> - **When:** At a stack member's moved target, where a typed evidence-applicability result explicitly requires
>   judgment over a bounded residual
>
> - **Contract:** Recommend only `supplemental` or `fresh` for the supplied residual; deterministic results and
>   merge-safety decisions remain code-owned.

## assess-evidence-applicability.override

[No override configured]

## assess-evidence-applicability.default

A design unit without a delivery plan and an Errand never reach this method for a moved head: the commands compare what
would land and say whether the review carries or a read is owed. Take that answer, and don't offer to judge the
movement.

Apply this method only when the caller supplies a typed review or verification applicability result that:

- has `judgmentRequired: true` and a non-empty bounded `residual`; and
- names `bounded-overlap` or `bounded-clean-divergence` as its reason.

Receive the supplied typed applicability result or projection as `act`. The caller owns the evidence-kind boundary:
`merge-safety` never fires this method. Do not reconstruct the normalized delta, cause, or evidence kind from
workflow context; none is required to judge the supplied residual.

If any condition does not hold, do not assess applicability. Dispatch the typed result and its supplied next action
unchanged; every `judgmentRequired: false` row is final.

Assess only the supplied residual against the evidence whose applicability is in question:

- Recommend `supplemental` when the residual can be evaluated independently without reopening the evidence's
  established premises or conclusion. Bound the follow-up to that residual.
- Recommend `fresh` when the residual interacts with those premises or conclusion, cannot be isolated with
  confidence, or makes the bounded evidence insufficient as a whole.

### Offer the movement check at a review applicability stop

At status's `resolve-review-applicability` or the final Candidate checkpoint's bounded review stop, a fresh-context
local evaluator can check the movement before the Owner chooses. Whether it runs is the Owner's choice, made with the
applicability choice the stop already asks for, so it adds no stop. Recommend one of:

- `covered` without the check, when the residual judgment above gives `supplemental` and other evidence already
  reads each residual change: base-only movement the branch neither changes nor depends on, or configuration its own
  required check verifies;
- the check first, when the movement may have changed what the review read, or the residual holds code no review or
  check has read; the Owner then chooses with its findings in view, and at the reconcile a clean check is
  `targeted-check`'s evidence;
- `review-required`, or `changed` at the reconcile, when the residual judgment gives `fresh`; the complete pass that
  follows reads the movement anyway.

Weigh what the check could find. A merge whose resolution departs from Git's automatic merge, a rewrite whose
interdiff changes reviewed code, and residual changes the reviewed code depends on can each break a premise the
review rests on, and new code no review or check has read would merge unread; they favor the check. Configuration
verified by its own required check, such as a resource limit whose CI run is the evidence, and base-only movement the
branch neither changes nor depends on leave the check nothing to read; they favor `covered`. State the recommendation
and what would change it. The residual often holds the agent's own change, so the recommendation is advice, never a
waiver: only the Owner's recorded selection acts.

Run the check only when the Owner chooses it, and at most once for the movement. Supply the exact movement
coordinates, reviewed evidence and its premises, residual files, and dependencies across both sides explicitly. For a
merge, include its conflict resolution against Git's automatic merge (`git log --remerge-diff`); for a rewrite,
include its interdiff (`git range-diff`). Check dependencies such as a rename or removal that the other side still
uses.

The check is not a review pass: create no lane attempt, charge no ceiling, and store nothing beyond the stop's existing
record. It is not offered on a verification residual or at `residual-unbounded`; dispatch those callers' existing
actions. When the driver already requires a local complete pass after an unchecked fix's base move, dispatch that pass
instead.

Show the check's findings as a complete disposition set beside a renewed recommendation; obtain disposition approval
before applying any fix. Recommend `fresh` whenever the check finds a material defect in what the change does, or
prompts a fix that changes what it does. Otherwise apply the residual judgment above, including when every fix only
adds verification, such as a test or other evidence for behavior the check found correct. Show such a fix's proof: the
added verification fails against a deliberate break of the behavior it covers, and passes at the fixed head.
`supplemental` recommends `covered` during review, or `targeted-check` at the reconcile with the check, and any such
proof, as its evidence; `fresh` recommends `review-required`, or `changed` at the reconcile. The caller owns the fix
route and the Owner's choice over the resulting head. Do not repeat the check at the fresh stop raised after that fix;
disclose that `covered` or `targeted-check` there rests on a fix no pass has read.

#### Land an approved fix outside a bound delivery

Use the calling workflow's typed delivery-entry result to select the fix route. With `not-applicable`, apply the
approved fix as an ordinary change, request `arc check gate commit`, and commit through the caller's ordinary commit
boundary. This check supplies no review result for `arc review respond -` to bind.

Re-enter the same applicability route over the fixed head. The Owner chooses once there, with the findings and fix
in view; do not run the movement check again. Recommend `review-required`, or `changed` at the reconcile, unless
the check found no material defect in what the change does, every approved fix only adds verification, and the
residual judgment gives `supplemental`; then recommend `covered`, or `targeted-check` at the reconcile on the check
and the fix's proof. Disclose that `covered` or `targeted-check` accepts a fix no pass has read; the earlier check read
the movement, not this fix. Follow the returned typed continuation after the Owner chooses.

#### Land an approved fix under a bound delivery

Present the findings and recommend `review-required`, or `changed` at the reconcile, with the same exception and
conditions as outside a bound delivery. Obtain the Owner's applicability choice before authoring the fix; disclose
that `covered` or `targeted-check` governs only until the fix lands. While this approved fix remains unlanded,
request no pass for its member and take it to no landing preparation, whatever the choice returns.

Enter the selector-free `arc delivery review-fix continue -` procedure in [deliver-stack] before authoring a
correction. Follow any existing correction through that procedure; do not interleave a new task with an open
correction, a `pending-review-response` derivation, or a `review-fix-verification-required` continuation. Preserve
this approved fix and its prohibition on review and landing until the outstanding correction is resolved.

Only at `idle / continue-work-unit`, author the correction task in the stop's owning member section, covered by a
plan revision through [amend-design] § Under a bound delivery plan. Land that revision before corrective execution.
Then re-enter the delivery-owned continuation, follow only its returned authoring and resume actions, and let it
carry the fix through the owning member's correction route. Never reconstruct a member or operation selector.

After the fix lands, follow the returned applicability route over the fixed head. The Owner chooses again with the
findings and fix in view; do not repeat the movement check. Disclose that `covered` or `targeted-check` there rests
on a fix no pass has read. Only the new typed choice controls the fixed head's continuation.

Return exactly `{ recommendation, residual, rationale }`, with the unchanged residual and one concise rationale
grounded in it. The recommendation neither authorizes a merge nor mutates lifecycle, approval, review, or verification
state; the calling workflow owns the typed continuation and any fresh approval it requires.

---

[amend-design]: ../workflows/arc/supplemental/amend-design.md
[deliver-stack]: ../workflows/arc/supplemental/deliver-stack.md
[prepare-design-unit]: ../workflows/arc/design-unit-lifecycle/prepare-design-unit.md
