# Draft: Errand Merge Release

- **Origin:** extracted from `autonomy-levels` on 2026-12-23. `spec-autonomy-levels.md` holds the model this unit
  serves.
- **Cohort:** `approval-flow-refinement`
- **Purpose:** Let a person give an Errand's merge approval ahead of time, at its change gate, with the CLI checking the
  conditions at the exact head before it merges.

## Planning Continuity

- **Readiness:** formalization-ready by the author's check. A review returned two places to shaping, how the word is
  recorded and the rule for what ends it, and both are settled here. A fresh review of the rewritten design has not run.
- **Resolved:** three asks can give the word, and each word stands alone; a word names the head committed for its answer
  and covers what that head would land; it lives in the work item's autonomy log, with each ending; what ends it, and
  that an ending is written before the person is asked; the conditions, with what the review and overlap conditions
  read; how a hold applies; what the second step shares; the limits it states; what precedes switching it on; it needs
  no grant.
- **Open:** nothing in the design. `autonomy-levels`' spec takes the log's new entry type as its own amendment, and how
  an entry states its type is settled with that unit before this unit's spec is reviewed.
- **Next:** a fresh review of the draft, then create-spec.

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

- **At the change gate, for one Errand.** The ask a person already answers offers the word and says that it may be the
  last ask for that Errand. The session offers it only where this step is turned on and the change already passes the
  path and size conditions. It needs no grant, so it works in today's flow, under `branch.protection: full`.
- **Three asks can give it.** A change gate, a findings ask and the author check's ask (`code-review`, § Author check):
  each is where the person approves the change or a change to it. The word is offered each time and never assumed. An
  Errand whose log shows a grant is offered none at any of them, and a word given before the grant stops counting: its
  merge then goes by the grant's own rule (`spec-autonomy-levels.md`, D3.11). Each word stands alone: it covers the
  change as it stands once that ask's commit is made, and rests on no earlier word. So a word given with fixes covers
  the whole change with those fixes in, anything committed since the last gate included. The ask says so, and says what
  giving it there costs: the person has seen the proposed fixes and not the fixed change, which a read covers before any
  merge.
- **What a word names and covers.** The session writes the word right after the commit its answer released: the gate's
  commit, or the commit of the approved fixes. If the session ends first, there is no word, and none is written for a
  head that conflicts with the base, since resolving that takes an ask of its own. The word names that head and the base
  it is compared against, the base branch, and the merge method, the host's merge policy and the path and size settings
  as the ask showed them. It covers what that head would land, and nothing else. At the merge the CLI compares what the
  word's head would land with what the head that would merge would land, by the comparison review makes for an accepted
  stop (`compareReviewToHead`), which sets aside only the roadmap that ARC regenerates (`classifyPathTreatment`). A base
  merge that changes nothing carries the word. Any other difference ends it: a fix or a correction committed with no new
  word, or a base conflict resolved by hand. For a word given at a findings ask the CLI also reads review's own records:
  the set was approved (`DispositionApprovalSchema`) and its recorded fix produced the head the word names
  (`ErrandReviewFixResponseSchema`).
- **What ends it.** A difference in what would land, a failed condition, a withdrawal, and any other ask about the
  Errand. The merge command writes the ending itself when a condition fails. The session writes one before it shows any
  ask about the Errand, so an ask left unanswered never leaves a word standing, and a findings ask, the author check's
  ask or a change gate can then give a new one. Three cases are named. A commit or push that the project's settings hold
  for the person is a release and no decision about the change (`strategy-integration`, § Where Integration Stops), so
  it neither ends the word nor gives one. A findings ask that also carries the ceiling choice (`code-review`, § Ceiling
  override) can give a new word like any findings ask, and an accepted stop chosen there still fails the review
  condition. A fix made with no ask is a difference, so the unasked review rounds that `errand-review-release` builds
  for a granted Errand are the second step's to settle.
- **No new word at any other ask.** Those are a base conflict resolved by hand, a direction on a host's review, a
  ceiling choice asked alone, and a question the session asks of its own. Giving the word there is cut. What is lost is
  that the merge is asked for after one of them, as today: five of the 70 replayed merges met such an ask after their
  last word, four of them an ask that an Errand's review no longer makes (what it rests on, below), and none that the
  replay passes met a base conflict. No unit takes it up. It is reopened if the count of the first 30 merges shows those
  fallbacks matter (capture `41e9d70b`), which the project manager measures.
