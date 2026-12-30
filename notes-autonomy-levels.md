# Notes: Autonomy Levels

Background for `spec-autonomy-levels.md`. The spec holds every rule. This file holds what it leaves out: what was cut,
what was tried and failed, the risks accepted, and what the sibling units still need.

## Conditions still in force

- **The spec and the task list were checked against `review-orchestration-right-sizing`'s code,** which has landed
  (`c8cdf18f03`). The build starts once the prerequisites listed at the end of these notes allow it.
- **Before the first build task, the Owner is asked once how the build runs,** in the session that will do it: whether
  everything up to verification goes under deferred review, with a commit for each task, and `main` merged in when a
  task needs it and it merges cleanly. The project manager's brief for this unit, § When you start building, holds the
  wording, the conditions and what still stops, and is read then. Nothing is permitted until the Owner answers there,
  and a fresh session that takes the build over asks again. This is deferred review as ARC has it today, not a level,
  and the asks the task list itself names still stand.
- **The person is asked before the record that supersedes ADR-016 is written.**
- **The always-on commit command lands before the first public release.** Part 1 may land ahead of it on that condition
  only.
- **The limits' signs are read at each inbox drain** once part 1 has landed (`cohort-approval-flow-refinement.md`, §
  Coordination). The sign for a lost wait cannot be counted today, since nothing records a `prepare` that answers for a
  look already pending.

## The amendments, A1 to A19

They fit the spec to `review-orchestration-right-sizing`'s code. Every decision was read against that code, which was
not run. Every code name the spec cites still exists there, and the decisions no amendment names hold as written. What
`main` changed in the release and sync code leaves D2.3 and D3.6 as they were: a sync still keeps the published record
and stores the other beside it, and the commit wrapper still refuses under `manual`.

### A1. The merge ask no longer asks whether a review is needed

D3.10 covered an Errand that the session had called exempt from review, which could merge with nothing read. A push and
a merge now treat such an Errand as owing review (`requireErrandActReview`), and the merge reads review's own answer.
That leaves one case for the question: a project that has review switched off. Dropping it is a cut. What goes is a
separate yes to merging a change nobody has reviewed. What stays:

- review is read and never declared, which `errand-merge-release`'s conditions cite;
- the merge ask and the confirmation each say in words that nobody reviews the change, since an empty list of sources is
  easy to miss;
- review being off is never a settled review, so no merge given ahead goes through on it;
- a run has a change read even where the session would have called it exempt, and does not stop for an accepted stop,
  which only a person can give.

The text it replaced, for an Errand with neither a settled review nor an accepted stop:

> neither | opens by saying so, and asks first whether none is needed
>
> The third would be rare: 7 of the 184 Errands closed in the quarter to 2026-12-23 have no recorded review outcome. A
> stop before publication was set aside, since some changes, such as planning text, rightly need no review.

### A2. Reads the pass ceiling does not count

The ceiling counts complete passes. A read of a fix, or of what a moved base changed, is authorized by the review terms
and not counted. The change gate shows those terms, and a grant removes that gate, so the confirmation has to name them.
It replaced "The most review it may spend: the pass ceiling as it stood" in D2.2, and in D2.11 the claim that a resumed
clone may publish without a pending review, which is now refused wherever the review comes before publication.

### A3. What a run does when it cannot go straight on

The boundaries are asked only after `act-ready`, and `merge` after the merge method is resolved, since the approval
covers the method. The workflow follows every other answer, whichever command gives it, so none of this depends on where
the base merge falls (A5).

- **The cut.** D3.2 let a run make "a typed base reconcile that existing evidence selects". Now only a clean one goes
  on. A merge made by hand on an Errand always goes to the person before its commit (`DEV-RULES.ARC` § Review-Increment
  Invariant), and a conflict in generated files alone is one (`reconcile-regenerable`). How often that happens is not
  measured.
- **A wait that ends, or a host that cannot be read, is a stall.** A rule for repeating the call was set aside: nothing
  shows that it is needed, and today's flow keeps the command and stops.
- **A merge given ahead** no longer brings the merge ask for every failed condition, which D3.11 said. An open review or
  a stall leaves it standing. A stop ends it.
- **Two files are at their size limit.** `run-errand` had 189 bytes free and `code-review` 7, and other queued work
  edits both. `code-review` also says that publication keeps its ask whatever a result prints, which a grant has to
  except.

### A4. The merge command closes the Errand and brings its base in

A confirmed merge closes the Errand (`closeMergedGeneration`), and its result carries no offer, so the next entry comes
from `arc errand next`. The same command makes an Errand's base merge (`runErrandBaseReconcile`), which D3.6 gave to
`arc base merge`. Its three input forms are strict (`ErrandBaseReconcileInputSchema`), so the grant's generation needs a
member in each form that carries it.

### A5. The ask after the base merge

`host-policy-evidence` moves the base merge and the checks ahead of an Errand's ask, and its result is to carry the
whole base-merge command (`errandBaseReconcileRemedy`), so that the generation can travel in it. That command's text is
planned and not yet in its spec. Building the same thing here if that unit is late was set aside: today's order works,
at the cost of a second ask after a base merge.

- **Two units edit one rule.** `host-policy-evidence` extends the terms for a clean base merge in `DEV-RULES.ARC` §
  Review-Increment Invariant to an Errand, and D1.6 renames that section. Whichever lands second keeps the other's text.
