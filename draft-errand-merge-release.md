# Draft: Errand Merge Release

- **Origin:** extracted from `autonomy-levels` on 2026-12-23. `spec-autonomy-levels.md` holds the model this unit
  serves.
- **Cohort:** `approval-flow-refinement`
- **Purpose:** Let a person give an Errand's merge approval ahead of time, at its change gate, with the CLI checking the
  conditions at the exact head before it merges.

## Planning Continuity

- **Readiness:** maturing. The direction is settled. A review of the draft returned two places to shaping: how the word
  is recorded, and the rule for what ends it.
- **Resolved:** the word is given at the change gate, and again at a findings ask, the author check's ask and a later
  change gate, offered each time and never assumed; the conditions, with what the review and overlap conditions read; a
  failed condition brings today's merge ask; the three limits it states; it needs no grant; the check that precedes
  switching it on, as § Success Signal now words it.
- **Open:** what a word binds to and who witnesses it; where the word lives; how an ending is made durable; one rule for
  what ends it, covering a findings ask that carries a ceiling choice, a release stop, a hold, and a change gate that
  follows another stop; the base branch and the host's merge policy among what the word names. § The merge given ahead
  and § The decision record still read as they did before that review, and its corrections wait for the rewrite
  (`notes-errand-merge-release.md`, § Review history).
- **Next:** shaping over those two places, then readiness, then a fresh review.

## Problem / Motivation

Under `branch.protection: full` an Errand asks the person twice, at its change gate and at its merge. In this project's
record the second answer changed nothing: all 72 merge asks were answered yes (§ The merge given ahead, what it rests
on). The merge still has to be the person's own decision. What can change is when they give it.

## Success Signal

- An Errand whose change gate carried the word merges with no further ask when every condition holds at its exact head,
  and the merge records the word and the evidence for each condition.
- A failed condition brings today's merge ask, with the condition named.
- Before it is switched on, the built check gives the replay's verdicts on the 70 recorded merges for every condition
  but review, and the same verdicts as an independent reading of the records on at least ten Errands reviewed since
  review began recording launches (#1664), most of them by a local source and at least three with findings. No later
  fault is found among the merges it passes in either set.

## The merge given ahead

The merge approval is the person's, and they may give it before the head exists. A host's auto-merge is the familiar
form of it. The first step, at an Errand's change gate, is this unit's to build. The second, at a queue's approval,
lands with `autonomy-levels`' part 1 (`spec-autonomy-levels.md`, D3.11) under the same decision record (§ The decision
record). If this unit has not landed when that work reaches the second step, the step moves here as this unit's last
task.

- **At the change gate, for one Errand.** The ask a person already answers offers it and says that it may be the last
  ask for that Errand. The session offers it only where the change already passes the path and size conditions. It needs
  no grant, so it works in today's flow, under `branch.protection: full`. An Errand that has had a grant is offered none
  there (`spec-autonomy-levels.md`, D3.11). The word is written to the Errand's record by a verb when it is given, with
  the head committed from that gate, and is never carried in the session's memory, so a compaction can neither lose it
  into a merge nor invent it.
- **What the word covers.** What the person approved, and nothing else: the change committed from the gate where they
  gave it, the fixes of an ask whose answer gave it again, and base merges that leave that change as it was. Three asks
  offer it again, each one where the person approves a change to the change: a findings ask, the author check's ask, and
  a later change gate, which gives a fresh one for the change as it then stands. An ask for fixes says what giving it
  there costs: the person has seen the proposed fixes and not the fixed change, which a read covers before any merge.
  The word is offered each time and never assumed, so an answer that withholds it ends it. A look with findings ends
  nothing in itself, so a round that asks the person nothing, which `errand-review-release` builds, is no stop here.
- **What ends it.** Any other stop ends it for good, and the merge then takes its own ask: in `run-errand` those are a
  ceiling choice, a base conflict resolved by hand and a direction on a host's review. Repeating the word at those is
  cut. What is lost is that the merge is asked for after one of them, as today; none of the 43 replayed merges met a
  base conflict. No unit takes it up. It is reopened if the count of the first 30 merges shows those fallbacks matter
  (capture `41e9d70b`), which the project manager measures.