- **Why a word may be given again.** `autonomy-levels` ends a merge given with a queue's approval at any stop, a
  findings ask included (`spec-autonomy-levels.md`, D3.11), and a log holds every ask there. Here that rule would leave
  the word seldom reaching a merge, because a local review's first look usually finds something. Among this project's
  archived Errands whose first look ended between 2026-12-02 and 2026-12-24, 71 of 82 first looks by a local source had
  findings, against 9 of 119 by the hosted one (counted from review's stored outcomes). The author check adds its own
  round: 28 Errands merged from 2026-12-02 to 2026-12-29 carry a code-review fix commit that names no disposition set,
  the form the author check's fixes take (`code-review`, § Author check; counted from the base branch's history).
- **Where the word lives.** In the work item's autonomy log (`work-item/autonomy-log` in `KIND_MECHANISMS`), which
  `autonomy-levels` defines as the list of what happened to a work item under a person's word
  (`spec-autonomy-levels.md`, D2.5): one entry for each word and one for each ending, of one entry type this unit adds.
  The log's `change` entries are the sign of a grant there (D2.5, D3.11), so a word given with no grant takes a type of
  its own, and `autonomy-levels`' spec takes that type as its own amendment. An ending names the word it ends, and a
  word that any ending names is ended: entries written in two clones both survive a sync (`mergeEntryText`), and their
  order afterwards says nothing of when each was written (`orderEntries`). The ending the merge command writes as it
  admits a merge is that merge's record: it holds the evidence for each condition, and a merge made this way stores
  nothing else. It names the exact request it admitted, so a retry of that request where the host had not finished goes
  on from it (`mergeErrand`), and any other merge finds the word ended. For the second step it names the grant and its
  generation in place of a word. The Errand's own record is unchanged. That keeps an ending out of reach of a competing
  write, which a single-writer record settles by keeping one side (`chooseRecord`), and it leaves the Errand as older
  builds read it. No checkout lays the log as a file (`UNLAID_LIST_KINDS`), so a word is not given by editing one. The
  second step reads the same list.
- **The conditions, checked by the CLI at the exact head.** A code review settled at that head with no finding open, as
  review itself answers for that head (`readActReviewClosure`, which `createErrandMergeDependencies` calls before every
  Errand merge): a look it credits with complete coverage of what would land (`spec-autonomy-levels.md`, D3.10). The
  merge's own refusal is not that answer: it does not come where review is switched off, where an accepted stop holds,
  or where the store keeps no state off the branch, and none of those is a settled review, so each brings the merge ask.
  The condition never takes the session's statement, a recorded outcome alone, or the obligation's state, which reads
  settled when review is switched off (`readErrandRoutedObligation`). The others: the word's comparison above; required
  checks green; no conflict with the base; no review the host requires missing; no file in the paths the project names;
  at most the size the project sets, 400 changed lines to start; the base branch, the merge method, the host's merge
  policy and those path and size settings each as the word names them; this step turned on; no grant shown in the log;
  and an overlap read of other in-flight work that is complete and clean (below). While review is still open, or a wait
  for checks has ended with them unfinished, or the host, the remote or the comparison cannot be read, the word stands
  and no ask comes: the merge command halts and names what to repair. Any other failure ends the word and brings today's
  merge ask, with the condition named. A head that conflicts with the base is one, since resolving it takes an ask of
  its own, and so is a word whose own commits are lost. `merge-confirmation` adds one more condition when it lands: no
  confirmation owed (`draft-merge-confirmation.md`). Each merge made this way records the word it relied on and the
  evidence for each condition, in the ending it writes to the log (above).