- **Not landed yet:** the overlap read's repairs (`eaf24b5e`), whose three faults are all still in the code, and the
  archive reads, of which `baaa3168` is being worked as an Errand.

### A6 to A14. What the review of the amended spec changed

**A6.** A1's text had the merge ask say that nobody reviewed a change wherever review is switched off. Review still
credits a look made before the switch (`creditedClosureLook`), so the ask names that look, and criterion 26 takes the
place of A1's criterion 21, which asked for the first statement in every case. A5's criterion 25 promised one ask for
any base merge, which a base that moves after the answer breaks: a new head always asks again. What they replaced:

> opens by saying, in plain words, that nobody has reviewed the change, and why
>
> Where `host-policy-evidence` has shipped, a base merge that a granted Errand needs comes before the merge ask, and the
> person is asked once.

**A7.** The interim ended for commits and pushes together, and `interlock-release-refinement` leaves open whether its
commit command ships before its push command. This rule had drawn two earlier findings, so the repair says when each
half ends and adds no case. It replaced "Whichever of the two changes lands second applies the rule in place of the
interim."

**A8.** An end in the log ended a grant whichever copy a sync kept, and nothing covered a merge taken back alone. The
merge method joins the terms because a merge approval covers it, and the queue's text named none. It replaced "the paths
and the size limit the project sets are the ones the confirmation showed."

