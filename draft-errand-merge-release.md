# Draft: Errand Merge Release

- **Origin:** extracted from `autonomy-levels` on 2026-12-23. `spec-autonomy-levels.md` holds the model this unit
  serves.
- **Cohort:** `approval-flow-refinement`
- **Purpose:** Let a person give an Errand's merge approval ahead of time, at its change gate, with the CLI checking the
  conditions at the exact head before it merges.

## Planning Continuity

- **Readiness:** formalization-ready by the author's check, with the fixes of a fresh review's two passes, and of two
  checks of the first's, folded. A check of the second pass's fixes has not come back.
- **Resolved:** which asks give the word; that a word binds its exact head and counts in one clone; what ends it and
  where it lives; the conditions and the merge's record; where the step's settings live; what the second step shares;
  the limits it states and what it does not keep; what precedes switching it on.
- **Open:** nothing in the design. `autonomy-levels` amends its spec to follow this draft (§ The merge given ahead,
  where the word lives), and how an entry states its type is settled with that unit before this unit's spec is reviewed.
  Whether the second step takes this step's switch is that unit's to settle (§ The merge given ahead, what the second
  step shares).
- **Next:** a check of the second pass's fixes, then create-spec.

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
form of it. A word is that approval given early, and it changes nothing else about the merge. The first step, at an
Errand's change gate, is this unit's to build. The second, at a queue's approval, lands with `autonomy-levels`' part 1
(`spec-autonomy-levels.md`, D3.11) under the same decision record (§ The decision record). If this unit has not landed
when that work reaches the second step, the step moves here as this unit's last task.

- **At the change gate, for one Errand.** The ask a person already answers offers the word, and says that it may be the
  last ask for that Errand unless the branch gains a commit. The session offers it only where this step is turned on and
  the change already passes the path and size conditions. For a change not yet committed that is the session's estimate,
  and it decides nothing: the merge command checks both at the head. It needs no grant, so it works in today's flow,
  under `branch.protection: full`.
- **Three asks can give it.** A change gate, a findings ask and the author check's ask (`code-review`, § Author check):
  each is where the person approves the change or a change to it. The three are the whole list. The word is offered each
  time and never assumed. An Errand whose log shows a grant is offered none at any of them, and a word given before the
  grant stops counting: its merge then goes by the grant's own rule (`spec-autonomy-levels.md`, D3.11). Each word stands
  alone: it covers the change as it stands once that ask's answer is carried out, and rests on no earlier word. So a
  word given with fixes covers the whole change with those fixes in, anything committed since the last gate included.
  The ask says so, and says what giving it there costs: the person has seen the proposed fixes and not the fixed change,
  which review must count as covered before any merge: by a read of the fixes, except where its comparison shows the
  same content would land (ADR-051).
- **What a word names and covers.** The session writes the word once its answer is carried out. The word names the head
  that answer left: the commit it released, the gate's or the approved fixes', or, where it released none, the head the
  ask was about. If the session ends first, there is no word, and none is written for a head that conflicts with the
  base, since resolving that takes an ask of its own. With that head the word names what a merge approval binds today
  (ADR-051; `ErrandMergeRequestSchema`), apart from the pull request, which may not exist yet: the Errand's branch and
  the base branch, the merge method and the host's merge policy. It also names the path and size settings the ask went
  by, and the clone it was written in (what ends it, below). The word changes nothing about how ARC identifies the
  Errand's request: wherever that fails, nothing merges on the word, and the word stands. A word covers its head and no
  other: a commit made after it, whether a fix, a correction or a merge of the base, leaves the new head with no word,
  and the merge ask comes unless a later ask gives one. The base branch moving does not undo a word, as it undoes no
  merge approval (ADR-051).
