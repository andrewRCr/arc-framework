# Draft: Errand Merge Release

- **Origin:** extracted from `autonomy-levels` on 2026-12-23. `spec-autonomy-levels.md` holds the model this unit
  serves.
- **Cohort:** `approval-flow-refinement`
- **Purpose:** Let a person give an Errand's merge approval ahead of time, at its change gate, with the CLI checking the
  conditions at the exact head before it merges.

## Planning Continuity

- **Readiness:** formalization-ready by the author's check. A review returned two places to shaping, how the word is
  recorded and the rule for what ends it, and both are settled here. A fresh review's first pass and two checks of its
  corrections are folded in, and its second pass has not come back.
- **Resolved:** three asks can give the word, and each word stands alone; a word names the head its answer left and
  covers what that head would land; it lives in the work item's autonomy log, with each ending; what ends it, and that
  an ending is written before the person is asked; the conditions, with what the review and overlap conditions read; how
  a hold applies; what the second step shares; the limits it states; what precedes switching it on; it needs no grant.
- **Open:** nothing in the design. `autonomy-levels` amends its spec to follow this draft (§ The merge given ahead,
  where the word lives), and how an entry states its type is settled with that unit before this unit's spec is reviewed.
- **Next:** the review's second pass, then create-spec.

## Problem / Motivation

Under `branch.protection: full` an Errand asks the person twice, at its change gate and at its merge. In this project's
record the second answer changed nothing: all 72 merge asks were answered yes (§ The merge given ahead, what it rests
on). The merge still has to be the person's own decision. What can change is when they give it.

## Success Signal

- An Errand whose change gate carried the word merges with no further ask when every condition holds at its exact head,
  and the merge records the word and the evidence for each condition.