**A9.** D2.7 listed what a run does by the names of review's results, and each look found a result it missed or
described wrongly: a base merge asked for under another name, one asked for with no conflict, and one asked for by the
command that opens the change request. D3.2 already lists the steps a grant covers, so D2.7 now takes a step only from
there and the rest breaks out. A base merge that `arc errand merge` does not make stops before its commit, a clean one
too, which criterion 23 left open. A hosted review that can no longer be resumed stops the run as well: review's own
advice there spends a second one while the first still blocks the head (`review-request-contracts`' entry `ba66a68d`).
It replaced the lead and these two cases:

> It follows the remedy that the result carries, whatever the result is called. These cases say when it stops:
>
> **The base has to come in, and merges cleanly** (`reconcile-base`). The run makes that merge with no stop (D3.6).
>
> **The base has to come in by hand,** for a conflict or for generated files (`reconcile-regenerable`). That breaks out
> (D3.9).

**A10.** Whether a merge given ahead still stood was decided by what was in the log when it was given. A synced log
cannot show that: its entries come out in one order whether a taking back was seen first or arrived later
(`orderEntries`). Nothing is compared now. A merge taken back, or left out of a stop's answer, stays out for that grant,
and one repeated at a stop keeps the terms it was first given on. This is a cut. It replaced "neither a stop nor the
taking back of a merge that was not in it when this merge was given."

**A11.** A stop ends a merge given ahead, and D3.11 reads the log for one. The findings ask, the author check's ask and
the ask for a pass the policy does not owe are composed by review, and nothing said that they enter the log. Every ask
of a run is now a logged stop with its own answer. An ask the session does not log is caught where review recorded a
look with findings. An author check leaves no such record, and neither does a review run that was never recorded. That
is an accepted limit: a merge given ahead still needs a settled review at the head, so a look has read what such an ask
led to. With review switched off no look follows, and no merge given ahead goes through.

**A12.** The review policy's version was one of the terms whose change suspends a grant. Review computes it from a
finished change (`policyVersionFor`), and a queue's approval comes before there is one. The configured sources still
suspend, and the pass ceiling is still a cap. A change to the rubric or to what makes review required no longer
suspends. This is a cut. It replaced "the review policy's version, the configured sources, and any source the person
chose for this Errand".

**A13.** A6 had the merge ask say that nobody reviewed the change where review credits no look. A look can have happened
and not count for this head, so the ask says that no review counts for it. The stop for a hosted review that cannot be
resumed now covers only a launch that review refuses: two readers took it to cover every resume in another clone, which
D2.11 states as a limit.

**A14.** A merge given ahead ended at a stop unless the person repeated it in the answer. Every way of saying which
answer repeated it, and for which ask, missed a case: five of the first six looks at the amended spec found a serious
gap here. The last was an answer to one findings ask that would have covered a corrected ask about the same look. Now
any stop ends it for good, so nothing is matched. The merge command checks that the log holds no stop, and that review's
own record of ended looks (`createReviewOutcomePort`) holds none with findings. That record is written once for each
look and never changed, and a listing it cannot complete is refused. This is a cut. An Errand that stops takes one more
yes. At settings nobody chose, each held commit is a stop, so it gives nothing until the always-on commit command lands.
An Errand that has had a grant is offered no merge at a change gate, since that gate is itself a stop. It replaced this
rule and two others:

> **A stop ends the merge given ahead,** and says so. The person may repeat it in the same answer, for after what they
> just decided, unless a decision has been reversed (D2.5) or the merge was taken back or left out before. Repeated, it
> keeps the terms it was first given on, so a merge method, a path or a size limit changed since then brings the merge
> ask (A8, A10).
>
> **Once a decision has been reversed, the Errand's merge always takes its own ask.** A reversal ends a merge given ahead,
> and none can be given after it, by a queue's approval, at a change gate or at a later stop.
>
> every look with findings that review's own record holds for this Errand is named by a stop in the log with its answer
> (A11), so an ask the session did not log brings the merge ask.

### A15. A chosen complete pass, and when the tasks are written

The spec said that review stores a person's choice of another complete pass. Review does so only past the ceiling
(`offeredCeiling`). Inside it, the reply to a findings ask has no place for the choice, and the next local read defaults
to the fixes (`supplied ?? incremental` in `local-review-coverage-selection.ts`). A session that forgets then runs the
smaller read. A run already logs every answer, so its answer now names the pass and the next look follows it, with no
new record. A hosted look is always a complete one, so it needs nothing.

The same row lets the task list be written before `review-orchestration-right-sizing` lands, since its branch holds the
code the tasks rest on. The check against the landed code moves to just before the build, and covers both. It replaced:

> The person's accepted stop and their choice of another complete pass are stored and survive a moved head.
>
> Until it lands this design is not built, and this spec is checked against that code before its tasks are written.
>
> What the person decided in that ask stays in its own record.

### A16. Review alone keeps a chosen complete pass

The spec had a run follow the log's answer whether or not review stored the choice, so that the build need not wait for
the change that stores it (`05e567de`). The task list then needed a rule for when that choice is used up, and counting
passes gives the wrong answer: review counts a hosted pass it refused as spent (`reviewOutcomeSpentCompletePass`). Where
review stores a choice, it already decides when that choice is used up (`readHeldPassState`). So the build waits for that
change and adds no rule of its own.

### A17. Which reviewer the person chose is not compared

A change to the source a person chose for one Errand was to suspend its grant. No record holds that choice. The request
carries it in `invocation`, which `arc review change-request open` also fills with a source nobody chose (`followUp`),
and `run-errand` drops it for a later local read. Comparing it would have suspended a clean run at its publication. The
confirmation still shows the choice, and the configured sources are still compared. This is a cut. A session that
switches to another configured source without the person's word does not stop the run.

### A18. The wrapper opt-in is no condition for a grant

Until the release commands are always on, a grant released a commit or a push only where the person had also opted in to
the wrappers. The opt-in is no permission. The wrapper checks the settings alone (`checkInterlock`), and so do the
commands that say whether a push needs approval (`planConflictPush`, `proposedApprovalRelease`). The opt-in decides
whether the harness still prompts. Made a condition, it gave an approved fix, a resolved conflict and a handoff another
answer than ARC's own, and each repair added an exception. Now the settings decide, and the opt-in picks the command.
This loosens the rule: someone who chose a releasing setting and never opted in gets no question from ARC, though their
harness may still prompt. It replaced:

> So until then a grant releases a commit only where a person chose both `arc.releaseOptedIn` and a commit setting that
> releases task commits. It releases a push only where they chose the opt-in and `arc.pushInterlock: on-workflow`,
> whatever the commit setting is.

### A19. How a log entry states its type

`errand-merge-release` writes to this log too, and each unit's build has to know the other's entries or halt on them.
The spec had not said how an entry holds its type (entry `c8581de2`). Tried on the store's own parser and merge, an
answer written as plain text opened a false entry, and its unclosed comment hid the entry after it. The same text
inside an escaped JSON object did neither, and two clones' entries merged with no conflict. Two other ways were set
aside: field lines in the entry's own grammar, since the person's text would still stand beside them as plain text, and
a type the store checks, since that would stop an older build from adding to a log that holds a newer entry. A1 to A18
fit the spec to review's code, and this one does not.

## What was cut from the first aim

The aim is one durable autonomy level for each work item. These 34 things were in it, or followed from it, and are not
in this design.

| Cut                                                                    | Count | What became of it                                                                          |
| ---------------------------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------ |
| The design-unit levels, `task` through `implementation`                | 1     | `unit-scoped-review`                                                                       |
| The design-unit levels, `merge-ready` and above                        | 1     | `merge-ready-and-design-delegation`                                                        |
| Relays and orchestration                                               | 1     | `execution-delegation-doctrine`                                                            |
| The first step of a merge given ahead                                  | 1     | `errand-merge-release`                                                                     |
| The release of a granted Errand's review rounds                        | 1     | `errand-review-release`                                                                    |
| A person's confirmation before a merge                                 | 1     | `merge-confirmation`                                                                       |
| One answer for a list of merges                                        | 1     | Not built (`draft-errand-merge-release.md`)                                                |
| Parts of the release wrappers                                          | 8     | Not built (`draft-interlock-release-refinement.md`, "What goes, each a cut" and its table) |
| A grant under partial protection                                       | 1     | Not built                                                                                  |
| Named exceptions inside a run                                          | 1     | Possible later. A person withholds the grant or stops the run                              |
| Commits released at settings nobody chose                              | 1     | Waits for the always-on commit command                                                     |
| A personal default level, and advice on which to pick                  | 1     | `unit-scoped-review`                                                                       |
| The level in the harness's own status line                             | 1     | Not built. ARC shows it in its own output                                                  |
| A record that someone read an exact revision                           | 1     | Not built                                                                                  |
| Taking publication or review alone out of a grant                      | 1     | Not built. A push setting holds publication                                                |
| A grant for an Errand opened from several entries                      | 1     | `errand-queue-lists` settles how approvals combine                                         |
| Resuming a grant after a sync conflict                                 | 1     | Not built. A new approval clears it                                                        |
| The run's whole log in the recovery reading                            | 1     | Partly kept: the approved plan and the open span                                           |
| A count of how often each limit happens                                | 1     | Not built. A sign says where to look                                                       |
| Driving one granted run from two clones at once                        | 1     | Not built. A run can be moved                                                              |
| Giving an Errand's merge ahead after one of its decisions was reversed | 1     | Not built. The merge takes its own ask                                                     |
| A separate yes to merging with review switched off                     | 1     | Not built. The ask and the confirmation say it in words (A1)                               |
| A run going on through a base merge made by hand                       | 1     | Not built. It stops for the person before the commit (A3)                                  |
| Giving a merge ahead again under a grant that lost it                  | 1     | Not built. The merge takes its own ask, or a new grant gives it (A10)                      |
| A change to how strict review is, suspending a grant                   | 1     | Not built. A change to the configured sources still suspends it (A12)                      |
| A merge given ahead that survives a stop                               | 1     | Not built. A run that stops takes its own merge ask (A14)                                  |
| A change of the reviewer the person chose, suspending a grant          | 1     | Not built. A change to the configured sources still suspends it (A17)                      |

## What was tried and did not work

Each was in the draft or the spec, failed a review, and was replaced. The spec's § Alternatives & Rationale holds the
others.

- **Tracking a reversed decision until it was corrected.** First a correcting commit had to be recorded: a choice
  dropped before it was committed has none, and a recorded commit can be rewritten. Then the result had its own answer:
  the answer outlived the result it was given for. Then a merge given ahead was compared with the time of the reversal:
  a merge given again at the next stop passed. The rule that held compares nothing. A reversal is direction, and that
  Errand's merge always takes its own ask.
- **Listing, act by act, who approves once a grant has ended.** Each list missed a case, such as a hosted review that
  runs after publication. One rule replaced it: the Errand takes the change gate it missed.
- **Logging each push as an act.** A push names a branch and no commit, so a repeated one can send something else. A
  push of the Errand's own branch is no act.
- **A check for a stop that an older build made.** It asked for an act in the log on the exact head, and the newer
  build's own review satisfies that. The spec states the limit instead.
- **Stating what the records cost by naming the reads.** Each look found another read. The spec states the project's
  rule and measures every command the rule names. The 250 bytes it accepts for a finished Errand are 164 for two names
  in a Git tree and 86 for two format entries.
- **Listing how the overlap read falls short.** Each look found another way. The rule asks for positive evidence, and
  `draft-errand-merge-release.md` holds it.
- **Restating review's rules in this design's words.** Each restatement drifted from its source, and so did a list of
  what to do for each result review names. The spec points to review's own answer, and takes a step only where D3.2
  covers it.
- **Comparing a merge given ahead with what was in the log when it was given.** First stops were compared so, then a
  merge taken back. A synced log cannot show which came first, and recording what each approval had seen would have
  added a list to every one.
- **Letting a merge given ahead survive a stop.** Whether an answer renewed it is plain in a conversation, and each rule
  that stood in for that missed a case. The rule that held asks only whether the run ever stopped.
- **Saying what a run does when a change outside the checkout has an uncertain result.** One rule halts the run while
  the host cannot be read, and another stops it for the person when a result is uncertain. Four looks found a case where
  both applied, since each repair changed one and left the other. The run now halts until the host can be read, and
  stops only if the result is still uncertain then.

## Options set aside

- **Building part 1 with the release of review rounds.** That work became `errand-review-release` on size: part 1 was
  forecast at 20 to 26 hours with it.
- **A commit rule that works before the always-on command lands.** The two ways were to build that command first, or to
  admit a granted commit at both of today's commit sites, which that command would then delete.
- **Changing ADR-001.** Its P2 stays as written. Seeding only `task` as a personal default, and superseding P2's scope
  clause, were both set aside.
- **Moving the merge given with a queue's approval to `errand-merge-release`.** It rests on this design's grant and log.
- **A return to drafting for the grant's rules,** offered twice. Each time the replacement removed more than it added.
- **Moving the merge given with a queue's approval to `errand-review-release`,** which would have let no granted Errand
  merge without an ask until that unit lands. Ending it at any stop closed the same gaps and keeps it for a run that
  never stops.
- **A third complete look at the amended spec.** See § Risks accepted.

## Risks accepted

The spec states four limits of its own (D2.11) and one for older builds. These are smaller, and it does not state them.

- **Two log entries drawing one ID.** About 1 in 86 million for 50 entries not yet synced. The list format fixes the
  length of an ID.
- **An old confirmation replayed after an approval was withdrawn.** It falls under D2.8: the confirmation guards against
  drift and not forgery.
- **A discarded sync conflict after two clones resumed one Errand.** The grant that stays is one nobody ended, and one
  clone runs it.
- **Protection changed to `partial` during an Errand.** Close, abandon, leave and promote then refuse an Errand that has
  its own branch, with or without a grant. Setting protection back lets it finish.
- **A promotion after an interruption.** A later session could promote without asking again after a reversal, if it
  skips the workflow's stop. No command has ever checked that stop.
- **A push address that differs from the fetch address.** A branch push goes where the person's own Git settings send
  it, as today, and the confirmation does not name it. The run then stops, since the host lacks the head.
- **A personal file named exactly `autonomy-grants`,** with no extension. A grant for a queue entry then cannot be
  written, and the refusal names the file (`pathCollisionRefusal`).
- **Work that changes while a stop waits.** The answer names the stop and not the work, so a held commit could carry an
  edit the report did not show, as today's commit ask can. A merge is bound to its exact head, and the merge ask shows
  the whole change.
- **An Errand's head pushed straight onto the base.** Its branch and the base are then equal, so the close reads it as
  nothing changed (`resolveCloseChangeRequest`), as today. No merge made on the host leaves the two equal.
- **Faults the review did not find.** Both complete looks at the amended spec found serious ones, and no third was made.
  What the last check left was small, and no independent reader has read the two repairs made after it: D3.9's uncertain
  result, and the way on from a merge given ahead that was ruled out.

## What the sibling units still need

Repairs to sibling drafts that no independent reader has read. Each unit's own review reads them first.

| Unit                                | What to read                                                                                                                                                                                    |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `errand-merge-release`              | The overlap condition as a rule, with its instances; its wait for the repairs to today's read; entries `b3c7b3a7`, `aa5a554c` and `c7e99aaa`, the last on an ask that still waits for its reply |
| `errand-review-release`             | The Scope Boundary line on the merge ask's two answers; entry `2e05cd40`, on which looks with findings end a merge given ahead                                                                  |
| `unit-scoped-review`                | Items 6 to 8 of entry `e965717d`; the two wider-level eval runs, held as entry `98515d27`; entry `a256c051`, on where `implementation` stops when its first review follows publication          |
| `interlock-release-refinement`      | The condition that its commit command lands before the first public release; whether it can land alone (`35dda44c`); the addition to `9473b395`                                                 |
| `merge-ready-and-design-delegation` | Entry `c970aa62`                                                                                                                                                                                |
| `errand-queue-lists`                | How several approvals combine (`1a28da93`)                                                                                                                                                      |

Faults this unit's review found in other work, each fixed where it is held:

- a retried publication can leave the pull request without its draft lock: project inbox `5b2f45db`, to be fixed before
  this unit is built;
- the change gate's words promise a fresh read of every fix: project inbox `a2459ef6`;
- the archive readers scan a quarter again for each folder: project inbox `3f4ee1e2`;
- a moved base strands a pending hosted review: `review-request-contracts`' entry `ba66a68d`.

Work the spec's prerequisites wait for, held outside this unit:

- today's overlap read: project inbox `eaf24b5e`;
- the archive reads: project inbox `baaa3168`, `14bc02d5`, `6b9c5287`, `725e88ea` (a listing by kind) and `f9354e0e` (a
  saved-state listing and a full rebuild). The last waits for `shared-inbox-model`, which changes the same file;
- a chosen complete pass stored inside the ceiling: capture `05e567de`, which Task 3.2 waits for (A16);
- a sync that pushes a reopened unit's branch ahead of its read: capture `f25f79ad`, for after
  `review-orchestration-right-sizing` lands.

## What the merge given ahead's first step asks of this unit

`errand-merge-release`'s draft settles these as of 2026-12-30 and is not approved yet. None is in the spec or the task
list. Once it is approved they arrive as an inbound entry and go in together as one amendment, read against the draft as
it then stands. The draft lists none of this unit's passages: every one that restates its asks, its conditions or its
record follows it, so the amendment looks for others besides those named here. The spec's own list of the conditions (§
Prerequisites) is one of them.