- **Not kept: a word across a base merge.** Review keeps an accepted stop across a base merge by comparing what two
  heads would land (`compareReviewToHead`). A word is not kept that way. The comparison composes a merge, and a host
  that lands by rebase can land another tree (ADR-051, the third limit of its comparison), so a word carried by it could
  release a landing that nobody approved. At its own head a word adds nothing to that limit: a merge approved at its own
  ask lands the same way. What is lost: any merge of the base into the Errand's branch brings the merge ask back. That
  includes the one the merge command makes first where the base and the branch changed a same path, the roadmap must be
  regenerated, or the host requires a current branch (`composeCheckpointMovementPlan`). Here that is rare: all 37
  replayed merges that pass merged at the head their last word names, with no such merge owed (what it rests on, below),
  and 11 of 172 landings since 2026-12-01 ended in a clean base merge (`draft-merge-approval-carry.md`). Where a host
  requires a current branch, every landing by someone else forces a base merge, and a word will seldom reach a merge.
  Keeping an approval across a clean base merge is `merge-approval-carry`'s, which is built only if its count of
  repeated approvals earns it (`cohort-approval-flow-refinement.md`).
- **Not kept: a word across clones.** A word counts in the clone that wrote it and nowhere else (what ends it, below),
  so an Errand that is given a word or shown an ask in two clones takes the merge ask and is offered no further word,
  and a word does not survive an Errand's move to another machine. What is lost is that ask, as today. Here it has cost
  nothing: every stored change under this project's ARC refs names one clone, its archived Errands' among them (the
  writer each change names, which `readStoredMergeLabel` reads back). Telling a second clone's answered ask from its
  open one would take a record of each answer, which `autonomy-levels` keeps for a granted run
  (`spec-autonomy-levels.md`, D2.5) and this unit does not build.
- **What ends it.** An ending in the log that the word does not list, or any word or ending written in another clone.
  The session writes an ending before every ask it shows about the Errand, from the first ask that offers the word:
  before an ask that offers it, and before any ask where the log it has read holds an entry. A log that shows a grant
  takes none: no word counts there (three asks, above), and `autonomy-levels` records every ask of that run itself
  (`spec-autonomy-levels.md`, D2.5). It writes one too on the person's say, when they take the word back. A word lists,
  by ID, every ending its writer had read when the ask that gave it was shown, that ask's own included, and the merge
  goes by a word only while the log holds no other ending. An ending names no word. So an ask shown before a word is
  written ends it from the start. One clone is the rule between clones: each word and each ending names the clone it was
  written in, by the ID ARC keeps for an identity in a clone (`getOrCreateMachineId`). Clone, in this rule and its
  limits, means that ID, so a second identity working in the same directory counts as another clone. The merge goes by a
  word only in the clone that wrote it, and only while every word and ending in the log is that clone's own; otherwise
  today's merge ask comes. So an ask or a word in a second clone brings the ask whether or not that clone's question was
  answered, and no rule here orders what two clones wrote. The merge command writes no ending: a failed condition brings
  the merge ask (halts and asks, below), whose own ending ends the word. A merge attempt ends nothing: every run of the
  merge command reads the log first and checks every condition afresh, and a run that finds the merge already landed
  only closes the Errand (`runErrandMerge`). Three cases are named. A commit or push that the project's settings hold
  for the person is a release and no decision about the change (`strategy-integration`, § Where Integration Stops), so
  it writes no ending and gives no word. A findings ask that also carries the ceiling choice (`code-review`, § Ceiling
  override) can give a new word like any findings ask, and an accepted stop chosen there still fails the review
  condition. A fix committed with no ask moves the head, so the unasked review rounds that `errand-review-release`
  builds for a granted Errand are the second step's to settle.
- **No new word at any other ask.** Every ask outside the three writes an ending and gives no word: a base conflict
  resolved by hand, a direction on a host's review, a ceiling choice asked alone, a question the session asks of its
  own, and a standalone report other than the author check's, such as the one for a review run that was not recorded
  (`code-review`, § Local operation; `review-triage`). Giving the word there is cut. What is lost is that the merge is
  asked for after one of them, as today: five of the 70 replayed merges met such an ask after their last word, four of
  them an ask that an Errand's review no longer makes (what it rests on, below), and none that the replay passes met a
  base conflict. No unit takes it up. It is reopened if the count of the first 30 merges shows those fallbacks matter
  (capture `41e9d70b`), which the project manager measures.
