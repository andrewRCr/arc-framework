# Draft: Autonomy Levels

**Cohort:** `approval-flow-refinement`

**Purpose:** Make the Owner's involvement one durable, CLI-owned autonomy level per work unit — naming where the
agent next stops for the Owner — so ARC's approval stops scale from per-task review to a merge-ready hand-off,
without the agent judging what it may do or the Owner being surprised.

- **State:** Draft — seeded from the 2026-10-13 design discussion and groomed the same day; `--plan` resumes it.
- **Created:** 2026-10-13
- **Origin:** [internal] — autonomy-levels design discussion (2026-10-13).

---

## Grooming Status

- **Readiness:** formalization-ready. The October model stands, every item opened since is folded into its sections, the
  inbound list is empty and the cut has run.
- **Depth:** `high`, `Novel` — the model is invented, not composed; the prior-art search served as the research
  sub-phase.
- **Boundary fit:** cut by two extractions (`cohort-approval-flow-refinement.md`, § Coordination). The whole model is
  settled here, with the disposition of the one ADR that records it; the ADR itself is written with the first part's
  build. The model is delivered in four parts: the grant and the Errand level (this unit); `task` through
  `implementation` for design units (`unit-scoped-review`); `merge-ready` and above for design units
  (`merge-ready-and-design-delegation`); and relays (`execution-delegation-doctrine`). Three smaller units beside them
  build the first step of the merge given ahead (`errand-merge-release`), the release of a granted Errand's review
  rounds (`errand-review-release`) and a person's confirmation before merge (`merge-confirmation`). The second
  extraction also placed two passages in the units that build them: the release wrappers' design in
  `interlock-release-refinement`'s draft, and part 2's task mechanics in `unit-scoped-review`'s. Basis: a spec for the
  whole model forecasts past the project's size marks (the nearest comparable spec runs about 2,250 lines and eight
  phases), the parts wait on different predecessors, and the requirements ask for a staged landing calibrated by use.
  What waits: only the first part is planned before the first public release, with the always-on commit command its
  commits need at settings nobody chose (§ The commit boundary), and a later part moves ahead of the release if the pace
  allows; until the second lands, design units keep today's deferred review, granted by hand and with no record that
  survives a handoff.
- **Settled and confirmed in grooming (October):** break-out detection; interlock composition and the ADR form; commits
  and pushes inside a span; planning pass stops; what a stop hands the Owner, audience-separated output included; the
  grant and its raise confirmation; the ceiling default and provenance's internal scope; the vocabulary. The readiness
  read closed three detail gaps by their one reasonable answer: the success signal, the Errand ladder's lower end, and
  commit settings under a level.
- **Resolved since:**
    - **Build order.** The Errand level is built first, ahead of the design-unit levels, which the October plan put
      first. In a sample of 53 Errand asks, 18 were the commit of a finished change, 19 a review round and 16 a merge,
      nearly all answered with a short yes. Of 104 design-unit replies, 8 were task or phase approvals, because deferred
      review granted by hand already covers them. An Errand's level also exercises the whole grant path on two or three
      stops.
    - **The Review-Increment Invariant's edit order.** `review-orchestration-right-sizing` edits the section first, and
      this model's successor carries its change over. `merge-approval-carry` would amend it too, for a merge approval's
      carry across a clean base merge; that unit waits on right-sizing's counts of repeated approvals and may not be
      built. If it is, whichever of the two lands later carries the other's change. § The grant defers to the rules that
      own those bindings.
    - **Errand tiers.** `determinate` and `judgment` add no lever, and neither is stored. They are words for how a grant
      was given. A `determinate` Errand has a settled approach and runs under the approval of its inbox entry, alone or
      in a queue's list. A `judgment` Errand has an approach to settle and brings a plan first, and the person's answer
      to the plan ask may grant the run. Both then run to the merge ask. Only a `determinate` list's approval can give
      the merge ahead for the whole run; at its change gate any Errand's merge can be given ahead (§ Errands). A session
      that finds an approach to settle stops and brings a plan, and nothing loosens the other way. The first tier was
      named `routine` until it met `classify-review-risk`'s class of that name.
    - **First inbound set.** Six entries are folded (§ Inbound Dispositions). The stop vocabulary takes
      `review-orchestration-right-sizing`'s four kinds, with the person's approval of the spec and of the merge named
      the design approval and the merge approval. Housekeeping and grooming stay off the ladder. The success signal's
      second bullet is reworded and the signal gains an Errand bullet, and ADR-001 takes a dated amendment.
    - **Second inbound set.** An approved override shares the grant's record and is not a level. Above `task` a
      break-out parks the work that depends on it and the rest continues. A recovery stop holds under every grant, and
      the grant and the open span's log join the recovery load set. A temporary level ends at a task range or at the
      person's word.
    - **Third inbound set.** A team's human review and the owner's sign-off are one opt-in record, a confirmation a
      person gives at an exact head (`draft-merge-confirmation.md`). It rides the merge ask, binds the exact head as the
      merge approval does, and is released by no level and supplied by no grant. It is its own part,
      `merge-confirmation`, built after `host-policy-evidence` and still before the first public release, at an
      estimated 6 to 10 of the person's hours beside part 1's 15 to 20: with it, part 1's forecast passed the size
      marks. What it answers is the person's look at a change before the merge ask, which a granted Errand's run takes
      away.
    - **Cohort re-cut.** The cohort is cut around this model (`cohort-approval-flow-refinement.md`), by two extractions,
      which minted `merge-ready-and-design-delegation`, `errand-merge-release` and `merge-confirmation`, then
      `errand-review-release`, and three retirements, `interlock-release-refinement` being kept to streamline the
      release wrappers. Two retirements have run: `errand-autonomous-advance` and `lifecycle-advancement-provenance` are
      folded here and abandoned (§ Units Taken In). `commit-increments`' two vocabulary entries are folded here, since
      part 1 writes the rule that replaces "review increment". When each later part is built is tentative and follows
      the pace.
    - **The eval rule and the ladder.** `workflow-eval-harness`'s first batch read a two-task job against a rule that a
      stop which catches something is kept at every autonomy level. The stop between tasks caught a wrong first version
      of task 1 in all ten ARC trials and of task 2 in eight, each from a fact the plan left out. The ladder stands: the
      rule is set aside for levels as too coarse for them. A wider level trades some oversight for fewer stops, which
      cannot be avoided, and the text shown when a level is raised says so. No ARC trial passed the stop. An agent
      without ARC did in three, and one look at the end caught both faults in one reply each time. The plan's success
      criteria named neither fact, so the agent's own verification would have passed both wrong versions: what caught
      them was a person's look at real output. Part 2's spec waits for an eval run of an ARC level across both tasks,
      with its pass mark fixed first: the same finished result as the run that stops at every task, with the rework
      recorded as the cost. `unit-scoped-review` runs it on `workflow-eval-harness`'s harness (its inbound entry
      `98515d27`).
    - **Undecided points above `task`.** Between a design stop and a logged deviation sits the provisional decision (§
      Detecting a break-out): taken by the agent when it contradicts nothing approved, nothing later in the span builds
      on it and undoing it stays inside its own task, committed by itself, and shown first at the next stop for the
      person to confirm or reverse. A stop before every undecided point was set aside, since every bump would then end a
      wide span. A span's report also shows changed behavior itself, and a raise says what the level trades. Three eval
      runs qualify this. `unit-scoped-review` runs two in its planning, where their results are decided (its inbound
      entry `98515d27`): the level across both tasks, and one seeding a point on each side of the line and continuing
      through verification. `workflow-eval-harness` runs the third, which puts the batch's wrong first versions to ARC's
      code review. The second and third tests are the bound on the undo cost that `7eeb8405` asks for, and a result that
      changes this rule returns here as an inbound entry.
    - **The release wrappers** (`b1e202b0`). They are streamlined: two always-on commands with a fixed grammar become
      the level's commit boundary, and the opt-in, the marker, the routing tags, the interlock check, the audit entries
      and the pass-through of Git flags go, each as a cut (§ The commit boundary;
      `draft-interlock-release-refinement.md`, § The release wrappers, streamlined). Dropping them whole and leaving
      them as they are were both set aside. `interlock-release-refinement` is kept to make the change, and ADR-017 is
      superseded. That unit's purpose is rewritten, and its inbound list holds the decision (`35dda44c`) and the
      question of which commits use the command (`b9b19a51`).
    - **Findings left unfixed under a grant** (`dab8a580`, and the Errand half of `796c4af3`). The reviewer's grade
      decides: a finding the reviewer graded minor that the session would decline or defer rides to the merge ask for
      the person to decide, and one graded major or critical stops at that look. The policy, what it rests on and its
      record are `errand-review-release`'s (`draft-errand-review-release.md`). What stays here: an undecided point on a
      granted Errand rides to the merge ask, or to a review round's ask where one comes first, when it contradicts
      nothing approved and undoing it is a small fix inside the change, and with something riding the merge ask takes
      two answers, the person's word on what rides, then the merge.
    - **Review spend under a grant** (`232b0d07`, `d2498c84`). The bounds on what review may run unasked, the project's
      pass ceiling as it stood and two rounds of fix reads after each complete pass, are `errand-review-release`'s
      (`draft-errand-review-release.md`). Here: an Errand's merge ask says what review settled on its head, as review
      itself answers for that head, and where there is neither a settled code review nor an accepted stop it takes the
      person's answer that none is needed (§ Errands, § What a stop hands the Owner). The question to
      `review-orchestration-right-sizing` of a grant supplying its lane's ceiling falls away.
    - **What `interlock-release-refinement`'s old draft held** (`draft-interlock-release-refinement.md`, § The earlier
      sections, placed). Each section is placed. The check that a person approved before a commit stays with that unit
      and is in its purpose: where a commit waits on a person's approval, the commit command refuses it until the call
      carries their answer (its inbound entry `9473b395`). It is built with the always-on command, so the check and the
      wider use arrive together, and it reaches the commits made through that command: which commits must use it is that
      unit's entry `b9b19a51`, and one made with plain `git` is outside it; this model says where a commit waits and
      what records the answer. Three small text fixes no unit held go to one Errand (project inbox `5f092303`), and that
      unit's entry `b9b19a51` now asks which commits use the command, an off-workflow incidental commit and a person's
      own fixup included. Leaving the check to rule text was set aside. The evidence for it is thin: the old draft
      records three occurrences in May 2026, no later one is recorded, and it stops an agent that forgot the stop, not
      one that wrongly believes it has approval.
    - **How a grant is given to an Errand** (§ Errands, § The grant). An Errand's grant exists only under
      `branch.protection: full`; under `partial`, the shipped default, an Errand's one ask is the person's only look
      before the change is on the base branch, and it stays. A grant is always asked for and no tier or setting makes
      one the default. A plan ask ends with one question that names its recommended answer, the plan with a run to the
      merge ask or the plan alone, so a plan's approval is no longer a grant by itself. A queue is approved once for its
      list, by one confirmation over its named entries. Until an Errand opens, its grant is held against the inbox
      entry's ID and version and the person who gave it, and moves onto the claim at open. The tier is not stored, and
      `routine` is renamed `determinate`. Set aside: a confirmation for each queued Errand as it opens, and a grant held
      against the entry's ID alone.
    - **Two limits on a grant.** A grant can name three kinds of act that cannot be undone: publishing the change as a
      change request, review spend inside the envelope, and replies on the host for the dispositions the policy permits
      (§ The grant). The merge given ahead adds a fourth for a `determinate` Errand, and there are no others. Every
      other such act stops at every level, named or not. And approval when an Errand opens is the grant itself, built in
      part 1; it does not ship ahead as rule text (§ Staging).
    - **The merge given ahead** (`0af0ef83`; `draft-errand-merge-release.md`). A person may approve an Errand's merge
      before its head exists, and the CLI checks the conditions at the exact head. Two steps share one decision record.
      First, as its own small unit built once `review-orchestration-right-sizing` lands, the answer at an Errand's
      change gate can carry the merge for that one change, with no grant. Then, with part 1, a queue's approval can
      carry the same word for `determinate` Errands, which makes the merge a fourth act a grant may name. Any failed
      condition brings today's merge ask. It rests on the Errand runner's record: 72 merge asks over 70 pull requests
      from 2026-12-02 to 2026-12-23, every one answered yes, and 43 of the 70 passing the conditions in replay, each
      with a clean look recorded at its merged head and no later fault traced. Set aside: one answer for a list of
      merges, until use shows how many merges still fall back to an ask; and a week of live verdicts as the gate, since
      the records answer the conditions the replay can read, the overlap condition excepted.
    - **The two upper levels for a design unit** (`7a040e87`, and what remained of `796c4af3` and `7eeb8405`; § The
      level names). `implementation` runs through the build, verification and both reads. `merge-ready` hands over the
      look's dispositions under the reviewer's-grade policy, with publication. Part 3's spec counts design-unit
      dispositions by grade before it builds, and the policy returns to the person if most looks with a critical or
      major finding would still stop. The verification task closes once the reads that run before publication are
      settled. A second model's agreement is not a gate for a provisional decision, and the evidence for
      `design-delegated` is how often a design stop's answer differed from what the session recommended.
    - **What this model needs from `merge-approval-carry`** (that unit's inbound entry `ed1fd147`). Its carry decides
      the merge approval and a person's confirmation together, on one proof. It extends an approval a person gave and
      makes none, so a merge approval stays a person's own, which no level supplies. A merge approval given ahead is
      bound to no head and needs no carry. Until the carry lands, a confirmation is asked again after a clean base merge
      (`draft-merge-confirmation.md`).
    - **The second review loop.** Its pass and the one check of its fixes settled these points. The overlap rule is
      three statements, and what makes the read complete is `errand-merge-release`'s to settle (§ Detecting a
      break-out). A grant's guarantee is stated once, with its limits, none of which has a planned closing, and a grant
      whose record has an unresolved sync conflict releases nothing (§ The grant). A run with no ask closes its span on
      the word given ahead (§ Commits and pushes inside a span). A commit setting no one chose does not withhold under a
      grant, from the always-on commit command on; until that command lands, which it does before the first public
      release, a grant releases a commit only where a person chose both settings the wrappers need (§ Interlock
      composition, § The commit boundary). Part 1 offers no named exceptions (§ Kinds of stop). A resume against any
      coordinate still changed is a new raise (§ The grant). And ADR-001 stands unchanged, with the new record saying
      where each level stands against its P2 (§ Interlock composition).
