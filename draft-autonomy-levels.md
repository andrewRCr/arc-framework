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

- **Readiness:** maturing, at the readiness checks. The October model stands, every item opened since is folded into its
  sections, the inbound list is empty and the cut has run.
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
  What waits: only the first part is planned before the first public release, and a later part moves ahead of the
  release if the pace allows; until the second lands, design units keep today's deferred review, granted by hand and
  with no record that survives a handoff.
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
    - **Cohort re-cut.** The cohort is cut around this model (`cohort-approval-flow-refinement.md`), by one extraction,
      which minted `merge-ready-and-design-delegation`, `errand-merge-release` and `merge-confirmation`, and three
      retirements, `interlock-release-refinement` being kept to streamline the release wrappers. Two retirements have
      run: `errand-autonomous-advance` and `lifecycle-advancement-provenance` are folded here and abandoned (§ Units
      Taken In). `commit-increments`' two vocabulary entries are folded here, since part 1 writes the rule that replaces
      "review increment". When each later part is built is tentative and follows the pace.
    - **The eval rule and the ladder.** `workflow-eval-harness`'s first batch read a two-task job against a rule that a
      stop which catches something is kept at every autonomy level. The stop between tasks caught a wrong first version
      of task 1 in all ten ARC trials and of task 2 in eight, each from a fact the plan left out. The ladder stands: the
      rule is set aside for levels as too coarse for them. A wider level trades some oversight for fewer stops, which
      cannot be avoided, and the text shown when a level is raised says so. No ARC trial passed the stop. An agent
      without ARC did in three, and one look at the end caught both faults in one reply each time. The plan's success
      criteria named neither fact, so the agent's own verification would have passed both wrong versions: what caught
      them was a person's look at real output. Part 2's spec waits for an eval run of an ARC level across both tasks,
      with its pass mark fixed first: the same finished result as the run that stops at every task, with the rework
      recorded as the cost. `workflow-eval-harness` measures it.
    - **Undecided points above `task`.** Between a design stop and a logged deviation sits the provisional decision (§
      Detecting a break-out): taken by the agent when it contradicts nothing approved, nothing later in the span builds
      on it and undoing it stays inside its own task, committed by itself, and shown first at the next stop for the
      person to confirm or reverse. A stop before every undecided point was set aside, since every bump would then end a
      wide span. A span's report also shows changed behavior itself, and a raise says what the level trades. Eval runs
      asked of `workflow-eval-harness` to qualify this: the level across both tasks, one seeding a point on each side of
      the line and continuing through verification, and one putting the batch's wrong first versions to ARC's code
      review. The second and third tests are the bound on the undo cost that `7eeb8405` asks for.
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
      granted Errand rides to the merge ask when it contradicts nothing approved and undoing it is a small fix inside
      the change, and with something riding the merge ask takes two answers, the person's word on what rides, then the
      merge.
    - **Review spend under a grant** (`232b0d07`, `d2498c84`). The bounds on what review may run unasked, the project's
      pass ceiling as it stood and two rounds of fix reads after each complete pass, are `errand-review-release`'s
      (`draft-errand-review-release.md`). Here: an Errand's merge ask says what review settled on its head, as review
      itself answers for that head, and where no code review settled it takes the person's answer that none is needed (§
      Errands, § What a stop hands the Owner). The question to `review-orchestration-right-sizing` of a grant supplying
      its lane's ceiling falls away.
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
      the records answer the conditions.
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
- **Open:** nothing in the model. One review loop has run, a complete pass and a check of its fixes, and ended at the
  second extraction (`notes-autonomy-levels.md`). What remains is the readiness checks again and a fresh review loop
  (Next).
- **Next:** create-spec for this unit. The readiness ask names two things: that a person's confirmation no longer
  carries across a clean base merge, and the result of the independent comparisons in § Units Taken In. At create-spec
  this draft is retired, and these records read the model here by pointer: the drafts of `unit-scoped-review`,
  `merge-ready-and-design-delegation`, `errand-merge-release`, `errand-review-release`, `merge-confirmation`,
  `interlock-release-refinement` and `execution-delegation-doctrine`, with the cohort record. So create-spec places
  every section before the draft goes. The spec covers part 1 only. A section several units read (the level table, §
  Kinds of stop, § Detecting a break-out, § The grant) goes to a notes companion beside the spec, and each pointer is
  renamed to it. An independent reader compares both sides before the draft is retired. Part 1's second step of the
  merge given ahead reads its conditions from `errand-merge-release`'s draft, or its spec once that exists.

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
- **What a grant covers.** Building and its checks; atomic commits as each increment is complete; the push, the change
  request and its lock and publication steps; the review the lane owes inside its terms, local or hosted as configured,
  wherever today's flow asks nothing; a typed base reconcile where existing evidence selects it, and the other
  integration preparation that is typed and reversible; and composing the merge request. Publication and review spend
  cannot be undone, which is why the grant names them. Fixes for a look's findings, their reads and the replies on the
  host come with `errand-review-release` (below).
- **Review rounds under a grant are `errand-review-release`'s.** Part 1's grant leaves review's asks as they are: a look
  with findings stops for today's dispositions ask, and the same grant resumes on the person's answer. What releases
  those rounds is built right after part 1 (`draft-errand-review-release.md`). Part 1's confirmation text names
  publication and the review the lane owes inside its terms, and no disposition or reply on the host. A grant answers
  the text it was shown, so one given before that unit lands never widens when it lands.