- **Why not end it at every stop.** `autonomy-levels` ends a merge given with a queue's approval at any stop, a findings
  ask included (`spec-autonomy-levels.md`, D3.11), and a log holds every ask there. Here that rule would leave the word
  seldom reaching a merge, because a local review's first look usually finds something. Among this project's archived
  Errands whose first look ended between 2026-12-02 and 2026-12-24, 71 of 82 first looks by a local source had findings,
  against 9 of 119 by the hosted one (counted from review's stored outcomes). The author check adds its own round: 28 of
  the 224 Errands merged from 2026-12-02 to 2026-12-29 carry a code-review fix commit that names no disposition set, the
  form the author check's fixes take (`code-review`, § Author check; counted from the base branch's history).
- **How the merge command knows.** It checks the word's reach itself and takes no statement from the session. The
  Errand's record holds the head each word was given for. Review's records hold each approved disposition set with its
  approver (`DispositionApprovalSchema`) and the heads its fixes started from and produced
  (`ErrandReviewFixResponseSchema`), and a word given again at a findings ask is recorded against that set. The author
  check's ask and a change gate leave no review record, so there the verb writes the word, as at the first gate. Every
  step from a word's head to the head that would merge is then the fixes of an approved set that carries the word, or a
  base merge with no conflict, and a step the merge command cannot account for ends the word. Nothing is written before
  an ask is shown, and nothing has to be: an unanswered findings ask already holds the merge, as does an approved fix
  not yet recorded as made (`readActReviewClosure`).
- **The conditions, checked by the CLI at the exact head.** A code review settled at that head with no finding open, as
  review itself answers for that head (`readActReviewClosure`, which `createErrandMergeDependencies` calls before every
  Errand merge): a look it credits with complete coverage of what would land (`spec-autonomy-levels.md`, D3.10). The
  merge's own refusal is not that answer: it does not come where review is switched off, where an accepted stop holds,
  or where the store keeps no state off the branch, and none of those is a settled review, so each brings the merge ask.
  The condition never takes the session's statement, a recorded outcome alone, or the obligation's state, which reads
  settled when review is switched off (`readErrandRoutedObligation`). The others: required checks green; no conflict
  with the base; no review the host requires missing; no file in the paths the project names; at most the size the
  project sets, 400 changed lines to start; those paths, that size and the merge method each as the ask showed it when
  the word was first given; this step turned on; and an overlap read of other in-flight work that is complete and clean
  (below). While review is still open, or a wait for checks has ended with them unfinished, or the host or the remote
  cannot be read, the word given ahead stands and no ask comes. Any other failure brings today's merge ask, with the
  condition named. `merge-confirmation` adds one more condition when it lands: no confirmation owed
  (`draft-merge-confirmation.md`). Each merge made this way records the word it relied on and the evidence for each
  condition.
- **The overlap read.** It passes only on positive evidence: for every other in-flight work item, at every tip this
  clone can see for it, a path read that loses nothing, all on one observation (`detectForeignArtifactOverlap`;
  `spec-autonomy-levels.md`, § Prerequisites and D3.9). It opens by fetching what it reads, since today's inventory is
  derived without a fetch (`deriveStoreInFlight`) and the advisory read reports it as reachable all the same
  (`runStoreErrandOverlap`). Parked work is not in flight for this condition: nobody is deciding its order, and it meets
  whatever landed when it resumes. The read names what it left out on that ground, where today it drops a parked entry
  without listing it (`detectForeignArtifactOverlap`). A matched path fails the condition, and so does anything else the
  read cannot show. Two limits stay open. Work on another machine that has not been pushed is outside any read from this
  clone, and movement after the last observation is outside any read at all, since a later read leaves its own window.
  In both the Errand lands over a path another work item also changed, and that item meets the change when it next takes
  in the base. The first takes unpushed work on the same paths on two machines; the second takes a push to another work
  item's branch in the seconds between the read and the host's merge. Nothing closes either. The read rests on the
  repairs to today's overlap read (project inbox `eaf24b5e`): this step is switched on only after they land, and this
  unit's spec takes them if they have not.