- **Open:** nothing in the model. Two review loops have run (`notes-autonomy-levels.md`). The first ended at the second
  extraction. The second ended, by decision, after its complete pass and one check of its fixes, with its bar not met:
  each cause is settled or placed with the unit that builds it. Part 1's spec review is the next complete read, and the
  notes list the repairs it reads first.
- **Next:** create-spec for this unit. The readiness ask names three things: that a person's confirmation no longer
  carries across a clean base merge, the result of the independent comparisons in § Units Taken In, and that review
  ended by decision with its bar not met. At create-spec this draft is retired, and these records read the model here by
  pointer: the drafts of `unit-scoped-review`, `merge-ready-and-design-delegation`, `errand-merge-release`,
  `errand-review-release`, `merge-confirmation`, `interlock-release-refinement` and `execution-delegation-doctrine`,
  with the cohort record. So create-spec places every section before the draft goes. The spec covers part 1 only. A
  section only one other unit builds from moves whole into that unit's draft. A section several units read (the level
  table, § Kinds of stop, § Detecting a break-out, § The grant) goes to a notes companion beside the spec, and each
  pointer is renamed to it. An independent reader compares both sides before the draft is retired. Part 1's second step
  of the merge given ahead reads its conditions from `errand-merge-release`'s draft, or its spec once that exists.

---

## Problem / Motivation

The review-increment invariant — Owner review of every leaf, commit, and push — was the right floor early. It is now
too coarse a tool: some work still warrants it, other work does not, and the right cadence varies by work unit, by
person, and by team. A person who judges one concern low-stakes, with attention needed elsewhere, has no way to say
so inside ARC; the only escape from the rigor is working outside an ARC session and losing its artifacts and
integration.

Five units each held one facet of the missing primitive, a typed, durable, scoped grant that the CLI consults at work
boundaries. Two of them have since been taken into this one (§ Units Taken In):

| Unit                               | Facet it holds                                                                  |
| ---------------------------------- | ------------------------------------------------------------------------------- |
| `commit-increments`                | Commits fire at work boundaries, decoupled from when the Owner is asked         |
| `unit-scoped-review`               | Review boundary as a setting (leaf / phase / WU); break-out matrix; ledger      |
| `interlock-release-refinement`     | Routing given approval; its trust-grant buffer item is this model               |
| `lifecycle-advancement-provenance` | A durable grant that survives re-entry and is invalidated when its facts change |
| `errand-autonomous-advance`        | The top of the ladder, worked out for an Errand                                 |

The Errand facet came from one Errand run under a conversational grant, in which the person chose hosted Codex for the
standard review, skipped the frontline pass, delegated judgment of the findings and authorized the run to continue.
Review took four passes, three with findings and then a clean one; each finding pass stopped for a disposition approval
that showed useful evidence but mostly carried no new decision, and the merge still needed an approval at its exact
head. The provenance facet came from delivery re-entry: a unit reopened for an approved correction lost all earlier
direction, so verification, prepublication and integration repeated checkpoints where no decision had changed, and a
route the person had chosen could be lost at a compaction. Carrying the furthest stage reached as permission would be
unsafe, since the Candidate, the classified paths, the review owed, its cost or the routes on offer may have moved.
Whether a driver's own commits, pushes and compositions need a new approval was meanwhile being settled one controller
at a time, with no single rule a person could read.

Requirements the design holds to:

- **CLI-owned.** The CLI computes what a level permits at each boundary; prose dispatches on the result
  (`strategy-procedure-evolution` P1, P6). Adjustment is conversational, carried out by a verb.
- **Zero judgment at rest.** The agent never spends tokens deciding whether it may do X; the Owner is never
  surprised by a continue or a stop. Attention is spent only when the level changes.
- **Defaults and layers.** Sensible configurable defaults, with team and personal preferences layered over the
  per-work setting.
- **A foundation that extends.** No evals exist yet, so the model lands in stages and is calibrated by dogfooding.

## Success Signal

- Under `branch.protection: full`, a `determinate` Errand from an approved queue runs to its merge ask, and through its
  merge where the queue's approval gave it ahead and every condition holds. A `judgment` Errand stops once before it is
  built, for its plan, and then runs the same way where the person grants it there. Neither stops otherwise unless a
  break-out fires or a decision remains the person's own.
- A work unit at `phase` runs a whole phase with no Owner stop unless a break-out fires. The phase-end stop shows
  per-task commits, gate results, and the logged deviations, and the CLI's boundary result — not the agent's
  judgment — decided every continue and stop along the way.
- No automation surprises: every stop names its level and its reason, and no stop or continue in a run differs from
  what the level and the break-out rules computed. The autonomy log's stop entries show this, along with the stops
  ARC imposed that carried no decision. A stop the person chose is never counted as noise.
- A review-fix round takes one approval (first stage), and a planning pass with nothing to decide posts its summary
  and continues.

## Direction

### The level names where the agent next stops for the Owner

A level says how closely the person works with the agent, never how far the agent is trusted. Each level hands the
agent everything the previous row did, plus one more kind of stop, so the levels form one ordinal control rather than
a matrix:

| Level              | Stops for the Owner at                                | Newly handed to the agent                          |
| ------------------ | ----------------------------------------------------- | -------------------------------------------------- |
| `task`             | every task                                            | —                                                  |
| `phase`            | each phase end                                        | individual tasks                                   |
| `segment`          | each segment end (plans without segments skip it)     | phases                                             |
| `implementation`   | built, verified and read: the first ask review leaves | all of execution, verification and both reads      |
| `merge-ready`      | the merge-ready change request                        | the look's dispositions, publication, later review |
| `design-delegated` | the finalized spec, then the merge-ready request      | design calls inside the WU, task generation        |
| `hands-off`        | the merge-ready request only                          | writing its own spec without Owner approval        |

- **`task` is the default and a full way of working,** not the bottom rung for work that is not yet trusted. A person
  also stops to follow the design and the code while they take shape, and a summary afterwards does not replace that:
  following along lets them shape the work and learn why it came out as it did. ADR-001's co-development principle
  puts review "during work, not after it"; the wider levels are a choice a person makes for the work in hand, beside
  that principle and never its successor.
- **Through `merge-ready` the Owner is the designer.** Design calls stop for the Owner in planning and in execution, as
  today, apart from a point small enough to take provisionally (§ Detecting a break-out), which they confirm or reverse
  at the next stop; `merge-ready` is the regular ceiling. The bottom two rows are the hands-off modes — they hand over
  design stops, which no regular level touches, so they do not overlap the regular levels.
- **Rungs are the lifecycle's own boundaries,** each with an artifact to inspect, ordered by containment (task ⊂ phase ⊂
  segment ⊂ implementation). A stop before verification would show unchecked work, so verification sits inside
  `implementation`, and so do review's two reads where `review-orchestration-right-sizing` runs them before publication
  (D2.1 and D2.2). The line between `implementation` and `merge-ready` is who disposes of the look's findings and who
  approves publication.
- **`implementation` runs through the build, verification and both reads,** and stops at the first ask review leaves:
  the look's findings, or publication when the look is clean, and publication first where the code read can only run on
  the pull request. What review will run and cost is shown when the level is set, since no task approval is left to show
  it at. `review-orchestration-right-sizing` keeps one stop inside verification, for a commit of files verification
  itself changed (D2.1); from `phase` up that commit is released like any task's (§ Commits and pushes inside a span).
- **`merge-ready` hands over the look's dispositions,** under the reviewer's-grade policy and the bound of two rounds of
  fix reads that `draft-errand-review-release.md` states for a granted Errand, with publication, later review inside the
  envelope and replies on the host. It stops at the merge ask, or earlier where a finding the reviewer graded critical
  or major would be left unfixed, or another stop applies. What carrying the policy over rests on, and the count that
  decides it, are in `draft-merge-ready-and-design-delegation.md`.
- **The verification task closes once the reads that run before publication are settled,** before the publication the
  level releases. A code read that needs the pull request follows publication, by review's own order
  (`review-orchestration-right-sizing`, D2.1 and D2.2). `review-orchestration-right-sizing` closes it at the publication
  ask (D2.1), which `merge-ready` does not ask, so part 3 amends that sentence and the success criterion there that
  requires the ask. A fix committed ahead of that close is covered by a task closing at its commit
  (`draft-unit-scoped-review.md`, § Tasks inside a span).
- **Segments** (`slice` / `layer` / `replication`) are a rung only plans with segments have. Their mode informs the
  advisory recommendation — replication is the most determinate, a layer is substrate others build on — without
  becoming an axis.
- **Delivery plans add no rung.** They multiply the top boundary: each deliverable has its own merge and integration
  interlock.
- **Errands,** each one self-evident concern worked in a single session, have no task plan and no spec, so their ladder
  has two positions (§ Errands): without a grant, today's stops; with one, a run to the merge ask. A grant needs
  `branch.protection: full`.
- **Every surface renders the consequence with the name,** precomposed by the CLI — e.g. "Resume at **phase** autonomy
  (next stop: end of Phase 4), or drop to **task** autonomy (stop after every task)?" A raise also says what the wider
  level trades, since some loss of oversight comes with it and a person should choose it knowingly: they no longer see
  each task as it lands, small undecided points are settled provisionally and shown at the next stop, and a fact only
  they hold is caught there, after the commit.

### Errands

The Errand level is built first (§ Staging). An Errand has one level above today's stops: with a grant it runs through
its commits, review, in-scope fixes and publication to the merge ask. It lands in two steps: part 1 builds the grant and
the run, and `errand-review-release` the release of review rounds that have findings.

- **Only under `branch.protection: full`.** Under `partial`, the shipped default, an Errand is a commit straight to the
  base branch: it is not reviewed, it has no merge ask to run to, and it has no branch or claim for a grant to bind
  (`run-errand.md`, § Ship — partial protection). A grant there would remove the person's only look before the change is
  on the base branch, so under `partial` an Errand keeps today's ask. Most new installs start in `partial` and get
  nothing from the Errand level until they choose `full`.
- **A grant is always asked for, never assumed.** No tier and no setting makes one the default, and a personal setting
  may at most recommend one.
- **Two tiers, as words and not a field.** A `determinate` Errand has a settled approach and no design call. A
  `judgment` Errand has an approach to settle. Nothing stores the tier, since how the grant was given already says it:
  by the approval of an entry with no plan, or at a plan's approval. The tier decides two things and nothing else:
  whether a plan is brought before the build, and whether a queue's approval can give the merge ahead for the whole run
  (`draft-errand-merge-release.md`). A session that finds an approach to settle in a `determinate` Errand stops and
  brings a plan, as any design question does; nothing moves an Errand the other way.
- **`judgment`: the plan ask names its recommended answer.** The session brings its approach before it builds: what it
  will change, the choice it made and what it set aside. The ask ends with one question, composed by the CLI, that names
  the answer the session recommends: the plan and a run to the merge ask, with what that hands over, or the plan alone,
  which keeps today's stops. A bare yes takes what the question named, and the other is the named alternative. So a
  plan's approval is the Errand's design approval and is a grant only where the question said so. Where review finds
  nothing, a granted run's asks number as today's two, the commit and the merge, and the first moves to before the
  build, where it can still shape the work; the review-round asks today adds on top are the ones `errand-review-release`
  takes away.
- **`determinate`: the approval of the entry is the grant.** A person approves a queue as a list of named entries: the
  CLI shows one confirmation text over them, and one answer grants each. That approval covers exactly those entries. An
  entry added later has no grant until the person approves it, and dropping an entry from the queue withdraws its grant.
  The approval also stands for the offer `run-errand` makes at each close: the open reads the queue again and opens only
  the entry at its head, with the grant held against that entry, before it changes anything. A head with a grant opens
  with no further ask, and one without is offered as today. A list approved in one session then runs in others, since
  the record is in the store and no message has to carry the approval. An Errand opened with no inbox entry takes its
  grant at open, on the person's word.
- **Until an Errand opens, its grant is held against its inbox entry,** by the entry's ID and its version as approved,
  for the person who gave it:
    - Opening the Errand from that entry (`arc errand open --from-inbox`) moves the grant onto the claim the open mints,
      once.
    - If the entry changed after the approval, the open shows what changed and asks once whether the grant still stands.
      Any edit changes the version, a new label included, and a list name or a label any session can edit carries no
      authority.
    - Someone else opening that entry has no grant.
    - An Errand that takes in several entries, as `errand-queue-lists` will allow, has a grant only if every one of them
      has one.
    - An abandoned Errand's entry goes back to the inbox without its grant, as a replacement claim never inherits one (§
      The grant).
    - Cost: one small record for each approved entry until it opens or is withdrawn, read only when an Errand opens from
      that entry. It adds nothing to session start, status or a projection refresh, and the count of approved entries
      not yet opened bounds it.