- **An undecided point on a granted Errand** rides to the merge ask (§ Detecting a break-out, provisional decisions). An
  Errand has no tasks, and its next stop is the merge ask, after review has read the change and it is published. So the
  tests read: the point contradicts nothing the person approved (the stated concern, a `judgment` Errand's plan), and
  undoing it is a small fix inside the change, with nothing else in the change resting on it. Review having read the
  choice is not work built on it; a reversal costs a fix, a new head and a read of the fix. Such a point lands in its
  own commit and leads the merge ask. One that fails either test stops before review is spent, and a `judgment` Errand's
  plan ask is where the points known beforehand are settled.
- **A granted Errand's review state is read, never declared.** Today the session itself states whether a review is owed
  in its request to `arc review resolve`: `resolveReviewPolicy` returns a no-op for an obligation the request calls
  exempt, and the merge does not derive the obligation again (`mergeErrand`, `composeErrandFinalPlan`), so an Errand the
  session calls exempt merges with nothing read. The person's look at the finished change, before its commit, covers
  that today, and a grant removes the look. So a granted Errand's merge ask says what review settled on its head:
  review's own answer for that exact head, from the looks it credits with coverage, and never the session's. A recorded
  outcome alone does not count, since review credits none to a look whose completion was refused, and neither does the
  obligation's state, which reads settled when review is switched off (`readErrandRoutedObligation`). Where no code
  review settled on the head, the ask opens by saying so and takes two answers: that none is needed, then the merge. No
  merge release could ever pass such a head. A stop before publication was set aside, since it would add one on changes
  that rightly need no review, such as planning text. It would be rare: by the same count, 7 of the 184 Errands closed
  this quarter have no recorded review outcome.
- **A queue's approval can give the merge ahead,** for a `determinate` list. With the grant, the queue's confirmation
  text names the merge among the acts it hands over (§ The grant), and two conditions join those of
  `draft-errand-merge-release.md`, which include that no overlap probe is left unsettled: nothing riding, and no stop in
  the run. This is the run with no ask at all.
- **Break-outs on an Errand's run,** beside those in § Kinds of stop: work that contradicts the Errand's stated concern;
  a conflict, or any other failure with no typed remedy inside the same concern; a change outside the checkout whose
  result is uncertain; a review source that is unavailable or ambiguous where the choice changes cost or coverage;
  unexpected head or base movement that the applicability and reconcile rules cannot classify; a change of repository,
  target ref, provider or disclosure scope that widens what the grant covers; a complete pass the lane's policy does not
  owe, or any pass once the ceiling is reached; a step that needs the person to accept a remaining risk, decline a
  review the change owes, or make another assurance call the grant does not name; and an act outside the checkout that
  is destructive or cannot be undone and that the grant does not name. A deterministic correction inside the same
  concern is repaired, rerun and recorded, and the run continues. A break never re-arms silently: once the person
  resolves it, the continuation states whether the same grant resumes, narrows or ends.

### Review rounds under an Errand's grant

What releases a granted Errand's review rounds: the arm in the finding mutation guard, the reviewer's-grade policy, the
riding finding and the bounds on review spend. `errand-review-release` builds it, right after part 1.

- **What the grant then covers,** beside what part 1's does (`draft-autonomy-levels.md`, § Errands): the complete review
  passes the lane's policy owes, local or hosted as configured, inside the pass ceiling, with their fix reads inside the
  bound below; fixes for the dispositions the grant's policy permits, each verified, committed and pushed before review
  resumes on the new head; the replies and thread resolutions the review adapter produces for those dispositions. Review
  spend and replies on the host cannot be undone, which is why the grant names them.
- **The arm in the finding mutation guard.** A grant does not weaken the guard. Approval of the exact set stays the
  default, and a bounded arm is added whose authority is a witnessed grant, the complete set of findings bound to its
  source, and a disposition policy that permits them. The arm is added at both places that hold a finding-driven fix
  today, the finding mutation guard and the approval gate that closes a review round, and each takes that exact
  authorization or falls back to approval of the exact set. Verifying each finding against source stays the primary's
  own judgment, the complete disposition record stays mandatory, and anything outside the grant stops before anything is
  changed, a reply on the host included. The CLI checks coordinates and policy bounds; whether a fix stays inside the
  Errand's concern is the agent's classification under the break-out rules, never something a typed result implies. The
  next bullet states the policy.
- **The policy: the reviewer's grade decides.** The session verifies each finding against source and proposes its
  disposition, as now. What the grant then permits follows the grade the reviewer gave, never the session's own:
    - **A fix** is made under the arm at any grade, where it stays inside the Errand's concern and needs no new design.
      A finding the session regrades and then fixes does not stop.
    - **A finding the reviewer graded minor, which the session would decline or defer,** rides. It is recorded as a
      proposal with its reason, the run continues, and the merge ask leads with it for the person to decide (§ What a
      stop hands the Owner). Until they do it counts as open, and nothing is replied or resolved on the host for it.
    - **A finding the reviewer graded major or critical, which the session would decline or defer,** stops at that look,
      as today, whatever grade the session gives it. Declining a major is the author clearing its own work.
    - **A regrade alone clears nothing.** The reviewer's grade decides what review is still owed until the person says
      otherwise, and the session's grade is shown beside it and counted nowhere until the person accepts it. Under a
      grant the readers that decide it take the reviewer's grade: the count of critical and major findings
      (`materialCount`, which reads the session's verified grade today) and the lane's bar.
    - **Repeats.** A later pass that raises the cause of a riding proposal joins it as one decision, with the count of
      passes that raised it. Findings that share a cause carry one `cause` key in the disposition record, so the cause
      is on record, while matching a new finding to it is the session's reading and is shown as that. The stop for one
      cause found in three consecutive looks still holds.
    - **A run with anything riding never passes the merge ask,** whatever a grant may release (§ Kinds of stop).
- **What the policy rests on, and what it changes.** In a two-day sample of 19 Errand review rounds, 7 approved fixes
  only. The other 12 left 19 findings unfixed, 18 declined and 1 deferred. In 6 of them every unfixed finding was one
  the reviewer graded minor; in the other 6 the session declined or deferred a reviewer's major, in 5 after lowering the
  grade itself. Four of the 12 held a repeat of a finding already declined, each in a later round of the same session
  within the hour. The person approved all 19 rounds as proposed, each with a short yes, so the sample shows no reversal
  and cannot show how closely each was read. The policy releases 13 of the 19, where a grant covering fixes alone
  releases 7. Letting everything ride (19) was set aside because a major cleared by its author's own grading would reach
  publication and the merge ask undecided, and letting nothing ride (7) because most review rounds would then still stop
  under a grant. The six rounds with a declined major still stop; the autonomy log records whether each such stop
  carried a decision, which is the evidence for widening the line later. What changes is a rule of
  `review-orchestration-right-sizing`: declining, deferring or regrading a finding is the person's own word at every
  level, so a level releases a dispositions ask only where it holds none of them. The decision stays the person's, and
  when a reviewer-minor one is asked moves to the merge ask. Part 1 amends that rule where that unit ships it, in its
  throughline ADR and `strategy-integration`'s statement of the throughline, once it has landed. The dispositions ask's
  mechanics are in `review-triage`, `disposition-report` and `review-response`. With it goes the guard's rule that the
  complete proposed set is approved before any fix (`DEV-RULES.ARC` § Review finding mutation guard). The guard's rule
  that declining or dismissing a finding is never the session's to decide stands unchanged: a riding finding is
  proposed, and the person decides it. The next two bullets say how a grant reads review and how a riding finding is
  recorded.
- **What review owes is always review's own answer.** A granted run asks the review protocol what the lane owes next, a
  complete pass, a fix read or nothing, and runs it inside the grant's two bounds: the pass ceiling as it stood and two
  rounds of fix reads (below). The grant restates none of review's rules, since the lane's routing decides them and not
  the change's risk class alone (`resolveReviewRouting`). It changes two things review reads, and nothing else. A
  finding counts at the reviewer's grade, never the session's. And a riding finding is read everywhere as a decline the
  person approved, at review's closure and at the lane's bar alike, with two exceptions: the merge waits for the
  person's word, and nothing is sent to the host for it. At the merge ask that word settles each riding finding (§ What
  a stop hands the Owner).
- **How a riding finding is recorded.** A look's findings are disposed as one set, approved in one act. The values are
  `fix`, `defer` and `reject`, the fixes' authorization binds the set's identity (`createFixAuthorization`), and a set
  that no longer matches its target and findings is blocked (`findingsMatch`). Nothing marks a finding as undecided
  beside authorized fixes, and on `review-orchestration-right-sizing`'s branch a look with no approved set stops
  publication and the merge (`responseBlockers`). So the set stays whole under a grant: the arm authorizes it in one
  act, and a riding finding is a `defer` or `reject` in it that carries a mark saying it is proposed and the person
  decides it at the merge ask. Every reader of review state reads the mark by the rule above: closure counts a marked
  finding as owed to the merge ask and not as undisposed, and the lane's bar reads a fix read whose only findings are
  marked as the fix holding. The merge ask shows it and records the person's word. Where the person turns one into a
  fix, that word is the approval of the fix at the current head, and the fixes already made stand. The route that
  corrects an approved set does not serve here: `arc review respond` refuses a successor once a fix is committed or the
  head has moved (`review-response`, § Correct an approved disposition before response performance). The mark, its
  readings and its record at the merge ask are part 1's to build, on that unit's records once it has landed, and part
  1's spec defines the record; its session confirmed the present state and named what a mark would need.
- **Review spend under a grant.** Today every look ends in an ask, which is where a loop would be noticed, and a grant
  takes those asks away. So the grant's envelope bounds what review may run without one:
    - **The pass ceiling is the project's,** as it stood when the grant was given (`review.standard_max_passes`, 2
      here), and a later change of the setting never widens it. The count of passes against it is review's own
      (`review-orchestration-right-sizing`, D2.7). No tier has a lower one: a `determinate` ceiling of one would change
      nothing where the lane owes one pass, and where it owes a second it would ask whether to run a pass review already
      owes. So a `determinate` Errand's review spend is capped as other work's is: the project's ceiling of complete
      passes, and two rounds of fix reads after each.
    - **The grant runs the passes the lane owes, and no others.** What the lane owes is review's own answer, from its
      routing, its sources and what its looks found (above; `review-orchestration-right-sizing`, D2.7), and the grant
      runs it without asking, inside the ceiling. Where the last allowed pass still finds something critical or major,
      the run stops with the choices review offers there, which stay the person's (§ The grant).
    - **Fix reads take two rounds after each complete pass.** The fixes are read, then the fixes for what those reads
      found are read. After the second round nothing more is fixed: a finding the reviewer graded critical or major
      stops the run, with what each round found, and a minor one rides to the merge ask under the policy above, as a
      marked decline or deferral, which the lane's bar reads as the fix holding (above), so the chain of reads ends
      there and the lane can close with it riding. A fix read that has to be a complete hosted pass counts against the
      ceiling and not against the rounds. The stop for one cause found in three consecutive looks still holds. The CLI
      counts the rounds from review's own records, and the bound is one number in the grant's envelope, with no project
      setting added.
    - **More review is asked for only on a signal.** A complete pass the policy does not owe, which the session would
      recommend from the last pass's critical and major count or from fixes that reach past their own place, takes one
      exact approval, inside the ceiling as beyond it (§ The grant). There is no allowance of extra passes.
    - **What the bound rests on.** The project manager's count of the store's recorded review outcomes, on 2026-12-23:
      176 Errands held 67 chains of fix reads. Of 67 first reads after a complete pass, 12 were clean and 47 found
      something critical or major; of 25 second reads, none was clean and 19 did; of 10 third reads, none was clean and
      8 did. So a third round bought nothing. 23 of the 176 Errands (13%) had a second read, and at most 36 (20%) would
      have reached one under a grant, since their first read found something. Those rounds ran under today's rules, so
      they do not show how many would come back clean under a grant; the autonomy log will show how often the bound is
      reached. Set aside: three rounds; no bound beyond the three-looks stop, which leaves a chain on different causes
      unbounded; and a lower ceiling for a tier.