- **Why a word may be given again.** `autonomy-levels` ends a merge given with a queue's approval at any stop, a
  findings ask included (`spec-autonomy-levels.md`, D3.11), and a log holds every ask there. Here that rule would leave
  the word seldom reaching a merge, because a local review's first look usually finds something. Among this project's
  archived Errands whose first look ended between 2026-12-02 and 2026-12-24, 71 of 82 first looks by a local source had
  findings, against 9 of 119 by the hosted one (counted from review's stored outcomes). The author check adds its own
  round: 29 Errands merged from 2026-12-02 to 2026-12-29 carry a code-review fix commit that names no disposition set,
  the form the author check's fixes take (`code-review`, § Author check; counted from the base branch's history).
- **Where the word lives.** In the work item's autonomy log (`work-item/autonomy-log` in `KIND_MECHANISMS`), which
  `autonomy-levels` defines as the list of what happened to a work item under a person's word
  (`spec-autonomy-levels.md`, D2.5): one entry for each word and one for each ending, of one entry type this unit adds.
  The log's `change` entries are the sign of a grant there (D2.5, D3.11), so a word given with no grant takes a type of
  its own. Entries written in two clones both survive a sync (`mergeEntryText`), and their order afterwards says nothing
  of when each was written (`orderEntries`), so a word carries the list of the endings it has read and no rule goes by
  order (what ends it, above). The merge's record is the one that spec gives a merge given ahead (D3.11), and this unit
  adds no entry for it: the act entry the merge command writes as it admits the merge (D2.4), which names the word where
  there is no grant and holds the evidence for each condition, and the close entry written once the host confirms the
  landing (D3.12), which names the landing; the act entries for that request and head are read from the log beside it,
  whenever they arrive (a limit, below). An act entry ends nothing (what ends it, above), and a merge made this way
  stores nothing else. Whichever of this unit and `autonomy-levels` lands first builds those two entries, their parser
  and the halt on an entry a build does not know (halts and asks, below), and the other builds the check that a log
  shows a grant. Every passage of `spec-autonomy-levels.md` that restates this unit's asks, conditions or record, its
  log entries included, follows this draft, and that unit amends them. The Errand's own record is unchanged. That keeps
  an ending out of reach of a competing write, which a single-writer record settles by keeping one side
  (`chooseRecord`), and it leaves the Errand as older builds read it. No checkout lays the log as a file
  (`UNLAID_LIST_KINDS`), so a word is not given by editing one.
- **The conditions, checked by the CLI at the exact head.** The merge command still refuses what it refuses today for an
  approved merge (`runErrandMerge`), a moved head or merge method, a failed required check and a conflict with the base
  among them. A word supplies the approval, and the conditions in the table are added because no person is looking when
  it runs. Each passes only on a result the CLI read at that head, and where it has none the condition does not pass.

| Condition                                                          | Read from                                     |
| ------------------------------------------------------------------ | --------------------------------------------- |
| A word for this head and this clone, not ended                     | the log, read whole after the fetch           |
| The step on, and the path and size settings as the word names them | the base branch's copy of the settings        |
| No file in a path the project names                                | the paths the change adds, changes or removes |
| Size within the project's limit, 400 changed lines to start        | `resolveChangeStats`, merge base to head      |
| A code review settled at this head                                 | review's own answer                           |
| Every required check passed, and at least one run and succeeded    | the host's rules and results at this head     |
| No review the host requires missing                                | the host                                      |
| No grant shown in the log                                          | the log                                       |
| An overlap read, complete and clean                                | the overlap read                              |

- **Paths and size.** Both are read over one range, from the head's merge base with the base branch to the head. A path
  counts where the change adds, changes or removes a file; a rename counts at both ends, and the unchanged source of a
  copy does not count. Size is what `resolveChangeStats` counts over that range, where a binary file counts as no lines,
  so the size condition does not bound one.