- **The word is an entry type of its own in the log,** `merge-word` (D2.5; A19). It covers a word and its ending only.
  A word lists, by ID, every ending its writer had read, and an ending names no word: any ending a word does not list
  ends it. The merge's record stays this unit's: the act entry and the close entry.
- **A word covers one exact head,** so any later commit ends its use, a base merge included. A merge given with a queue
  names no head and still stands after a base merge that the merge command makes (D3.11).
- **A word counts only in the clone that wrote it,** and only while every word and ending in the log is that clone's
  own. Each names its clone by the ID a grant uses (`getOrCreateMachineId`, D2.3). A word has nothing like the move of a
  run. ARC keeps that ID for an identity in a clone and not for the clone alone (`machineIdPath`), and linked worktrees
  share it for one identity. D2.3 and Task 1.6 leave the identity out, and the amendment adds it: under another identity
  the same clone counts as another one, which refuses and offers the move.
- **An act entry names a generation or a word, never both** (D2.4, D2.5; Tasks 1.3 and 3.1). For a merge given ahead it
  also holds the evidence, a verdict with one ID or count for each condition and never a list. Composed in full that is
  about 1,400 characters, and about 1,600 with a base branch name of 244, inside the limit of 2,000.
- **A close names the landing only** (D2.5, D3.11, D3.12; Tasks 4.3 and 5.5): the request, the head and the merge commit
  the host reports. The spec has it name the merge's record. That record is now the act entries for the same request and
  head, read from the log beside the close whenever they arrive. After a retry there can be several, and nothing says
  which attempt landed, since entry order after a sync carries no time (`orderEntries`). The closing command writes a
  close entry for any Errand whose log holds a word or a grant.
