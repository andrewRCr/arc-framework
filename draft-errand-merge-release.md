# Draft: Errand Merge Release

- **Origin:** extracted from `autonomy-levels` on 2026-12-23. `spec-autonomy-levels.md` holds the model this unit
  serves.
- **Cohort:** `approval-flow-refinement`
- **Purpose:** Let a person give an Errand's merge approval ahead of time, at its change gate, with the CLI checking the
  conditions at the exact head before it merges.

## Planning Continuity

- **Readiness:** maturing. The design is settled in § The merge given ahead but for one question on the overlap
  condition, and the rest is detail for the spec.
- **Resolved:** the word is given at the change gate and written to the Errand's record; the conditions; a failed
  condition brings today's merge ask; the check that precedes switching it on; it needs no grant.
- **Open:** one question, from `autonomy-levels`' draft review (inbound entry `b3c7b3a7`): what the overlap read must
  establish before a merge given ahead can rest on it. The read is advisory today and can report no overlap without
  having looked.
- **Next:** create-spec once `review-orchestration-right-sizing` lands, since that work rewrites the Errand's landing
  path.

## Problem / Motivation

Under `branch.protection: full` an Errand asks the person twice, at its change gate and at its merge. In this project's
record the second answer changed nothing: all 72 merge asks were answered yes (§ The merge given ahead, what it rests
on). The merge still has to be the person's own decision. What can change is when they give it.

## Success Signal

- An Errand whose change gate carried the word merges with no further ask when every condition holds at its exact head,
  and the merge records the word and the evidence for each condition.
- A failed condition brings today's merge ask, with the condition named.
- Before it is switched on, the built check gives the same verdicts on the 70 recorded merges as the replay did, with no
  later fault among the ones it passes.

## The merge given ahead

The merge approval is the person's, and they may give it before the head exists. A host's auto-merge is the familiar
form of it. The first step, at an Errand's change gate, is this unit's to build. The second, at a queue's approval,
lands with `autonomy-levels`' part 1 (`spec-autonomy-levels.md`, D3.11) under the same decision record (§ The decision
record). If this unit has not landed when that work reaches the second step, the step moves here as this unit's last
task.

- **At the change gate, for one Errand.** The ask a person already answers offers it and says that it may be the last
  ask for that Errand. The session offers it only where the change already passes the path and size conditions. It needs
  no grant, so it works at every level and in today's flow, under `branch.protection: full`. The word is written to the
  Errand's record by a verb when it is given and is never carried in the session's memory, so a compaction can neither
  lose it into a merge nor invent it. Any later ask in the run ends it unless the person repeats it there: a findings
  ask can carry it for after the fixes. The same verb writes each such reply before the run goes on, and a look with
  findings that no reply names fails the conditions below.
- **The conditions, checked by the CLI at the exact head.** A code review settled at that head with no finding open, as
  review itself answers for that head from the looks it credits with coverage (`spec-autonomy-levels.md`, D3.10): never
  the session's statement, never a recorded outcome alone, and never the obligation's state, which reads settled when
  review is switched off (`readErrandRoutedObligation`); required checks green; no conflict with the base; no review the
  host requires missing; no file in the paths the project names; at most the size the project sets, 400 changed lines to
  start; those paths, that size and the merge method each as the ask showed it when the word was first given; and an
  overlap read of other in-flight work that is complete and clean (`detectForeignArtifactOverlap`;
  `spec-autonomy-levels.md`, § Prerequisites and D3.9). What makes that read complete is open (§ Planning Continuity),
  and the rule it must meet is positive evidence: for every other in-flight work item, at every tip this clone can see
  for it, a path read that loses nothing, all on one observation. Anything the read cannot show fails the condition, and
  movement after the last observation is stated as a limit. The read rests on the repairs to today's overlap read
  (project inbox `eaf24b5e`): this step is switched on only after they land, and this unit's spec takes them if they
  have not. While review is still open, or a wait for checks has ended with them unfinished, or the host cannot be read,
  the word given ahead stands and no ask comes. A stop ends it (`spec-autonomy-levels.md`, D2.7 and D3.11). Any other
  failure brings today's merge ask, with the condition named. `merge-confirmation` adds one more condition when it
  lands: no confirmation owed (`draft-merge-confirmation.md`). Each merge made this way records the word it relied on
  and the evidence for each condition.