- **What a grant covers.** Building and its checks; atomic commits as each increment is complete, unless a commit
  setting someone chose withholds them or, until the always-on commit command lands, the wrappers' two settings are not
  both chosen (§ Interlock composition); the push, the change request and its lock and publication steps; the review the
  lane owes inside its terms, local or hosted as configured, wherever today's flow asks nothing; a typed base reconcile
  where existing evidence selects it, and the other integration preparation that is typed and reversible; and composing
  the merge request. Publication and review spend cannot be undone, which is why the grant names them. Fixes for a
  look's findings, their reads and the replies on the host come with `errand-review-release` (below).
- **Review rounds under a grant are `errand-review-release`'s.** Part 1's grant leaves review's asks as they are: a look
  with findings stops for today's dispositions ask, and the same grant resumes on the person's answer. An undecided
  point taken before such a stop leads that stop's report, as at any next stop (§ Detecting a break-out), and the person
  confirms or reverses it there. What releases those rounds is built right after part 1
  (`draft-errand-review-release.md`). Part 1's confirmation text names publication and the review the lane owes inside
  its terms, and no disposition or reply on the host. A grant answers the text it was shown, so one given before that
  unit lands never widens when it lands.
- **An undecided point on a granted Errand** rides to the merge ask, or to a review round's ask where one comes first (§
  Detecting a break-out, provisional decisions). An Errand has no tasks, and its next planned stop is the merge ask,
  after review has read the change and it is published. So the tests read: the point contradicts nothing the person
  approved (the stated concern, a `judgment` Errand's plan), and undoing it is a small fix inside the change, with
  nothing else in the change resting on it. Review having read the choice is not work built on it; a reversal costs a
  fix, a new head and a read of the fix. Such a point lands in its own commit and leads the ask it rides to. One that
  fails either test stops before review is spent, and a `judgment` Errand's plan ask is where the points known
  beforehand are settled.
- **A granted Errand's review state is read, never declared.** Today the session itself states whether a review is owed
  in its request to `arc review resolve`: `resolveReviewPolicy` returns a no-op for an obligation the request calls
  exempt, and the merge does not derive the obligation again (`mergeErrand`, `composeErrandFinalPlan`), so an Errand the
  session calls exempt merges with nothing read. The person's look at the finished change, before its commit, covers
  that today, and a grant removes the look. So a granted Errand's merge ask says what review settled on its head:
  review's own answer for that exact head, from the looks it credits with coverage, and never the session's. A recorded
  outcome alone does not count, since review credits none to a look whose completion was refused, and neither does the
  obligation's state, which reads settled when review is switched off (`readErrandRoutedObligation`). Where no code
  review settled on the head, the ask reads which of two cases holds, from review's own state. Where the person accepted
  a stop that stands for that head (`review-orchestration-right-sizing`, D1.11), the ask says so and adds no question
  about review, since that decision is already theirs. Where there is neither a review nor a stop, the ask opens by
  saying so and takes two answers: that none is needed, then the merge. No merge given ahead passes either head. A stop
  before publication was set aside, since it would add one on changes that rightly need no review, such as planning
  text. It would be rare: by the project manager's count of the store's recorded review outcomes on 2026-12-23, 7 of the
  184 Errands closed this quarter have no recorded review outcome.
- **A granted Errand that changes nothing closes as today.** `run-errand` skips its Ship step for an Errand with no
  tracked change, and `arc errand close` closes it on proof of an unchanged, clean base, with no change request and no
  merge (`closeOrdinaryErrand`). Its report says that nothing was changed or published. The removal of its unchanged
  branch is that close's own and loses nothing, and a merge word given ahead lapses unused.
- **A queue's approval can give the merge ahead,** for a `determinate` list. With the grant, the queue's confirmation
  text names the merge among the acts it hands over (§ The grant), and two conditions join those of
  `draft-errand-merge-release.md`, which include an overlap read that is complete and clean: nothing riding, and no stop
  in the run. This is the run with no ask at all, and the word given ahead is its span's closing approval (§ Commits and
  pushes inside a span).
- **Break-outs on an Errand's run,** beside those in § Kinds of stop: work that contradicts the Errand's stated concern;
  a conflict, or any other failure with no typed remedy inside the same concern; a change outside the checkout whose
  result is uncertain; a review source that is unavailable or ambiguous where the choice changes cost or coverage;
  unexpected head or base movement that the applicability and reconcile rules cannot classify; a change of repository,
  target ref, provider or disclosure scope that widens what the grant covers; a complete pass the lane's policy does not
  owe, or any pass once the ceiling is reached; a step that needs the person to accept a remaining risk, decline a
  review the change owes, or make another assurance call the grant does not name; and an act outside the checkout that
  is destructive or cannot be undone and that the grant does not name. A deterministic correction inside the same
  concern is repaired, rerun and recorded, and the run continues. A break never re-arms silently: once the person
  resolves it, the continuation states whether the run goes on under the same grant, a narrowed one or none.

### Kinds of stop

The kinds are the four that `review-orchestration-right-sizing` fixes for the stops between verification and merge,
applied here to every stop:

- **Progress stops** — "here is what I did; continue?" Levels release these, and only these.
- **Design stops** — "there is a design call to make." Held through `merge-ready`. The largest is the **design
  approval**, the person's approval of the finalized spec, which only `hands-off` releases. At `design-delegated`, in-WU
  design calls are the agent's — made, logged, and shown at the next approval gate — bounded by the approved spec. At
  `hands-off`, the agent may also amend its own unapproved spec forward, logged. What authority such an amendment has at
  these two levels, against `amend-design`'s authority by arm and the pre-commitment rule in `DEV-RULES.ARC` § Rule
  Authority, and which rule text changes with it, is part 3's to settle (`merge-ready-and-design-delegation`'s inbound
  entry `c970aa62`). Above `task`, a point small enough to take provisionally (§ Detecting a break-out) is no design
  stop: the person confirms or reverses it at the next stop.
- **Gate stops** — a red quality gate with no in-scope fix, or an unmet success criterion. They occur whenever their
  condition does, at every level.
- **Break-outs** — stop at every level: anything reaching outside the WU (other systems, shared contracts, other owners'
  surfaces); an act that is destructive or cannot be undone, other than an act a grant may name, where the grant names
  it (§ The grant); spend beyond what was approved; accepting a risk, carrying a red gate included; and, at
  `design-delegated`, anything that would change the approved spec's goals, success criteria, or scope. **A level
  changes what happens after a break-out candidate is detected, never whether it is detected.**

Three things are of no kind a level releases:

- **The merge approval** — the person's approval of the merge-ready change request. No level releases it. A person may
  give it ahead, for one Errand at its change gate or for a `determinate` list at a queue's approval, and the CLI then
  checks the conditions at the exact head (`draft-errand-merge-release.md`). That takes a decision record of its own,
  which amends the exact-head rule; it is never an upper setting or a reading of "ship it". A run with a finding or an
  undecided point riding to the merge ask (§ Errands; `draft-errand-review-release.md`) never passes it, and neither
  does a head on which no code review settled, or a run whose overlap read is not complete and clean (§ Detecting a
  break-out).
- **A confirmation a person owes before merge** (`draft-merge-confirmation.md`). It is given in the merge ask and adds
  no stop.
- **Relays** — the next stage needs a different executor (`draft-execution-delegation-doctrine.md`). They ask nothing.

**A person may name exceptions inside a level:** tasks, or areas of the change, where the run stops, set when it starts
or partway through. An exception is a task ID or a path pattern and nothing looser: "before anything touching stored
formats" becomes patterns shown back to the person when it is set, and the commit boundary checks the paths a commit
touches against them. Exceptions only tighten, so anyone may add one; they sit on the grant and end with its span. They
are a request for one run, not the configured protected-path list § Detecting a break-out rules out. Part 1 offers none:
it reserves the field on the grant (§ Staging), and their use arrives with part 2, which also settles how a handoff's
checkpoint commit honors a held path (`unit-scoped-review`'s inbound entry `e965717d`). Until then a person who wants a
path left alone inside a granted Errand withholds the grant or stops the run.

A one-off "your call" on a single decision stays available conversationally at any level: it settles one decision
and changes no level. `DEV-RULES.PROJECT` § Stop routing already defines the Owner layer by consequence class — what
changes something a person approved or owns, or has more than one defensible outcome with product consequences — and
this model keeps that cut.

### Detecting a break-out

Detection is identical at every level: the CLI supplies signals, and the agent classifies them.

- **Derived signals only, computed by the boundary verbs.** Paths the change touched that neither the task list nor the
  spec's scope names, and paths another in-flight work unit or Errand touches — the overlap read `arc errand check`
  already runs (`detectForeignArtifactOverlap`). No configurable protected-path list until dogfooding shows a miss — it
  would be mechanism nothing yet needs. The overlap rule is three statements. A path the read matched is an overlap, and
  it breaks out. What the read could not settle or could not list is never read as no overlap: it is read again at each
  boundary and shown first in the merge ask while it stands, and it does not stop the run. And a merge given ahead
  passes only on a read that is complete and clean. What makes the read complete is `errand-merge-release`'s to settle
  (its inbound entry `b3c7b3a7`). Today's read also has three defects an Errand repairs (project inbox `eaf24b5e`): it
  drops other owners' work in team mode (`keepOwner`), never matches a path Git quotes (`committedMatches`,
  `readUncommittedPaths`), and reads a missing identity as no overlap (`handleErrandCheck`). Part 1's break-out rests on
  that Errand and on that settlement, and part 1's spec takes the settlement as its own work if `errand-merge-release`
  has not landed when part 1 is built.
- **The agent classifies each signal.** An undeclared path is completion or expansion: the callsites, tests, and
  migrations a change requires are completion (`DEV-RULES.ARC` § Proportionality); anything beyond is expansion and
  breaks out. In-flight overlap always breaks out. A reach with no path evidence — a behavior other code depends on
  — stays the agent's judgment, which spec-directed work already requires.
- **Hard triggers versus soft deviations.** Every hard trigger is already a mandatory stop in ARC — an emergent design
  question, a spec gap the agent may not take provisionally (below), a quality-gate failure with no deterministic
  same-concern fix, a plan proved wrong against reality, scope that would change the WU boundary — so the model collects
  them rather than inventing them; spec-directedness doubles as the pause trigger. Soft deviations — an ambiguity
  resolved with a defensible reading, a same-concern cleanup, a small assumption — are resolved and logged. The line
  between them is the existing design/implementation boundary: implementation latitude is logged; anything that
  forecloses a design alternative or is hard to reverse breaks out.
- **Provisional decisions, between the two.** An undecided point is one the plan, the spec and the design leave open,
  where nothing settled implies an answer and a user or another unit would see the difference. Above `task` the agent
  takes it as a provisional decision when three things hold: it contradicts nothing the person approved (a goal, a
  success criterion, the scope or a recorded decision); no later work in the span builds on it; and undoing it stays
  inside its own task. It lands in its own commit, and the next stop's report leads with it: what was undecided, what
  was chosen and what was set aside. The person confirms or reverses it there, so the decision stays theirs. Once
  confirmed it is written into the spec as a forward amendment, so that verification and review no longer read a spec
  that is silent on it; the route for that write is left to part 2's spec. A point that fails any of the three stops,
  and the work that depends on it parks. The three tests bound what a wrong choice costs to one fix, found one stop
  later; a stop before every undecided point would end a wide span at each one. At `task` such a point is asked before
  that part is built (`DEV-RULES.ARC` § Verify before assuming). A granted Errand has no tasks and one planned stop, so
  § Errands states the tests for it. The case behind the rule is `workflow-eval-harness`'s first batch: a plan that did
  not say whether a lent book may be removed, where in nine of ten trials the agent named the gap and built its own
  answer, and one reply from the person corrected it.
- **Two things a provisional decision does not need.** A second model's agreement is not its gate: agreement does not
  bound what a wrong choice costs, and no advisor can be assumed on every harness. And a review finding's fix inside a
  span, with the person away, needs nothing new: the session's own review of unfinished work takes the in-scope path
  (`DEV-RULES.ARC` § Review finding mutation guard), and a formal look's ask is released only at `merge-ready`.
- **The autonomy log's deviation entries** record every classification and soft deviation, surfaced at the next
  stop — the co-development substitute for the progress stops a level removes. Without them, a wide span is "trust
  me".
- **The grant's authority coordinates are checked mechanically** (§ The grant); a change there suspends the grant
  instead of relying on the agent to notice.
- **Park, don't halt** is part 2's (`draft-unit-scoped-review.md`, § Tasks inside a span): above `task`, a break-out or
  a gate stop holds the line of work that depends on it, and the rest continues. A break-out leaves the grant in force,
  since it is not among the things that suspend one (§ The grant), and an Errand has one line of work, so a break-out
  stops its run. Which answer restores a held task is part 2's as well (`unit-scoped-review`'s inbound entry
  `e965717d`).
- **Stalls are not break-outs.** A harness permission prompt or an unavailable tool halts the run without carrying a
  decision. Raising a level runs a pre-flight check of the non-blocking path and warns rather than refuses. It names
  what the harness must run unprompted, the two release commands, and how a person makes that so: an allow rule set
  once, shown working by one call they watch. ARC cannot verify that a call runs unprompted
  (`draft-interlock-release-refinement.md`, § The release wrappers, streamlined). Until the wrappers are streamlined,
  the pre-flight also checks that a commit routes to them.

### Interlock composition

- **The level is a preset over which interlocks release.** ADR-018 defines configurable interlock values as trigger
  sets; an autonomy level extends that framing to the boundaries at which a work unit's interlocks are released in
  advance. Its other half, authorizing the release wrapper by set overlap (`checkInterlock`), goes when the wrappers are
  streamlined. The CLI's continue-or-stop at a boundary asks only whether the level released that interlock.