- **Review's own answer.** The answer is review's own closure for a merge at this head (`readActReviewClosure`), the
  reader today's merge goes by and `autonomy-levels` names for the same answer (`spec-autonomy-levels.md`, D3.10).
  Today's merge is refused wherever that closure holds something against it, and that stands for a merge on a word. A
  missing refusal alone is not enough, so the condition passes only where four things hold. Review is on for the
  project. The closure holds nothing against the merge. It credits a complete pass as covering this head, which need not
  be the look that read this head. And no accepted stop stands in place of a pass. Which looks count, what settles a
  look's response, what a fix set withdrawn at an accepted stop leaves, and whether a further pass is owed are review's
  rules (`review-model`, § Convergence and permission; ADR-051), and this unit restates none of them. A word given at a
  findings ask needs no other witness, since the closure holds the merge until review's records show that set approved
  and its fixes made. A missing refusal is not the answer because none comes where review is switched off, where an
  accepted stop holds, or where the store keeps no state off the branch, and none of those is a settled review, so each
  brings the merge ask. The condition never takes the session's statement, or the obligation's state, which reads
  settled when review is switched off (`readErrandRoutedObligation`).
- **Halts and asks.** Where a condition in the table cannot be read yet, the word stands and no ask comes: the merge
  command halts and names what to repair. That holds while review is still open, which is wherever its closure holds
  something against the merge, each with its own remedy; while a wait for checks has ended with a required check
  unfinished or not yet reported; while the host, the remote or the base branch's settings cannot be read; and while the
  merge command cannot show that it read the log whole. One rule decides that, the one `autonomy-levels` holds its own
  records to (`spec-autonomy-levels.md`, § Authority and trust): a read is whole only where this fetch reconciled the
  clone's log with its state publisher, or the clone has neither a publisher nor a read source (one with a read source
  is outside the step, below); where the store holds no open conflict on the log (`readBoundContent`); where every entry
  can be read (`readEntryList` sets one it cannot read aside as `malformed`) and is of a type and fields this build
  knows, as a grant that a later build wrote is not; and where every ending a word lists is there. The repair is the
  store's own remedy, updating ARC, or bringing in the missing entries. The overlap read's fetch takes the same test. A
  condition in the table that fails for any other reason brings today's merge ask, with the condition named. What the
  merge command refuses today keeps the step it gives today: a conflict, or a base to merge in first, is resolved as
  now, and the commit that makes leaves the head with no word. A repository whose base branch requires no check does not
  use this step: no word is offered there, and a word that reaches a merge there brings the ask. Neither does a clone
  with a read source, alone or beside a publisher. The step is used only where a clone fetches state from nowhere but
  its own publisher, so that whatever it fetches is reconciled into the log it reads, and nothing a read source holds is
  (`pullRemote`). That arrangement is standing, so it takes the ask and no halt. Each required check passes by the
  host's own verdict, as at any merge today, which counts a skipped or neutral check as passed (`checkState`). At least
  one of them must also have run and succeeded at this head, so that a machine's result stands where no person is
  looking, and a change whose required checks were all skipped brings the ask. `merge-confirmation` adds one more
  condition when it lands: no confirmation owed (`draft-merge-confirmation.md`).
- **The overlap read.** It passes only on positive evidence: for every other in-flight work item, at every tip this
  clone can see for it, a path read that loses nothing, all on one observation (`detectForeignArtifactOverlap`;
  `spec-autonomy-levels.md`, § Prerequisites and D3.9). It opens by fetching what it reads, since today's inventory is
  derived without a fetch (`deriveStoreInFlight`) and the advisory read reports it as reachable all the same
  (`runStoreErrandOverlap`). One rule says what the read covers: the work this clone's store holds an active record of
  (`deriveStoreInFlight`). Parked work, held in planned placement, is not in flight for this condition: nobody is
  deciding its order, and it meets whatever landed when it resumes, so it is neither read nor listed (`addWorkUnits`).
  Paused work in active placement is read like any other. A branch this clone fetched that no record names is not read
  and does not fail the condition, since one whose work ended with its commits kept looks the same (`addResidue`). A
  matched path fails the condition, and so does anything else the read cannot show. Two limits stay open. Work this
  clone's store holds no record of is outside any read from this clone: work another machine has not pushed, and work
  whose branch it pushed before its next `arc sync` published the record (`runStateLeg`). And an edit made to another
  work item after it was last read, pushed or not, is outside any read at all, since a later read leaves its own window.
  In both the Errand lands over a path another work item also changed, and that item meets the change when it next takes
  in the base. Today's merge ask sees neither. Publishing a record with its branch push would close the first for pushed
  work, which is the store's to build, and nothing closes the second. The read rests on the repairs to today's overlap
  read (project inbox `eaf24b5e`): this step is switched on only after they land, and this unit's spec takes them if
  they have not.