- **The overlap read.** It passes only on positive evidence: for every other in-flight work item, at every tip this
  clone can see for it, a path read that loses nothing, all on one observation (`detectForeignArtifactOverlap`;
  `spec-autonomy-levels.md`, § Prerequisites and D3.9). It opens by fetching what it reads, since today's inventory is
  derived without a fetch (`deriveStoreInFlight`) and the advisory read reports it as reachable all the same
  (`runStoreErrandOverlap`). Parked work is not in flight for this condition: nobody is deciding its order, and it meets
  whatever landed when it resumes. The read names what it left out on that ground, where today it drops a parked entry
  without listing it (`detectForeignArtifactOverlap`). A matched path fails the condition, and so does anything else the
  read cannot show. Two limits stay open. Another work item's work that has not been pushed from another machine is
  outside any read from this clone, and an edit made to another work item after it was last read, pushed or not, is
  outside any read at all, since a later read leaves its own window. In both the Errand lands over a path another work
  item also changed, and that item meets the change when it next takes in the base. Nothing closes either, and today's
  merge ask sees neither. The read rests on the repairs to today's overlap read (project inbox `eaf24b5e`): this step is
  switched on only after they land, and this unit's spec takes them if they have not.
- **What the second step shares.** The log, the decision record, and every condition but three. The comparison and the
  endings above are the first step's alone, since a word given with a queue names no head and any stop ends it for good
  (`spec-autonomy-levels.md`, D3.11). So is this step's setting, since the second step is held through its grant. The
  base branch, the merge method, the host's merge policy and the path and size settings are compared there with what the
  queue's confirmation showed.
- **Stopping it.** The person withdraws the word at any time, by an ending the session writes on their say. It stops the
  next merge and never one the merge command has already admitted (`spec-autonomy-levels.md`, D2.11). The merge command
  brings in what the remote holds of the Errand's records before it reads the log, and makes its own record only against
  the log it read, so a withdrawal that reached the remote first stops the merge. A project holds every merge given
  ahead by turning this step off, with a setting a person can change without a merge to the base branch. While it is off
  no word is offered or written. A merge that reaches it takes its ask and its word ends there, and a word whose merge
  was not attempted stands when the step is turned on again. The second step is held through its grant, which releases
  nothing while it is suspended (`spec-autonomy-levels.md`, D2.3); this step has no grant, so the setting is its hold.
- **A limit: the session relays the answer.** Each limit here lies outside what the merge command can read, so it adds
  no check. Nothing the CLI reads can show that a person spoke: the session writes the word on their answer, as it
  carries out every approval today, the merge's included. Between an answer and its word only the session acts, so what
  it commits there rides under the word, such as a commit gate's correction or a fix that differs from the one approved.
  What is lost is a merge of something the person did not see, on a head that a credited look has read. Recording the
  content a gate showed, and accepting only a commit that matches, would close it at a gate and not at an ask for fixes,
  where the fixes do not exist yet. It is not built.
- **A limit: an ask shown with no ending written.** Only the session knows that it asked. If it asks a question of its
  own without ending the word first, the word stands. What is lost is a merge that goes through past an answer the
  person still owed. A record of every ask shown would close it, and `autonomy-levels` builds one for a granted run
  only.
- **A limit: a withdrawal not yet synced.** A withdrawal written in another clone stops the merge once it reaches the
  remote. Until then this clone cannot see it, and only that clone's sync closes it.
- **A limit: an older build.** A build without the log's kind knows no word, so an ask made there ends none and the word
  outlasts it. It reads the log as one of the Errand's companion files (`decodeCompanion`) and lays no file for it,
  since an Errand's checkout holds only its description and its inbound list (`errandPath`), so no word is written there
  by hand. That takes one Errand worked on two versions of ARC, and only updating the older one closes it. Do not run
  the Errand on an older build while a word stands (`spec-autonomy-levels.md`, § Rollout and compatibility).
- **A limit: a conversation on the pull request.** The host's own rules hold what the host blocks: a failing required
  check, a review it requires, a conversation the repository requires resolved. A conversation it does not require
  resolved is not a condition, where today's merge ask has the person look. What is lost is a comment merged past
  unread, and the repository's own rule closes it.