- A failed condition brings today's merge ask, with the condition named.
- Before it is switched on, the built check gives the replay's verdicts on the 70 recorded merges for the path, size and
  word conditions, over words a test writes at the asks the replay names. It gives the same verdicts as an independent
  reading of the records on at least ten Errands reviewed since review began recording launches (#1664), most of them by
  a local source and at least three with findings, the review condition included. The overlap read is shown on work
  items built for the test: a clean read, an overlap, and each thing it cannot see. No later fault is found among the
  merges it passes in either set.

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
  change as it stands once that ask's answer is carried out, and rests on no earlier word. So a word given with fixes
  covers the whole change with those fixes in, anything committed since the last gate included. The ask says so, and
  says what giving it there costs: the person has seen the proposed fixes and not the fixed change, which a read covers
  before any merge.
- **What a word names and covers.** The session writes the word once its answer is carried out. The word names the head
  that answer left: the commit it released, the gate's or the approved fixes', or, where it released none, the head the
  ask was about. If the session ends first, there is no word, and none is written for a head that conflicts with the
  base, since resolving that takes an ask of its own. With that head the word names what else decides what would land
  and where, as the ask showed it: the base it is compared against, the Errand's branch and the base branch, the merge
  method, the host's merge policy, and the path and size settings. It names no pull request: what would land does not
  depend on which request carries it, and a word can be given before one exists. The word changes nothing about how ARC
  identifies the Errand's request: wherever that fails, nothing merges on the word, and the word stands. The word covers
  what its head would land, and nothing else. At the merge the CLI compares that with what the head that would merge
  would land, by the comparison review makes for an accepted stop (`compareReviewToHead`), which sets aside only the
  roadmap that ARC regenerates (`classifyPathTreatment`). The word holds while the two are the same, so a base merge
  that changes nothing carries it, and so does a correction that was undone or that the base also took. Any other
  difference ends it: a fix or a correction committed with no new word, or a base conflict resolved by hand. A word
  given at a findings ask is honored only where review's own records also show that set approved and the head its
  response left, which is the head the word names. Where they do not show it, the word ends and today's ask comes.
- **What ends it.** An ending in the log: for a difference in what would land, a failed condition, a withdrawal, or any
  other ask about the Errand. The merge command writes the ending itself where a failed condition ends the word (the
  conditions, below). The session writes one before it shows any ask about the Errand, so an ask left unanswered never
  leaves a word standing, and a findings ask, the author check's ask or a change gate can then give a new one. A merge
  attempt ends nothing: every run of the merge command reads the log for an ending first and checks every condition
  afresh, and a run that finds the merge already landed only closes the Errand (`runErrandMerge`). Three cases are
  named. A commit or push that the project's settings hold for the person is a release and no decision about the change
  (`strategy-integration`, § Where Integration Stops), so it neither ends the word nor gives one. A findings ask that
  also carries the ceiling choice (`code-review`, § Ceiling override) can give a new word like any findings ask, and an
  accepted stop chosen there still fails the review condition. A fix made with no ask ends the word wherever it changes
  what would land, so the unasked review rounds that `errand-review-release` builds for a granted Errand are the second
  step's to settle.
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
  its own. An ending names the word it ends, and a word that any ending names is ended: entries written in two clones
  both survive a sync (`mergeEntryText`), and their order afterwards says nothing of when each was written
  (`orderEntries`). The merge's record is the one that spec gives a merge given ahead (D3.11), and this unit adds no
  entry for it: the act entry the merge command writes as it admits the merge (D2.4), which names the word where there
  is no grant and holds the evidence for each condition, and the close entry written once the host confirms the landing
  (D3.12), which names the landing and every act entry for that request and head (a limit, below). An act entry ends
  nothing (what ends it, above), and a merge made this way stores nothing else. Whichever of this unit and
  `autonomy-levels` lands first builds those two entries, their parser and the halt on an entry a build does not know
  (the conditions, below), and the other builds the check that a log shows a grant. Every passage of
  `spec-autonomy-levels.md` that restates this unit's asks, conditions or record, its log entries included, follows this
  draft, and that unit amends them. The Errand's own record is unchanged. That keeps an ending out of reach of a
  competing write, which a single-writer record settles by keeping one side (`chooseRecord`), and it leaves the Errand
  as older builds read it. No checkout lays the log as a file (`UNLAID_LIST_KINDS`), so a word is not given by editing
  one. The second step reads the same list.
- **The conditions, checked by the CLI at the exact head.** Each passes only on a result the CLI read at that head, and
  where it has none the condition does not pass. A code review settled at that head with no finding open, as review
  itself answers for that head (`readActReviewClosure`, which `createErrandMergeDependencies` calls before every Errand
  merge): a look it credits with complete coverage of what would land (`spec-autonomy-levels.md`, D3.10). The merge's
  own refusal is not that answer: it does not come where review is switched off, where an accepted stop holds, or where
  the store keeps no state off the branch, and none of those is a settled review, so each brings the merge ask. The
  condition never takes the session's statement, a recorded outcome alone, or the obligation's state, which reads
  settled when review is switched off (`readErrandRoutedObligation`). The others: the word's comparison and, for a word
  from a findings ask, review's record of it, both above; the host's rules requiring at least one check on the base
  branch, and every check they require passed at that head; no conflict with the base; no review the host requires
  missing; no file in the paths the project names; at most the size the project sets, 400 changed lines to start, which
  is what `resolveChangeStats` counts from the head's merge base with the base branch to the head, whatever the offer
  counted; the base branch, the merge method, the host's merge policy and those path and size settings each as the word
  names them; this step turned on; no grant shown in the log; and an overlap read of other in-flight work that is
  complete and clean (below). A repository whose base branch requires no check does not use this step: no word is
  offered there, and a word that reaches a merge there ends. While review is still open, or a wait for checks has ended
  with a required check unfinished or not yet reported, or the host, the remote or the comparison cannot be read, or the
  log holds an entry whose type or fields this build does not know, the word stands and no ask comes: the merge command
  halts and names what to repair, which for such an entry is updating ARC. A build from between this unit's landing and
  `autonomy-levels`' would otherwise read past that unit's entries, a grant's among them. Any other failure ends the
  word and brings today's merge ask, with the condition named. A head that conflicts with the base is one, since
  resolving it takes an ask of its own, and so is a word whose own commits are lost. `merge-confirmation` adds one more
  condition when it lands: no confirmation owed (`draft-merge-confirmation.md`). Each merge made this way leaves the
  record named above: the word it relied on and the evidence for each condition.
- **The overlap read.** It passes only on positive evidence: for every other in-flight work item, at every tip this
  clone can see for it, a path read that loses nothing, all on one observation (`detectForeignArtifactOverlap`;
  `spec-autonomy-levels.md`, § Prerequisites and D3.9). It opens by fetching what it reads, since today's inventory is
  derived without a fetch (`deriveStoreInFlight`) and the advisory read reports it as reachable all the same
  (`runStoreErrandOverlap`). Parked work, held in planned placement, is not in flight for this condition: nobody is
  deciding its order, and it meets whatever landed when it resumes. It is outside the read's inventory, which lists
  active placement alone (`addWorkUnits`), so it is neither read nor listed. Paused work in active placement is read
  like any other. A matched path fails the condition, and so does anything else the read cannot show. Two limits stay
  open. Another work item's work that has not been pushed from another machine is outside any read from this clone, and
  an edit made to another work item after it was last read, pushed or not, is outside any read at all, since a later
  read leaves its own window. In both the Errand lands over a path another work item also changed, and that item meets
  the change when it next takes in the base. Nothing closes either, and today's merge ask sees neither. The read rests
  on the repairs to today's overlap read (project inbox `eaf24b5e`): this step is switched on only after they land, and
  this unit's spec takes them if they have not.
- **What the second step shares.** The log, the decision record, and every condition about the change and the host. The
  base branch, the merge method, the host's merge policy and the path and size settings are among them, each compared
  with what the person was shown: the word here, the queue's confirmation there. The conditions about the word itself
  are the first step's alone: its comparison, its endings and review's record of it, since a word given with a queue
  names no head and any stop ends it for good (`spec-autonomy-levels.md`, D3.11); that the log shows no grant, since the
  second step runs only under one; and this step's setting, since the second step is held through its grant.
- **Stopping it.** The person withdraws the word at any time, by an ending the session writes on their say. The merge
  command brings in what the remote holds of the Errand's records before it reads the log, so a withdrawal its fetch
  brought in stops the merge. One published after that fetch is not read: it stops the next merge and never one already
  under way (a limit, below). A project holds every merge given ahead by turning this step off, with a setting a person
  can change without a merge to the base branch. While it is off no word is offered or written. A merge that reaches it
  takes its ask and its word ends there, and a word whose merge was not attempted stands when the step is turned on
  again. The second step is held through its grant, which releases nothing while it is suspended
  (`spec-autonomy-levels.md`, D2.3); this step has no grant, so the setting is its hold.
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
- **A limit: a withdrawal the merge command has not read.** A withdrawal written in another clone stops a merge only
  once that clone has published it and the merge command's fetch has brought it in. From that fetch to the merge, a
  matter of seconds, nothing this clone reads can show it, as for any act (`spec-autonomy-levels.md`, D2.11). What is
  lost is one merge the person had just taken back, and the remedy is a revert. Nothing closes it.
- **A limit: which admission landed.** A merge can be admitted more than once, when a host call is not confirmed and the
  merge is run again, and it can land with no admission, when a person makes it on the host. The close attributes the
  landing to no act entry, and says so where there is none: the close is given the same target and landing commit either
  way (`closeMergedGeneration`), so nothing ARC reads shows which call landed it. The log then shows that the conditions
  held at each admission of the head that landed, and no more. Nothing closes it.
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
  merge holds a word, so the built check runs on them over words a test writes for those asks, each at the head its
  answer left. For the review condition it reads the clean last look recorded at the exact merged head, which stands in
  for review's own answer: those merges predate the launches a credited look needs (`readLaunchStartingPoint`), so the
  built review condition is tested on later Errands (§ Success Signal). Not covered: the overlap condition, which reads
  other checkouts as they stand at the merge and cannot be replayed from records, so it is shown on work items built for
  the test (§ Success Signal); a fault only the nightly Windows and macOS run finds, and a change that is wrong yet
  passes its review and checks, which the merge ask does not catch today either.
- **Before it is switched on,** the test § Success Signal names passes, the repairs to today's overlap read have landed
  (project inbox `eaf24b5e`), and the build's cost test finds only the growth this draft accepts (cost, below). The
  replay is rerun weekly as merges are added. The first merge made this way also waits for a repair to how review
  records a result, which the project manager names when it lands.
- **Not built: one answer for a list of merges.** The project manager counts the first 30 merges where the word could
  have been given, with the reason for each that fell back to an ask. The list is built if at least a third fell back
  and they tend to wait in groups. Lost until then: each fallback takes its own ask, as today. The count reads merges
  made after this unit lands, so the question is held outside it, as capture `41e9d70b`.
- **Cost.** One log for each Errand that is given a word, a few entries long, written at that Errand's asks and read at
  its merge. At the merge: one comparison of two heads; one check over one head's review state, checks and diff; and the
  overlap read, which is the one `arc errand check` makes today (`runStoreErrandOverlap`) with a fetch before it, and
  grows with the work items in flight and their checkouts. None of that runs at session start, in status or in a
  projection refresh. What grows with finished Errands is the archive: a log archives with its Errand. The project's
  cost rule names the commands that must not do work that grows with finished Errands, and the build's test decides what
  a log adds to them. It seeds finished Errands that hold a log, for one set and for twice as many, and counts the
  objects read and the entries examined by each command the rule names. Known today, each with its project inbox entry:
  a listing by kind (`listCapturedRecords`; `725e88ea`), the reads that load the whole saved state
  (`captureRefViewState`; `f9354e0e`), and the archive read that examines every entry of a quarter once for each of its
  folders (`archivedFolders`; `3f4ee1e2`). The step is not switched on, and no log is written outside a test store,
  until the test finds one growth and no other: the file name and format entry that each such Errand adds to listings
  and folder metadata those commands already read, each examined once. That is about half of the 250 bytes
  `spec-autonomy-levels.md` D2.10 accepts for a granted Errand's grant and log, reached here by Errands with no grant,
  and it is accepted on the same terms.

## The decision record

One record, ADR-055, written with this unit's build, amends `DEV-RULES.ARC` § Merge authority and the exact-head
sentence of § Review-Increment Invariant, with `strategy-integration` § Terminal Integration Authority. A merge still
takes the person's explicit approval, which they may give ahead for one Errand or for a `determinate` list, under
conditions the CLI checks at the exact head. The record keeps the invariant's point, that a merge approval is never
inferred, and says why the conditions are the CLI's to check and never the session's to judge. It covers both steps.

It displaces part of ADR-051 for an Errand's approval given ahead. Where that record binds a merge approval to an exact
head, a word binds to what its head would land on the named base branch from the Errand's branch, with the merge method
and the host's merge policy as before, and to no pull request. ADR-051 carries a dated annotation that points to it.

One rule decides what else the record touches: every shipped text that says a merge takes its own ask, or that merge
authority never reaches a moved head, is amended or read against the record, and the build finds them by search. Those
known today are `code-review` § Following a printed step and § Findings round, `run-errand`'s integration interlock,
`strategy-integration` § What must hold and § Where Integration Stops, `strategy-workflow-authoring` § Interlock
markers, the always-loaded brief's vocabulary line, `DEV-RULES.ARC` § Scaled Process, Invariant Discipline and the
cohort record's floor.

That record is the ADR disposition of every decision in § The merge given ahead: a new ADR this unit delivers, with
ADR-051's annotation as an amendment. It covers which asks give the word, what a word names and covers, where it lives,
what ends it, the conditions, how a hold applies, the limits and the cost it accepts. The starting size of 400 lines
takes none, as a value a setting carries, and neither does the order in which the step is switched on, a temporary
choice that ends once the step is on.

## Scope Boundary (Won't Do)

- No level and no agent supplies a merge approval. This unit lets a person give theirs early, and nothing else.
- Errands only, under `branch.protection: full`, in a repository whose base branch requires at least one check. A design
  unit's merge is unchanged, and under `partial` an Errand is a direct commit on the base branch, with no merge to
  approve (`run-errand`, § Ship — partial protection).
- One answer for a list of merges is not this unit's to build: the count that decides it reads merges made after this
  unit lands (capture `41e9d70b`).
- The second step, the word at a queue's approval for a `determinate` list, is built with `autonomy-levels`' grant. It
  moves here only as the fallback § The merge given ahead states.
- A word is given only at the three asks § The merge given ahead names, and no record of the asks a session shows is
  built here.
- The content a gate showed is not recorded. A word names the head its answer left.
- A fix made with no ask ends the word wherever it changes what would land. Review rounds that run unasked are
  `errand-review-release`'s, for a granted Errand.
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
- the parser of each entry type reaches the base branch before any build writes an entry of it;
- which of review's records shows a findings set approved (`DispositionApprovalSchema`) and the head its response left,
  on each path: a recorded fix (`ErrandReviewFixResponseSchema`), a local set with no fix
  (`ReviewEvidencePerformanceSchema`), and a hosted set with no fix, which settles by receipts and writes no performance
  (`publishNativeHostedSettlement`), so a word is honored there only if a record that binds the head is found;
- where the read that the base branch requires a check comes from (`readConfiguredContexts`), since a green result can
  come from the request's own runs where none is required (`projectPublishedHeadRuns`);
- the names and defaults of the path and size settings, and of the setting that turns the step on, with where it lives
  so that it changes without a merge, and how the offer counts a change not yet committed, since `resolveChangeStats`
  reads a committed range;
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