- **Stopping it.** The person withdraws the word at any time, which stops the next merge and never one the merge command
  has already admitted (`spec-autonomy-levels.md`, D2.11). A project holds every merge given ahead by turning this step
  off: while it is off, each merge takes its own ask. The setting is one a person can change without a merge to the base
  branch. The second step is held through its grant, which releases nothing while it is suspended
  (`spec-autonomy-levels.md`, D2.3); this step has no grant, so the setting is its hold.
- **A limit: an ask that review does not record and that changes nothing.** Each limit here lies outside what the merge
  command can read, so it adds no check. This one is the author check's ask where no fix follows, and the report of a
  review run that was never recorded (`code-review`). If the answer withholds the word, the session withdraws it; if the
  session ends first, the word stands. What is lost is a merge that goes through past an answer the person still owed,
  on a head that a recorded look has since read clean. A record of every ask shown would close it, and `autonomy-levels`
  builds one for a granted run only.
- **A limit: an older build.** It knows no word, so its asks leave one standing. An ask there that led to a commit ends
  the word like any other step the merge command cannot account for, so what remains is an ask that changed nothing.
  That takes one Errand worked on two versions of ARC in one run, and only updating the older one closes it. Do not run
  the Errand on an older build while the word stands (`spec-autonomy-levels.md`, § Rollout and compatibility).
- **A limit: a conversation on the pull request.** The host's own rules hold what the host blocks: a failing required
  check, a review it requires, a conversation the repository requires resolved. A conversation it does not require
  resolved is not a condition, where today's merge ask has the person look. What is lost is a comment merged past
  unread, and the repository's own rule closes it.
- **What it rests on.** From 2026-12-02 to 2026-12-23 this project's Errand runner asked for 72 merges over 70 pull
  requests, and every answer was yes. No run of CI on the base branch failed after them, and no later fault has been
  traced to one (counted from the runner's session log, the host and the base branch's CI runs). Replayed over those 70
  with the thresholds fixed first, the conditions pass 43: the paths stop 23, size 3 more, and a question asked in the
  run 1 more. All 43 have a clean last look recorded at the exact merged head, the last found being pull request #1599's
  complete hosted look in the store's archive for the quarter, and all 43 merged without conflict. The replay took the
  word as given again wherever a fix was approved and did not look for a step the word would not cover, so it is run
  again under the rule as it stands here, and that run's verdicts are the ones the built check has to match. Not
  covered: the overlap condition, which reads other checkouts as they stand at the merge and cannot be replayed from
  records; a fault only the nightly Windows and macOS run finds, and a change that is wrong yet passes its review and
  checks, which the merge ask does not catch today either.
- **Before it is switched on,** the built check gives the same verdicts on those 70 from the records, with no later
  fault among the ones it passes. The replay is rerun weekly as merges are added, and the review condition is tested
  again on `review-orchestration-right-sizing`'s records and on Errands a local source reviewed, since a local look
  reads the head before any pull request exists. The first merge made this way also waits for a repair to how review
  records a result, which the project manager names when it lands.
- **Not built: one answer for a list of merges.** The project manager counts the first 30 merges where the word could
  have been given, with the reason for each that fell back to an ask. The list is built if at least a third fell back
  and they tend to wait in groups. Lost until then: each fallback takes its own ask, as today. The count reads merges
  made after this unit lands, so the question is held outside it, as capture `41e9d70b`.
- **Cost.** One field on an Errand's record, read at its merge; one check over one head's review state, checks and diff,
  and over the Errand's own review records; and the overlap read, which is the one `arc errand check` makes today
  (`runStoreErrandOverlap`) with a fetch before it, and grows with the work items in flight and their checkouts. All of
  it runs only in the merge command, for an Errand whose word stands, and nothing is added to session start, status or a
  projection refresh.

