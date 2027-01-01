# Notes: Autonomy Levels

Background for `spec-autonomy-levels.md`. The spec holds every rule. This file holds what it leaves out: what was cut,
what was tried and failed, the risks accepted, and what the sibling units still need.

## Conditions still in force

- **The spec and the task list were checked against `review-orchestration-right-sizing`'s code,** which has landed
  (`c8cdf18f03`), and on 2026-12-31 against everything `main` took after it, up to `e3114431c6` (A21, A22, A25). Only
  Task 5.5 still waits, for `errand-merge-release`'s first step. Its `_Note:_` says what stays unbuilt if that step
  never lands.
- **Before the first build task, the Owner is asked once how the build runs,** in the session that will do it: whether
  everything up to verification goes under deferred review, with a commit for each task, and `main` merged in when a
  task needs it and it merges cleanly. The project manager's brief for this unit, § When you start building, holds the
  wording, the conditions and what still stops, and is read then. Nothing is permitted until the Owner answers there,
  and a fresh session that takes the build over asks again. This is deferred review as ARC has it today, not a level,
  and the asks the task list itself names still stand.
- **The answer, 2027-01-01: the build runs under deferred review up to verification,** with a commit for each task, and
  `main` merged in when a task needs it and it merges cleanly. Builders of another model do the building where that fits.
  It holds for the session that asked, a compaction of it included.
- **The person is asked before the record that supersedes ADR-016 is written.**
- **The always-on commit command lands before the first public release.** Part 1 may land ahead of it on that condition
  only.
- **The limits' signs are read at each inbox drain** once part 1 has landed (`cohort-approval-flow-refinement.md`, §
  Coordination). The sign for a lost wait cannot be counted today, since nothing records a `prepare` that answers for a
  look already pending.

## The amendments, A1 to A29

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

### A20. What a merge given ahead takes from its first step

It fits the spec to `errand-merge-release`'s approved draft (entries `575956ef` and `b7dbb7a1`). Every passage that
restates that step's asks, conditions or record now follows it. § Prerequisites holds the terms in full, so the build
needs no other document for them. What was decided, and why:

- **One rule says where a queue offers its merges:** where an Errand's own ask could offer a merge word. Off is that
  step's default while it is unproven, and `autonomy.ceiling` allows grants by default (D1.5). With no such rule, a
  project that left the step off could still take merges through a queue. The rule covers the switch, the path list,
  the required check and the read source together, so there is no second list to keep in step.
- **The confirmation shows the merge methods the host allows,** since a merge approval binds that list today (ADR-051;
  `policyFingerprint`), and the comparison at the merge needs what the person was shown.
- **A close names what landed and no act entry.** A merge can be tried more than once and can land with none of ARC's
  attempts, and the close gets the same facts either way (`closeMergedGeneration`).
- **A missing host review is a failed condition and no halt.** The merge command lifts the draft lock only after it has
  read its conditions (`releaseMergeLock`), so a wait for a review that the host asks for after that would never end. A
  required check that starts only then has the same trouble as a halt, and the way out is to take the merge back. This
  repository's own workflow starts no check at that moment (`ci.yml`).
- **Two clones that publish to different remotes never see each other's log,** which D2.11's second limit had not said.

### A21. What landed by 2026-12-31

It corrects facts and changes no decision. Every code name the spec and the task list cite was looked up at
`a0045fc2d2`, and each change on `main` that touches one was read. One name had gone, `offeredCeiling`, with the fault
it stood for.

- **Two prerequisites are met.** #1687 stores a complete pass chosen inside the ceiling. #1661 and #1690 narrowed four
  of the six archive reads.
- **Personal records publish only on the person's answer (#1684),** for one clone and one address. An entry's grant is
  one of them. The queue and the receipt of a start are too, so the three stay together. D3.4 and D2.11's third limit
  say what follows.