- **Three asks can give a word,** where the spec names the change gate alone (D2.7, D3.11, § Prerequisites): the change
  gate, a findings ask and the author check's ask. An Errand whose log shows a grant is offered none at any of them, and
  a word given before the grant stops counting.
- **A retry gets no exception** (D2.4, D3.11). An admission ends nothing. Each run of the merge command reads the log
  for an ending and checks every condition afresh, and one that finds the merge landed only closes the Errand. On a word
  that command writes no ending when a condition fails: the merge ask that follows ends the word. On a merge given with
  a queue it logs the end, as D3.11 says.
- **Every condition about the change and the host is shared** (D2.2, D2.8, D3.11). The base branch, the merge method,
  the host's merge policy, the paths and the size are each compared with what the person was shown. A path counts
  where the change adds, changes or removes a file, a rename at both ends, and a copy's unchanged source does not. The
  conditions about the word itself are the first step's alone.
- **The review condition is review's own closure for a merge at the head** (`readActReviewClosure`, as D3.10 reads
  it). It passes where four things hold: review is on for the project, the closure holds nothing against the merge, it
  credits a complete pass as covering the head, and no accepted stop stands in place of a pass. The first is read
  apart, since with no review source configured the closure still credits a recorded pass and raises no blocker
  (`owedPassBlockers`). Which looks count, what settles a response and what a further pass owes are review's rules,
  and the amendment restates none of them. The stored-outcome rule (`reviewOutcomeIsSettled`) is no part of it: it
  never reads a fix set withdrawn at an accepted stop as settled, where the closure lets the merge go once a later
  pass replaces the stop. Where the closure holds something against the merge, the merge command halts and the merge
  given ahead stands, as D3.11 has it for a review still open. Any other failure of this condition brings the merge
  ask. D3.11 stays stricter, since any look with findings brings the merge ask.