- **Break-outs these rounds add,** beside those on every granted Errand's run (`draft-autonomy-levels.md`, § Errands): a
  finding that cannot be verified, is ambiguous, conflicts with the intended design or needs work outside the Errand;
  and a finding the reviewer graded critical or major in a second round of fix reads.
- **A riding finding leads the merge ask.** Each riding finding comes first, with the reviewer's grade, the session's
  grade beside it, the proposed disposition and its reason; each provisional decision follows
  (`draft-autonomy-levels.md`, § What a stop hands the Owner). The word on what rides settles each riding finding, and
  where a decline stands its reply and its thread's resolution on the host follow that word, before the merge runs.
  Settling at the merge ask's head is an admission review's settlement lacks: on `review-orchestration-right-sizing`'s
  branch `arc review hosted settle` settles a declined thread only at the head it was raised on, or at its own
  response's fix head, and a later fix leaves neither current. The unit that builds the riding policy adds that
  admission (`draft-errand-review-release.md`). A review that blocks the merge on the host is a separate matter: the ask
  shows each with its own choice, to dismiss it or to ask for re-review, as `run-errand` has it today, and the word on a
  riding finding never stands for that choice. A reversal is direction, and the approval of that fix at the current
  head: a fix, a new head, a read of the fix, and the merge ask again.
- **What the policy asks of right-sizing's contract,** three things, made after that unit lands. A dispositions ask may
  be released while a decline or deferral of a finding the reviewer graded minor waits, proposed and undecided, for the
  merge ask, and every reader of review state reads that finding as a decline the person approved. Under a grant those
  readers take the reviewer's grade. And a riding finding's settlement on the host is admitted at the merge ask's head
  (above).
- **The mark on an older build.** The mark a riding finding carries is a new shape on a review record: an older build
  stops on it, with updating its CLI as the remedy, and the storage-register row that covers the grant kind says so
  (`draft-autonomy-levels.md`, § The grant).
- **Who builds the arm, and on what.** Its release of review rounds needs a policy-authorized arm in the finding
  mutation guard, whose policy is the reviewer's grade (§ Errands). This unit produces the witnessed grant; the review
  protocol derives the exact authorization for a disposition set from it, the complete source-bound set and its policy,
  and no other unit builds that arm: `review-orchestration-right-sizing`'s spec leaves approving fixes in advance to
  this model (its Non-Goals), so it is built here, on that unit's landed code, where a set's approver must differ from
  its proposer today (`approveDispositionSet`). Deriving the authorization for each complete set answers the first
  defect found in that unit's advance word, an approved subset with no binding to the whole set (S4, `796c4af3`). Part 1
  also adds the mark a riding finding carries in its disposition set, and its reading at review's closure and at the
  merge ask (§ Errands), which changes records the review protocol owns.

### Kinds of stop

The kinds are the four that `review-orchestration-right-sizing` fixes for the stops between verification and merge,
applied here to every stop:

- **Progress stops** — "here is what I did; continue?" Levels release these, and only these.
- **Design stops** — "there is a design call to make." Held through `merge-ready`. The largest is the **design
  approval**, the person's approval of the finalized spec, which only `hands-off` releases. At `design-delegated`, in-WU
  design calls are the agent's — made, logged, and shown at the next approval gate — bounded by the approved spec. At
  `hands-off`, the agent may also amend its own unapproved spec forward, logged. Above `task`, a point small enough to
  take provisionally (§ Detecting a break-out) is no design stop: the person confirms or reverses it at the next stop.
- **Gate stops** — a red quality gate with no in-scope fix, or an unmet success criterion. They occur whenever their
  condition does, at every level.
- **Break-outs** — stop at every level: anything reaching outside the WU (other systems, shared contracts, other owners'
  surfaces); an act that is destructive or cannot be undone, other than one of the three kinds a grant may name where
  the grant names it (§ The grant); spend beyond what was approved; accepting a risk, carrying a red gate included; and,
  at `design-delegated`, anything that would change the approved spec's goals, success criteria, or scope. **A level
  changes what happens after a break-out candidate is detected, never whether it is detected.**

Three things are of no kind a level releases:

- **The merge approval** — the person's approval of the merge-ready change request. No level releases it. A person may
  give it ahead, for one Errand at its change gate or for a `determinate` list at a queue's approval, and the CLI then
  checks the conditions at the exact head (`draft-errand-merge-release.md`). That takes a decision record of its own,
  which amends the exact-head rule; it is never an upper setting or a reading of "ship it". A run with a finding or an
  undecided point riding to the merge ask (§ Errands) never passes it, and neither does a head on which no code review
  settled, or a run with an overlap probe left unsettled (§ Detecting a break-out).
- **A confirmation a person owes before merge** (`draft-merge-confirmation.md`). It is given in the merge ask and adds
  no stop.
- **Relays** — the next stage needs a different executor (`draft-execution-delegation-doctrine.md`). They ask nothing.

**A person may name exceptions inside a level:** tasks, or areas of the change, where the run stops, set when it
starts or partway through. An exception is a task ID or a path pattern and nothing looser: "before anything touching
stored formats" becomes patterns shown back to the person when it is set, and the commit boundary checks the paths a
commit touches against them. Exceptions only tighten, so anyone may add one; they sit on the grant and end with its
span. They are a request for one run, not the configured protected-path list § Detecting a break-out rules out.

A one-off "your call" on a single decision stays available conversationally at any level: it settles one decision
and changes no level. `DEV-RULES.PROJECT` § Stop routing already defines the Owner layer by consequence class — what
changes something a person approved or owns, or has more than one defensible outcome with product consequences — and
this model keeps that cut.

### Detecting a break-out

Detection is identical at every level: the CLI supplies signals, and the agent classifies them.

- **Derived signals only, computed by the boundary verbs.** Paths the change touched that neither the task list nor the
  spec's scope names, and paths another in-flight work unit or Errand touches — the overlap read `arc errand check`
  already runs (`detectForeignArtifactOverlap`). No configurable protected-path list until dogfooding shows a miss — it
  would be mechanism nothing yet needs. A path the read matched is an overlap whichever list reports it, since an entry
  one of its probes could not settle still carries the paths the other matched (`detectForeignArtifactOverlap`). What
  stays unsettled, or an entry the read skipped, is a signal of its own: never read as no overlap, read again at each
  boundary, and shown first in the merge ask while it stands, as a person sees today's caveat line at the change gate.
  It does not stop the run, and a merge given ahead does not pass with it.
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
  that part is built (`DEV-RULES.ARC` § Verify before assuming). A granted Errand has no tasks and one stop, so §
  Errands states the tests for it. The case behind the rule is `workflow-eval-harness`'s first batch: a plan that did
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
  a gate stop holds the line of work that depends on it, and the rest continues.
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
  applies once the wrapper's own check is gone. Under `manual`, every commit still waits for an explicit approval, so a
  span wider than `task` ends with its work uncommitted, as `manual` does today; the raise pre-flight warns.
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
  that interlock now sits on the two axes, set by a person's level and never the agent's to set aside. ADR-001 takes a
  dated amendment and is not superseded: its co-development principle and `task` as the default stand, the amendment
  notes that many sessions at once are now ordinary, and the new record carries the reconciliation with the wider
  levels. No ADR file exists during planning: the spec carries these dispositions, and the records are written with the
  first part's build.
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
  branch push and follows the push setting. For a reopened unit `review-orchestration-right-sizing`'s rule stands
  (D2.10): reopening withdraws the pull request from review, so a push to its branch puts nothing before reviewers, and
  putting the pull request back is a publication. A push setting that withholds pushes a level needs is a pre-flight
  warning at the raise.