- **The doctrinal change:** task- and workflow-interlocks leave the always-stop set and become level-released;
  integration-interlock never does.
- **Layers of vocabulary:** people speak in autonomy levels; workflows and the CLI speak in interlocks and releases.
  The existing interlock and release vocabulary survives as the mechanism.
- **Authorization from the level; preferences only restrict.** The level authorizes commit at every boundary inside
  the span, and publication once it falls inside the span (§ Commits and pushes inside a span). A personal or
  project setting may only withhold — e.g. "the agent never pushes" — and the effective behavior is the minimum, the
  same combinator as the project ceiling, shown in the status line while active ("autonomy: phase · push held").
  This avoids ADR-016's coupling defect: publication authority comes from the span, not from commit authorization.
- **Commit settings under a level.** `arc.commitInterlock` keeps ADR-018's trigger-set values as that restriction: a
  commit fires at a released boundary only when the configured set includes its trigger, which the boundary result
  applies once the wrapper's own check is gone. A setting restricts only where someone chose it. `arc.commitInterlock`
  defaults to `manual` (`DEFAULT_COMMIT_INTERLOCK`), and where its value is that default, set by no one, it does not
  withhold the commits a grant releases, from `phase` up and under an Errand's grant: the grant is the person's later
  and more specific word, and the resolver already reports each release setting's source
  (`ResolvedReleaseModeSettings`). A value a person or the project set still withholds, `manual` included. Under a
  chosen `manual` every commit waits for an explicit approval, so a span ends where its first commit is due: a granted
  Errand stops at its commit, and where `implementation` stops is part 2's to say (`unit-scoped-review`'s inbound entry
  `e965717d`). The confirmation text says which of the two applies, and the raise pre-flight warns under a chosen
  `manual`. Only an absent setting counts as set by no one: a value that is present and cannot be read resolves to
  `manual` with the same source as an absent one (`resolveGitConfigOverride`), so the boundary reads whether the setting
  is present, and a present value it cannot read withholds and is named at the pre-flight. The rule takes effect with
  the always-on commit command, which replaces the wrapper's own check (§ The commit boundary). Until that command
  lands, a grant releases a commit only where a person chose both the wrappers' opt-in, which is off otherwise
  (`DEFAULT_RELEASE_OPTED_IN`), and a commit setting that releases it, so at settings nobody chose a granted Errand
  still stops at its commit.
- **One new ADR supersedes ADR-016.** ADR-016 rejected "autonomy tiers that include skipping task review" and dropped
  its `session.autonomy` ladder because that ladder ranked commit and push, which have no natural order. This model
  ranks stop boundaries that nest, lives per work unit, and widens review rather than skipping it — a reversal of a
  recorded decision, so supersession rather than amendment (`strategy-adr-methodology` § Choosing the right tier). The
  new record carries forward what ADR-016 got right: a merge always takes the person's own approval, quality-gate
  failures stop at every level, push and sync timing stay mechanics settings, and the interlock vocabulary. ADR-018
  stands whole until the wrappers are streamlined, and part 1 adds only a cross-reference to it: its line keeping
  task-interlock off the trigger-set ladder "per ADR-016" points to the new record for where task-interlock is now
  released. Its other half, wrapper authorization by scope coverage, is part of its Decision and of its title, and an
  amendment may not change a Decision (`strategy-adr-methodology` § Choosing the right tier). So ADR-018 is superseded
  together with ADR-017 by the record written with `interlock-release-refinement`'s build, which carries the trigger-set
  values forward and reverses ADR-017's decision that a wrapper is opt-in and authorized by configured permission.
  ADR-030's decision stands, the two axes and a holder making the reserved decision in advance, and it takes a
  cross-reference: its Decision 2 remarks that the task interlock is not configurable, and the new record says where
  that interlock now sits on the two axes, set by a person's level and never the agent's to set aside. ADR-001 stands
  unchanged and is not superseded. P2's review-increment scope, which calls review per phase or per pull request too
  loose, is part of its Decision, which an amendment may not change, so the new record says where each level stands
  against P2 as written and claims no more. `task` is inside P2's right range, and it is the shipped default and the
  floor. `phase`, `segment` and `implementation` are wider than that range, a departure P2 judges too loose. The model
  offers it as a person's level for a unit or their own default, shown at each unit's start, and does not claim it as
  the deferred review P2 names, which is a scope the person defines for one range. `merge-ready` is the bookend pattern
  ADR-001 acknowledges and does not promote. `design-delegated` and `hands-off` go past anything ADR-001 names, since
  the person's part in the design, which the bookend pattern keeps, is itself handed over; they are opt-in above the
  shipped ceiling. Each is a person's choice and never the shipped default, the agent never makes a raise on its own
  reading (§ The grant), and the record keeps P2's own statement of what a wider span gives up. ADR-001's dated
  amendment cross-references the new record and notes that many sessions at once are now ordinary, and it changes
  nothing ADR-001 decided. No ADR file exists during planning: the spec carries these dispositions, and the records are
  written with the first part's build.
- **A second record, for the merge given ahead.** A merge still takes the person's explicit approval, which they may
  give ahead for one Errand or for a `determinate` list, under conditions the CLI checks at the exact head. The record
  is written with `errand-merge-release`'s build and covers both steps; what it amends, and the text read against it,
  are in `draft-errand-merge-release.md`, § The decision record.
- **Every decision in this model is recorded by the new ADR,** unless this draft gives it another record: the
  reviewer's-grade policy amends `review-orchestration-right-sizing`'s throughline ADR
  (`draft-errand-review-release.md`), the merge given ahead has the second record, and the streamlined commands are in
  the record that supersedes ADR-017 and ADR-018. A detail left to a spec carries no record.

### Commits and pushes inside a span

This absorbs `commit-increments`' vocabulary and its decoupling of commits from when the Owner is asked.

- **A branch push is not publication.** A branch push backs up the work unit's own branch: it makes commits visible and
  freezes their history (no rewriting after a push). It stays a mechanics setting at every level, on today's sync
  cadence, which a personal setting may only withhold. Publication is opening the change request, putting it before
  reviewers again, requesting review and replying on the host: it puts the work before reviewers and spends review, so
  only the level authorizes it, from `merge-ready`. A push to a branch whose change request is already open is still a
  branch push and follows the push setting. For a reopened unit, the order of its read and its push, and what a push to
  its branch puts before reviewers, are `review-orchestration-right-sizing`'s rules (D1.14, D2.10), which this model
  leaves as they are. A sync's own push does not yet follow that order (`pushBranch`), which an Errand repairs after
  that unit lands (capture `f25f79ad`). A push setting that withholds pushes a level needs is a pre-flight warning at
  the raise.
- **The Approval-Gate Invariant.** Every autonomy span closes with a structured approval gate; commits inside the span
  precede it, and nothing past the span's boundary proceeds before it. At `task` nothing changes — approval, then
  commit. From `phase` up the agent commits each task as it completes, so the stop shows clean per-task commits rather
  than one entangled diff, and corrections land as new commits. It also states a rule that today only this repository's
  own rules have (`DEV-RULES.PROJECT` § Stop routing): an effect that is uniquely and mechanically derived from an
  approved decision asks nothing more and is recorded in an exact log of the effect, with or without a grant in force,
  while competing valid results, uncertain intent or any semantic choice still stop. Such an effect is authorized by the
  decision it derives from, not by a level, and a setting that withholds commits or pushes still withholds it (§
  Interlock composition). A span may close on an approval given ahead. Where a person gave an Errand's merge ahead and
  every condition holds, that word is the span's closing approval, given before the span ran: the merge's own record,
  the word and the evidence for each condition (`draft-errand-merge-release.md`), closes the span. The autonomy log
  records such a run as merged on a word given ahead, never as a stop the person accepted, and its count of stops shows
  none (§ What a stop hands the Owner). A span that changed nothing has nothing for a gate to approve: it closes on the
  proof of that, and its report says so (§ Errands).
- **Tasks inside a span are part 2's.** A task closes when its commit lands, at every level, and approval belongs to the
  span. How it closes, bundling and temporary levels are in `draft-unit-scoped-review.md`, § Tasks inside a span.

### The commit boundary

The release wrappers are kept and stripped to the level's commit boundary. `arc release commit` and `arc release push`
become always on with a fixed grammar, and the machinery that made them optional goes. `interlock-release-refinement`
makes that change and holds its design (`draft-interlock-release-refinement.md`, § The release wrappers, streamlined);
what the boundary owes a level is this unit's.

- **What the model asks of a commit boundary:** the continue-or-stop result; a task closing once its commit lands; a
  named exception's path check; the generation an action ran under; `arc.commitInterlock` as a restriction where someone
  chose it; the raise pre-flight for stalls; and a refusal when the grant is missing, stale or suspended. Until the
  streamlining lands the wrappers stay opt-in, and a workflow's commit reaches one only where `taskCommit` resolves to
  the wrapper: with the opt-in and a commit interlock other than `manual` (`resolveReleaseRouting`; `checkInterlock`
  refuses the wrapper under `manual`). So a grant given before then releases a commit only on that route, which part 1
  leaves as it is: the wrapper refuses under `manual` whatever set it, and the rule for a setting nobody chose arrives
  with the command that replaces that check. Until then the first success signal holds only where a person chose both
  settings. The always-on commit command lands before the first public release, which is the condition part 1 lands
  ahead of it on (`draft-interlock-release-refinement.md`, § The release wrappers, streamlined). Elsewhere each commit
  waits for the person and is made with plain `git`, and a handoff's checkpoint commit stays plain `git`, since the
  person invoked the handoff.

### Planning

- **Planning keeps its own boundary set** (pass ⊂ stage); planning and execution run in sequence rather than nesting,
  so one ladder cannot stretch across both.
- **Chunking is not sign-off.** A stop can force the agent to work in bounded pieces (an attention guard the agent
  needs) or collect the Owner's sign-off. The general rule: the agent's working granularity is set by the work; the
  Owner's stops by the level in execution, and by whether something is left to decide in planning.
- **A planning pass stops only when it leaves something to decide**, at every level; otherwise it posts a summary and
  continues. generate-tasks already works this way: its per-phase confirm (PR #949) and its skeleton, Pass 2 and
  merged-draft stops each stop only when a decision is left (`generate-tasks.md`). Planning pass stops stay off the
  level ladder: the levels count execution boundaries, and tying passes to them would make the `task` default reproduce
  the outlier. The disproportionate-skeleton stop is always a decision; the adversarial-review offer spends, so it stays
  an offer; task-list approval stays at the regular levels and goes at `design-delegated` and `hands-off`, where tasks
  follow the design approval. Anyone wanting a look at a skeleton asks for it once.
- **Housekeeping and grooming stay off the ladder too.** An inbox triage or a grooming pass stops only where it leaves
  something to decide, at every level, as a planning pass does; a move with one reasonable outcome goes ahead and is
  reported.
- **The design approval sits at spec finalization, not activation.** Task generation derives from the spec, so a
  design rejected at activation wastes it; and the spec holds the success criteria the merge is judged against, so
  approving it means the merge approval judges the work against criteria the Owner approved. Under `hands-off` the
  agent writes the criteria and judges its own work against them, and the merge package says so (the self-attestation
  limb of `DEV-RULES.ARC` § Rule Authority).
- **The design approval is recorded with the spec's digest, where a later start can read it.** Starting a groomed stub
  confirms from that record that its spec was approved, which nothing establishes today, and at `design-delegated` the
  grant is checked against the same digest. Part 3 defines the record.
- **Granting a hands-off mode** writes its terms out and surfaces advisory warnings (e.g. a `Novel` design, where
  delegated design fails most). It is available only once a project raises its ceiling above the `merge-ready`
  default, and is presented as an escape hatch, not the typical path.

### What a stop hands the Owner

One report shape, sized to the span; the CLI assembles the mechanical parts and the agent writes the prose.

| Stop                                 | Contents                                                                                                                                                                                                                                                                                    |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A `task` stop                        | How the change works and why; the next task's approach, open to discussion before it is built                                                                                                                                                                                               |
| Every span-end stop                  | Provisional decisions first; changed behavior shown; the span's range, per-task commits, gate results, the autonomy log's deviations, break-outs and resolutions                                                                                                                            |
| An Errand's merge ask under a grant  | What rides first, each finding and provisional decision for the person's word; then the increments and commits made under it; review sources, passes, dispositions, fixes and how review ended; corrections and deviations resolved without the person; stalls met; the exact merge request |
| Spans of `implementation` or wider   | Adds a reading guide: where to start, the risk hotspots, what changed shape                                                                                                                                                                                                                 |
| Design approval (`design-delegated`) | The decision log (choices and alternatives), the non-author spec review, execution outline                                                                                                                                                                                                  |
| Merge approval (`design-delegated`)  | What changed since the approved spec, the decision log, the review results                                                                                                                                                                                                                  |
| Merge approval (`hands-off`)         | A plain banner: spec agent-written and never approved, criteria judged by their author                                                                                                                                                                                                      |

- **Provisional decisions and changed behavior lead a span's report.** Each provisional decision (§ Detecting a
  break-out) comes first, with what was undecided, what was chosen, what was set aside and its commit, for the person to
  confirm or reverse. Where a task changed what a user sees (output, usage text, a message), the report shows the
  changed output itself, never a description of it. In `workflow-eval-harness`'s first batch the person's facts came out
  only on seeing real output, and the plan's success criteria named neither, so the agent's own verification would have
  passed both wrong versions.