- **The overlap read covers the work this clone's store holds an active record of, and nothing else**
  (`deriveStoreInFlight`; § Prerequisites, D3.9, D3.10). Parked work is not read. A fetched branch that no record
  names is neither read nor a failure (`addResidue`), so the merge ask doesn't list it among what the read could not
  settle. Where some of the records could not be read, the read is incomplete, as now. The spec says "every other
  in-flight work item" with no such bound. The amendment states it with its limit: a run neither stops nor asks over
  work that another machine has not pushed, or whose branch it pushed before its next `arc sync` published the record.
  The ask that carries the amendment says so, since D3.9's stop and the merge ask rest on this read as the merge does.
- **Where a project has named no path list, no merge given ahead passes,** with a queue or without. An empty list counts
  as named, and ARC ships none. So the queue's confirmation offers no merge there (D2.8, D3.11; Task 5.5), which is part
  of the cut below.
- **The switch, the paths and the size limit are read from the base branch's copy of the settings,** as the remote holds
  it when the merge runs. So the queue's confirmation shows what it shows of them from that copy too, and offers no
  merge where it cannot be read (D2.8, D3.11; Task 5.5). Shown from a checkout behind the base, they would differ at the
  merge with nothing changed.
- **The host's rules must require a check on the base branch,** and every check they require has passed at the head by
  the host's verdict. At least one has run and succeeded there, so a change whose required checks were all skipped takes
  the merge ask. So the queue's confirmation reads the host, and offers no merge where no check is required or the host
  cannot be read (D2.8, D3.11). These, the path list and the rule on read sources narrow what a merge given with a queue
  reaches, so they are asked as one cut.
- **A review the host requires and that is still missing is a failed condition** in both steps, and brings the merge
  ask. D3.11 already reads that way and needs no change. A wait would never end under the draft lock: the merge command
  lifts the lock itself (`releaseMergeLock`), and a host may ask for its review only once the request leaves draft. So
  where a host requires a review, a merge given ahead will seldom go through, and the amendment says so where D3.11
  states what it does not reach.
- **The size is counted one way everywhere:** what `resolveChangeStats` counts from the head's merge base with the base
  branch to the head. The merge's own count decides, whatever an ask or a confirmation showed.
- **The merge command goes by the log only on a whole read, and halts otherwise.** This fetch reconciled the log with
  the one remote this clone publishes its state to, or the clone uses no state remote. No conflict on the log is open.
  Every entry can be read (`readEntryList` sets the others aside as malformed) and is of a type and fields this build
  knows. And every ending a word lists is there, which is the first step's alone. It is this spec's own rule that an
  unreadable, missing or conflicting state releases nothing (§ Authority and trust), so a merge given with a queue takes
  it too, as a stall that ends nothing (D3.11). Its fetch narrows the window D2.11 states for a merge. Today's parser
  reports nothing about an entry of an unknown type (`parseEntryList`), and Task 1.3's reader has no test yet for any of
  these.
- **A clone that reads state from anywhere but its own publisher takes no merge given ahead,** whether the read source
  stands alone or beside a publisher. None is offered there, by a queue's confirmation either, and one that reaches a
  merge there brings the merge ask and no halt (D2.8, D3.11). This is part of the same cut. The store's `no-remote` does
  not tell such a clone from one with no state remote (`resolveFirstDesignation`).
- **D2.11 gains a case.** What another clone writes to a log arrives only through a publisher both use. Where either
  clone's publisher is switched off or replaced, an end or a stop written in the other is never seen here, where D2.11
  says that a clone learns of it at its next sync.