- **What the second step shares.** The log, the decision record, and every condition about the change and the host. The
  base branch, the merge method, the host's merge policy and the path and size settings are among them, each compared
  with what the person was shown: the word here, the queue's confirmation there. The conditions about the word itself
  are the first step's alone: its head and its endings, since a word given with a queue names no head and any stop ends
  it for good (`spec-autonomy-levels.md`, D3.11); and that the log shows no grant, since the second step runs only under
  one. Both steps hold to one clone: a grant names the clone that runs it (`spec-autonomy-levels.md`, D2.3), and a word
  its own. The path condition reads the list the project named, in both steps, so where a project has named none, no
  merge given ahead passes it, with a queue or without. Whether the second step also takes this step's switch is
  `autonomy-levels`' to settle with its amendment. Its grant holds it (D2.3), yet `autonomy.ceiling` allows grants by
  default (§ Rollout and compatibility), so a project that named its paths and left the switch off could otherwise take
  a merge given with a queue.
- **Turning it on, and stopping it.** A person stops a merge given ahead by taking the word back (what ends it, above).
  A project turns this step on in its tracked settings file (`arc-config.yml`, beside `merge.strategy`) with two
  settings: the switch, and the list of paths the step never takes. The step is on only where both are set: an absent
  switch or an absent list leaves it off, and a project that wants no path excluded names an empty list. No list ships
  with ARC, which cannot know the paths another project holds sensitive. The size limit starts at 400 changed lines. The
  merge command reads the three from the base branch's copy as the remote holds it when the merge runs, where it reads
  its other settings from the checkout (`readConfigSettings`). So whoever may merge to the base branch decides them, a
  change to any of them holds for every clone once it lands, and no change loosens them for its own merge. While the
  step is off no word is offered or written, and a merge that reaches it takes its ask. Off is the default while the
  step is unproven, and it is looked at again with the count of the first 30 merges (capture `41e9d70b`). This step has
  no grant to suspend, so its settings are its hold.
- **Not built: a hold that needs no merge, and a switch of a person's own.** Turning the step off takes a merge to the
  base branch. What is lost: stopping every merge given ahead at once takes each person taking back their words, or the
  host's own controls on the base branch, which hold every merge. A person's own switch would add nothing, since giving
  the word is already their choice for each Errand.
- **A limit: the session relays the answer.** Each limit here lies outside what the merge command can read, so it adds
  no check. Nothing the CLI reads can show that a person spoke: the session writes the word on their answer, as it
  carries out every approval today, the merge's included. Between an answer and its word only the session acts, so what
  it commits there rides under the word, such as a commit gate's correction or a fix that differs from the one approved.
  What is lost is a merge of something the person did not see, on a head that review counts as covered. Recording the
  content a gate showed, and accepting only a commit that matches, would close it at a gate and not at an ask for fixes,
  where the fixes do not exist yet. It is not built.
- **A limit: an ask the log does not show, or shows unanswered.** Only the session knows that it asked. If it asks a
  question of its own without writing an ending first, the word stands, and so it does where a clone that has not read
  the Errand's log shows an ask that offers no word. An ending says that an ask was raised and never that it was
  answered. So a word also stands past a question still open in a second session of the same clone, where that session
  wrote its ending before the word's ask was shown: linked worktrees share that ID for one identity, and nothing in the
  log tells that case from one where the question had been answered. What is lost is a merge that goes through past an
  answer the person still owed. A record of every ask and its answer would close it, and `autonomy-levels` builds one
  for a granted run only.