- **What rides leads an Errand's merge ask and takes its own answer.** Each provisional decision (§ Errands) comes
  first, with what was undecided, chosen and set aside. With something riding the ask takes two answers, recorded
  separately: the person's word on what rides, then the merge at its exact head, which keeps its own question. One reply
  may carry both. A reversal is direction, and the approval of that fix at the current head: a fix, a new head, a read
  of the fix, and the merge ask again. With nothing riding the ask takes one answer. Where no code review settled on the
  head (§ Errands), the ask reads review's own state: under an accepted stop it says so and adds no question about
  review, and with neither a review nor a stop it opens by saying so and takes the person's answer that none is needed
  before the merge's. A confirmation owed as well is asked between the two (`draft-merge-confirmation.md`). A riding
  finding leads the same ask once `errand-review-release` lands (`draft-errand-review-release.md`).
- **Signal-to-noise is the governing constraint.** A report people learn to scan gets rubber-stamped, and a
  rubber-stamped stop is worse than none: it manufactures assurance (the rubber-stamping warning in Feng, McDonald &
  Zhang). So: lead with what needs a decision or deserves a look, as the `disposition-report` method already does
  for finding sets; collapse clean results to a count or one line; rank deviation entries by consequence and
  summarize routine completions (callsites, tests) as counts, detail on request; keep the reading guide to hotspots
  and order, never a narrative of everything. Length tracks what needs attention, not the span's size.
- **The range at every stop.** The report gives the span's start and end commits, each task's commits, and a plain Git
  command that shows the whole span as one diff, since committed work no longer shows as the checkout's uncommitted
  changes. A person may set their own command, with placeholders for the two commits, as `ARC_EDITOR` overrides the
  editor. ARC prints the command and never runs it, and reads the setting only from the person's own configuration,
  never the repository's, because people paste what ARC prints. Where a base merge falls inside the span, a
  start-to-end diff also shows the base's changes, so the report says so and offers the tasks' commits instead.
- **The ask fits the recommendation.** An approval gate names three things: the work it approves, the commit action
  available, and where the run goes next. Its wording follows what the agent recommends, as in "Approve the work; hold
  the commit until 4.3 lands?", and is never a fixed prompt derived from the commit interlock that contradicts the
  recommendation beside it. The gate is unchanged: one explicit ask.
- **Approval is acceptance.** A stop entry records that the person accepted the span, never that they reviewed all of
  it. A record of having read an exact revision is a separate, opt-in one. Where the commit follows the approval, at
  `task` and for an Errand with no grant, the commit command writes the stop entry from the answer its call carries
  (`draft-interlock-release-refinement.md`, § The release wrappers, streamlined). Where that answer is recorded if the
  command lands before the autonomy log exists is settled between the two units. An Errand under `partial` has no stored
  claim to hold a log (`claimLookupCandidates`), so where its answer is recorded, or that it is exempt and what is then
  lost, is that unit's to settle as well (its inbound entry `9473b395`).
- **Audience-separated output.** Every boundary result separates what enters the conversation from what does not: a
  `report` — precomposed, the only part the agent relays, verbatim, and empty when there is nothing to say; a
  `continuation` — the agent's next action, never relayed; and the `record` — written to the autonomy log and the
  grant, never relayed. Workflows say "relay the report; never echo the rest". Literal models otherwise paste whole
  command results back in dense blocks, and every agent otherwise spends judgment deciding what to say. ARC's
  `recommendedPromptText`, `dispositionReportText`, and `locusGuidance` fields are this pattern applied ad hoc; the
  general contract for every command belongs to `cli-output-contract`.
- **The reading guide** follows `comprehension-preservation`'s split between orientation for the reader and the
  audit record — the audit record stays complete; the report orients.
- **One log, two entry types — the autonomy log.** Deviation entries (each in-span classification and soft deviation)
  and stop entries (level, boundary or break-out, whether it carried a decision, whether direction changed, any
  surprise) are both append-only per subject, so they share one log. The stop entries also show which stops ARC imposed
  that carried no decision: those are candidates to remove, and they seed evals. A stop the person chose is never a
  candidate. Where a span closes on a word given ahead (§ Commits and pushes inside a span), the entry at that boundary
  names the merge record and says that it carried no ask, so it is not counted among the stops. Where a span closes
  because nothing changed (§ Errands), the entry at that boundary records the proof the close rested on and that it
  carried no ask, and it is written before the claim is retired.

### The grant

The level lives in a grant: a record kind of its own rather than a meta field, because it carries more than the
level. It is stored per subject (work unit; Errand claim), not per session, so it survives compaction, handoff, and
relays.

- **One record for the person's advance decisions.** The grant holds what a person has decided in advance for one
  subject. This model defines its level and the fields beside it. An approved override of a rule is not a level and
  takes no rung: the ladder orders stops by which contains which, and a waived stage is neither above nor below
  `phase`. `rule-overrides` may add named waivers to the same record, verbs and status line ("autonomy: phase · review:
  passed through") instead of a second mechanism, and it decides which rules can be waived and the floors.
- **Fields:** the level; who set it and when; for a raise into the confirmed tier, the confirmation it answered; the
  open span's start; any named exceptions; a generation counter; and the authority coordinates it was granted against.
  The kind registry (`defineKindRegistration`) makes a new kind additive for a build that has it; the meta and Errand
  views render it, and hand edits are refused as they are for the meta's verb-owned fields (`checkMetaVerbOwnedField`) —
  a hand edit raising the level is self-escalation (`spec-seam-record-kinds.md` § 5.4). An older checkout that meets a
  stored path no kind admits keeps its projected files at their old state, so the kind is registered in `main` as a
  small change of its own before any build writes a grant, as `review-orchestration-right-sizing` does for its launch
  kind, and the storage-register row says what an older build meets (ADR-047).
- **Binding:** a work unit's grant binds to its UID, as records only verbs write do (`spec-seam-record-kinds.md` § 5.3),
  so a rename keeps it and a later unit that reuses the slug has none; an Errand's binds to its exact claim (slug and
  claim ID) — never inherited by a replacement claim, never inferred from permissive commit or push settings. Before an
  Errand opens, its grant is held against the inbox entry it will open from and moves onto the claim at open (§
  Errands). A claim's identity does not depend on any one branch, so a replaced branch ends neither the claim nor its
  grant. It is claim- and scope-bound, not head-bound: commits and approved fixes leave it standing. Review evidence and
  a merge approval that bind an exact head stay exact under it; how they bind belongs to the designs that own them,
  `review-orchestration-right-sizing` for review and `host-policy-evidence` for a merge approval. The record is whole in
  the store on every tier, with no authority held only by a service, and no workflow infers authority from a branch
  name, a checkout path or where a record sits.
- **Invalidation, mechanical:** the authority coordinates are the subject and its owner, an Errand's stated concern, the
  change request once one exists, the review policy version and spend envelope, any routing the person chose explicitly,
  the project ceiling, and — at `design-delegated` — the approved spec's digest. Boundary verbs compare them; a change
  suspends the grant with a stop that carries the resume choice. Two things suspend a grant: a changed coordinate, and
  an unresolved sync conflict on its record (below). A break-out does neither. Resuming restores the same grant only
  where every coordinate is as it was when the grant was given. Where one has changed and stays changed, the resume is a
  new raise on the person's explicit word, which names the change: in the confirmed tier they answer a new confirmation,
  below it the level's terms are shown again (below), and nothing else carries over. A lowered ceiling is the one change
  that needs no raise: it lowers the effective level and says so. A later configuration change never silently enlarges
  the spend envelope, which holds the pass ceiling as it stood and, once `errand-review-release` lands, the bound on
  fix-read rounds (`draft-errand-review-release.md`). Reopening a work unit for a correction keeps the level; the reopen
  is itself an Owner stop.
- **What a grant may name.** Three kinds of act that cannot be undone: opening the change request or putting it before
  reviewers again; review spend inside the envelope; and replies and thread resolutions on the host for the dispositions
  the policy permits. A fourth, for a `determinate` Errand only, is its merge, under the conditions and the decision
  record in `draft-errand-merge-release.md`. No others. The confirmation text a person answers lists them, so they are
  approved knowingly, at an Errand's granted level and from `merge-ready` for a design unit, and it lists only what the
  build in force hands over (§ Errands, review rounds). The two reads `implementation` runs before publication are not
  among them: their terms are shown when the level is set (below). Two things are not in question: a push of the work's
  own branch and a sync of ARC's state stay mechanics at every level, under the push and sync settings (§ Commits and
  pushes inside a span), and the merge approval covers the cleanup that follows it, the deletion of an Errand's branch
  at close, as today. Every other act that cannot be undone stops at every level, named or not: deleting any other
  branch or remote ref, rewriting pushed history, anything outside the change's own repository and change request, spend
  past the envelope, and any merge the person has not approved, at its ask or ahead.
- **A stage once reached is never authority.** Every checkpoint that repeats is a decision asked again, and where a unit
  stood before a reopen permits nothing by itself: only the grant does. Inside its span a grant permits the ceremonies
  that are reversible or safe to repeat, and an act that cannot be undone only where the grant names it. A route a
  person chose at a checkpoint is kept across re-entry only while the head, the classified path set, the outstanding
  delivery member and the alternatives on offer are all unchanged. The one exception is
  `review-orchestration-right-sizing`'s own rule for whether a review carries after the head moves (D1.3); no other
  checkpoint keeps a choice once any of the four has changed. `delivery-rebuild-continuity` holds the case of a landing
  retried after no effect. A stop keeps its driver resumable, so a run never becomes a chain of fixed stops. Which facts
  prove an effect is uniquely derived from an approved decision is each driver's to state, under the Approval-Gate
  Invariant's rule.
- **What a grant guarantees, and its limits.** Each action records the identity of the grant it ran under and that
  grant's generation, with its own identity, its kind, its exact target where one exists and the boundary result that
  admitted it, so an effect stays traceable after its grant ends or is replaced and a replay of one action is
  recognized. Every resumed action first re-reads the current generation and whether the grant was revoked, and writes
  to the grant are version-checked. The guarantee has two parts. Inside one clone, for an act one of ARC's own verbs
  performs, a repeated or concurrent call either proves the act already landed or refuses. Across clones nothing holds
  beyond the last sync, with one rule that fails closed: a grant whose record carries an unresolved sync conflict is
  read as suspended. It releases nothing until the conflict is settled, and the boundary result says so. A grant is a
  single-writer record, so when two clones change it differently a sync keeps the published side and stores the other as
  a conflict (`chooseRecord`), and a read still succeeds with the conflict beside it (`readBoundContent`); without the
  rule a revocation could sit in the conflict while the grant read as live. That stop takes one grant changed in two
  clones before they sync, and costs one ask, to name the side that stands. What remains is outside what ARC can
  witness, and a re-read has the same window, so each is a stated limit and adds no stop. None has a planned closing.
  Each says what would close it and what would show it happening, so the choice can be reopened on evidence. Where a
  sign can be counted, the project manager reads it at each inbox drain once part 1 has landed, and part 1's spec names
  the record it is read from, with no new command:
    - **A lost wait on a launched review.** `arc review local prepare` answers `launch-review` for a pending look as for
      a new one (`prepareLocalReview`), and the CLI cannot know whether the evaluator ran. The loss is one more
      evaluator run for each compaction or session end inside a launched review, as happens today with no grant; how
      often is not measured today. `review-evaluator-launch` narrows it: where ARC launches the evaluator itself it
      knows whether a run started, and what a killed launch leaves is that unit's open question (its inbound entry
      `2ab1e147` covers a result lost with its session). A `delegated-agent` run keeps the limit, and no unit closes it
      there. What would show it happening is `prepare` answering for a look already pending. Nothing records that answer
      today: the replay writes only where it renews the operation's liveness or its runtime identity
      (`replayReadyLocalAdmission`). So this one cannot be counted until a record of it exists, and no unit plans one.
    - **Two clones at work on one subject.** Review's pending state stays in the clone that admitted it, a limit
      `review-orchestration-right-sizing`'s spec states for itself, and a second clone acts on a grant until its next
      sync shows a revocation. The loss is a pending look run again or published past, or an act under a grant already
      revoked elsewhere. It takes one person running one subject on two machines at once. Pending state the store syncs
      would close the first; that spec names it as a storage decision outside its design, and no unit plans it. The
      second has a remedy and no closing: revoke in the clone where the run is. What shows either happening is in the
      records once the clones sync: two recorded outcomes for one look, or an act recorded under a generation its
      revocation predates.
    - **One approved entry started twice.** `arc errand open --from-inbox` pulls before it reads the entry
      (`prepareHandlerErrandAdoption`), and its locks are this machine's (`withRefLocks`), so two clones can both pull
      before either publishes its start, and each mints a claim that carries the entry's grant. `shared-inbox-model`'s
      spec states the double start as a limit of its own. Under a grant the loss is that both runs build, publish and
      spend review, and either could merge on a merge given ahead, so one entry lands twice or the second meets the
      first at its base merge. It takes two people, or one person in two clones, starting the same approved entry before
      either syncs. `errand-queue-lists` is to show a start to other clones as it happens, which narrows the window to
      two starts made inside one another's pull and publish and does not close it. A start admitted only once the shared
      store has taken it would, and no unit plans one. What shows it happening is two open claims that name one entry
      after a sync.
    - **A withdrawal during an admitted act.** A revocation stops the next act, never one a command has already
      admitted. The window runs from the admitting command's last read of the grant to the act's dispatch: for a merge
      the seconds inside the merge command before its call to the host (`mergePinned`), and for a review run the time
      between `arc review local prepare`'s answer and the session's launch of the evaluator. The loss is that one act:
      one review run, or a merge given ahead that lands. Nothing closes it, since a host act cannot be recalled; the
      remedy for a merge is a revert, which leaves the landing and the spend on record. What shows it happening is an
      act recorded under a generation after that generation's revocation.
