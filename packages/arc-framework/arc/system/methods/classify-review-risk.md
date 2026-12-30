---
name: classify-review-risk
description: Routine-or-sensitive call for one exact change set's review-risk routing fact
override-active: false
override-mode: extend
---

# Method: classify-review-risk

> - **Workflow:** [process-task-loop.md][process-task-loop], [verify-design-unit.md][verify-design-unit],
>   [prepare-design-unit.md][prepare-design-unit], [run-errand.md][run-errand]
> - **When:** ALWAYS apply when composing review routing facts for an exact change set — wherever a review request
>   carries the risk fact; do not default it to `routine`.
>
> - **Contract:** Given one exact change set, return `routine` or `sensitive` for its review-risk routing fact,
>   with the criterion that decided it. The call is an author judgment the repository cannot read; this method is
>   its single home, and a project extends its criteria through the override.

## classify-review-risk.override

[No override configured]

## classify-review-risk.default

### What the call changes

Both answers are reviewed. `sensitive` makes standard review **required**, so an incomplete review blocks the merge
gate, and selects `full-final`: a complete pass that found something critical or major needs another after its fixes are
read, or the Owner's stop. A delivery member's lane stays open after any converged fix check until a complete pass
closes it. `routine` leaves the obligation to the other routing facts: ordinary code still requires standard review,
while atomic code and most documentation get a **recommended** review that runs by default. On a delivery member it does
not block the merge when it does not complete. On a singleton or an Errand it does, where the project configures a
source, until it finishes or the Owner accepts a stop. Incremental adequacy can close on clean reads of the fixes.
Complete passes count against the standard ceiling; reads of a fix do not, unless one is itself a complete hosted pass.
Follow the lane the command reports, and never work out its closing from this call. A wrong `routine` call lowers the
obligation and final coverage; a wrong `sensitive` call can spend an extra complete review.

### Sensitive

Call the change `sensitive` when a defect in it could be destructive, authoritative, or irreversible — when it alters
the behavior of:

- **Trust and authority boundaries** — authentication, authorization, identity or ownership resolution, and the
  handling of input from outside the trust boundary: parsing, validation, command and path construction.
- **Admission controls** — whatever decides that work is admitted: review and merge gates, required checks,
  interlocks and approval gates, commit and push hooks, quality-gate selection, and the evidence those controls
  read. A defect here lets other defects through.
- **Secrets and credentials** — reading, storing, transmitting, logging, or redacting them.
- **Destructive or irreversible operations** — deletion, history rewrite, publication or release, external side
  effects that cannot be recalled, and the format or migration of persisted data.

Content kind does not exempt a change. Prose that instructs one of these behaviors — a workflow step that authorizes
a merge, a runbook that deletes data — is `sensitive` like the code that performs it.

### Routine

Everything else is `routine`, including, inside a listed area:

- a change whose preserved behavior is evident from the diff itself — a rename, a comment, formatting. A refactor
  whose equivalence takes reasoning to establish is `sensitive`.
- added or strengthened tests. Weakening or removing a test that guards a listed behavior is `sensitive`.

Planning artifacts that describe future work instruct nothing, so they are `routine`.

### What the call does not weigh

- **Size and difficulty.** A large mechanical sweep can be `routine`; a one-line change to a permission check is
  `sensitive`.
- **Where the change sits or who owns it.** A design-authority or constitutional surface, and a foreign, mixed, or
  unknown owner, each raise the obligation through their own routing facts. Do not count them again here.

### When unsure

Call it `sensitive`. The costs are asymmetric, and an absent or malformed risk fact already routes as `sensitive`.

Disclose a `routine` call on a change inside a listed area — name the area and why the change stays routine — where
the developer is already reading, so the lowered obligation stays visible.

---

[process-task-loop]: ../workflows/arc/process-task-loop.md
[run-errand]: ../workflows/arc/supplemental/run-errand.md
[verify-design-unit]: ../workflows/arc/design-unit-lifecycle/verify-design-unit.md
[prepare-design-unit]: ../workflows/arc/design-unit-lifecycle/prepare-design-unit.md