- **Build order.** Whichever unit lands first builds the merge command's act and close entries, their parser and those
  halts. This unit builds the check that a log shows a grant in either order, since D2.4's merge rule needs it (Task
  4.2). Task 5.5's note gives the rule about change gates to whichever unit lands second, so the amendment corrects it:
  the check stays here, and where the first step lands second its offer reads that check. Where the first step lands
  first, its build halts on a grant's entry as on any it does not know. Tasks 1.3, 3.1, 4.2, 4.3 and 5.5 then extend
  what exists.
- **On a log that shows a grant no ending is written,** since a run logs every ask as a stop (A11) and no word counts
  there.
- **One more question for the Owner, with the three the handoff lists:** whether a queue's approval offers the merge
  only where the project has turned the first step's switch on. Absent means off while that step is unproven, and the
  draft leaves the second step to this unit. A project that named its paths and left the switch off could still take a
  merge from a queue, since `autonomy.ceiling` allows grants by default (D1.5). Recommended: the same switch for both
  steps, asked as a cut, since a queue then offers no merge where it is off.

## Names set aside

- **"Autonomy level"** is the term the closest prior art uses. "Ratchet" already names how `Class` is estimated and
  raised, and the storage import's rule. "Horizon" has a planning sense, "check-in" is version control's commit, and
  "checkpoint" is `arc integrate checkpoint`.
- **"Autonomy span"** is the compound because bare "span" is ordinary English across ARC.
- **`merge-ready`** was chosen over `merge`, since no level includes the merge, and over `merge-candidate`, since a
  Candidate is review's own record.
- **`design-delegated`** was chosen over `delegated`, since every level delegates something, and over `spec-gated`,
  which is jargon.
- **`determinate`** was `routine` until it met `classify-review-risk`'s class of that name: a `determinate` Errand can
  be a sensitive change.

## Prior art

Read for the model, and useful to the record that supersedes ADR-016.

- **Feng, McDonald and Zhang 2025, "Levels of Autonomy for AI Agents"** (arXiv 2506.12469). Levels are named by the
  human's role, and its "approver" level matches the top rungs. It warns of approvals given without reading. It treats
  autonomy as fixed at design time, so adjusting it while work runs is new ground.
- **Sarter and Woods, automation surprises.** Surprises come from mode changes the person did not command. So a level
  never changes by itself, a break-out pauses without lowering it, and every stop names it.
- **Parasuraman, Sheridan and Wickens 2000.** An automation level is set for each function (information, analysis,
  decision, action), which is the basis for keeping design stops apart from progress stops. **Sheridan and Verplank
  1978** is the original scale.
- **ten Cate, entrustable professional activities.** Entrusting one act and entrusting a level are different, as a
  one-off "your call" and a level are.
- **Ship / Show / Ask.** A review mode for each change. "Show" is the summary inside a span that does not stop.
- **ITIL standard changes.** Classes of work approved in advance.
- **Agent harnesses.** Claude Code always shows its permission mode and switches it in one gesture. Codex keeps its
  approval policy apart from its sandbox, and OpenHands its risk analysis apart from its confirmation policy: how far is
  kept apart from what is forbidden.
- **Discourse trust levels.** Automatic promotion is the pattern to avoid.
- **The gap.** Nothing found sets a person's stops along a plan's hierarchy as one adjustable setting, and no evidence
  exists on how often coding agents stop against errors or approvals given without reading.

## Units that narrow a stated limit

The spec's limits (D2.11) say what would close each. These units narrow one without closing it.

- **A launched review whose session ended:** `review-evaluator-launch`, where ARC launches the evaluator itself. A
  result lost with its session is its inbound entry `2ab1e147`.
- **One approved entry started twice:** `errand-queue-lists`, which is to show a start to other clones as it happens.

## Where retired text can be read

- **This unit's draft.** What only a later unit builds from went to `draft-unit-scoped-review.md` and
  `draft-merge-ready-and-design-delegation.md`. Its last version, with a table of every inbound entry it settled and
  another of every section it took in from two other units, is in the store's history of this unit's ref,
  `refs/arc/work/4c1cabc7-9169-4035-bf01-a86514c0550a`.
- **The two units folded into it.** `errand-autonomous-advance` (`f1934491-a788-4243-ac1a-b479fd8fb27e`) and
  `lifecycle-advancement-provenance` (`586e784b-fefd-40b3-a3ec-b83f891187ed`) were abandoned after their text was
  placed. Each is readable under `refs/arc/history/work/<UID>`, in the commit before the abandon.

## The task list's review, while it runs

- **Pass 1 of 3:** 1 critical, 20 major and 6 minor. 26 are fixed. F4, a second lookup that also ignores forks, is left,
  since the first search would have to miss a fork's request that the second then finds.
- **Two causes behind most of them:** rules the spec states that the list left out (F1, F15 to F18, F21 to F25, F27),
  and claims about the code that were wrong or thin (F2, F3, F7, F8, F10, F11, F13, F19, F20).
- **Fix check, round 1:** 9 major and 5 minor, all fixed. Most came from repairs that restated what ARC already decides,
  or that fixed one place and missed another. F7 became A16. F4 put D2.1's sentence back: a build without the new kinds
  gives an Errand's grant and log no file.