- **A limit: an ending the merge command has not read.** The merge command brings in what its publisher holds of the
  Errand's records before it reads the log. One rule says what it can see: an entry written in another copy of the
  repository, for a withdrawal or an ask, reaches this one only through a publisher both publish to. Two identities
  working in one directory share its store, so each reads the other's entries at once, and the one-clone rule brings the
  ask there. Whatever breaks that path leaves the entry unseen and the word standing: an entry not yet published; the
  seconds from the fetch to the merge, as for any act (`spec-autonomy-levels.md`, D2.11); or a publisher switched off or
  replaced in either copy (`arc store remote`). What is lost is one merge the person had just taken back, or one made
  past an ask shown elsewhere, and the remedy is a revert. Nothing closes it, so the verb that takes a word back says,
  where it is run in another copy of the repository, to take it back in the one that holds the word.
- **A limit: which admission landed.** A merge can be admitted more than once, when a host call is not confirmed and the
  merge is run again, and can land with no admission, when a person makes it on the host. The close is given the same
  target and landing commit either way (`closeMergedGeneration`), so it attributes the landing to no act entry. The log
  shows that the conditions held at each admission of the head that landed, and no more. Nothing closes it.
- **A limit: an older build.** A build without the log's kind knows no word and writes no ending, so the word outlasts
  an ask made there. It reads the log as one of the Errand's companion files (`decodeCompanion`) and lays no file for
  it, since an Errand's checkout holds only its description and its inbound list (`errandPath`), so no word is written
  there by hand. That takes one Errand worked on two versions of ARC, and only updating the older one closes it. Do not
  run the Errand on an older build while a word stands (`spec-autonomy-levels.md`, § Rollout and compatibility).
- **A limit: a conversation on the pull request.** The host's own rules hold what the host blocks: a failing required
  check, a review it requires, a conversation the repository requires resolved. A conversation it does not require
  resolved is not a condition, where today's merge ask has the person look. What is lost is a comment merged past
  unread, and the repository's own rule closes it.
- **What it rests on.** From 2026-12-02 to 2026-12-23 this project's Errand runner asked for 72 merges over 70 pull
  requests, and every answer was yes. No run of CI on the base branch failed after them, and no later fault has been
  traced to one (counted from the runner's session log, the host and the base branch's CI runs). Replayed over those 70
  under this rule, with the size limit and a path list of this project's own fixed first, 37 merge with no ask: the
  paths stop 24, size 2 more, an answer other than yes 1, a correction committed with no ask 1, and an ask that gave no
  word 5. Four of those five asked to approve a further review pass or its route, which an Errand's review no longer
  asks (`code-review`, § Convergence), so 41 would merge as review runs today. Each of the 37 merged at the head its
  last word names. The base branch had moved under 20 of them and under none had it changed a path the branch changed,
  so today's merge command would have had no base to merge in first (counted from the base branch's history). The replay
  takes the word as given at every ask that could give it. No recorded merge holds a word, so the built check runs on
  them over words a test writes for those asks, each at the head its answer left. For the review condition it reads the
  clean last look recorded at the exact merged head, which stands in for review's own answer: those merges predate the
  launches a credited look needs (`readLaunchStartingPoint`), so the built review condition is tested on later Errands
  (§ Success Signal). Not covered: the overlap condition, which reads other checkouts as they stand at the merge and
  cannot be replayed from records, so it is shown on work items built for the test (§ Success Signal); a fault only the
  nightly Windows and macOS run finds, and a change that is wrong yet passes its review and checks, which the merge ask
  does not catch today either.
- **Before it is switched on,** the test § Success Signal names passes, the repairs to today's overlap read have landed
  (project inbox `eaf24b5e`), and the build's cost test finds only the growth this draft accepts (cost, below). The
  replay is rerun weekly as merges are added. The first merge made this way also waits for a repair to how review
  records a result, which the project manager names when it lands.
- **Not built: one answer for a list of merges.** The project manager counts the first 30 merges where the word could
  have been given, with the reason for each that fell back to an ask. The list is built if at least a third fell back
  and they tend to wait in groups. Lost until then: each fallback takes its own ask, as today. The count reads merges
  made after this unit lands, so the question is held outside it, as capture `41e9d70b`.