- **The Approval-Gate Invariant.** Every autonomy span closes with a structured approval gate; commits inside the span
  precede it, and nothing past the span's boundary proceeds before it. At `task` nothing changes — approval, then
  commit. From `phase` up the agent commits each task as it completes, so the stop shows clean per-task commits rather
  than one entangled diff, and corrections land as new commits. It also states a rule that today only this repository's
  own rules have (`DEV-RULES.PROJECT` § Stop routing): an effect that is uniquely and mechanically derived from an
  approved decision asks nothing more and is recorded in an exact log of the effect, with or without a grant in force,
  while competing valid results, uncertain intent or any semantic choice still stop. Such an effect is authorized by the
  decision it derives from, not by a level, and a setting that withholds commits or pushes still withholds it (§
  Interlock composition).
- **Tasks inside a span are part 2's.** A task closes when its commit lands, at every level, and approval belongs to the
  span. How it closes, bundling and temporary levels are in `draft-unit-scoped-review.md`, § Tasks inside a span.

### Tasks inside a span

Part 2's task mechanics, which `unit-scoped-review` builds.

- **A task closes when its commit lands,** at every level. Closed means built, committed and passing its checks;
  approval belongs to the span, not the task. A task that changed no tracked file closes when its checks pass, as
  `--state-only` does today. At `task` the order stays approval, commit, close. From `phase` up a task closes as its
  commit lands, so a wide level never shows a whole plan unfinished and a resumed session is not sent back to the span's
  first task. Today `process-task-loop.md` keeps a deferred range's tasks open until the range is approved. A closed
  task then no longer says its work was approved, so the grant carries the open span's start, and status and a resumed
  session show the range awaiting approval from it. That replaces the "awaiting review" line the interim fix for today's
  deferred ranges keeps in a unit's notes. Left to part 2's spec: a commit amended after its task closed. The next
  default close attributes it to that task (`planTaskCaptures`), but after the unit's last task closes no close follows
  and the listing of unclosed task commits is empty (`computeUnclosedTaskCommits`).
- **Bundling.** One commit per task stays the default. A signal — the next task touches files just modified, the two
  are sibling subtasks, or the task list marks the pair — prompts the agent to consider deferring the commit to the
  next task; no signal, no evaluation. At `task` the choice rides the task stop's prompt; from `phase` up it is the
  agent's call, logged in the autonomy log — unpushed commits are reversible in one turn. Never bundle across a push
  or a span boundary.
- **Temporary levels.** "Just do 4.1–4.3" is a temporary span: commits release at each task inside it (replacing
  today's deferred review, which leaves the range uncommitted), and the standing level resumes after it. A temporary
  level ends at a named task range or at the person's word, as for a stated absence; either end is a span-end stop
  whose report leads with what needs deciding.
- **Park, don't halt.** Above `task`, a break-out or a gate stop holds the line of work that depends on it, and the ask
  is raised at once; tasks in the span that do not depend on it continue, and the run halts when none is left. The agent
  classifies the dependence and logs it. A task that shares a file with a held task's uncommitted edits, or whose checks
  would run over them, counts as dependent and waits. A break-out about the plan or the unit's scope, a suspended grant
  and a recovery stop halt the whole run. Today a gate failure with no fix in scope ends a whole deferred range
  (`process-task-loop.md`). Left to part 2's spec: how a held task's uncommitted edits stay out of later tasks' commits,
  how the tasks that depend on it are ordered, and how a close names its tasks and its commits while a task is held,
  since the default close takes the cursor's task and every uncaptured commit (`prepareTaskTargets`,
  `planTaskCaptures`).

### The commit boundary

The release wrappers are kept and stripped to the level's commit boundary. `arc release commit` and `arc release push`
become always on with a fixed grammar, and the machinery that made them optional goes. `interlock-release-refinement`
makes that change and holds its design (`draft-interlock-release-refinement.md`, § The release wrappers, streamlined);
what the boundary owes a level is this unit's.

- **What the model asks of a commit boundary:** the continue-or-stop result; a task closing once its commit lands; a
  named exception's path check; the generation an action ran under; `arc.commitInterlock` as a restriction; the raise
  pre-flight for stalls; and a refusal when the grant is missing, stale or suspended. Until the streamlining lands the
  wrappers stay opt-in, and a workflow's commit reaches one only where `taskCommit` resolves to the wrapper: with the
  opt-in and a commit interlock other than `manual` (`resolveReleaseRouting`; `checkInterlock` refuses the wrapper under
  `manual`). So a grant given before then releases a commit only on that route. Elsewhere each commit waits for the
  person and is made with plain `git`, and a handoff's checkpoint commit stays plain `git`, since the person invoked the
  handoff.

### The release wrappers, streamlined

The design `interlock-release-refinement` starts from. The first lean was to drop the wrappers whole, as an artifact of
harnesses that prompted on every call. The comparison below, which an independent reader checked against the code, found
that dropping them needs more machinery than keeping two plain commands.

- **The streamlined commands.** A commit takes a message and the task IDs to close, and no Git flag; a push takes no
  arguments. So `--no-verify` and a forced push cannot be passed. The message may be given with `-m`, as a file or on
  standard input: 1,048 and 423 of the 2,028 commits in this project's log used the first and the last. The commit
  command takes an amend of an unpushed commit and refuses one of a pushed commit (`readPushedHead`). That reading is of
  the checkout's remote-tracking refs, so a clone that tracks only some branches can take a pushed head for an unpushed
  one; whether an amend reads the remote itself is `interlock-release-refinement`'s to settle (its entry `3674f3ef`).
  Where state is in the store the command refuses every amend today, and admitting one is part of this change (Amends,
  below). What the commands check before Git runs stays: the message, the protected base, the hooks directory, more than
  one active unit, the close the commit would make, and the push prechecks. They answer continue-or-stop before the
  commit, close the tasks in the same call, write the generation an act ran under, and refuse when a grant is missing,
  stale or suspended. Where a commit waits on a person's approval, at `task` and for an Errand with no grant, the
  command refuses it until the call carries their answer, which it records as the stop's acceptance (§ What a stop hands
  the Owner). The answer is an argument of the commit call, not a step before it. `interlock-release-refinement` builds
  that refusal with the always-on command.
- **What goes, each a cut.**
    - **The opt-in and the per-machine marker** (`arc.releaseOptedIn`). Lost: a project's choice of plain `git` for a
      workflow's commits. Whether a call prompts stays the person's choice, by the rule they allow in their harness.
    - **The three routing tags and `releaseRouting`** (`resolveReleaseRouting`). Lost: the three resolved routes. A
      session looks them up at each tagged site, from the session-init result or the recovery probe
      (`createSessionInitAgenda`, `releaseRoutingFromSettings`); session-init status shows them with their rationale
      (`buildReleaseRoutingSummary`); and `arc release status` lists them, in its JSON too
      (`ReleaseStatusJsonEnvelope`). With one command there is nothing left to route, and no reader is kept for the
      field, since unpublished contracts change in place before the first public release. If the streamlining lands
      after that release, the field is a published contract by then, and its removal follows the compatibility rule in
      force, which `interlock-release-refinement` sizes with its build.
    - **The interlock check** (`checkInterlock`). Lost: the wrapper's refusal under `manual`, which read configuration
      and never whether a person approved. A grant takes its place, and with no grant the command's refusal of a commit
      that still waits on the person's answer does.
    - **The wrappers' audit entries** (`appendAuditEntry`). Lost: the log of each wrapped call, which holds the commit
      or push it made, a hook that failed and each refusal, and which no command reads. The autonomy log records what
      ran under a grant, the commit command records the answer a commit outside a grant carried, and a refusal is not
      recorded. `arc sync` appends its own entries to the same log (`sync-audit.ts`); whether those stay is
      `interlock-release-refinement`'s to settle with the cut.
    - **The pass-through of Git flags.** Lost: every flag, the two that bypass checks being the point. A commit that
      needs one is made with plain `git`, outside a workflow.
    - **Most of first-time setup.** The verify command and the marker go. The rule a harness allows and one call the
      person watches stay.
- **Order and the interim.** One Errand ahead of the prerelease takes the wrapper step out of first-time setup
  (`01_verify-and-configure.md`): workflows call the wrappers only where a person opted in, so an allow rule alone would
  admit a command nothing calls. The streamlining change puts the rule and its watched call back. The change itself
  follows `review-orchestration-right-sizing`, which rewrites the workflows holding most of the routing tags. If it has
  not landed at the first public release, the wrappers ship as they are, opt-in and out of first-time setup, and a grant
  releases a commit only on the wrapper's route until it lands.