- **Fix check, round 2:** 3 major and 5 minor, all fixed. Three points had drawn a major finding in every look, so each
  was settled by a rule already there: a run's first span starts where review starts the change, a recovery stop is
  logged like any other ask, and a concern no ask showed goes in the text a close already relays. Going back to design
  for them was offered and declined.
- **Fix check, round 3:** 7 minor. Three are fixed: a claim about review's record, a sentence on the merge given ahead
  after a recovery stop, and the close in `session-handoff`. One is held in project inbox `eaf24b5e`. Three are left,
  since each takes several unlikely conditions at once: a first span in a clone with no usable base, an automatic start
  that meets a start by name of the same entry under the same slug, and a closing text whose folder path fills it.
- **Pass 2 of 3:** 3 major and 15 minor. 12 are fixed. The major ones were gaps in the first text: where a run's later
  stretches start, a comparison with a reviewer's name that no record holds (A17), and a merge given ahead that the ask
  itself would have ended. The commit and push of an approved fix go ahead on the answer that approved them, which takes
  back what pass 1's F16 had made of them.
- **Left from pass 2,** each for an unlikely trigger with a small loss: F1, two clones drawing one random entry ID; F4,
  the second lookup again; F5, a late note that no ask shows after a move without leaving; F9, a mistyped ceiling that
  also stops the overlap check, as any mistyped setting does; F11, a log of about 500 full-length entries; F12, an entry
  dropped in one clone and approved again in another, which takes a second approval.
- **Fix check, round 1 since pass 2:** 1 major and 8 minor. 8 are fixed. The major one was A17's cut, which two tasks
  and a line of D3.5 still contradicted. Two rules had kept drawing findings, so each was cut back to one statement. A
  later span starts at the head that the last answered stop recorded, and an approved commit shows once more. D3.6
  states one rule for every commit and push of a run, in place of a rule for each text that makes one. F3 is left: a
  reversal written by another session inside the seconds a promotion takes.
- **Fix check, round 2 since pass 2:** 1 major and 5 minor, all fixed, and all in text that round 1 added. The major one
  was a sentence that let a failed check both end a merge given ahead and leave it standing. The rule for commits and
  pushes had drawn a finding for the fourth time, so the condition behind every exception went (A18).
- **Fix check, round 3 since pass 2:** 5 minor. Three are fixed: D3.11 now lists everything that ends a merge given
  ahead, in place of what does not, since that rule had drawn a finding in four looks; D3.6 leaves what `arc sync` sends
  to that command; and a claim about today's settings is cut to what the code shows. Two are left, since each takes a
  setting changed in the middle of a run: F2, a findings report that names a commit and push the new setting then holds,
  and F3, a push printed before that change.
- **Paused here.** The fix checks are done. Pass 3, a complete one and the last under the limit, is agreed and runs
  before activation, once the spec's prerequisites have landed and `errand-merge-release`'s design has settled D3.11 and
  Task 5.5. It then reads the text that will be built. Until it is done the unit stays in `generate-tasks` and `arc
  finalize generate-tasks` waits, since that marks the unit ready to activate. Changes that arrive before then go
  straight into the spec and the list, and the list is approved once more after the pass.
- **Kept files,** in this unit's scratch folder under `adversarial-review/`: pass 1's prompt
  `f6d4a6480143fa9c1e98e055959f1c0c37c179e0f906446d7f8427abfc0a3602.md` and report
  `7e7598055228021d2ecf3d82536fb50cf25bb5fbd06bafb10f4ddfea7359fc2f.md`; round 1's prompt
  `cee78c3adad8303b6ff8c6c7d474a5e9592cff496bf52384aa30925be92dbbba.md` and report
  `60ce409caf41882b4a593a04231e31e6479bbac06d64ceb4099c42716bad364c.md`; round 2's prompt
  `da428863b526ea08bec406f8640ce27a8933598860d785772f044153f4176fee.md` and report
  `f196ae7c28dbde5b7963a1425bde88b8cf2310df1053f9de6c852ada2684928c.md`; round 3's prompt
  `6429460fe19b8393a68ca814b772dba85d08ce4c01d8a15e6881eb7823295505.md` and report
  `99a1ba9a062e522365ddd9c7b2925eb1838698acbedf30ff996abb829676b244.md`; pass 2's prompt
  `0abc590e75701921e16a723c08ac0bed9a561deeeb52152a99a559fdf11ecb12.md` and report
  `3311d3eec41ce5f468da38396ceb69690f85a710b749a3bf68f59bbdd612a89c.md`; its round 1's prompt
  `92cd234a97e3533f1cb14e2a9b00182ada3e9e463e2af7aba5335f380599e092.md` and report
  `357d58127eb2558631d5c13cc5a71ef34ca412b926643ff92874a73d00c68752.md`; round 2's prompt
  `82cd7b4953304b82e16394bc670b07ba4b1b7a8353d14374e4f575d8b0190b6d.md` and report
  `120e48eec8b8c92d70a88458f105fac785e3713c143849357236a2dc342d77ab.md`; round 3's prompt
  `0db8ac22dfbac9deff31428b99f9146aafdd6cebc16c4241a805db37e696fce1.md` and report
  `81ea2b9fcdb12176a9d382a92f48d86ef82ea7eac16382cbce665fda330ceaa4.md`.