- **Stopping it.** The person withdraws the word at any time, which stops the next merge and never one the merge command
  has already admitted (`spec-autonomy-levels.md`, D2.11), and a suspended grant releases nothing, which is how a hold
  on a project's merges applies.
- **What it rests on.** From 2026-12-02 to 2026-12-23 this project's Errand runner asked for 72 merges over 70 pull
  requests, and every answer was yes. No run of CI on the base branch failed after them, and no later fault has been
  traced to one (counted from the runner's session log, the host and the base branch's CI runs). Replayed over those 70
  with the thresholds fixed first, the conditions pass 43: the paths stop 23, size 3 more, and a question asked in the
  run 1 more. All 43 have a clean last look recorded at the exact merged head, the last found being pull request #1599's
  complete hosted look in the store's archive for the quarter, and all 43 merged without conflict. Not covered: the
  overlap condition, which reads other checkouts as they stand at the merge and cannot be replayed from records; a fault
  only the nightly Windows and macOS run finds, and a change that is wrong yet passes its review and checks, which the
  merge ask does not catch today either.
- **Before it is switched on,** the built check gives the same verdicts on those 70 from the records, with no later
  fault among the ones it passes. The replay is rerun weekly as merges are added, and the review condition is tested
  again on `review-orchestration-right-sizing`'s records.
- **Not built: one answer for a list of merges.** The project manager counts the first 30 merges where the word could
  have been given, with the reason for each that fell back to an ask. The list is built if at least a third fell back
  and they tend to wait in groups. Lost until then: each fallback takes its own ask, as today. The count reads merges
  made after this unit lands, so the question is held outside it, as capture `41e9d70b`.
- **Cost.** One field on an Errand's record, read at its merge, and one check over one head's review state, checks and
  diff. Both are bounded by the one Errand, and nothing is added to session start, status or a projection refresh.

## The decision record

One record, written with this unit's build, amends `DEV-RULES.ARC` § Merge authority and the exact-head sentence of
§ Review-Increment Invariant, with `strategy-integration` § Terminal Integration Authority. A merge still takes the
person's explicit approval, which they may give ahead for one Errand or for a `determinate` list, under conditions
the CLI checks at the exact head. The record keeps the invariant's point, that a merge approval is never inferred,
and says why the conditions are the CLI's to check and never the session's to judge. It covers both steps. Other
text says the integration interlock always stops and is read against the record when it is written: the
always-loaded brief's vocabulary line, `run-errand`'s integration interlock, `DEV-RULES.ARC` § Scaled Process and
the cohort record's floor.

## Repaired in review, not read again

`autonomy-levels`' draft review repaired these passages after its last independent read of them, so this unit's
readiness review is the first to read the repairs. The most serious comes first.

- **The overlap condition** (critical). An unsettled probe can hold a real overlap that a clean merge does not expose,
  so a merge given ahead passes only on a read that is complete and clean, and what completes the read is open (§
  Planning Continuity). The replay cannot cover this condition, and § The merge given ahead says so.
- **What counts as a settled review** (major). A recorded clean look at the exact head can carry no coverage, so the
  condition reads review's own answer, from the looks it credits.
- **Withdrawing the word** (major). It stops the next merge, and never one the merge command has already admitted.
- **The 43rd replayed merge** (minor). Its clean look is named: pull request #1599's.

## Scope Boundary (Won't Do)

- No level and no agent supplies a merge approval. This unit lets a person give theirs early, and nothing else.
- Errands only, under `branch.protection: full`. A design unit's merge is unchanged, and under `partial` an Errand is a
  direct commit on the base branch, with no merge to approve (`run-errand`, § Ship — partial protection).
- One answer for a list of merges is not this unit's to build: the count that decides it reads merges made after this
  unit lands (capture `41e9d70b`).
- The second step, the word at a queue's approval for a `determinate` list, is built with `autonomy-levels`' grant. It
  moves here only as the fallback § The merge given ahead states.

## Left to the Spec

- the verb that writes the word, and where the Errand's record holds it;
- the names and defaults of the path and size settings;
- how the change-gate ask is composed, and how a later ask carries the word or ends it;
- how the merge command reads the review state from the store;
- the test that replays the 70 recorded merges.