- **The three answers considered.** If the wrappers stay as they are, the level is consulted in two places, the wrapper
  where a person opted in and `arc task close` where not, or a level above `task` requires the opt-in; ADR-017 is
  amended. If they are streamlined, the two commands are always on and take a fixed grammar (a commit takes a message
  and the task IDs to close and no Git flag, and a push takes no arguments), so `--no-verify` and a forced push cannot
  be passed, and what they check before Git runs stays. The opt-in, the marker, class-tag routing, `checkInterlock`, the
  wrappers' audit entries and the pass-through flag parsing go; of the setup, the rule a harness allows and its one
  observed call stay. If none stays, every commit and push a session makes is plain `git`. Under the last two, ADR-017
  is superseded. Every conditional middle (the wrapper where opted in, only above `task`, or only where a harness
  prompts) keeps the opt-in and the routing, which is most of the machinery. The streamlined answer is the one taken.
- **Who holds each need, and whether before or after the commit.**
    - **Continue or stop.** With the wrappers or the streamlined command, that call answers before the commit. With
      none, a design unit's answer comes from `arc task close`, after the commit and before the next task. An Errand has
      no task to close and no verb of its own between its checks and its commit (`run-errand.md`), so the grant's own
      verb would be asked there, as § The grant already has a resumed run ask it: one more call for each round of
      commits.
    - **A task closing as its commit lands.** One call with the wrappers or the streamlined command, which also admits
      the close before the commit; two with none.
    - **A named exception's paths.** Checked before the commit by a command that makes it. `arc task close` has no path
      check today, and the commits it takes by default can include earlier ones no task holds, so a check there is new
      work and needs the increment's own commits. Part 1 builds the field and checks nothing: exceptions are part 2's.
    - **The generation an act ran under.** Written by the command that commits, or afterwards from the commits a close
      or the grant's verb finds, which needs something recorded beforehand to tie them to the grant. Replay safety is
      owed to acts that cannot be repeated or undone (a review pass, a reply, a publication, a merge). Each is prepared
      or admitted by a verb that can re-read the grant first, though the act may then run outside it: `gh pr create`
      follows `arc review change-request resolve`, and a local reviewer runs after `arc review local prepare`, a window
      § The grant states as a limit. A commit on the unit's own branch is not such an act.
    - **A setting that withholds commits or pushes.** Stated in the boundary result under every answer. Without a grant
      no answer can tell an approved commit from another: `checkInterlock` reads configuration only, and under `manual`
      it refuses a wrapped commit a person did approve. With a grant, a command that commits can refuse before the
      commit when the grant is missing, stale or suspended, where a close after a plain commit can only stop what
      follows.
    - **No stall at a commit.** No answer lets the raise pre-flight verify it. The setup marker records that setup ran,
      and `arc release setup verify` reports that it ran no behavioral test; what shows a call runs unprompted is the
      one call a person watches during setup. The pre-flight names what the harness must run unprompted: `arc`, or `git
      commit` and `git push`.
