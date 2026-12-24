# Draft: Merge-Ready and Design Delegation

- **Origin:** extracted from `autonomy-levels` on 2026-12-23. `spec-autonomy-levels.md` holds the model this unit
  delivers.
- **Cohort:** `approval-flow-refinement`
- **Purpose:** Deliver the levels `merge-ready`, `design-delegated` and `hands-off` for a design unit, as the
  autonomy-levels model defines them.

## Planning Continuity

- **Readiness:** rough. The model is settled in `spec-autonomy-levels.md`, and § What this unit delivers is where this
  unit's own design starts.
- **Resolved:** what each of the three levels hands over and where it stops, which the model states.
- **Open:** whether the reviewer's-grade policy carries to a design unit's look, which the count in § What this unit
  delivers decides.
- **Next:** planning, once `unit-scoped-review` is under way.

## What this unit delivers

Part 3 delivers `merge-ready` and above for design units: the look's dispositions and publication under `merge-ready`,
`design-delegated` and `hands-off`, and the record of a spec's approval that a start reads. Its spec first counts
design-unit dispositions by the reviewer's grade (below), and it amends `review-orchestration-right-sizing`'s close of
the verification task and the success criterion there that requires the publication ask. Until it lands, starting a
groomed stub cannot confirm that its spec was approved, as today. It depends on `unit-scoped-review`, and on
`errand-review-release`, whose policy it carries to design units.

- **What it rests on.** Of the 13 design units that landed from 2026-11-28 with a recorded complete look, the first look
  was clean in 3, held minor findings only in 2, and held a critical or major finding in 8. Three needed a second fix
  read and each found something, so two rounds would stop about as many design units as Errands.
- **What is not yet known.** How often a look with a critical or major finding would stop, since review outcomes hold no
  dispositions by grade. In `review-orchestration-right-sizing`'s replay of one landing, 34 of 75 dispositions were
  kinds that stay the person's, with at least one in every look, and that replay kept no grades.
- **What the count decides.** Part 3's spec counts design-unit dispositions by the reviewer's grade before anything is
  built, and the count is that spec's to make. If most looks with a critical or major finding would still stop, the
  policy returns to the person first, since `merge-ready` would then add little beyond publication.

## The levels this unit builds

Decided in `autonomy-levels`' draft-design and moved here when that draft was retired, since only this unit builds from
them.

### `merge-ready` for a design unit

- **It hands over the look's dispositions,** under the reviewer's-grade policy and the bound of two rounds of fix reads
  that `draft-errand-review-release.md` states for a granted Errand, with publication, later review inside the pass
  ceiling the grant holds, and replies on the host. It stops at the merge ask, or earlier where a finding the reviewer
  graded critical or major would be left unfixed, or where another stop applies.
- **The verification task closes once the reads that run before publication are settled,** before the publication the
  level releases. A code read that needs the pull request follows publication, by review's own order
  (`review-orchestration-right-sizing`, D2.1 and D2.2). That unit closes the task at the publication ask (its D2.1),
  which `merge-ready` does not ask, so this unit amends that sentence and the success criterion there that requires the
  ask. A fix committed ahead of that close is covered by a task closing at its commit (`draft-unit-scoped-review.md`, §
  Tasks inside a span).
- **The confirmation** also names replies on the host and the finding dispositions its policy permits, and above
  `merge-ready` the design calls. It lists only what the build in force hands over.

### Design calls

- **At `design-delegated`** design calls inside the unit are the agent's: made, logged, shown at the next approval gate,
  and bounded by the approved spec. **At `hands-off`** the agent may also amend its own unapproved spec forward, logged.
  What authority such an amendment has at these two levels, against `amend-design`'s authority by arm and the
  pre-commitment rule in `DEV-RULES.ARC` § Rule Authority, and which rule text changes with it, is this unit's to settle
  (inbound entry `c970aa62`).
- **Granting either of these levels** writes its terms out and shows advisory warnings, such as a `Novel` design, where
  delegated design fails most. It is available only once a project raises its ceiling above `merge-ready`, and it is
  presented as an escape hatch and not the usual path.
- **The evidence for `design-delegated`** is the design stops themselves: how often the person's answer differed from
  what the session recommended, which the autonomy log records as whether an answer changed direction.

### Planning, and the design approval

- **Planning keeps its own boundaries,** a pass inside a stage. Planning and execution run in sequence and do not nest,
  so one ladder cannot stretch across both. The agent's working granularity is set by the work. The person's stops are
  set by the level in execution, and in planning by whether something is left to decide. Tying planning passes to the
  levels would give the `task` default a stop at every pass. A pass that leaves nothing to decide posts its summary and
  continues, and a grooming or housekeeping move with one reasonable outcome goes ahead and is reported. A
  disproportionate task-list skeleton is always a decision, and a person who wants a look at any other skeleton asks for
  it once. An offer of adversarial review spends, so it stays an offer.
- **The task list's approval** stays through `merge-ready` and goes at `design-delegated` and `hands-off`, where tasks
  follow the design approval.
- **The design approval sits at the spec's finalization and not at activation.** Task generation derives from the spec,
  so a design rejected at activation wastes it. The spec holds the success criteria the merge is judged against, so
  approving it means that the merge approval judges the work against criteria the person approved. Under `hands-off` the
  agent writes the criteria and judges its own work against them, and the merge package says so (`DEV-RULES.ARC` § Rule
  Authority, self-attestation).
- **The design approval is recorded with the spec's digest, where a later start can read it.** Starting a groomed stub
  confirms from that record that its spec was approved, which nothing establishes today, and at `design-delegated` the
  grant is checked against the same digest (`spec-autonomy-levels.md`, D2.2). This unit defines the record.

### What each approval shows

| Approval                             | Contents                                                                                                 |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Design approval (`design-delegated`) | the decision log, with choices and alternatives; the non-author spec review; an outline of the build     |
| Merge approval (`design-delegated`)  | what changed since the approved spec; the decision log; the review results                               |
| Merge approval (`hands-off`)         | a plain banner: the spec was written by the agent and never approved, and its author judged its criteria |

**When.** This unit is planned after the first public release, and moves ahead of it only if the pace allows.

## Where the model is

`spec-autonomy-levels.md` holds it: D1.1 (the levels), D1.2 (the kinds of stop, the design approval among them), D1.4
(the confirmed tier), D1.5 (the ceiling, which gains a value for each level as it is built), D2.2 (what a grant holds)
and D2.8 (the confirmation a raise answers).