## The decision record

One record, ADR-055, written with this unit's build, amends `DEV-RULES.ARC` § Merge authority and the exact-head
sentence of § Review-Increment Invariant, with `strategy-integration` § Terminal Integration Authority. A merge still
takes the person's explicit approval, which they may give ahead for one Errand or for a `determinate` list, under
conditions the CLI checks at the exact head. The record keeps the invariant's point, that a merge approval is never
inferred, and says why the conditions are the CLI's to check and never the session's to judge. It covers both steps.
Other text says the integration interlock always stops and is read against the record when it is written: the
always-loaded brief's vocabulary line, `run-errand`'s integration interlock, `DEV-RULES.ARC` § Scaled Process and the
cohort record's floor.

That record is the ADR disposition of every decision in § The merge given ahead: a new ADR this unit delivers, which
covers what the word covers and what ends it, the conditions, how a hold applies and the three limits. The starting size
of 400 lines takes none, as a value a setting carries.

## Repaired in review, not read again

`autonomy-levels`' draft review repaired these passages after its last independent read of them, so this unit's
readiness review is the first to read the repairs. The most serious comes first.

- **The overlap condition** (critical). An unsettled probe can hold a real overlap that a clean merge does not expose,
  so a merge given ahead passes only on a read that is complete and clean. The replay cannot cover this condition, and
  § The merge given ahead says so.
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
- The word is given again only at the three asks § The merge given ahead names, and no record of the asks a session
  shows is built here.
- No read of a pull request's conversations is built.

## Inbound dispositions

| Entry                                            | Outcome | Fold location                                                                                                                      |
| ------------------------------------------------ | ------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `b3c7b3a7`, what the overlap read must establish | fold    | § The merge given ahead, the overlap read; the shortfalls it lists, § For the spec                                                 |
| `aa5a554c`, an older build's ask                 | fold    | § The merge given ahead, a limit: an older build                                                                                   |
| `c7e99aaa`, an ask waiting for its reply         | fold    | § The merge given ahead: what the word covers, what ends it, how the merge command knows; the ask no record holds, its first limit |

## For the spec

- the verb that writes the word, and where the Errand's record holds it, with its row in the state-storage register
  (`cohort-state-storage.md`);
- the names and defaults of the path and size settings, and of the setting that turns the step on: where it lives so
  that it changes without a merge, and whether a word outlasts a hold;
- how the change-gate ask is composed, and how each later ask offers the word;
- whether a word given again at a findings ask is a field of the approval or an entry on the Errand's record that names
  the set;
- how a word given at the author check's ask names the head its fixes produce, when the answer comes before they are
  made;
- how the merge command reads the review state from the store, and which fields of review's answer are the positive
  evidence (`creditedLook`, `codeBar`);
- how the merge command tells a base merge with no conflict from one resolved by hand;
- the overlap read's shortfalls that `autonomy-levels`' draft review found, each an instance of the rule: a warning or
  an unreadable inventory (`deriveStoreInFlight`); a local head that differs from its tracking ref
  (`projectInFlightToOverlapRoster`); the two probes reading different tips (`committedMatches`, `uncommittedMatches`),
  which the read sees, reads again, and fails on a tip that keeps moving; and the three repairs of `eaf24b5e`;
- two more instances: a missing identity answered with an empty list (`handleErrandCheck`), and no target path classed
  as code answered with an empty list (`runStoreErrandOverlap`);
- which unreadable results halt the merge with the word standing and which fail the condition;
- the merge's result is read by its `state`, since a stopped `arc errand merge` can exit 0 (capture `4fe4a65d`), and the
  approved head it sends has no test yet (project inbox `de1305cb`);
- `run-errand.md` and `DEV-RULES.ARC.md` are close to their read budget (`read-budget.json`), so text this unit adds
  there is cut from what they hold, and the merge command's result names the next step in place of a new branch in the
  workflow;
- the test that replays the 70 recorded merges.