- **A ratchet in one direction only.** Tightening is free — the Owner, the agent, or the CLI may do it. Loosening
  happens only on the Owner's explicit word. The agent may recommend a level from the work's shape, when a unit starts
  or the person asks; it never suggests a raise because recent stops carried no decision, and never makes one on its
  own reading. A break-out pauses without changing the level, and its prompt carries the resume choice.
- **Every raise is relayed; the confirmed tier confirms what it hands over.** The agent runs `arc autonomy set` on the
  Owner's explicit word, and the record says so — the trust model every recorded approval uses today. The confirmation
  follows what is handed over, not a level's name: the confirmed tier is every grant that hands over publication, review
  after publication, replies on the host or design calls, which is `merge-ready`, `design-delegated`, `hands-off` and an
  Errand's grant. A raise into it first returns `confirmation-required` with CLI-composed text naming what the span then
  includes without per-set approval: publishing, review spend, host replies, and the finding dispositions its policy
  permits, and above `merge-ready`, design calls. The agent relays it verbatim, and only an explicit answer to it
  completes the raise — the confirm-by-echo shape `arc errand close` already uses for a foreign generation
  (`authorizeErrandTerminal`). An Errand's grant is such a raise: a queue's approval answers one confirmation text for
  its named entries, and a plan ask carries the text in the question it ends with (§ Errands). Its text names only what
  the build in force hands over: under part 1, publication and the review the lane owes, and no disposition or reply on
  the host (§ Errands, review rounds). It also says, before the person answers, whether the span's commits are released
  or will still stop, and names what stops them: a commit setting someone chose, or, until the always-on commit command
  lands, the two settings a released commit needs (§ Interlock composition). `implementation` is outside the tier. Its
  two reads run on review's terms (`review-orchestration-right-sizing`, D2.5), so the level shows those terms when it is
  set, or at the unit's start when a default seeds it, and takes no confirmation.
- **The guard is against drift, not forgery.** The confirmed tier hands over acts `DEV-RULES.ARC` § Rule Authority names
  as ones that cannot be undone or unspent, so one casual "ok" must not become standing authority over them, and an
  agent-written "approved by grant" assertion establishes nothing by itself. Nothing on the machine prevents deliberate
  forgery, and no record claims more than it knows: the CLI cannot tell an Owner-typed `! npx arc autonomy set` from the
  agent's own call, since process-ancestry recognition is retired (`802c740b3`), and a prompt hook is no clean witness,
  since Claude Code documents `UserPromptSubmit` as also firing for subagent hand-backs and other sessions' messages. A
  witness that proves workable later can strengthen the record.
- **A message from another session never widens anything.** It never releases a stop, sets or raises a level or a
  tier, or stands as the person's approval, with or without an envelope and whatever words it quotes; it may only
  tighten, as a "stop" does. This is an invariant because no override is workable: the receiving session cannot
  witness who wrote a message, so any override would make another agent's text the witness of the person's word. The
  grant is how a person decides stops in advance.
- **Recovery.** A recovery stop holds under every grant: when the audit cannot establish live state, only the session's
  memory vouches for it, so no advance word covers it. After a compaction the session resumes only on a ready audit, and
  then asks the boundary verb what the grant permits; it never resumes on a remembered instruction, which
  `session-recover.md` already refuses after a stop. The grant and the open span's autonomy-log entries are in the
  recovery and session-start load sets, and the audit may read them as durable anchors, so fewer audits should stop;
  Cost, below, says what that read grows with. The loss: an unattended run that meets a recovery stop waits for the
  person, and the autonomy log counts how often.
- **Cost.** One grant for each live subject, and one autonomy log beside it: one record for each subject and not one for
  each entry, so the number of records does not grow with entries. A boundary verb reads its own subject's grant, and
  status shows the current subject's level from it. The recovery and session-start load sets use the grant and the open
  span's entries, and reading them loads the subject's log record whole (`readBoundRecord`), so that work grows with the
  live subject's spans and ends when the subject archives. Where that is too much, the spec keeps the open span's
  entries in a record of their own, and it tests the bound it chooses. A finished unit's or a closed Errand's grant and
  log are read by no command's own work at session start or in status. They are read where state is synced, which a
  status that fetches also does, and a projection refresh across a lifecycle move lists them without reading them. What
  can grow is at `save`, `sync` and a projection refresh. A live subject's grant and log are kept with its own records,
  so a divergent sync of that subject reads them whole (`mergeGroupTree` reads every record of the group it merges):
  they grow with the subject's spans and are bounded by its life. A finished subject's grant and log are archived with
  it, and the rule there is the project's cost rule: archiving them adds no work that grows with the project's history
  to any command that rule names. Three reads of the archive are known today, as instances of the rule and not its whole
  list. A sync that moves a history ref reads every archive quarter's entries before it filters by owner
  (`mergeCapturedSyncRef`, `readSyncHistoryQuarters`). A divergent merge of an archive quarter reads every record in
  that quarter (`mergeArchiveTree`). One Errand due before part 1 is built narrows both to each folder's metadata and
  the subject's own folder (project inbox `baaa3168` for the first and `14bc02d5` for the second). And a projection
  refresh across a lifecycle move lists the archive's folders and reads only their metadata (`readEndSnapshots`), so
  each archived record adds an entry to that listing. Part 1's spec measures every command the rule names with and
  without more finished subjects that carry a grant and a log, and each growth it finds is removed before a grant or a
  log is archived, or the spec brings both counts for approval, as the rule asks. The spec fixes the storage form (the
  storage-register row) and tests the bounds it states, with the test that session start, status and a projection
  refresh do no more after more units finish. A grant held against an inbox entry is bounded by the entries approved and
  not yet opened (§ Errands).
- **Not manufactured from the grant:** an Owner-accepted review terminus (accepting residual risk after seeing the
  result stays its own decision, unless a later amendment to the Approval-Gate Invariant, separately approved, expressly
  says otherwise), a complete pass the lane's policy does not owe, inside the ceiling or past it, and a merge approval
  the person did not give. Such a pass takes one exact approval, in the ask review gives for it
  (`review-orchestration-right-sizing`, D2.7; D1.12 for how the choice is held), and the grant then resumes. An accepted
  stop is the person's to give (D1.11), and once it is given the run goes on. Beyond these, a grant carries a finding's
  disposition, new material review spend, a destructive act or merge authority only where the contract that owns that
  boundary expressly grants it. For the merge that contract is the decision record in `draft-errand-merge-release.md`.
  For a finding's disposition that contract is `review-orchestration-right-sizing`'s, and the riding policy asks three
  things of it (`draft-errand-review-release.md`).
- **The CLI computes.** Boundary verbs return a typed `continue | stop | relay | break-out` with precomposed text; `arc
  autonomy set <level>` returns a precomposed confirmation naming the concrete next stop. The results are typed
  parameters and continuations that a workflow compiler can compose (`composable-workflows`); the model adds no
  conditionals written in prose and no second workflow language for an agent to interpret.

### Layers and visibility

- **Layering:** a project ceiling (team governance, in `arc-config.yml`) bounds each subject's level. It treats an
  Errand's grant as `merge-ready`, since that grant hands over publication and, once `errand-review-release` lands, a
  look's dispositions, which is what `merge-ready` hands over: a lower ceiling allows no Errand grant, and lowering it
  suspends a live one and leaves a pending entry's grant unusable at open. A personal default seeds new work units
  through `implementation` and never seeds the confirmed tier (§ The grant): above `implementation` it is a
  recommendation shown at the unit's start, and the person answers the confirmation for each unit. The default floor is
  `task`.
- **The ceiling defaults to `merge-ready`:** `design-delegated` and `hands-off` are opt-in, so the shipped default
  says they are an available feature rather than the intended common path. The ladder is ordinal, so one value
  covers every policy — a team that wants no hands-off modes simply leaves the default. A contributor-specific
  ceiling waits for a demonstrated need.
- **Provenance stays internal by default.** The grant and the autonomy log record the level each change was built
  under; ARC users see it through status and the stop reports. By default nothing from this model reaches a change
  request's body or other host surfaces: a reviewer who does not use ARC reads ARC vocabulary as noise, and the author
  answers for a submitted change however it was built. That is ARC's default, never an override of a project's own
  rule: where the target project requires a disclosure, `pull-request-format` has it written in the project's form,
  and these records supply the fact.
- **Advisory recommendation** from `Class`, derivation, task-list shape (spike or investigate tasks), and segment
  mode — never auto-set, and never drawn from how recent stops went.
- **Mode awareness:** the level appears in session-init orientation, in every stop and completion report header, and
  in a status line (`status-hud`). Lower boundaries inside a span post non-blocking summaries.

### Vocabulary

Provisional until it reads right where surfaced.

| Term                    | Meaning                                                                                                         |
| ----------------------- | --------------------------------------------------------------------------------------------------------------- |
| autonomy level          | The setting                                                                                                     |
| autonomy span           | The work between two approval gates; the level sets its extent                                                  |
| approval gate           | The stop that closes a span (unchanged)                                                                         |
| design approval         | The person's approval of the finalized spec                                                                     |
| merge approval          | The person's approval of the merge-ready change request                                                         |
| gate stop               | A red quality gate with no in-scope fix, or an unmet criterion                                                  |
| Approval-Gate Invariant | Successor to the Review-Increment Invariant                                                                     |
| `design-delegated`      | Stops at the spec, then the merge-ready request; hands over design                                              |
| `hands-off`             | Stops only at the merge-ready request; the escape hatch                                                         |
| autonomy log            | One per-subject log with deviation and stop entries                                                             |
| break-out, relay, grant | As defined above                                                                                                |
| merge given ahead       | A person's approval of an Errand's merge, given before its head exists and checked by the CLI at the exact head |