- **What it rests on.** From 2026-12-02 to 2026-12-23 this project's Errand runner asked for 72 merges over 70 pull
  requests, and every answer was yes. No run of CI on the base branch failed after them, and no later fault has been
  traced to one (counted from the runner's session log, the host and the base branch's CI runs). Replayed over those 70
  under this rule, with the thresholds fixed first, 37 merge with no ask: the paths stop 23, size 3 more, an answer
  other than yes 1, a correction committed with no ask 1, and an ask that gave no word 5. Four of those five asked to
  approve a further review pass or its route, which an Errand's review no longer asks (`code-review`, § Convergence), so
  41 would merge as review runs today. The replay takes the word as given at every ask that could give it. No recorded
  merge holds a word, so the built check runs on them over words a test writes at those asks' commits. For the review
  condition it reads the clean last look recorded at the exact merged head, which stands in for review's own answer:
  those merges predate the launches a credited look needs (`readLaunchStartingPoint`), so the built review condition is
  tested on later Errands (§ Success Signal). Not covered: the overlap condition, which reads other checkouts as they
  stand at the merge and cannot be replayed from records; a fault only the nightly Windows and macOS run finds, and a
  change that is wrong yet passes its review and checks, which the merge ask does not catch today either.
- **Before it is switched on,** the test § Success Signal names passes, the repairs to today's overlap read have landed
  (project inbox `eaf24b5e`), and no command the project's cost rule names still reads a finished item's files it does
  not need (cost, below). The replay is rerun weekly as merges are added. The first merge made this way also waits for a
  repair to how review records a result, which the project manager names when it lands.
- **Not built: one answer for a list of merges.** The project manager counts the first 30 merges where the word could
  have been given, with the reason for each that fell back to an ask. The list is built if at least a third fell back
  and they tend to wait in groups. Lost until then: each fallback takes its own ask, as today. The count reads merges
  made after this unit lands, so the question is held outside it, as capture `41e9d70b`.
- **Cost.** One log for each Errand that is given a word, a few entries long, written at that Errand's asks and read at
  its merge. At the merge: one comparison of two heads; one check over one head's review state, checks and diff; and the
  overlap read, which is the one `arc errand check` makes today (`runStoreErrandOverlap`) with a fetch before it, and
  grows with the work items in flight and their checkouts. None of that runs at session start, in status or in a
  projection refresh. What grows with finished Errands is the archive: a log archives with its Errand. A command the
  project's cost rule names must not read a finished item's files it does not need, and three known reads still do: a
  listing by kind (`listCapturedRecords`; project inbox `725e88ea`), and the two that load the whole saved state
  (`captureRefViewState`; project inbox `f9354e0e`), a full rebuild and a refresh where the checkout's view is `cohort`
  or its owner listing came back incomplete. Each would read every archived log. So the step is not switched on, and no
  log is written outside a test store, until none is left. What remains after that is one file name and one format entry
  for each finished Errand that held a word, in listings and folder metadata those commands already read. That is about
  half of the 250 bytes `spec-autonomy-levels.md` D2.10 accepts for a granted Errand's grant and log, reached here by
  Errands with no grant, and it is accepted on the same terms. The build shows the bound with a test that seeds finished
  Errands holding a log, for one set and for twice as many, over the commands the project's cost rule names. It finds
  any read not listed here, names the known ones as its only growth until they are narrowed, and passes with no
  exception before the step is switched on.

## The decision record

One record, ADR-055, written with this unit's build, amends `DEV-RULES.ARC` § Merge authority and the exact-head
sentence of § Review-Increment Invariant, with `strategy-integration` § Terminal Integration Authority. A merge still
takes the person's explicit approval, which they may give ahead for one Errand or for a `determinate` list, under
conditions the CLI checks at the exact head. The record keeps the invariant's point, that a merge approval is never
inferred, and says why the conditions are the CLI's to check and never the session's to judge. It covers both steps.

It displaces part of ADR-051 for an Errand's approval given ahead. Where that record binds a merge approval to an exact
head, a word binds to what its head would land, with the target, the merge method and the host's merge policy as before.
ADR-051 carries a dated annotation that points to it.

One rule decides what else the record touches: every shipped text that says a merge takes its own ask, or that merge
authority never reaches a moved head, is amended or read against the record, and the build finds them by search. Those
known today are `code-review` § Following a printed step and § Findings round, `run-errand`'s integration interlock,
`strategy-integration` § What must hold and § Where Integration Stops, `strategy-workflow-authoring` § Interlock
markers, the always-loaded brief's vocabulary line, `DEV-RULES.ARC` § Scaled Process, Invariant Discipline and the
cohort record's floor.