- **What none staying would have needed, and where each piece could have lived.** The hooks still run under plain `git`:
  base-branch protection and the declared commit checks in `pre-commit`, the message check in `commit-msg`, and the
  declared push checks in `pre-push`. What follows does not.
    - **Admission before the commit.** The commit wrapper stops before Git runs when the checkout has more than one
      active unit or occupancy it cannot resolve (`ambiguous-active-wu`), when the hooks directory is missing or cannot
      be probed (`resolveHooksPathVerdict`), and, with `--close`, when the tasks, a pause, the store or the capture base
      would refuse the close (`close-precheck-failed`). With none, a refusal comes from `arc task close` once the commit
      exists. Session start still names a missing hooks directory before any commit (`hooks-path-advisory.ts`), but not
      one lost later.
    - **Commit and close in one call:** `arc task close` after a plain commit, as two calls, without the wrapper's
      report of a commit that landed while its close failed.
    - **The message.** `arc check commit-msg` takes a message file and can run before the commit, as a line of the
      commit method, but the wrapper also hands Git the bytes it validated. Today an over-long `-m` body is rewrapped
      silently, and a file or stdin message that fails only on width is refused with a corrected copy for the retry
      (`wrapCommitMessageBody`). Git lets a `commit-msg` hook rewrite the file, so the hook could rewrap, for every
      person's commits. Without either, a bad message fails after `pre-commit` has run and is fixed by hand.
    - **The refusal to rewrite pushed history.** `pre-push` already finds a push that would drop commits from the
      remote, by its `git merge-base --is-ancestor` test, and only warns. A refusal there would reach pushes the wrapper
      never sees, and would bind every person's push, a deliberate one after an amend included. The hook can be turned
      off (`hooks.pre_push`), skips new and deleted refs, and is skipped by `git push --no-verify`, which the push
      wrapper does not refuse today (`PUSH_DESTRUCTIVE_FLAGS`).
    - **Amends.** Where state is in the store the wrapper refuses every amend (`stateOffBranch`, since `d6be6d57c5`).
      The spec that added the refusal keeps it until the wrapper can add the amended commit's new SHA and copy key
      beside every matching capture and exclusion, keeping each old entry, and can recover a failed record write without
      amending again (`spec-seam-lifecycle.md` § 5.2, A4). Neither exists yet. What exists is recognition: the next
      default `arc task close` attributes a commit rewritten with new content to its original task by its author line
      (`planTaskCaptures`), and a message-only amend or a clean rebase is recognized as the same commit by its copy key.
      But a commit whose key matches a stored capture is left out of the default capture set
      (`computeDefaultCaptureSet`), so its new SHA is never recorded, and an amend with no close writes nothing.
      `DEV-RULES.ARC` § Amend scope permits a same-concern fixup of an unpushed commit, and the refusal sends a session
      to plain `git commit --amend` for it, 21 times in the wrapper's log for the five months before 2026-10-13. So
      admitting an amend of an unpushed commit is this change's to build, with those two conditions
      (`interlock-release-refinement`'s inbound entry `8d5686fc`). Cases the attribution misses are part 2's
      (`unit-scoped-review`'s entry `e965717d`), among them a rewrite that writes a new author line (`history-policy`'s
      inbound entry `81eba7e1`), an amend after the unit's last task has closed, an amend in the same second as its
      commit, commits of two tasks that share an author line, and a commit whose copy key could not be computed.
    - **Push checks and target.** The push wrapper refuses a push from the protected base (`checkBranchProtection`), a
      detached `HEAD`, a rebase in progress and a branch behind or diverged from its remote, each with a remedy, and
      supplies `origin`, the branch and `-u` on a first push. Git rejects some of these later; the workflow spells out
      the rest.
    - **An allow rule that admits no bypass flag:** no home. No hook can refuse `--no-verify`, which skips the hooks
      themselves, and a harness's prefix rule on `git commit` admits the flag. It rests on the rule against it, on a
      harness's own review where one is on, and on the merge gate only where a project's required checks cover what the
      commit skipped: an Errand's merge proceeds when no check is required (`run-errand.md`).
- **Which is proportionate.** The wrappers as they are do not pass: nothing reads the audit log, the interlock check has
  never refused and cannot witness an approval, and the opt-in means a level is consulted somewhere else anyway. None
  staying looked like the least machinery and is not. The handlers stay under every answer, because delivery's
  review-fix code commits and pushes through them (`runReleaseCommit`, with a path-limited commit, and
  `runReleasePush`). What goes is their command-line face, and in exchange the model needs a call before an Errand's
  commit, a path check and a proof of the increment's commits in `arc task close`, and changes to two hooks that would
  bind every person's commits and pushes, with the allow rule and the admission before the commit left without a home.
  The streamlined command keeps those in one place, before the act, binding only a session's path, and is the only
  answer under which a harness with no automatic approval runs a level above `task` unprompted on a rule that admits no
  bypass. Its cost is a command that still runs Git and a rule a person allows once.
- **What the wrappers do today.** Where a person has allowed them in the harness they run without its per-call prompt: a
  setup workflow installs that rule and has the person watch one call, a per-machine marker records it, and an opt-in
  with the interlock settings routes a workflow's commits and pushes to them (`resolveReleaseRouting`). They check that
  the configured interlock covers the call (`checkInterlock`), which reads configuration and not whether a person
  approved. They refuse flags (`COMMIT_DESTRUCTIVE_FLAGS`, `PUSH_DESTRUCTIVE_FLAGS`), check the message before Git runs,
  refuse a commit on the protected base, and refuse when the configured hooks directory is missing
  (`resolveHooksPathVerdict`). With `--close` they admit a task close before the commit and close the tasks once it
  lands. They write an audit log that no production code reads, one file per identity in each checkout
  (`resolveAuditLogPath`), so a worktree's log goes when the worktree does; `arc sync` writes to the same file
  (`sync-audit.ts`).
- **What the refusals caught,** in this project's own use since May: 70 refusals in about 3,100 wrapped commits and
  pushes in the primary checkout's log. A hook or Git itself would have caught 59: 34 messages the `commit-msg` hook
  also refuses, later, after `pre-commit` has run; 4 commits on the protected base, which `pre-commit` refuses; and 21
  `--amend`, which Git rejects at the next push once the commit was pushed. All 21 date from before the wrapper stopped
  refusing every amend (`11698042d6`, 2026-10-13), and the log shows no amend since, refused or made. Ten were the
  wrapper's own admission checks: 5 for more than one active unit, 4 push prechecks and 1 argument mismatch. One, a
  `--force-with-lease`, came a minute after one of those amends, on a branch pushed ten minutes earlier: the log's one
  attempt to rewrite pushed history. No hook would have stopped it, since `pre-push` only warns, and GitHub's branch
  rules for this repository cover the base branch alone; whether a harness's own review would have is not known. The
  interlock check never refused, and could not have, since every call ran at the widest setting; `--no-verify` and
  `--force` were never passed; and the missing-hooks refusal writes no log entry, so its count is unknown. The log is
  one person's, on one machine, already opted in: it says nothing about a new install on a harness's default settings.
- **Harness defaults, from each vendor's documentation.** Automatic approval is the default in two of these, one of them
  only by report, and a setting a person turns on in two more, so the premise that it is now standard is partly
  confirmed. Claude Code starts a new session in a mode where a classifier approves routine commands, and Cursor's
  desktop agent is reported to for new users (not re-verified). Copilot CLI asks by default and has a model-assisted
  mode a person turns on. Codex has automatic review as a setting; its page says the default sandbox keeps `.git`
  read-only and the network off, which could not be tested here. Gemini CLI asked by default, and its page says the
  product has been replaced. Where no classifier is on, what replaces the wrapper's allow rule is a prefix rule on `git
  commit` and `git push`, which also admits `--no-verify` and `--force`.
- **Size and records.** By literal mention of the two commands, their three class tags and `releaseRouting`, the
  wrappers are in 20 shipped Markdown files, 31 source files and 46 test files, and delivery's review-fix code calls the
  handlers directly (`runReleaseCommit`, `runReleasePush`), which `review-orchestration-right-sizing` leaves as they
  are. Streamlining the wrappers reverses ADR-017's decision, so that record is superseded, and ADR-018 with it, its
  trigger-set values carried forward into the record that replaces both (§ Interlock composition).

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
  head (§ Errands) the ask opens by saying so, from review's own state, and takes the person's answer that none is
  needed before the merge's. A confirmation owed as well is asked between the two (`draft-merge-confirmation.md`). A
  riding finding leads the same ask once `errand-review-release` lands (`draft-errand-review-release.md`).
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
  command lands before the autonomy log exists is settled between the two units.
- **Audience-separated output.** Every boundary result separates what enters the conversation from what does not: a
  `report` — precomposed, the only part the agent relays, verbatim, and empty when there is nothing to say; a
  `continuation` — the agent's next action, never relayed; and the `record` — written to the autonomy log and the
  grant, never relayed. Workflows say "relay the report; never echo the rest". Literal models otherwise paste whole
  command results back in dense blocks, and every agent otherwise spends judgment deciding what to say. ARC's
  `recommendedPromptText`, `dispositionReportText`, and `locusGuidance` fields are this pattern applied ad hoc; the
  general contract for every command belongs to `cli-output-contract`.
- **The reading guide** follows `comprehension-preservation`'s split between orientation for the reader and the
  audit record — the audit record stays complete; the report orients.
- **One log, two entry types — the autonomy log.** Deviation entries (each in-span classification and soft
  deviation) and stop entries (level, boundary or break-out, whether it carried a decision, whether direction changed,
  any surprise) are both append-only per subject, so they share one log. The stop entries also show which stops
  ARC imposed that carried no decision: those are candidates to remove, and they seed evals. A stop the person chose
  is never a candidate.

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
  suspends the grant with a stop that carries the resume choice. A lowered ceiling lowers the effective level and says
  so; a later configuration change never silently enlarges the spend envelope, which holds the pass ceiling as it stood
  and, once `errand-review-release` lands, the bound on fix-read rounds (`draft-errand-review-release.md`). Reopening a
  work unit for a correction keeps the level; the reopen is itself an Owner stop.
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
- **Replay safety, and its limits:** each action records the identity of the grant it ran under and that grant's
  generation, so an effect stays traceable after its grant ends or is replaced; every resumed action first re-reads the
  current generation and whether the grant was revoked, and writes to the grant are version-checked. Each action carries
  its own identity, bound to that generation, so the grant stays usable for the next distinct action while a replay of
  one is recognized; it also records its kind, its exact target where one exists and the boundary result that admitted
  it. For an act one of ARC's own verbs performs, a repeated or concurrent call in one store either proves the action
  already landed or refuses. Some windows are outside what ARC can witness, and a re-read has the same window, so each
  is a stated limit and adds no stop. An act launched outside its admitting verb: `arc review local prepare` answers
  `launch-review` for a pending look as for a new one (`prepareLocalReview`), and the CLI cannot know whether the
  evaluator ran. A session that loses its wait on a launched review, at a compaction or a session end, launches it again
  and can spend one more evaluator run, as happens today with no grant. That closes when ARC launches the evaluator
  itself (`review-evaluator-launch`, whose inbound entry `2ab1e147` covers a result lost with its session). Another
  clone: the store's writes are checked within one clone, and review's pending state stays in the clone that admitted
  it, a limit `review-orchestration-right-sizing`'s spec states for itself. So two clones at work on one subject at once
  can run a pending look again or publish past it, and a second clone acts on a grant until its next sync shows a
  revocation. Both need one person running one subject on two machines at once; the first closes with pending state the
  store syncs, a storage decision that spec names, and the second by revoking where the run is. An act already admitted:
  a revocation stops the next act, never one a command has already admitted. The window is that command's own call to
  the host, seconds long, and the loss is that one act, one review run or a merge given ahead that lands and is undone
  by a revert.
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
  its named entries, and a plan ask carries the text in the question it ends with (§ Errands). `implementation` is
  outside the tier. Its two reads run on review's terms (`review-orchestration-right-sizing`, D2.5), so the level shows
  those terms when it is set, or at the unit's start when a default seeds it, and takes no confirmation.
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
  memory vouches for it, so no advance word covers it. After a compaction the session resumes only on a ready audit,
  and then asks the boundary verb what the grant permits; it never resumes on a remembered instruction, which
  `session-recover.md` already refuses after a stop. The grant and the open span's autonomy-log entries are in the
  recovery and session-start load sets, bounded by the open span, and the audit may read them as durable anchors, so
  fewer audits should stop. The loss: an unattended run that meets a recovery stop waits for the person, and the
  autonomy log counts how often.
- **Cost.** One grant for each live subject, and one autonomy log beside it. A boundary verb reads its own subject's
  grant, status shows the current subject's level from it, and the recovery and session-start load sets take the grant
  and the open span's entries only, so that work grows with the open span and ends with it. A finished unit's or a
  closed Errand's grant and log are read by no command that runs at session start, in status or in a projection refresh,
  so none of that work grows with finished work. `save` and `sync` are different, and this is what grows. A live
  subject's grant and log are kept with its own records, so a divergent sync of that subject reads them whole
  (`mergeGroupTree` reads every record of the group it merges): they grow with the subject's spans and are bounded by
  its life. A finished subject's grant and log are archived with it, so a divergent sync of that quarter's history reads
  one grant and one log more for each subject finished in the quarter (`readSyncHistoryQuarters`), bounded by the
  quarter, which adds to growth the archive already has (ADR-049). The log is one record for each subject and not one
  for each entry, so the number of records does not grow with entries. The spec fixes the storage form to hold that (the
  storage-register row) and tests both bounds, with the test that the commands of the first group do no more after more
  units finish. A grant held against an inbox entry is bounded by the entries approved and not yet opened (§ Errands).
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
  Errand's grant as `merge-ready`, since that grant hands over publication, as `merge-ready` does: a lower ceiling
  allows no Errand grant, and lowering it suspends a live one and leaves a pending entry's grant unusable at open. A
  personal default seeds new work units through `implementation` and never seeds the confirmed tier (§ The grant): above
  `implementation` it is a recommendation shown at the unit's start, and the person answers the confirmation for each
  unit. The default floor is `task`.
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
  ships as rule text. One more comes from the release wrappers' streamlining (`draft-interlock-release-refinement.md`, §
  The release wrappers, streamlined): the wrapper step leaves first-time setup ahead of the prerelease. Admitting an
  amend where state is in the store is part of the streamlining itself, with `interlock-release-refinement`. One more
  states the commit release where the agent acts on it: the commit waits for the person's answer, the checklist names
  the prompt's prefix, and `on-workflow` is defined where the release is described (project inbox `5f092303`).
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
  route.
- **The release of a granted Errand's review rounds,** as its own unit, `errand-review-release`, built right after part
  1 on `review-orchestration-right-sizing`'s landed code (`draft-errand-review-release.md`): the arm in the finding
  mutation guard, the reviewer's-grade policy, the riding finding with its mark, its readers and its settlement, and the
  bounds on review spend. It was part 1's until the arm was sized: with it, part 1 was forecast at 20 to 26 of the
  person's hours. The first success signal, a `determinate` Errand through its merge with no ask, is met in full only
  when this unit has landed, and part 1's spec states its own narrower criterion.
- **Part 2 — `task` through `implementation` for design units:** `draft-unit-scoped-review.md`.
- **Part 3 — `merge-ready` and above for design units:** `draft-merge-ready-and-design-delegation.md`.
- **Part 4 — relays,** in `execution-delegation-doctrine`: relay automation and assignment configuration.
- **A person's confirmation before merge is its own part,** `merge-confirmation`, still before the first public release
  (`draft-merge-confirmation.md`). Part 1's forecast passed the size marks at the cut, and the confirmation waits for
  `host-policy-evidence`, so inside part 1 it would have held part 1 open. Until it lands, a project that needs a second
  person's look before a merge uses the host's required review, which is one of the conditions of the merge given ahead.
- **What waits.** Only part 1, the first step of the merge given ahead and a person's confirmation before merge are
  planned before the first public release. A later part moves ahead of the release if the pace allows, and only then.
  Until part 2 lands, design units keep today's deferred review, granted by hand and with no record that survives a
  handoff, and one failing item with no fix in scope still ends a whole deferred range. In the same sample that hand
  grant already covered most task approvals: 8 of 104 design-unit replies were a task or phase approval. Approval when
  an Errand opens also waits for part 1, since it is the grant: shipped sooner as rule text it would amend the approval
  invariant twice, beside `review-orchestration-right-sizing`'s rewrite of the same text, and would live only in a
  session's memory, which recovery after a compaction refuses to act on. Until part 1 lands each Errand still asks at
  its change gate, which was 18 of the 53 Errand asks in the sample. Until `errand-review-release` lands a granted
  Errand still stops at each review round that has findings, and such a stop ends a merge given ahead unless the person
  repeats it there: up to about 4 in 10 granted Errands, from 19 of the 53 sampled asks being review rounds and from 67
  chains of fix reads in 176 Errands.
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
them; when a resume after a break needs a newly witnessed grant instead of the suspended one; whether a personal setting
may offer or recommend a grant for an Errand, since none may give one, with no configuration axis added unless behavior
at run time needs it; what movement of the Candidate or of route facts suspends a grant beyond its listed coordinates;
who witnesses the proof that a composition is the one an approval authorized; and how a direction given before
composition, the ordinary approval gate and the final integration authorization compose without one being counted as
another. Answered above: the grant is a record kind in the store (§ The grant); a break suspends the grant and its
answer says whether it resumes (§ The grant); a personal default only seeds a level (§ Layers and visibility); an effect
that needs no new decision follows the Approval-Gate Invariant's rule; and a direction given before composition reaches
only to the final interlock, never to the merge, as the invariant this one succeeds already says.

## Inbound Dispositions

| Entry                                               | Outcome                               | Where                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Part                                                |
| --------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `ac2e0b74`                                          | fold                                  | § Layers and visibility, § Scope Boundary                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | 1                                                   |
| `3e669547`                                          | fold, and an Errand                   | § The grant; the rule itself ships as an Errand, project inbox `efe54aa3`                                                                                                                                                                                                                                                                                                                                                                                                                                                             | 1                                                   |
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
| `5be733da`, from `lifecycle-advancement-provenance` | dismiss                               | Resolved by `18d77f0793`: `arc repoint-design spec-finalized --audited-draft-version` refuses a draft whose version changed after it was read                                                                                                                                                                                                                                                                                                                                                                                         | none                                                |
| `9e86d6d3`, from `lifecycle-advancement-provenance` | dismiss                               | Resolved by `bdd9aa8eb7`: activation gives the person the old branch's deletion command and does not run it                                                                                                                                                                                                                                                                                                                                                                                                                           | none                                                |
| `2c8605f8`, from `lifecycle-advancement-provenance` | errand                                | Project inbox, waiting on `delivery-rebuild-continuity`                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | none                                                |
| `95089e52`, from `lifecycle-advancement-provenance` | hold on `delivery-rebuild-continuity` | That unit's exclusion of host and checkpoint authorization is lifted for this entry alone                                                                                                                                                                                                                                                                                                                                                                                                                                             | none                                                |
| `46a444af`, from `lifecycle-advancement-provenance` | fold                                  | § Planning: the design approval's record                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | 3                                                   |
| `300b67e5`, from `interlock-release-refinement`     | dismiss                               | Delivered by `release-ceremony-commits`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | none                                                |
| `f9419077`, from `interlock-release-refinement`     | dismiss                               | `arc archive --pr-url --completed` writes the meta's final fields, and the footer check searches `completed` (`artifact-resolver.ts`)                                                                                                                                                                                                                                                                                                                                                                                                 | none                                                |
| `ea33a027`, from `interlock-release-refinement`     | dismiss                               | Planning records no longer move in commits, and `artifact-resolver.ts` searches `active`, `completed` and `backlog`                                                                                                                                                                                                                                                                                                                                                                                                                   | none                                                |
| `53a630db`, from `interlock-release-refinement`     | dismiss                               | `arc base merge` and the invariant's typed base reconcile; what remains is `history-policy`'s `90907993` and `5da076c5`                                                                                                                                                                                                                                                                                                                                                                                                               | none                                                |
| `18b2d70b`, from `interlock-release-refinement`     | errand, and held elsewhere            | Its first half is project inbox `fd27b14e`; the review report's closing question is in `review-orchestration-right-sizing`'s spec (D2.5)                                                                                                                                                                                                                                                                                                                                                                                              | none                                                |
| `3a397e71`, from `interlock-release-refinement`     | fold                                  | § Errands and § The grant are this model; its merge example is answered by the merge given ahead (`0af0ef83`)                                                                                                                                                                                                                                                                                                                                                                                                                         | 1                                                   |
| `9a54f1da`, from `interlock-release-refinement`     | fold                                  | `draft-unit-scoped-review.md`, § Tasks inside a span: park, don't halt, for a gate stop as for a break-out                                                                                                                                                                                                                                                                                                                                                                                                                            | 2                                                   |
| `b1e202b0`, from `interlock-release-refinement`     | fold                                  | § The commit boundary; `draft-interlock-release-refinement.md`, § The release wrappers, streamlined                                                                                                                                                                                                                                                                                                                                                                                                                                   | its own change                                      |
| `4a976e1f`, from `interlock-release-refinement`     | fold, in part                         | § The grant answers its token handshake. Branch deletion is the lifecycle verbs' and the person's (`bdd9aa8eb7`), and no shipped workflow or method calls `gh api`. Its direct-commands note is in project inbox `f8d88b26`                                                                                                                                                                                                                                                                                                           | 1                                                   |
| `53761bc9`, from `interlock-release-refinement`     | fold, and a hold on a neighbor        | Its gates and provenance are this model; its coverage boundary is held on `execution-delegation-doctrine`                                                                                                                                                                                                                                                                                                                                                                                                                             | 1                                                   |
| `2888a04b`, from `interlock-release-refinement`     | errand                                | Merged into project inbox `fd27b14e`. Its audit of one-answer asks is in `f8d88b26`, with the two of its six results that may still lack a next step; the other four now carry a remedy (`checkpointAmbiguousBaseRemedy`)                                                                                                                                                                                                                                                                                                             | none                                                |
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
| `errand-autonomous-advance`        | Durable provenance without storage coupling    | carried                     | § The grant: binding, replay safety                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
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

## A Unit Narrowed

`interlock-release-refinement` is kept under a rewritten purpose (`cohort-approval-flow-refinement.md`), so its draft is
not folded here and abandoned as the two above were. Its old sections describe routing it no longer refines. This table
places each of them, so that nothing the unit held is dropped unsaid; its inbound entries are placed in § Inbound
Dispositions. An independent reader compared the table with that unit's old draft twice. The first read found ten items
unplaced and eight rows incomplete or wrong, and led to a scope call. The second, after it, found six items unplaced and
seven rows incomplete, nearly all a statement about today's code, or about what a cut loses, put too widely or too
narrowly. The rows below carry both sets of corrections.

| Section                                                               | Outcome                                | Where it is now, or what is lost                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --------------------------------------------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Purpose, state and origin                                             | rewritten; the single home is not kept | The purpose is the one approved for the streamlining, with the check of approval before a commit. The origin's aim, one place that answers where interlock work stands, is not kept: the commit boundary is § The commit boundary and the release wrappers and that unit's entries `35dda44c` and `9473b395`, the level and where it shows are this draft's, and the settings' values are `customization-arch-realign`'s. This table is the map                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Problem / Motivation                                                  | reworked there; in part folded here    | One approval for a unit of work, covering the work and its commit, is § What a stop hands the Owner (the ask names the work, the commit action and where the run goes next); how much work a unit is, is the level. Routing by the opt-in and the interlock mode goes with the opt-in and the tags. Its two shipped commits are in Shipped Landscape, and its three remaining items are the rows on wrapper routing, the tag sweep and the provenance gap                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Shipped Landscape                                                     | reworked there                         | A history of the wrappers. That unit's planning rewrites it, and its build rewrites `strategy-interlock-release-wrappers.md`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Extend wrapper routing to off-workflow incidental commits             | reworked there; one part a cut         | With one always-on command the question becomes which commits use it: a workflow's, an off-workflow incidental one, a person's own fixup. That unit settles it, and its entry `b9b19a51` asks it whole. The rewrite of `strategy-interlock-release-wrappers.md` there carries the cross-reference to the invariant and the statement of what a harness's bypass mode changes, and the task loop's incidental-commit text, with its worked example, is rewritten there too. The old draft meant to keep the wrappers' audit and to keep the tags as documentation; neither is kept, and both are cuts in § The commit boundary and the release wrappers, with what each loses. `releaseRouting` is cut, so folding its three keys into two, or adding a fourth, is moot, and so is a migration path while the streamlining lands before the first public release: no reader is kept for it, since unpublished contracts change in place until then, and after that release its removal follows the compatibility rule in force (§ The commit boundary and the release wrappers). That the wrapper leaves the person's approval in force has shipped as rule text (`DEV-RULES.ARC` § Review-Increment Invariant). The old draft's order, the approval check with or before wider use of the wrapper, is met: that unit builds the check with the always-on command. The audit that prompted the section, of one commit made with plain `git` where the rules allowed it, is history, and the migration it led to is replaced by the one command                                                                                                                                                                                                         |
| Approval-provenance gap on direct `arc-commit` invocations            | stays there; folded here under a grant | The check stays with that unit and is in its purpose: where a commit waits on a person's approval, the commit command refuses it until the call carries their answer (its entry `9473b395`; § The commit boundary and the release wrappers). It is built with the always-on command and reaches the commits made through it; which commits must use the command is that unit's entry `b9b19a51`, and one made with plain `git` is outside the check. Nothing checks it today, since `checkInterlock` reads configuration only. This model says where a commit waits and what records the answer, and under a grant the command refuses when the grant is missing, stale or suspended and each act records the grant it ran under (§ The grant). Which evidence counts: the acceptance of the stop for a task's or an Errand's commit, and the answer to its own ask for an off-workflow commit (`DEV-RULES.ARC` § Commit Discipline, implied-approval scope), while a ceremony's commit follows from the decision that started it. Of the three text fixes the old draft asked for, the always-loaded brief and rules now say that an approval gate precedes a commit, wrapped or raw, with one bounded exception at integration (`AGENT-BRIEF.ARC`, `DEV-RULES.ARC` § Review-Increment Invariant). The task loop's line that the commit waits for the person's answer, and the commit skill's naming of the slip, go to an Errand (project inbox `5f092303`); staging is not part of the slip, since it commits nothing and is undone in one command. The third, a guardrail in the harness instruction files, is not added: its sentence, that the wrapper does not bypass the person's approval gate, has shipped in the rules every session loads |
| Class-tag fire-site admonition sweep                                  | moot, a cut                            | The tags go, so no fire site is left to mark. What the admonition told the agent at a fire site, which approval releases this commit or push and what to do there, comes from the command once the streamlining lands: it answers continue or stop before the commit and refuses one that still waits on the person (§ The commit boundary and the release wrappers). Until then the workflows not yet swept keep the unmarked form, as now, and no interim sweep is made                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Pre-report checklist prefix verification                              | folded here; the interim to an Errand  | § What a stop hands the Owner: the CLI composes the ask to fit the recommendation, so no prefix is chosen by hand, and part 2 builds that for the task loop (§ Staging). Until then the prefix is chosen by hand, and the checklist item the old draft asked for is in the Errand (project inbox `5f092303`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Commit-interlock inclusive semantic; push and commit naming asymmetry | shipped; one line to an Errand         | ADR-018 answers both halves: the three interlocks share one ladder of trigger sets, each value widening the one before it, so `on-workflow` extends `on-task-approval` and the push values, `manual`, `on-sync` and `on-workflow`, follow the same pattern (`PushInterlock`). `strategy-session-operations.md` says so where it lists the values. Its § Commit-Interlock Release, the subsection the agent had read, still opens with `on-task-approval` alone; a defining opener there and the cross-reference from `DEV-RULES.ARC` are in the Errand (project inbox `5f092303`). The one-line comparison with the push setting that the old draft also asked for is moot, since there is no asymmetry left to name. How many values the settings need, and what they are called, stay `customization-arch-realign`'s (its open question (e))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Orientation surface for non-`manual` interlock modes                  | not built                              | It would add a line at session start naming the active commit and push settings when they are not `manual`, the most visible reminder at the moment an ask is composed. The old draft held it as a maybe, to decide once the settings' place in the session-init result had settled in use. The agent receives both settings there already (`commit.interlock` and `push.interlock`), which was the old draft's starting point, and `DEV-RULES.ARC` § Commit Discipline tells it to pick the prompt's prefix from them. Lost: that reminder, for the agent and for a person. The slip it guarded against, a prefix chosen by hand, is covered by the checklist item in the Errand (project inbox `5f092303`) until part 2, when the CLI composes the ask. At orientation this model shows the level (§ Layers and visibility), which is a different signal                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Cross-Plan Coordination                                               | placed; one pointer to repoint         | How many values the settings need, and their names, stay with `customization-arch-realign`, and the agreement between the two units holds as that draft records it: whichever lands first, the other takes up the result. First-class approval provenance is the grant, for what a person decides in advance (§ The grant), and the stop's acceptance the commit command records, for an approval with no grant. The deduplication principle is `instruction-optimization`'s own; its bearing here, the operating rule in the always-loaded files and the rationale in the strategy, applies to that unit's rewrite as to any change that places guidance (`strategy-session-operations`). `documentation-surface-routing`'s draft still leaves the task-interlock bypass concern, and a joint decision on a guardrail in the harness instruction files, with this unit. The concern stays with it, as the check above; no guardrail is added to the harness files, so the joint decision falls away; and the pointer is repointed with the others (`cohort-approval-flow-refinement.md`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Sequencing, Status and Provenance                                     | reworked there                         | Replaced by `cohort-approval-flow-refinement.md`'s order and by that unit's planning. The agreement with `customization-arch-realign` on order is in the row above. The old draft's account of where its items came from stays in that unit's draft until its planning rewrites it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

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