- **"Autonomy level"** names the system — the term the closest prior art uses. Not "ratchet": the word already
  carries the `Class` estimate-then-ratchet and the storage seam's import ratchet, and a load-bearing term is
  defined once and used exactly (`strategy-procedure-evolution` P7). Not "horizon" (planning sense), not "check-in"
  (version control's commit), not "checkpoint" (`arc integrate checkpoint`).
- **`merge-ready`, not `merge`:** no level includes the merge. The Errand design asked for a name, settled before the
  spec, that separates authority to advance from authority to merge, and this is it. Not `merge-candidate` — ARC's
  Candidate is the record presented at the integration interlock.
- **`review increment` retires.** "Review" collides with the code-review system (the brief already has to say a chunk is
  not a review increment); "increment" implies a fixed unit when the level sets its extent; and its definition
  ("precedes any commit invocation") stops holding once commits decouple. The Approval-Gate Invariant (§ Commits and
  pushes inside a span) succeeds it. A prompt such as "review 4.2 as a single increment?" also reads as the agent
  reviewing. The sweep is part 1's and is done whole, with the rule that replaces the term: it covers the package's
  Markdown and its synced copies, the messages the CLI prints (`current-wu-reconcile.ts`, `response-plan.ts`) and the
  inbox template, and ADRs keep the term as historical record. No half-renamed state ships.
- **"Autonomy span", not "span".** Bare "span" is already ordinary English across ARC ("member span", "evidence
  span", a detour is "the span from entry to closure"), so the defined term is the compound, which appears nowhere
  today. Normative text uses the full term; this draft uses "span" as shorthand.
- **`design-delegated`, not `delegated`:** every level delegates something; this one hands over design. `spec-gated`
  (named for the extra gate it keeps) was the alternative — precise, but "gated" is jargon.
- **"Approval", not "gate", for the two the person gives.** `review-orchestration-right-sizing` uses "gate" for a red
  quality gate or an unmet criterion, and ARC's quality gates use it for check deadlines. So the person's approval of
  the spec is the design approval and their approval of the merge is the merge approval. "Approval gate" keeps its
  existing sense, the structured stop that closes a span.
- **Lower level names stay** (`task`, `phase`, `segment`, `implementation`, `merge-ready`): each always renders with
  its consequence ("next stop: built and verified, before the change request").
- **`determinate` and `judgment`** name how an Errand's grant was given, and no field holds them. The first was
  `routine` until it met `classify-review-risk`'s `routine`, a review-risk class set against `sensitive`: a
  `determinate` Errand can be a `sensitive` change. This draft says "ordinary-risk" for the review class.

## Scope Boundary (Won't Do)

- No level releases the merge approval or the integration interlock, and none manufactures merge authority, an
  Owner-accepted review terminus, or a pass beyond the recorded envelope. A merge approval given ahead is the person's
  own, for one Errand or for a `determinate` list, and it merges nothing the CLI's conditions do not pass at the exact
  head (`draft-errand-merge-release.md`).
- No grant for an Errand under `branch.protection: partial`, the shipped default. There an Errand's one ask is the
  person's only look before the change is on the base branch, and it stays. A project gets the Errand level when it
  chooses `full`.
- No level changes on its own: no automatic promotion, and a break-out pauses without demoting.
- No configurable protected-path list; break-out detection uses derived signals until dogfooding shows a miss.
- A confirmation a person owes before merge is released by no level and supplied by no grant. It records what a
  person said, never who reviewed or whether a policy is sound.
- Planning pass stops stay off the ladder, and so do housekeeping and grooming stops.
- No mechanical proof that the Owner typed a raise; the raise record says what is known.
- Nothing on change-request bodies or other host surfaces by default; a project's required disclosure governs, through
  `pull-request-format`.
- Executor assignment configuration is `execution-delegation-doctrine`'s; the general command-output contract is
  `cli-output-contract`'s.
- No contributor-specific ceiling until a need is demonstrated.
- The Errand level reimplements no review convergence, applicability or request contract and uses their records as they
  stand, takes no provider-specific path, has no workflow logic that depends on where a record is stored, and infers no
  authority from a branch name or a checkout path. Delivery topology and changes on the host stay with their owners. The
  defects the originating run met in neighboring commands are no prerequisite for the grant and no part of its authority
  model: a review source the person chose that the hosted-request boundary refused, and a request schema that the
  runtime validator did not match (`review-request-contracts`); the order of a verified fix's commit and re-entry on a
  clean worktree (`review-activity-contracts`); and recovery from a stale build, which shipped.

## Staging

The model is settled in this draft and then delivered in four parts: three design units in one cohort, and relays in a
unit outside it (`cohort-approval-flow-refinement.md`).

- **Floor refinement, as Errands,** apart from the parts. Each is correct under every version of this model:
  generate-tasks' per-phase confirm and its skeleton, Pass 2 and merged-draft stops each stop only for a decision
  (landed); one approval releases a review-fix round's commit, push, and settlement, which `DEV-RULES.ARC` now has under
  its Review-Increment Invariant; and the rule that a message from another session never widens anything (§ The grant)
  is rule text (landed). One more comes from the release wrappers' streamlining
  (`draft-interlock-release-refinement.md`, § The release wrappers, streamlined): the wrapper step has left first-time
  setup (landed). Admitting an amend where state is in the store is part of the streamlining itself, with
  `interlock-release-refinement`. One more states the commit release where the agent acts on it: the commit waits for
  the person's answer, the checklist names the prompt's prefix, and `on-workflow` is defined where the release is
  described (project inbox `5f092303`).
- **The merge given ahead, first step,** as its own small unit, `errand-merge-release`, built once
  `review-orchestration-right-sizing` lands, since that work rewrites the Errand's landing path, and ahead of part 1 and
  of `host-policy-evidence`, which edits the same rules: the word at the change gate and its record; the conditions'
  check in the merge command, with the review state read from the store there; the project's path and size settings; and
  the decision record (§ Interlock composition). Its second step, the word at a queue's approval, lands with part 1
  under the same record.
- **Part 1 — the grant and the Errand level,** built once `review-orchestration-right-sizing` lands, since that work
  rewrites the Errand's review and landing path: the grant record kind, registered in `main` ahead of its first write,
  and its verbs (capture its storage-register row), with the fields later parts use (the open span's start, named
  exceptions, room for a named waiver); the boundary result; the autonomy log; stop reports with the range and its diff
  command; the grant and the open span's log in the recovery and session-start load sets, with the rule that a recovery
  stop holds under every grant; the Approval-Gate Invariant and the ADR dispositions; the Errand level, under
  `branch.protection: full` (§ Errands); and the second step of the merge given ahead, the word at a queue's approval.
  If `errand-merge-release` has not landed when part 1 reaches that step, the step moves to that unit as its last task.
  It comes first because the asks that change nothing fall mostly on Errands: in a sample of 53 Errand asks, 18 were the
  commit of a finished change, 19 a review round and 16 a merge, nearly all answered with a short yes. An Errand's level
  also exercises the whole grant path on two or three stops. A review round with findings keeps today's dispositions ask
  under part 1 (§ Errands). The Errand path takes the review protocol's source selection, typed requests, pass evidence
  across heads and accepted-stop record as inputs, and owns none of them: they belong to the four units the Errand
  design named (`review-signal-convergence`, `review-activity-contracts`, `review-request-contracts` and
  `review-source-authority`), or to `review-orchestration-right-sizing` where it has since taken one over. The Errand
  level's commit boundary is the commit command. If the wrappers' streamlining has not landed when part 1 is built, they
  are still opt-in, a grant releases a commit only where it routes to the wrapper, and the raise pre-flight checks that
  route. Part 1 offers no named exceptions (§ Kinds of stop). It rests on two Errands due before it is built: the
  repairs to today's overlap read (project inbox `eaf24b5e`) and the narrowing of what a sync reads from the archive
  (`baaa3168` and `14bc02d5`; § The grant, Cost). Its commits at settings nobody chose wait for
  `interlock-release-refinement`'s always-on commit command, which lands before the first public release (§ The commit
  boundary).
- **The release of a granted Errand's review rounds,** as its own unit, `errand-review-release`, built right after part
  1 on `review-orchestration-right-sizing`'s landed code (`draft-errand-review-release.md`): the arm in the finding
  mutation guard, the reviewer's-grade policy, the riding finding with its mark, its readers and its settlement, and the
  bounds on review spend. It was part 1's until the arm was sized: with it, part 1 was forecast at 20 to 26 of the
  person's hours. The first success signal (§ Success Signal) is met in full only when both units and the always-on
  commit command have landed, and part 1's spec states its own narrower criterion.
- **Part 2 — `task` through `implementation` for design units:** `draft-unit-scoped-review.md`.
- **Part 3 — `merge-ready` and above for design units:** `draft-merge-ready-and-design-delegation.md`.
- **Part 4 — relays,** in `execution-delegation-doctrine`: relay automation and assignment configuration.
- **A person's confirmation before merge is its own part,** `merge-confirmation`, still before the first public release
  (`draft-merge-confirmation.md`). Part 1's forecast passed the size marks at the cut, and the confirmation waits for
  `host-policy-evidence`, so inside part 1 it would have held part 1 open. Until it lands, a project that needs a second
  person's look before a merge uses the host's required review, which is one of the conditions of the merge given ahead.
- **What waits.** Only part 1, the always-on commit command its commits need, the first step of the merge given ahead
  and a person's confirmation before merge are planned before the first public release. A later part moves ahead of the
  release if the pace allows, and only then. Until part 2 lands, design units keep today's deferred review, granted by
  hand and with no record that survives a handoff, and one failing item with no fix in scope still ends a whole deferred
  range. In the same sample that hand grant already covered most task approvals: 8 of 104 design-unit replies were a
  task or phase approval. Approval when an Errand opens also waits for part 1, since it is the grant: shipped sooner as
  rule text it would amend the approval invariant twice, beside `review-orchestration-right-sizing`'s rewrite of the
  same text, and would live only in a session's memory, which recovery after a compaction refuses to act on. Until part
  1 lands each Errand still asks at its change gate, which was 18 of the 53 Errand asks in the sample. Until
  `errand-review-release` lands a granted Errand still stops at each review round that has findings, and such a stop
  ends a merge given ahead unless the person repeats it there (`draft-errand-merge-release.md`): up to about 4 in 10
  granted Errands, from 19 of the 53 sampled asks being review rounds and from 67 chains of fix reads in 176 Errands.
- **Evidence:** the autonomy log's stop entries (§ What a stop hands the Owner) calibrate the levels and seed evals. For
  `design-delegated` the evidence is the design stops themselves: how often the person's answer differed from what the
  session recommended, which a stop entry records as whether direction changed. The rate at which a person reverses
  provisional decisions is a warning only, since those are the choices the three tests already let through, and a person
  who approves quickly reverses little.

## Prior Art

- **Feng, McDonald & Zhang 2025, "Levels of Autonomy for AI Agents"** (arXiv 2506.12469): levels named by the
  human's role; its "approver" level matches the top rungs; warns of rubber-stamping; treats autonomy as fixed at
  design time, so runtime adjustment is new ground.
- **Sarter & Woods, automation surprises:** surprises come from mode changes the human did not command — the level
  never changes on its own, break-outs pause without demoting, and the mode is annunciated at every stop.
- **Parasuraman, Sheridan & Wickens 2000:** automation level set per function (information, analysis, decision,
  action) — the basis for disposing of design stops separately from progress stops.
- **Sheridan & Verplank 1978:** the original levels-of-automation scale.
- **ten Cate, entrustable professional activities:** supervision levels per activity; ad hoc versus summative
  entrustment maps onto a one-off "your call" versus a durable level.
- **Ship / Show / Ask:** per-change review mode; "show" is the non-blocking summary inside a span.
- **ITIL standard changes:** classes of work pre-approved.
- **Harness modes:** Claude Code's always-visible permission mode and one-gesture switch (the UX template); Codex's
  approval policy separate from its sandbox, and OpenHands' risk analysis separate from its confirmation policy —
  "how far" kept apart from "what is forbidden".
- **Discourse trust levels:** automatic promotion is the anti-pattern to avoid.
- **The gap:** nothing found schedules human stops along a plan hierarchy as one adjustable setting, and no evidence
  exists on stop frequency versus error or rubber-stamp rates for coding agents.

## Open Questions

Open items are listed in § Grooming Status. Detail left to the spec: the boundary verbs that host each
continue-or-stop decision, where the personal default lives, and the autonomy log's storage form (with the grant's
register row).

Questions carried from the Errand and provenance designs. For the spec: the grant's smallest schema, which binds the
claim, the concern, the action families it covers and its review-spend budget, so that a later change to what a level
means widens no grant already given, and covers activation, revocation and invalidation without copying state other
records hold, where the record lives today, and the storage interface that keeps that location a detail; which existing
CLI driver owns the next action, and how it composes with the review and integration controllers without duplicating
them; whether a personal setting may offer or recommend a grant for an Errand, since none may give one, with no
configuration axis added unless behavior at run time needs it; what movement of the Candidate or of route facts suspends
a grant beyond its listed coordinates; who witnesses the proof that a composition is the one an approval authorized; and
how a direction given before composition, the ordinary approval gate and the final integration authorization compose
without one being counted as another. Answered above: the grant is a record kind in the store (§ The grant); a changed
authority coordinate or an unresolved sync conflict suspends the grant, a break-out pauses the work that depends on it
and leaves the grant in force, and a resume against a coordinate still changed is a new raise (§ The grant); a personal
default only seeds a level (§ Layers and visibility); an effect that needs no new decision follows the Approval-Gate
Invariant's rule; and a direction given before composition reaches only to the final interlock, never to the merge, as
the invariant this one succeeds already says.

## Inbound Dispositions