- **Cost.** One log for each Errand that is offered the word: an entry for each of its asks from then on and one for
  each word, written at those asks and read at its merge. At the merge: one read of the base branch's settings; one
  check over one head's review state, checks and diff; and the overlap read, which is the one `arc errand check` makes
  today (`runStoreErrandOverlap`) with a fetch before it, and grows with the work items in flight and their checkouts.
  None of that runs at session start, in status or in a projection refresh. What grows with finished Errands is the
  archive: a log archives with its Errand. The project's cost rule names the commands that must not do work that grows
  with finished Errands, and the build's test decides what a log adds to them. It seeds finished Errands that hold a
  log, for one set and for twice as many, and counts the objects read and the entries examined by each command the rule
  names. Known today, each with its project inbox entry: a listing by kind (`listCapturedRecords`; `725e88ea`), the
  reads that load the whole saved state (`captureRefViewState`; `f9354e0e`), and the archive read that examines every
  entry of a quarter once for each of its folders (`archivedFolders`; `3f4ee1e2`). The step is not switched on, and no
  log is written outside a test store, until the test finds one growth and no other: the file name and format entry that
  each such Errand adds to listings and folder metadata those commands already read, each examined once. That is about
  half of the 250 bytes `spec-autonomy-levels.md` D2.10 accepts for a granted Errand's grant and log, reached here by
  Errands with no grant, and it is accepted on the same terms.

## The decision record

One record, a new ADR numbered when its file is written, comes with this unit's build. It amends `DEV-RULES.ARC` § Merge
authority and the exact-head sentence of § Review-Increment Invariant, with `strategy-integration` § Terminal
Integration Authority. A merge still takes the person's explicit approval, which they may give ahead for one Errand or
for a `determinate` list, under conditions the CLI checks at the exact head. The record keeps the invariant's point,
that a merge approval is never inferred, and says why the conditions are the CLI's to check and never the session's to
judge. It covers both steps.

For the first step ADR-051's binding stands: a word binds the head, the merge method and the host's merge policy as a
merge approval does there. The record departs from ADR-051 in two places, and ADR-051 carries a dated annotation that
points to it: a word names the Errand's branch and the base branch and no pull request, and a word given with a queue
names no head (`spec-autonomy-levels.md`, D3.11).

One rule decides what else the record touches: every shipped text that says a merge takes its own ask, or that merge
authority never reaches a moved head, is amended or read against the record, and the build finds them by search. Those
known today are `code-review` § Following a printed step and § Findings round, `run-errand`'s integration interlock,
`strategy-integration` § What must hold and § Where Integration Stops, `strategy-workflow-authoring` § Interlock
markers, the always-loaded brief's vocabulary line, `DEV-RULES.ARC` § Scaled Process, Invariant Discipline and the
cohort record's floor.

That record is the ADR disposition of every decision in § The merge given ahead: a new ADR this unit delivers, with
ADR-051's annotation as an amendment. It covers which asks give the word, what a word names and covers, where it lives,
what ends it, the conditions, where the step's settings live, the limits, what is not kept or built, and the cost it
accepts. The starting size of 400 lines takes none, as a tactical choice: a default that a project changes in its
settings without a new decision. Neither does the order in which the step is switched on, a temporary choice that ends
once the step is on.

## Scope Boundary (Won't Do)

- No level and no agent supplies a merge approval. This unit lets a person give theirs early, and nothing else.
- Errands only, under `branch.protection: full`, in a repository whose base branch requires at least one check, and in a
  clone that fetches state from nowhere but its own publisher. A design unit's merge is unchanged, and under `partial`
  an Errand is a direct commit on the base branch, with no merge to approve (`run-errand`, § Ship — partial protection).
- One answer for a list of merges is not this unit's to build: the count that decides it reads merges made after this
  unit lands (capture `41e9d70b`).
- The second step, the word at a queue's approval for a `determinate` list, is built with `autonomy-levels`' grant. It
  moves here only as the fallback § The merge given ahead states.
- A word is given only at the three asks § The merge given ahead names. An ending says only that an ask was shown, and
  no record of what a session asked is built here.