That record is the ADR disposition of every decision in § The merge given ahead: a new ADR this unit delivers, with
ADR-051's annotation as an amendment. It covers which asks give the word, what a word names and covers, where it lives,
what ends it, the conditions, how a hold applies, the limits and the cost it accepts. The starting size of 400 lines
takes none, as a value a setting carries, and neither does the order in which the step is switched on.

## Scope Boundary (Won't Do)

- No level and no agent supplies a merge approval. This unit lets a person give theirs early, and nothing else.
- Errands only, under `branch.protection: full`. A design unit's merge is unchanged, and under `partial` an Errand is a
  direct commit on the base branch, with no merge to approve (`run-errand`, § Ship — partial protection).
- One answer for a list of merges is not this unit's to build: the count that decides it reads merges made after this
  unit lands (capture `41e9d70b`).
- The second step, the word at a queue's approval for a `determinate` list, is built with `autonomy-levels`' grant. It
  moves here only as the fallback § The merge given ahead states.
- A word is given only at the three asks § The merge given ahead names, and no record of the asks a session shows is
  built here.
- The content a gate showed is not recorded. A word names the head committed for its answer.
- A fix made with no ask ends the word. Review rounds that run unasked are `errand-review-release`'s, for a granted
  Errand.
- No read of a pull request's conversations is built.

## Inbound dispositions

| Entry                                            | Outcome | Fold location                                                                       |
| ------------------------------------------------ | ------- | ----------------------------------------------------------------------------------- |
| `b3c7b3a7`, what the overlap read must establish | fold    | § The merge given ahead, the overlap read; the shortfalls it lists, § For the spec  |
| `aa5a554c`, an older build's ask                 | fold    | § The merge given ahead, a limit: an older build                                    |
| `c7e99aaa`, an ask waiting for its reply         | fold    | § The merge given ahead: what ends it; a limit: an ask shown with no ending written |

## For the spec

- the verbs that write a word and an ending, how a log entry states its type, the evidence held as a verdict with an ID
  or a count for each condition, inside the log's limit on an entry (`spec-autonomy-levels.md`, D2.5), and what these
  writes add to the kind's row in the state-storage register (`cohort-state-storage.md`);
- the type's parser reaches the base branch before any build writes an entry of it, and the check that a log shows a
  grant is built by whichever of this unit and `autonomy-levels` lands second;
- the names and defaults of the path and size settings, and of the setting that turns the step on, with where it lives
  so that it changes without a merge;
- how the change-gate ask is composed, and how each ask that can give the word says what it covers;
- how the merge command brings in the Errand's records before it reads the log, and how its own record is made against
  the log it read (`observations` on the store's batch write);
- how the merge command reads the review state from the store, and which fields of review's answer are the positive
  evidence (`creditedLook`, `codeBar`);
- the host's review verdict as a condition the merge command reads itself, where today `arc review status` reads it
  (`hostReviewStatus`);
- each reason the comparison gives for not running (`could-not-run`), placed on the conditions' rule: repaired and tried
  again, or the word's commits are lost;
- the overlap read's shortfalls that `autonomy-levels`' draft review found, each an instance of the rule: a warning or
  an unreadable inventory (`deriveStoreInFlight`); a local head that differs from its tracking ref
  (`projectInFlightToOverlapRoster`); the two probes reading different tips (`committedMatches`, `uncommittedMatches`),
  which the read sees, reads again, and fails on a tip that keeps moving; and the repairs of `eaf24b5e`;
- two more instances: a missing identity answered with an empty list (`handleErrandCheck`), and no target path classed
  as code answered with an empty list (`runStoreErrandOverlap`);
- the merge's result is read by its `state`, since a stopped `arc errand merge` can exit 0 (capture `4fe4a65d`), and the
  approved head it sends has no test yet (project inbox `de1305cb`);
- `run-errand.md` and `DEV-RULES.ARC.md` are close to their read budget (`read-budget.json`), so text this unit adds
  there is cut from what they hold, and the merge command's result names the next step in place of a new branch in the
  workflow;
- the test that replays the 70 recorded merges and the words it writes for them, the set of later Errands the review
  condition is tested on, and the seeding of the cost test.