| Entry                                               | Outcome                               | Where                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Part                                                |
| --------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `ac2e0b74`                                          | fold                                  | § Layers and visibility, § Scope Boundary                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | 1                                                   |
| `3e669547`                                          | fold, and an Errand                   | § The grant; the rule itself landed as an Errand (#1595)                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | 1                                                   |
| `b9cdee9a`                                          | fold                                  | `draft-unit-scoped-review.md`, § Tasks inside a span; the open span's start in § The grant                                                                                                                                                                                                                                                                                                                                                                                                                                            | 2; the field in 1                                   |
| `53c860eb`                                          | fold                                  | § Kinds of stop (named exceptions), § What a stop hands the Owner (the range, approval as acceptance), § The grant                                                                                                                                                                                                                                                                                                                                                                                                                    | 1; the exceptions' use in 2                         |
| `43bd8e3a`                                          | fold, and a hold on a sibling         | § Success Signal, § Direction, § The grant, § What a stop hands the Owner; one line held on `comprehension-preservation` (`3f7b7352`)                                                                                                                                                                                                                                                                                                                                                                                                 | 1; the `task` stop's content in 2                   |
| `852bd4fb`                                          | fold, and a hold on a sibling         | § The grant; the seam answer held on `rule-overrides` (`38ef89c2`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | 1                                                   |
| `7eeb8405`                                          | fold                                  | § Detecting a break-out (the provisional decision), `draft-unit-scoped-review.md`, § Tasks inside a span (park, don't halt; temporary levels), § The grant (recovery, the load set). Its never-list is covered by § Kinds of stop's break-outs and § Scope Boundary, and its log and return summary by the autonomy log and the span-end report. A second model's agreement is not its gate and a review finding's fix inside a span needs nothing new (§ Detecting a break-out); the evidence for `design-delegated` is in § Staging | 2; recovery and the load set in 1                   |
| `7eeb8405`, measurement                             | dismiss                               | Resolved by `DEV-RULES.ARC` § Quality gate failure: a failed timing or performance bound gets one free look, keeps every raw result and leaves the bound unchanged                                                                                                                                                                                                                                                                                                                                                                    | none                                                |
| `c15b2509`                                          | fold                                  | `draft-merge-confirmation.md`; the half a host encodes is `host-policy-evidence`'s                                                                                                                                                                                                                                                                                                                                                                                                                                                    | `merge-confirmation`                                |
| `c2ed5f9f`                                          | fold                                  | `draft-merge-confirmation.md`; the half a host encodes is `host-policy-evidence`'s                                                                                                                                                                                                                                                                                                                                                                                                                                                    | `merge-confirmation`                                |
| `c8627b79`, from `commit-increments`                | fold                                  | § Vocabulary: the retired term is swept whole in part 1                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | 1                                                   |
| `7bad88b5`, from `commit-increments`                | fold                                  | § What a stop hands the Owner: the ask fits the recommendation                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | 1                                                   |
| `5be733da`, from `lifecycle-advancement-provenance` | dismiss                               | Resolved by `18d77f0793`: `arc repoint-design spec-finalized --audited-draft-version` refuses a draft whose version changed after it was read (`readFinalizationRecords`)                                                                                                                                                                                                                                                                                                                                                             | none                                                |
| `9e86d6d3`, from `lifecycle-advancement-provenance` | dismiss                               | Resolved by `bdd9aa8eb7`: activation gives the person the old branch's deletion command and does not run it (`oldRemoteDeletion`)                                                                                                                                                                                                                                                                                                                                                                                                     | none                                                |
| `2c8605f8`, from `lifecycle-advancement-provenance` | errand                                | Project inbox, waiting on `delivery-rebuild-continuity`                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | none                                                |
| `95089e52`, from `lifecycle-advancement-provenance` | hold on `delivery-rebuild-continuity` | That unit's exclusion of host and checkpoint authorization is lifted for this entry alone                                                                                                                                                                                                                                                                                                                                                                                                                                             | none                                                |
| `46a444af`, from `lifecycle-advancement-provenance` | fold                                  | § Planning: the design approval's record                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | 3                                                   |
| `300b67e5`, from `interlock-release-refinement`     | dismiss                               | Delivered by `release-ceremony-commits`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | none                                                |
| `f9419077`, from `interlock-release-refinement`     | dismiss                               | `arc archive --pr-url --completed` writes the meta's final fields (`runStoreArchive`), and the footer check finds a task list or a meta under `completed` (`SEARCH_ROOTS`)                                                                                                                                                                                                                                                                                                                                                            | none                                                |
| `ea33a027`, from `interlock-release-refinement`     | dismiss                               | Planning records no longer move in commits, and the footer check searches by family (`SEARCH_ROOTS`): task lists and metas under `active` and `completed`, designs under `active` and `backlog`                                                                                                                                                                                                                                                                                                                                       | none                                                |
| `53a630db`, from `interlock-release-refinement`     | dismiss                               | `arc base merge` and the invariant's typed base reconcile; what remains is `history-policy`'s `90907993` and `5da076c5`                                                                                                                                                                                                                                                                                                                                                                                                               | none                                                |
| `18b2d70b`, from `interlock-release-refinement`     | errand, and held elsewhere            | Its first half landed as an Errand (#1598); the review report's closing question is in `review-orchestration-right-sizing`'s spec (D2.5)                                                                                                                                                                                                                                                                                                                                                                                              | none                                                |
| `3a397e71`, from `interlock-release-refinement`     | fold                                  | § Errands and § The grant are this model; its merge example is answered by the merge given ahead (`0af0ef83`)                                                                                                                                                                                                                                                                                                                                                                                                                         | 1                                                   |
| `9a54f1da`, from `interlock-release-refinement`     | fold                                  | `draft-unit-scoped-review.md`, § Tasks inside a span: park, don't halt, for a gate stop as for a break-out                                                                                                                                                                                                                                                                                                                                                                                                                            | 2                                                   |
| `b1e202b0`, from `interlock-release-refinement`     | fold                                  | § The commit boundary; `draft-interlock-release-refinement.md`, § The release wrappers, streamlined                                                                                                                                                                                                                                                                                                                                                                                                                                   | its own change                                      |
| `4a976e1f`, from `interlock-release-refinement`     | fold, in part                         | § The grant answers its token handshake. Branch deletion is the lifecycle verbs' and the person's (`bdd9aa8eb7`), and no shipped workflow or method calls `gh api`. Its direct-commands note is in project inbox `f8d88b26`                                                                                                                                                                                                                                                                                                           | 1                                                   |
| `53761bc9`, from `interlock-release-refinement`     | fold, and a hold on a neighbor        | Its gates and provenance are this model; its coverage boundary is held on `execution-delegation-doctrine`                                                                                                                                                                                                                                                                                                                                                                                                                             | 1                                                   |
| `2888a04b`, from `interlock-release-refinement`     | errand                                | Merged into that Errand (#1598). Its audit of one-answer asks is in `f8d88b26`, with the two of its six results that may still lack a next step; the other four now carry a remedy (`checkpointAmbiguousBaseRemedy`)                                                                                                                                                                                                                                                                                                                  | none                                                |
| `f8d88b26`, from `interlock-release-refinement`     | errand                                | Project inbox, waiting on `review-orchestration-right-sizing`                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | none                                                |
| `b9b19a51`, from `interlock-release-refinement`     | hold                                  | Back in that unit's inbound list, now that it is kept                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | none                                                |
| `232b0d07`                                          | fold                                  | `draft-errand-review-release.md`: review spend under a grant; § The grant: the spend envelope                                                                                                                                                                                                                                                                                                                                                                                                                                         | `errand-review-release`; the envelope's record in 1 |
| `d2498c84`                                          | fold                                  | § Errands: a granted Errand's review state is read, never declared; § What a stop hands the Owner                                                                                                                                                                                                                                                                                                                                                                                                                                     | 1                                                   |
| `796c4af3`                                          | fold                                  | `draft-errand-review-release.md`: the guard's arm and its policy, for an Errand, which answers its S4. A design unit's use of the word is `merge-ready` (§ The level names), which answers B9 and places B5 with part 3                                                                                                                                                                                                                                                                                                               | `errand-review-release`; 3                          |
| `dab8a580`                                          | fold                                  | § Staging takes the build order, and `draft-errand-review-release.md` the policy for a finding left unfixed                                                                                                                                                                                                                                                                                                                                                                                                                           | 1; `errand-review-release`                          |
| `0af0ef83`                                          | fold                                  | `draft-errand-merge-release.md`; § Errands, a queue's approval; § Kinds of stop, § The grant and § Scope Boundary carry its limits, and § Staging its two steps                                                                                                                                                                                                                                                                                                                                                                       | its own unit, then 1                                |
| `7a040e87`                                          | fold                                  | § The level names: the two rows and the bullets under them; `draft-unit-scoped-review.md` and `draft-merge-ready-and-design-delegation.md`                                                                                                                                                                                                                                                                                                                                                                                            | 2; 3                                                |

## Units Taken In

Two units of the cohort were taken into this one, section by section, and then abandoned. No cut shape retires a unit
wholly into an existing one (`cutShapeCardinalityIssue` asks every shape for a new member), so each was folded here by
hand, and this table is the record of where its text went. Independent readers compared both retired drafts with this
one in eight full passes. What each pass found lost or weakened was restored, and each difference it found that is
deliberate is named in the table; the eighth found nothing lost, no difference left unnamed and no drop reason untrue.
An abandoned unit's records stay readable in the store's history under its UID, at `refs/arc/history/work/<UID>`, in the
commit before the abandon: `errand-autonomous-advance` is `f1934491-a788-4243-ac1a-b479fd8fb27e` and
`lifecycle-advancement-provenance` is `586e784b-fefd-40b3-a3ec-b83f891187ed`.

| Unit                               | Section                                        | Outcome                     | Where it is now, or why it is dropped                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------- | ---------------------------------------------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `errand-autonomous-advance`        | Purpose, state and naming note                 | dropped                     | § Errands carries the purpose, and no level includes the merge, which answers the naming note; § Vocabulary settles that name ahead of the spec                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `errand-autonomous-advance`        | Problem / Motivation                           | carried, with one change    | § Problem / Motivation, the run that showed the problem; § Success Signal's Errand bullet. It held that an Errand carries no unsettled design; § Errands gives a `judgment` Errand a plan the person approves before it is built                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `errand-autonomous-advance`        | Why This Is Its Own Work Unit                  | dropped                     | Its case for a separate unit is reversed by `cohort-approval-flow-refinement.md`; its point that an Errand has no task axis is in § The level names where the agent next stops for the Owner, and the adapter's part in settling replies is in `draft-errand-review-release.md`                                                                                                                                                                                                                                                                                                                                                                                             |
| `errand-autonomous-advance`        | Provisional Direction                          | dropped                     | A heading with no text of its own; its seven subsections follow                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `errand-autonomous-advance`        | One explicit grant over one exact Errand claim | carried, with three changes | § The grant: binding, the CLI computes. It offered a grant only after an Errand is opened; § Errands lets the approval of an inbox entry, alone or in a queue's list, grant before the open, held against the entry until then. It paused only on a break-out or at the merge; a person may also name exceptions where the run stops (§ Kinds of stop). It made a grant an opt-in that is never the default, which § Errands keeps: a plan's approval is a grant only where the plan ask's question said so                                                                                                                                                                 |
| `errand-autonomous-advance`        | Authority included by the baseline grant       | carried, with two changes   | § Errands: what a grant covers; `draft-errand-review-release.md`: the arm in the finding mutation guard. A grant's naming clears the stop every level has for three kinds of act and no others (§ The grant: what a grant may name). A commit or push setting can still withhold inside a granted run: under `manual` each commit waits for its own approval (§ Interlock composition). It let a grant request review up to the pass ceiling; `draft-errand-review-release.md` covers the passes the lane's policy owes and asks for any other                                                                                                                              |
| `errand-autonomous-advance`        | Break-out triggers                             | carried, with two changes   | § Errands: break-outs on an Errand's run; § Kinds of stop; § The grant: invalidation, the ratchet. A change to one of the grant's own coordinates suspends it whether or not it widens the grant, which is stricter than this section asked. An unavailable tool halts the run as a stall and suspends no grant (§ Detecting a break-out), where this section had any failure with no typed remedy suspend it. It broke out where review recommends another paid pass at or beyond the ceiling; § Errands also breaks out for a pass the policy does not owe inside it, and `draft-errand-review-release.md` for a critical or major finding in a second round of fix reads |
| `errand-autonomous-advance`        | Review spend and convergence                   | carried, with two changes   | § The grant: invalidation, not manufactured from the grant; `draft-errand-review-release.md`: review spend under a grant. It ruled out a second ceiling in a first design, which stands. Its one exact approval for a pass beyond the envelope now covers any complete pass the policy does not owe, inside the ceiling too, and fix reads take a bound of two rounds after each complete pass                                                                                                                                                                                                                                                                              |
| `errand-autonomous-advance`        | Merge authority is a separate boundary         | carried, with one change    | § Kinds of stop: the merge approval; `draft-errand-merge-release.md`: the merge given ahead. It kept a release of the merge out of its own options and held that one needs a separately approved decision record amending the exact-head rule. The merge given ahead is that: the person's own approval, given early and checked by the CLI                                                                                                                                                                                                                                                                                                                                 |
| `errand-autonomous-advance`        | Durable provenance without storage coupling    | carried                     | § The grant: binding, what a grant guarantees                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `errand-autonomous-advance`        | Operator-facing closeout                       | carried                     | § What a stop hands the Owner: an Errand's merge ask under a grant                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `errand-autonomous-advance`        | Composition / Ownership                        | carried, in part            | § Staging, part 1: the grant; `draft-errand-review-release.md`: the review protocol's authorization. Its relations to sibling units are replaced by `cohort-approval-flow-refinement.md`. The grant's commit boundary is the streamlined commit command (§ The commit boundary), and part 1 waits for `review-orchestration-right-sizing`. The term `review increment`, which it took from `commit-increments`, retires (§ Vocabulary)                                                                                                                                                                                                                                      |
| `errand-autonomous-advance`        | Explicitly Separate Friction                   | dropped                     | Its side defects are held elsewhere: `review-request-contracts`' inbound list holds the refused review source and the schema mismatch, `review-activity-contracts`' holds the verified-fix ordering, and recovery from a stale self-hosted build shipped; § Scope Boundary keeps them all out of the grant's prerequisites and its authority model                                                                                                                                                                                                                                                                                                                          |
| `errand-autonomous-advance`        | Design Questions                               | carried                     | § Open Questions; `draft-errand-review-release.md`, for which dispositions a policy may cover; § Grooming Status, for the merge                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `errand-autonomous-advance`        | Scope Boundary                                 | carried                     | § Scope Boundary                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `errand-autonomous-advance`        | Provenance                                     | carried                     | § Provenance                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `lifecycle-advancement-provenance` | Origin and purpose                             | dropped                     | § The grant and the Approval-Gate Invariant carry the purpose                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `lifecycle-advancement-provenance` | Problem / Motivation                           | carried                     | § Problem / Motivation; § The grant: a reopen keeps the level, and the grant survives compaction                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `lifecycle-advancement-provenance` | Direction                                      | carried, with two changes   | § The grant: a stage once reached is never authority, invalidation, not manufactured from the grant; § Commits and pushes inside a span: the Approval-Gate Invariant's rule for derived effects. Its four conditions for keeping a chosen route are in § The grant; `review-orchestration-right-sizing`'s own rule replaces them after the head moves. It preferred composing with the interlock settings to a new configuration axis; the level is a preset over those settings, and the model adds a project ceiling and a personal default (§ Layers and visibility)                                                                                                     |
| `lifecycle-advancement-provenance` | Design Questions                               | carried                     | § Open Questions; § The grant                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `lifecycle-advancement-provenance` | Scope                                          | carried                     | § Scope Boundary                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

## Provenance

Seeded on 2026-10-13 from a design discussion, with an internal survey of the interlock and release machinery and an
external prior-art search, then groomed the same day. Sources read: ADR-016, ADR-017, ADR-018, ADR-030;
`strategy-adr-methodology`; `DEV-RULES.ARC` § Rule Authority, § Review-Increment Invariant, § Task interlock, and
§ Handoff; `DEV-RULES.PROJECT` § Stop routing; `generate-tasks.md` (after PR #949); `review-triage.md`,
`review-response.md`, and `integrate-work-unit.md`; `spec-seam-lifecycle.md` § 9; `spec-seam-record-kinds.md` § 5.4;
`checkInterlock`, `detectForeignArtifactOverlap`, `authorizeErrandTerminal`, and `checkMetaVerbOwnedField`; Claude
Code's hooks and interactive-mode documentation; `draft-execution-delegation-doctrine.md`;
`draft-comprehension-preservation.md`; the cohort members' drafts; and `RELEASE-GATES`.

Resumed in December against `review-orchestration-right-sizing`'s spec; the drafts of `host-policy-evidence`,
`errand-queue-lists` and `errand-autonomous-advance`; ADR-001; `strategy-adr-methodology`; `process-task-loop.md`'s
deferred-review policy; `run-errand.md`; `checkInterlock`; and a two-day sample of the person's replies to Errand and
design-unit asks, kept with the project manager's notes.

Two earlier drafts are taken in: the Errand level's direction, drafted in September from one Errand run under a
conversational grant (PR #664), and the grant's survival across re-entry, captured from the personal inbox's Work Unit
section at the housekeep drain of 2026-09-07, from native-stack delivery re-entry and correction-driver runs.

---