- The content a gate showed is not recorded. A word names the head its answer left.
- A word counts in the one clone that wrote it. None is kept across clones, and no record of each ask's answer is built.
- A word covers its head alone. Keeping one across a base merge is `merge-approval-carry`'s, and review rounds that run
  unasked are `errand-review-release`'s, for a granted Errand.
- The step's settings are the project's, changed by a merge to the base branch. No hold that takes effect without one is
  built, and no switch of a person's own.
- No read of a pull request's conversations is built.

## Inbound dispositions

| Entry                                            | Outcome | Fold location                                                                                     |
| ------------------------------------------------ | ------- | ------------------------------------------------------------------------------------------------- |
| `b3c7b3a7`, what the overlap read must establish | fold    | § The merge given ahead, the overlap read; the shortfalls it lists, § For the spec                |
| `aa5a554c`, an older build's ask                 | fold    | § The merge given ahead, a limit: an older build                                                  |
| `c7e99aaa`, an ask waiting for its reply         | fold    | § The merge given ahead: what ends it; a limit: an ask the log does not show, or shows unanswered |

## For the spec

- the verbs that write a word and an ending; how a log entry states its type; how a word and an ending name their clone,
  how a word names the path and size settings and holds its list of endings, and how the evidence is held as a verdict
  with an ID or a count for each condition, each inside the log's limit of 2,000 characters on an entry
  (`spec-autonomy-levels.md`, D2.5), where a digest of the settings is one way and a word that cannot fit is not
  written, so its merge takes the ask; and what these writes add to the kind's row in the state-storage register
  (`cohort-state-storage.md`);
- the parser of each entry type reaches the base branch before any build writes an entry of it;
- how the merge command reads each of the four things review's answer must establish: the closure an Errand merge
  already reads (`readActReviewClosure`, which `createErrandMergeDependencies` calls before every Errand merge; its
  `blockers`, `codeBar` and `acceptedStop`; `spec-autonomy-levels.md`, D3.10), which alone does not show that review is
  on, since where no review source is configured it still credits a recorded pass and raises no blocker for one still
  owed (`owedPassBlockers`); how the closure reaches the pass it credits, from the look at the head back through the
  chain of fix reads to a complete look (`creditedClosureLook`, `readCreditedCodeBar`); and how the review state is read
  from the store;
- where the read that the base branch requires a check comes from (`readConfiguredContexts`), since a green result can
  come from the request's own runs where none is required (`projectPublishedHeadRuns`), and how it tells a check that
  ran and succeeded from a skipped or neutral one, which `checkState` reads as green alike;
- the names of the setting that turns the step on, one that could cover both steps, and of the path and size settings,
  how an absent path list is told from an empty one, since `readConfigSettings` fills an absent setting from its
  declared default, how the merge command reads the base branch's copy of them, and how the offer reads them and counts
  a change not yet committed, since `resolveChangeStats` reads a committed range;
- which reader lists the change's paths, since `readChangedPaths` reads without rename or copy detection and
  `change-facts.ts` keeps both ends of a copy;
- how the change-gate ask is composed, and how each ask that can give the word says what it covers;
- how the merge command learns from the store that its fetch reconciled the log with the clone's publisher, or that the
  clone has neither a publisher nor a read source, and that no read source sits beside a publisher, which the store
  allows (`settingLayout`), since a pull reports success in other cases too (`consumePull`) and the store answers
  `no-remote` for a clone with a read source alone (`resolveFirstDesignation`), and how it reads an open conflict on the
  log;
- how the merge command brings in the Errand's records before it reads the log, and how its own record is made against
  the log it read (`observations` on the store's batch write);
- the host's review verdict as a condition the merge command reads itself, where today `arc review status` reads it
  (`hostReviewStatus`);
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
- the test that replays the 70 recorded merges and the words it writes for them, reading each merge's paths from Git,
  since the host's list stopped at 100 files for one of them, and the path list the replay used, which goes into this
  project's settings when it turns the step on; the set of later Errands the review condition is tested on; and the
  seeding of the cost test.