- **A merge can land and leave its close to `arc errand close` (#1681).** The merge command now reports such a merge as
  merged and prints that close. D3.12 counted that command only for a merge made outside the run. Both go through one
  function (`closeFullProtectionErrand`), so the entry and the grant's end need no second place.
- **A ready change request under a draft lock now stops for the person (#1678),** when the command that opens one finds
  it. D2.7 already makes that a break-out, so nothing changed for it.

### A22. How an entry is queued, checked and started

It fits the spec and the list to `shared-inbox-model`, which landed as #1691 (`70acd64b96`) and rewrote how entries are
queued and started. The decisions stand. Every code name both documents cite was looked up again there. One had gone,
`rollbackCompanionWrites`, and `prepareErrandAdoption` no longer makes a full start.

- **A start holds its entry to one version and tries again around it.** Where only the records beside the entry
  changed, it plans the entry's part again, up to three times. Without a rule of its own, a second try could have read
  another approval than the first. So the start holds the grant to its first read as well.
- **`--from-offer` does most of what D3.5 asked of a start nobody was asked about.** It refuses once the queue offers
  another entry or the entry has changed. The build adds the grant to it. It also has to add the resume: run again,
  today's command is refused with the next entry as the offer, which would leave the first Errand open with no session
  in it.
- **The check against the code now comes before every start,** and removing an entry takes the person's word. So an
  approved queue can pause between two Errands, where an entry turns out to be done already.
- **A second workflow sets the queue,** `choose-errands`. The offer to approve the queued entries was in `drain-inbox`
  because that was the only one, so it goes in both.
- **A queue conflict stays until a request names it.** D2.3 had cited the queue command as clearing any conflict. A
  grant keeps its own rule, since a new approval replaces both versions of it.

### A23. What the first step's settled spec changes

`errand-merge-release`'s spec is settled, and replaces the draft A20 was fitted to. The two were compared whole.
Nothing decided here changes, and § Prerequisites still holds that step's terms in full.

- **A merge word stops counting once a second clone has written one or an ending,** also in the clone that gave it.
  This design already runs a granted Errand in one clone, so a queue's merge is not affected.
- **A queue offers no merges where review is switched off.** That follows from A20's rule, since an Errand's own ask
  offers none there. The merge could never have gone through (A1).
- **The evidence holds no verdicts.** An act entry is written only once every condition has passed, so what it names is
  the proof. The three conditions that D3.11 adds have no member there, since the log and review's record show them.
  The fourth it had listed, that the paths, the limit and the host's methods are as shown, is one of the shared
  conditions, and is stated once.
- **An Errand that was only ever offered a merge word still gets a close entry,** since the offer itself writes an
  ending.
- **D3.11 no longer moves by itself** if that step is late. That unit holds it out of scope until its own spec is
  amended, so it stays here, unbuilt, until then.

### A24. A sync lists finished names more than once

D2.10 had accepted two names and two format entries for each finished Errand as if each were read once. `arc sync`
already lists archived names again in two places, which `errand-merge-release`'s spec work found and accepted. The same
is accepted here, since this design adds two names to lists that are read anyway. Holding to one read was set aside: it
needs a change to how a sync reads the archive before this unit could merge.

- **What it rests on.** Git listed 600 finished items, with seven names each and with nine, in the same time (3.9 ms
  and 3.7 ms), for about 140 KB more output. That covers Git's listing and not ARC's own work on the names, so Task 1.1
  times the whole sync.
- **If that time is too long,** the repair is to read each quarter once in a sync, as an Errand of its own. None is
  queued.
- **One known cost does not show in a count of objects and bytes.** Each listing scans its quarter's names again for
  every folder (`decodeArchiveFolder`; project inbox `3f4ee1e2`), and two more names lengthen that scan. It shows in
  the time, so a slow result is read again once that repair has landed.

### A25. The overlap and archive reads have landed

The overlap read was repaired by #1697 (`eaf24b5e`), and the last two archive reads the spec had named by #1698
(`f9354e0e`). Both were read at `e3114431c6`, with everything else `main` took since A22. Nothing outside this unit
holds its build or its merge now, apart from the first step for D3.11.

- **The overlap read is repaired and not complete.** It covers every owner's work, and the design unit a session came
  from, so an Errand launched from a unit that changes the same path now meets that overlap. What is left is small: the
  second tip of an item, edits an index mark hides, and a result that says it read everything.
- **One read of whole archives is left,** in a write check that looks another work item up by name. An ordinary save
  does not reach it, so the cost test has a case of its own for it. It was there before, and was missed because the
  archive reads were listed from what listings and refreshes do.

### A26. Rules of a grant that had not reached some existing code

The last full review found no wrong decision. It found places where a rule stated here met a command, a record or an
ask that the spec or the list had not named.

- **Only a start moves a grant.** A link shares the start's code, and built as written it would have given an open
  Errand the entry's approval.
- **A generation is never saved where a later call compares it.** The saved base conflict holds the whole merge
  request, so a grant ended at that very stop would have left the continuation refused. Review's stored policy request
  had the same fault (pass 1, F19), and the rule is now stated once.
- **Every logged ask shows the level and the range.** Only the boundaries built them, and the next report starts after
  the last answered ask, so the commits behind a findings ask might never have been shown as a range.
- **A changed entry offered at a close is approved as a queued entry,** before its Errand opens. An approval of the
  open Errand cannot exist yet, since the claim is drawn at the open. Starting it without a run withdraws the old
  approval first, so no second question follows.
- **Losing full protection suspends a grant,** as a lowered ceiling does.
- **Cut: each entry type's schema reaches `main` before any build writes one.** The two trial Errands write entries
  before this unit lands, so the rule and the trials could not both hold. A build that does not know an entry releases
  nothing on that log, which is what the rule was for.

### A27 and A28. Three rules that now live in one place each

Three points had drawn a finding in at least three looks each. Every repair had fixed the place a finding named, and the
next look found another. A28 leaves one place for each.

- **Only the open judges a queued approval.** A26 had the offer at a close say whether the approval matches, and A27
  added the ceiling and the protection to it. But the offer is made from the main checkout and the open can run in
  another, whose settings may differ. And an approval left in place at a start without a run could be used after all,
  once a setting was put back. The offer now says only that an approval exists. The open judges it, and where it cannot
  be used, the open's own result is the ask. A start without a run always withdraws the approval first.
- **One rule for every ask that no boundary makes, in `DEV-RULES.ARC`.** A26 named the findings asks, and A27 listed
  every ask by file. The list still missed the one `review-response` makes when an approved fix is corrected before its
  commit. A rule in the file every session loads covers them all. The price is that a session can more easily miss it
  there than in the workflow it is following. `session-recover` keeps its own line, since a stopped recovery may not
  have reloaded the rules.
- **The two commands after a conflict take no generation.** They only check the merge and name the review it owes. A26
  kept the generation out of the saved conflict, and A27 left it out of the printed commands, which made the next
  command fail wherever the grant still stood: the session may add only what a result names, and that result can name
  nothing (`SpineRemedySchema`).

### A29. A recovery stop that cannot be logged

A28 lets the answer to such a stop count as it does today, while criterion 35 says that every ask of a run is logged.
Verification would have been held to both. A criterion is never edited, so criterion 41 names the one exception and D2.5
points to it.

## What was cut from the first aim

The aim is one durable autonomy level for each work item. These 35 things were in it, or followed from it, and are not
in this design.

| Cut                                                                    | Count | What became of it                                                                            |
| ---------------------------------------------------------------------- | ----- | -------------------------------------------------------------------------------------------- |
| The design-unit levels, `task` through `implementation`                | 1     | `unit-scoped-review`                                                                         |
| The design-unit levels, `merge-ready` and above                        | 1     | `merge-ready-and-design-delegation`                                                          |
| Relays and orchestration                                               | 1     | `execution-delegation-doctrine`                                                              |
| The first step of a merge given ahead                                  | 1     | `errand-merge-release`                                                                       |
| The release of a granted Errand's review rounds                        | 1     | `errand-review-release`                                                                      |
| A person's confirmation before a merge                                 | 1     | `merge-confirmation`                                                                         |
| One answer for a list of merges                                        | 1     | Not built (`spec-errand-merge-release.md`)                                                   |
| Parts of the release wrappers                                          | 8     | Not built (`draft-interlock-release-refinement.md`, "What goes, each a cut" and its table)   |
| A grant under partial protection                                       | 1     | Not built                                                                                    |
| Named exceptions inside a run                                          | 1     | Possible later. A person withholds the grant or stops the run                                |
| Commits released at settings nobody chose                              | 1     | Waits for the always-on commit command                                                       |
| A personal default level, and advice on which to pick                  | 1     | `unit-scoped-review`                                                                         |
| The level in the harness's own status line                             | 1     | Not built. ARC shows it in its own output                                                    |
| A record that someone read an exact revision                           | 1     | Not built                                                                                    |
| Taking publication or review alone out of a grant                      | 1     | Not built. A push setting holds publication                                                  |
| A grant for an Errand opened from several entries                      | 1     | `errand-queue-lists` settles how approvals combine                                           |
| Resuming a grant after a sync conflict                                 | 1     | Not built. A new approval clears it                                                          |
| The run's whole log in the recovery reading                            | 1     | Partly kept: the approved plan and the open span                                             |
| A count of how often each limit happens                                | 1     | Not built. A sign says where to look                                                         |
| Driving one granted run from two clones at once                        | 1     | Not built. A run can be moved                                                                |
| Giving an Errand's merge ahead after one of its decisions was reversed | 1     | Not built. The merge takes its own ask                                                       |
| A separate yes to merging with review switched off                     | 1     | Not built. The ask and the confirmation say it in words (A1)                                 |
| A run going on through a base merge made by hand                       | 1     | Not built. It stops for the person before the commit (A3)                                    |
| Giving a merge ahead again under a grant that lost it                  | 1     | Not built. The merge takes its own ask, or a new grant gives it (A10)                        |
| A change to how strict review is, suspending a grant                   | 1     | Not built. A change to the configured sources still suspends it (A12)                        |
| A merge given ahead that survives a stop                               | 1     | Not built. A run that stops takes its own merge ask (A14)                                    |
| A change of the reviewer the person chose, suspending a grant          | 1     | Not built. A change to the configured sources still suspends it (A17)                        |
| Giving merges with a queue wherever a grant is allowed                 | 1     | Not built. A queue offers them only where an Errand's own ask could offer a merge word (A20) |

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
  `spec-errand-merge-release.md` holds it.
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
- **A rule for each text that makes a commit or a push.** Every look found another such text, or another exception. D3.6
  states one rule for all of a run's commits and pushes, and names the few outside it (A18).
- **Starting a later span after the commit that was approved.** Nothing records which commit that was when the commit
  fails and a handoff saves the work. A later span starts at the head the last answered stop recorded, so an approved
  commit shows once more.
- **Listing what does not end a merge given ahead.** Each look found a case the list left open, or one where it
  disagreed with the conditions. D3.11 lists everything that ends it, and nothing else does.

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
- **A third complete look at the amended spec, and a fourth at the task list.** See § Risks accepted.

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

The review of the task list left these. Each takes an unlikely case, and none loses saved work.

- **A fork's change request, in two places Task 3.3 does not cover.** A second lookup, by commit, could find one after
  the first had missed it. And a close could record the number of a fork's request that was merged from the very same
  commit. Publication is the case that matters, and Task 3.3 checks it.
- **Two sessions or two machines that act in the same moment.** A start without a run can pick up an approval the person
  has just given on another machine. An approval withdrawn on one machine and given again on another can read as gone. So
  can one dropped and then given again, which takes a second approval. An automatic start can take the second entry as
  the first becomes ready. A promotion can miss a reversal that arrives while it runs, which the log still shows.
- **A setting changed in the middle of a run.** A findings report can name a commit and a push that the new setting then
  holds, which costs one more question. A push printed before the change can still go out, of the Errand's own branch.
- **A mistyped or empty ceiling.** A mistyped one also stops the overlap check, as any mistyped setting does. An empty
  one passes `arc config validate` while runs are refused, and the refusal names the setting.
- **A note that no ask shows.** It takes a run moved without being left, and a note the first clone had not synced. The
  note stays in the log.
- **Extremes of size and shape.** About 500 log entries of the longest length keep an Errand from closing until its log
  is shortened. A folder path thousands of characters long makes a close report an error after it has finished. A file
  name with a space at its edge has its overlap raised at the first boundary and not at the launch. A clone that cannot
  fetch the base and never has shows no range at that stop.
- **Faults the list's review did not find.** Each of its three complete looks found serious ones, and the last found
  five. A fourth would probably find a few more places where the plan meets code it does not name. The build works in
  that code, with its own tests and review. No independent reader has read the last two repairs: Task 5.3's tests for a
  queue that is reordered or edited just before a start, and criterion 41.

## What the sibling units still need

Repairs to sibling drafts that no independent reader has read. Each unit's own review reads them first.

| Unit                                | What to read                                                                                                                                                                           |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `errand-merge-release`              | Nothing more. Its spec is settled, and A23 follows it                                                                                                                                  |
| `errand-review-release`             | The Scope Boundary line on the merge ask's two answers; entry `2e05cd40`, on which looks with findings end a merge given ahead                                                         |
| `unit-scoped-review`                | Items 6 to 8 of entry `e965717d`; the two wider-level eval runs, held as entry `98515d27`; entry `a256c051`, on where `implementation` stops when its first review follows publication |
| `interlock-release-refinement`      | The condition that its commit command lands before the first public release; whether it can land alone (`35dda44c`); the addition to `9473b395`                                        |
| `merge-ready-and-design-delegation` | Entry `c970aa62`                                                                                                                                                                       |
| `errand-queue-lists`                | How several approvals combine (`1a28da93`)                                                                                                                                             |

Faults this unit's review found in other work, each fixed where it is held:

- a retried publication could leave the pull request without its draft lock: `5b2f45db`, fixed by #1678;
- the change gate's words promise a fresh read of every fix: project inbox `a2459ef6`;
- the archive readers scan a quarter again for each folder: project inbox `3f4ee1e2`;
- a moved base strands a pending hosted review: `review-request-contracts`' entry `ba66a68d`.

One fault is open in other work and is no prerequisite: a sync that pushes a reopened unit's branch ahead of its read
(capture `f25f79ad`). It loses the order of a read and never the read, so it can land at any time.

## What this unit and `errand-merge-release` still owe each other

A19, A20 and A23 hold what that unit's settled spec asks of this one. One thing stays open between them.

- **A change to D2.5's wording goes to that unit's session.** Its spec builds on how a log entry states its type, and
  on the form of a merge's `act` and `close` entries. This unit's review changed neither. If the build changes one, its
  session is told then.

Its spec settles the fields of `merge-word`, the names of its settings, the reader of the base branch's copy and the
function that checks the conditions. Task 5.5 uses all four.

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
