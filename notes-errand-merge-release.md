# Notes: Errand Merge Release

## How the word is recorded, and why

The first design held the word as a field on the Errand's own record and followed a chain of commits from the first
word's head to the head that would merge. A review of it showed the record side was under-designed, and five decisions
replaced it.

- **The word lives in the work item's autonomy log,** one entry for each word and one for each ending. A field on the
  Errand's record was ruled out on three counts: a competing write to a single-writer record can displace a withdrawal,
  older builds parse that record strictly and would reject it whole, and it archives into what a full rebuild lists. A
  record kind of its own had the same properties as the log but made a second home beside it. A decision among review's
  records, beside the accepted stop, would have put a merge approval among review's evidence, which the cohort keeps
  apart.
- **Each word stands alone and binds its exact head.** The chain of commits was dropped: it had to trust each recorded
  fix interval, tell a clean base merge from a resolved one, and remember earlier stops. A comparison of what two heads
  would land replaced it and was dropped in turn (the word's binding, below). The cost of standing alone is that a word
  given with fixes covers the whole change as it then stands, which the ask says.
- **The word names the head its answer left,** written once the answer is carried out: the commit it released, or the
  head the ask was about where it released none. Recording the content a gate showed was the stricter option. It closes
  the gap between an answer and its commit at a gate only, since at an ask for fixes nothing exists yet to record, and
  it adds a second mechanism and a fresh ask whenever a commit gate changes anything. The gap is stated as a limit.
- **An ending is written before the person is asked.** Letting an ask that changes nothing leave the word standing was
  simpler and passed five more of the replayed merges, but it reversed the rule that any other stop ends the word, and
  an ask that moves no head would then leave no trace for the merge command to read.
- **Three cases are named:** a release stop neither ends the word nor gives one; a findings ask that carries a ceiling
  choice can give a new word; a fix committed with no ask moves the head, which leaves the unasked review rounds of a
  granted Errand to the second step.

Priced against the replay of 70 recorded merges: the five recorded fixes that span more than one commit are in pull
requests outside the 70, so the binding decisions move no verdict. Writing an ending before every ask sends five of the
70 to an ask: four asks to approve a further review pass or its route, which an Errand's review no longer makes, and one
question of the session's own. 37 of the 70 merge with no ask, and 41 as review runs today.

One cost that grows with finished Errands is known: a check before a write that looks another work item up by name,
which loads every finished item's records (`createRefWriteViews`); `autonomy-levels` plans its repair in its first task.
Three more have been repaired: an archive read that scanned a quarter once for each folder (`archivedFolders`; #1705,
which has a test of its own), a listing of the saved state (`captureRefViewState`; #1698) and a listing by kind
(`listCapturedRecords`). The list kept growing by one, so the specification states the project's cost rule and lets the
cost test decide what breaks it. That is a condition for switching on and not for building: the step ships switched off
and writes no log until then.

The merge's record is the one `autonomy-levels` already gives a merge given ahead: the act entry written as the merge is
admitted, naming the word and holding the evidence, and the close entry that names the landing once it is confirmed. So
a merge made this way adds no second record to the archive, and this unit's entry type covers a word and its ending
alone. Two shapes of this unit's own were tried and dropped. An ending written at admission needed an exception for a
retry of the same merge, and then a rule for which later ending barred the retry. An entry of this unit's type for each
admission left nothing to say which one landed after a retry or a merge made on the host, and would have had a granted
merge write two entries at each admission. An admission ends nothing: every run reads the log for an ending and checks
every condition afresh. After a retry, or a merge made on the host, nothing ARC reads shows which admission led to the
landing: the close is handed the same target and landing commit either way (`closeMergedGeneration`). So the close names
the landing, attributes it to no act entry, and the specification states that as a limit. A rule that attributes the
landing was set aside, since it would claim more than the record can back. Whichever of the two units lands first builds
the act and close entries and their parser.

Four more choices, each with what was measured. A word names no pull request, since what lands does not depend on which
request carries it, and it changes nothing about how the request is identified. Today's merge path identifies it in
three places (`checkActPullRequest`, `liveTarget`, `readMerged`), which disagree when a closed request sits beside the
open one, so the design states the outcome alone: where identification fails, nothing merges on the word and the word
stands. The disagreement is there under today's ask too, and is project inbox entry `14115948`. A word from a findings
ask needs no witness of its own: the merge's review condition goes by review's closure (the word's binding, below).
Naming a record for each path was tried first and was faulted in three looks running, since six archived hosted sets
with no fix hold receipts and no performance record. The checks condition is two reads, that the host requires a check
on the base branch and that every required check passed, because a green result can come from optional runs where none
is required; a repository that requires none is outside the step, and this one requires `ci-ok`, which passed on all 37
merges the replay passes. Size is what `resolveChangeStats` counts from the merge base. Describing the count in words
left two readings of a copied file, since a copy of an unchanged 451-line file counts 451 lines or none by the copy
detection used, so the design names the function. Its count equals the host's on all 70 replayed merges, which gives the
replay's verdict at 400 lines on each, and counting against the base branch's tip differs on 12. It reads a committed
range. An offer counts the working tree instead, at every ask, and the merge's count decides. An older build lays no
file for an Errand's log, so no word can be written there by hand.

Two more. What `autonomy-levels`' spec says of this unit is stated as a rule, that every passage restating this unit's
asks, conditions or record follows this design, because a list of passages missed one in three reviews running. That
spec has been amended to follow it: how an entry states its type (its A19), and the fields of the act and close entries
with the one switch for both steps (its A20). And the merge command halts on a log entry whose type or fields its build
does not know. The log's kind manages no fields, so today's parser checks an entry's ID alone (`parseEntryList`), and a
build from between the two units' landings would otherwise merge on a word after a later build gave the Errand a grant.
Stating that as a limit was the alternative; halting costs one refusal with a remedy.

## The word's binding, as three reviews settled it

Two rules drew a finding at every complete pass of three review loops: what a word covers once the head moves, and what
ends it. Each repair at the fault added text that the next look faulted, so both were cut back to a shape other tools
already use. The survey of those tools was read from their documentation and source and not checked line by line, apart
from Gitea's advisory and Gerrit's classifier.

- **A word binds its exact head.** Carrying a word to a later head that would land the same content, by the comparison
  review makes for an accepted stop, was tried and dropped. That comparison composes a merge, and a host that lands by
  rebase can land another tree. In a scratch repository a correction added and undone after the word, with the base
  adding the same file on its own, gave equal compositions, and a rebase of the later head deleted the file, where a
  merge and a squash landed the composed tree. The carry bought nothing in the record: all 37 replayed merges that pass
  merged at the head their last word names, with the base moved under 20 of them. Tools that merge unattended bind an
  approval to one commit and drop it on any new head (bors, homu, Zuul, Mergify's queue). Those that carry an approval
  across a head change do it for review votes, and each has shipped a fault in the comparison: Gitea's let approvals
  survive a push that reverted target changes, and under rebase merging content nobody reviewed reached the protected
  branch (GHSA-55cc-42g6-4gp4). Gerrit carries a review vote across a trivial rebase and, by default, not a test
  verdict. What the exact head costs is the merge ask after any base merge, which `merge-approval-carry` may take up.
- **A word lists the endings its writer had read.** An ending that names its word cancels only what its writer had seen,
  so a word given in another clone survives it, and nothing can name a word not yet written. Modelled over the store's
  own entry merge on thirteen cases, that rule gives the wrong answer in eight. A count of endings in place of the list
  is wrong in four, and the list in two. The first of the two is an unseen ending that is itself unreadable, so the
  merge also halts wherever it cannot show a whole read of the log. The second is a word given after its writer read an
  ending whose ask is still open in another session. The same entries arise where that ask had been answered, so no rule
  over a log of asks raised tells the two apart.
- **A word counts in one clone.** For that second case the list is not enough, so a word counts only in the clone that
  wrote it, and only while every word and ending in the log is that clone's own; anything else takes the merge ask. Run
  in front of the listed endings over ten cases, the test differs from the list alone in two: it asks where the list
  merged past the open question, and it asks needlessly where that question had been answered, which is its cost. A form
  with no list, where the last entry decides, lets a word stand where a later ask is shown before the first answer's
  word is written; dropping the list would rest on the log's order being the order of its writes, which is not
  confirmed. No Errand in this project's record was written from two clones: every stored change under its ARC refs
  names one clone. A lease, under which one clone at a time runs the Errand, was set aside earlier, because a stale
  clone cannot see the rule it breaks and a lease needs an issuer the store does not have. This test needs neither,
  since it only reads which clone wrote each entry, and `autonomy-levels` holds a granted Errand to one clone by the
  same ID. Two sessions in one clone are not told apart, since linked worktrees share the clone's ID, and that case is a
  stated limit. Clone means that ID, which ARC keeps for an identity in a clone, so a second identity in the same
  directory counts as another clone.
- **Which clones use the step, and what it cannot see.** A rule for a whole read of the log that named store
  arrangements drew a finding at three looks running: a clone that only reads a state remote, a publisher switched off,
  and a publisher replaced with the former one kept as a read source. Whether an ending is missed also depends on the
  other clone's arrangement, which no check in this clone can see, so the arrangements are not listed. Two rules stand
  in their place. The step is used only where a clone fetches state from nowhere but its own publisher, so that whatever
  it fetches is reconciled into the log it reads; a clone with a read source takes the ask. And an entry another clone
  writes reaches this clone only through a publisher both publish to, which is stated once as the limit. A doubled entry
  ID whose conflict is then discarded stays unfixed: it takes an Errand worked in two clones, a one-in-four-billion draw
  and a discard. The limit on what a clone sees is about stores and not IDs: two identities in one directory share a
  store and read each other's entries at once.
- **What the overlap read covers.** The work this clone's store holds an active record of, and nothing else. A list of
  what lay outside it drew a finding three times: parked work, work held in a read source, and a branch pushed before
  its record. The last is ordinary between two machines, since a record is published only at `arc sync`; here every
  stored change names one clone. Rejected: failing the condition on any fetched branch that no record names. A branch
  whose work ended with its commits kept looks the same, this clone sees one, and it would hold every merge given ahead
  while one exists. Publishing a record with its branch push would close the gap, and that is the store's to build.
- **Three asks, and no fourth.** A standalone report other than the author check's, such as the one for a review run
  that was not recorded, gives no word. Rejected: a word wherever the person approves fixes, which would add places
  where the approval is given, each needing the offer written into its ask, for a case that is rare.
- **An ending before every ask, from the first offer.** With endings naming no word, one rule covers an ask shown before
  a word is written and an ask in a clone that has not read the word. Writing an ending only where a word stands needed
  a second rule for the first case. The merge command writes none: a failed condition brings the merge ask, whose own
  ending ends the word.
- **The project's settings, read from the base branch.** A hold that a person could change without a merge had no home,
  since project settings are tracked and personal ones are per clone. A switch of each person's own would let no project
  rule the step out, and no tool surveyed has one: GitHub's is a repository setting, off by default, with a person
  arming each pull request, which is what a word is. Reading the base branch's copy settles who may change the setting,
  gives every clone the same copy, and keeps a change from loosening the path and size settings for its own merge, as
  Mergify, Kodiak and CODEOWNERS read policy from the base. What is not kept is a hold that takes effect with no merge.
  Turning the step on takes the switch and a named list of paths, an empty one included: with the switch alone, three
  builders could exclude nothing, wait for a list, or ship one, and paths stopped 24 of the 70 replayed merges. No list
  ships, since the replay's is this project's own.
- **Review's own closure is the read, and the design adds no review rule.** The condition goes by the closure every act
  reads (`readActReviewClosure`) and asks three things a missing refusal cannot show: review is on, a complete pass is
  credited as covering the head, and no accepted stop stands in place of one. Rejected: a second read by review's
  stored-outcome rule (`reviewOutcomeIsSettled`), which asks more of a response than the closure does: that the approval
  is the current one, that a fix's record matches its look, and that hosted findings have their receipts. No act calls
  that rule. It also reads a fix set withdrawn at an accepted stop as unsettled for good, where the closure lets the
  merge go once a later pass replaces the stop. Each form in which the design restated review's rules was faulted at the
  next look, seven looks running: a description of the closure, a test by two of its fields, and five requirements of
  its own. So it restates none, and which looks count, what settles a response and what a further pass owes stay
  review's. What the cut gives up: a merge on a word can land while a hosted look's replies are unrecorded, as a merge
  can today (project inbox `c6f8af86`). Review's own terms decide whether a further pass is owed: under `full-final` a
  pass that found something critical or major owes another, and under `incremental` it closes on clean reads of its
  fixes. Over the 25 stored looks of the 10 archived Errands that hold review records, 22 ran under `full-final` and the
  3 under `incremental` were clean, so a stricter reading would have changed none of them. Of the 14 archived work items
  with a review launch, 3 hold an accepted stop and none of their 4 stops withdraws a fix set.
- **A required check must have run.** The host and today's reader count a skipped or neutral check as passed. The step
  requires a check so that a machine's result stands where nobody is looking, so at least one required check must have
  run and succeeded. Here that changes nothing: the one required check runs on every pull request, and passes when the
  jobs it rolls up succeeded or were skipped.

Two runs back those rules. The replay of the 70 recorded merges was rerun under the exact-head rule, with a base merge
on the branch ending the word and each merge's paths read from Git: 37 of 70 still merge with no ask. Under 20 of the 37
the base had moved, and under none had it changed a path the branch changed, so today's merge command, which merges the
base in first for a shared path, would have had nothing to merge in. Review's stored-outcome rule, which the condition
used as a second read until that was cut, was run over the stored looks of the 8 archived Errands that hold a launch
record: 4 have a look with findings, and all 10 such looks read settled, the ones that approve no fix included, so the
cut changes no merge among them. Every clean look reads not settled, because the rule answers for looks with findings
alone. None of the 8 holds a hosted look with findings.

Two corrections to the replay's breakdown. Its path verdict for one merge, pull request 1586, was read from a host file
list that stops at 100 of its 172 files; read from Git, that merge touches a named path as well as exceeding the size.
So the paths stop 24 and size 2 more, and the total of 37 is unchanged. Both readers of changed paths give the same set
on all 70 merges, and none holds a copy.

## The host's review, the draft lock, and a further review pass

- **The host's review passes only on a clear verdict, and a failure brings the ask.** A review the host requires that is
  still missing fails the condition, and so does one that asks for changes (`hostReviewStatus`). A halt with the word
  standing, for a required review not yet given, was added and then cut. Where the draft lock is on, a host asks for its
  review only when the request leaves draft (ADR-031), and the lock is released only as the merge runs, so the halt
  would wait for a review that nothing has requested. Where a required review is missing, the merge act offers the
  release on its own, for the person to direct (`releaseOnly`). The cost is a stated limit: where a host requires a
  review, a word will seldom reach a merge. Rejected: a word that also releases the lock, which gives it a second
  authority and leaves the request unlocked through review; and dropping the condition, since today's merge answers a
  missing review and keeps the approval, and nobody has looked at the request since the word was given.
- **A word never releases the draft lock.** So nothing the host starts at the release arrives on a word: its request for
  a required review, and a required check that a project starts only once the request leaves draft, which this
  repository's CI file names as a choice some projects make. Such a check does not report while the request is a draft.
  The wait then ends with the step to take, marking the pull request ready on GitHub (`describeHold`). It is a wait and
  no stop, so no ending is written and the word stands. The merge takes a request that is already out of draft
  (`releaseMergeLock` answers `no-lock`, which `sendErrandMerge` accepts). The cost is that one step by hand. Rejected:
  having the merge command tell a check that will never start from one that is slow, which the host does not show. This
  project runs its checks on drafts.
- **A further pass chosen in the same answer is stored before the word.** Inside the ceiling review once kept no record
  that the person chose another complete pass, so a word given in the same answer could have outlasted the pass if the
  session ended before launching it. #1687 closed that, with nothing built here: for an Errand under full branch
  protection review stores the choice with the approval where the answer approves a fix, and by a command the session
  runs where every finding was declined. A stored choice holds a merge through review's closure (`heldPassClosure`). It
  stores none for a stack member or where the store keeps no state off the branch, and neither can carry a word to a
  merge. Rejected: a rule that an answer choosing a further pass gives no word; and stating the gap as a limit, since
  the loss is a merge without a review pass the person asked for.
- **`autonomy-levels` builds the check that a log shows a grant, in either order.** Its own merge rule needs the check
  (`spec-autonomy-levels.md`, D2.4). A build of this unit that lands first halts on a grant entry as on any entry it
  does not know.
- **The overlap read's limit is whatever another machine has not pushed.** Stated by the store's records alone it left
  out commits not yet pushed on work the store does record, which the read cannot see either. The loss is the same as
  for unrecorded work and is accepted on the same terms.
- **Not stated: when a settings change reaches a merge already running.** A change to the step's settings that lands in
  the seconds between one merge command's read of the base branch's copy and the host's merge does not reach that merge,
  since the host is sent the head and the method and no base. Two looks asked for that as a stated limit, and it was
  left out: it takes another merge to the base branch inside that window, the loss is one merge made under the settings
  its word was given by, and ADR-051 records base movement during the host's call as a limit of every merge.

## The risk accepted when the draft's review stopped

No complete pass of the draft's review came back without a major finding, and the review stopped there by decision. The
last pass's major findings came from a rule added between passes and from the review condition's known cause. It found
none in the one-clone rule, the path list, the rule on required checks, the counts or the cost. Accepted with the stop:
whatever a further complete pass would find, and that the sentences added at the last check, on the draft lock and the
host's review verdict, were read by no independent reviewer. The specification's review reads the design again.

## What the specification's review settled

The specification says what each rule is. These are the choices behind them, and what was left as it is.

- **Only a stored ending ends the word.** The session writes one before it shows a result that stops. Rejected: having
  the wait for checks or the merge record the stop itself, which adds machinery to save one ask. So a session lost
  between a stop and its ending leaves the word standing, and the specification states that as a limit.
- **A failure asks only until the draft lock is lifted.** In the seconds after that, today's retry stands and the next
  run asks where the failure is still there. Rejected: asking at those reads too. The command would have to carry the
  failure past an error in putting the lock back, and read the host once more after a refused merge, and each way of
  wording the exceptions left a case out.
- **No condition of its own for a grant.** That a log shows no grant is already part of when a word stands, so a
  separate condition could never be the only one to fail, and no test could show it working.
- **A measurement decides what a log may add to the archive's cost.** A list of the reads involved missed one each time
  it was checked. Two kinds of reread over archived file names are accepted as `arc sync` has them today: one for each
  item closed elsewhere (`readSyncHistoryQuarters`), and a comparison of both copies' names at each sync
  (`readPendingArchiveHistories`). Neither reads a log's content. Rejected: holding to one look at each name, which
  needs a change to how sync works before the step could be switched on.
- **A refused merge method is counted by what no longer matches the word.** Counting it as a changed host policy was
  tried. It named the wrong cause where the checkout's own `merge.strategy` had changed, since both give the same
  refusal.
- **ADR-054 is annotated and not superseded.** It governs an Errand's merge approval since #1704, and ADR-051 points to
  it.
- **The review repair that switching on waited for has landed as #1683,** so the specification no longer names it. A
  reviewer of a local review returns the ID of the target it was given, and `arc review local attest` checks that before
  it records the result. Before that, a result could be recorded for a target its reviewer had not read, and a word goes
  by review's record with nobody looking.

Left as they are, each with what it can cost:

- Two encodings of one accented pattern share a terms digest. The cost is one ask that does not come, and the merge
  still checks paths against the list in force.
- A withdrawal that straddles the act entry by a moment misses the warning that a merge may still land. The cost is the
  warning alone.
- A log that only a withdrawal started, with the step on for the base branch and off in the checkout, gets no later
  endings. No word can exist there without an offer, so nothing is lost.
- A path that starts with a colon is read as a Git pattern, and a deletion hidden by an index mark is not seen
  (`readHiddenEdits` skips absent files), so the overlap read can miss either. The other work item meets the change when
  it next takes in the base.
- The host's review verdict names no base branch, and the check read falls back to a pull request's own runs where no
  check is required. A retarget or a change to the branch's rules inside the seconds one command runs could mislead
  either. Today's merge has the first gap too, since the host is sent only the head and the method.
- Where `branch.base` is edited between the printed step and the merge, and that branch also conflicts, the merge stops
  on the conflict and not on the Settings condition. Nothing merges, and the base-merge step names the repair.
- A log with a damaged entry and a repeated ID cannot be read at all, so the merge is asked for. The cost is one ask.

**The risk accepted when the review stopped.** Neither complete read of the specification came back without a major
finding, and the second found problems in text the first had read, so another might find more. It stopped there because
every correction left was a sentence or two, the step ships switched off, and the replay, the trial on later Errands and
the cost test all have to pass before anything merges on a word. No independent reader has read the last three sentences
changed: in D2, criterion 3 and criterion 10.

## The evidence behind the numbers

- **The replay.** It covers 72 merge asks over 70 pull requests, made from 2026-12-02 to 2026-12-23. It takes the word
  as given at every ask that could give it, each at the head its answer left, since no recorded merge holds one. Of the
  seven that pass the path and size rules and still need an ask, one had an answer other than yes at an earlier ask, one
  a correction committed with no ask, and five an ask that gives no word after their last one. Four of those five asked
  to approve a further review pass or its route. For review it reads the clean last look recorded at the merged head,
  which stands in for review's own answer: those merges predate the launches a credited look needs
  (`readLaunchStartingPoint`).
- **Why a word may be given again at a later ask.** Among archived Errands whose first look ended from 2026-12-02 to
  2026-12-24, 71 of 82 first looks by a local source had findings, against 9 of 119 by the hosted one. The author check
  adds a round of its own: 29 Errands merged from 2026-12-02 to 2026-12-29 carry a fix commit from it. Ending the word
  for good at any stop, as the queue step does, would leave it seldom reaching a merge.
- **How often a base merge costs the ask.** 11 of 172 landings from 2026-12-01 to the end of that month's design work
  ended in a clean base merge.
- **What would reopen a cut.** The project manager counts the first 30 merges where a word could have been given
  (capture `41e9d70b`), and the count decides two things: whether one answer for a list of merges is built, and whether
  any ask outside the three should give a word. None of the 37 merges that pass met a base conflict.

## The replay's 70 merges

Success Criterion 5's table is made from these rows. Each holds the pull request, its merge commit, what happened to the
branch in order, and the verdict. The merged head is the merge commit's second parent. Each entry names the head it
left:

- `gate`: the change gate. Its answer gave the word, but for the three marked `no word`, where an answer before the
  first commit was something other than yes.
- `fixes`: a findings ask or the author check's, whose answer approved fixes and gave the word again at the head that
  holds them.
- `other`: a later ask that can give no word. It ends the one that stood.
- `commit`: a commit that no ask accounts for. The word does not reach its head.

The test's table keeps these kinds. `fixes` stands for either of two asks because the replay's records do not tell them
apart, and both give a word on the same terms. A merge that breaks more than one rule is listed under the first of path,
size and word. 37 pass, 24 stop on a path, 2 on size and 7 on the word.

- #1435, `c77ef5c474`: gate `d93037b488`. Passes.
- #1438, `a7cda68d9a`: gate `659a469392`. Passes.
- #1439, `faaf1623ec`: gate `e0b75edd4a`. Path.
- #1440, `2d79a94eb1`: gate `548b5eef26`. Path.
- #1442, `6ce6ecd1be`: gate `232a0f3393`. Passes.
- #1443, `4d3241edb1`: gate `1f6c8c1d5c`. Path.
- #1444, `d0ef96ca4e`: gate `5b46b8462f`. Path.
- #1446, `0d8d09d32d`: gate `de614b3c52`. Passes.
- #1447, `598aeb0fd4`: gate `816240942b`. Passes.
- #1448, `d4262bbeb8`: gate `e383f83d96`. Path.
- #1450, `4567dd3e76`: gate `c6262073c9`. Size.
- #1451, `a41f704162`: gate `eb18936004`, fixes `822f614570`, other `822f614570`. Word.
- #1453, `e4f846c610`: gate `8305aa32fd`. Path.
- #1454, `61a8dd3003`: gate `b9d7844d80`. Path.
- #1455, `0c18201c28`: gate `03ec19f349`. Passes.
- #1457, `f9e0869ab5`: gate (no word) `4fd02eb41e`. Word.
- #1458, `2f62d8f573`: gate `6317a94c69`. Passes.
- #1460, `a876435882`: gate `9c0e2cf59c`. Passes.
- #1463, `84e42fb09e`: gate (no word) `538672c20d`. Path.
- #1464, `413ebc05da`: gate `cc402711a8`. Passes.
- #1467, `b40a98de22`: gate `3cccb0f801`. Passes.
- #1468, `2bb82765b1`: gate `15ac339e83`. Path.
- #1470, `bab79775fd`: gate `0c91cbfcfa`. Passes.
- #1471, `2318da7624`: gate `cdbfe4251d`. Path.
- #1472, `a6cb1bece0`: gate `2bdfae6196`, fixes `c70143c69e`, other `c70143c69e`. Word.
- #1474, `a20ab07a22`: gate `b345a8be42`. Passes.
- #1484, `151ff981f5`: gate `ccbcb6ec64`. Passes.
- #1485, `4f1c606d84`: gate `7daf20980f`. Passes.
- #1490, `962a358861`: gate `b3b1ac32b9`. Passes.
- #1498, `b4ba075a72`: gate `c71cbad828`. Passes.
- #1499, `3dfb9b3491`: gate `97aa9fcc42`. Passes.
- #1500, `30c871babf`: gate `e376f23816`. Passes.
- #1502, `d7ba1f2d66`: gate `11100645ab`. Passes.
- #1503, `d439cfc094`: gate `4ed83e14d2`. Passes.
- #1504, `6effef5dda`: gate `f73e0a8c7c`. Path.
- #1514, `092150db0f`: gate `d0bc2a218b`. Path.
- #1516, `cabf5640a0`: gate `18d77f0793`, fixes `6716290bfa`, other `6716290bfa`. Word.
- #1518, `a83ccaa85a`: gate `c86e4c510d`. Passes.
- #1519, `a7f9b839bd`: gate `9ab0556086`. Passes.
- #1520, `0dd4325d11`: gate `25b5d47346`. Passes.
- #1522, `ed04be855a`: gate `c86f85bb56`. Passes.
- #1524, `fc21567024`: gate `0080bd6902`. Passes.
- #1526, `0cbaf6fb51`: gate `f15eb657fa`. Passes.
- #1528, `575a731235`: gate `ed5e4e82ad`, fixes `b0cf11febf`, other `b0cf11febf`. Word.
- #1531, `420149ccce`: gate `687ee0e435`, fixes `9712427afc`. Passes.
- #1532, `195b4a8c54`: gate `3bc20d6486`. Passes.
- #1542, `e89d65d9b0`: gate `55439ab223`. Path.
- #1543, `c6feca0b00`: gate `623ba5abd5`. Path.
- #1545, `45ac8a6cf1`: gate `075c0b0700`. Passes.
- #1546, `acc3be3ae0`: gate `af9834e1ff`. Path.
- #1547, `aa62f3fb8e`: gate `aabd333872`. Size.
- #1551, `4f57233f84`: gate `c385b7b1e5`. Path.
- #1552, `84bba43c82`: gate `c18c64ca51`. Passes.
- #1553, `8517356bc8`: gate `843112c54a`. Path.
- #1554, `9882ddf83e`: gate `87c62a53c2`. Path.
- #1555, `6e8228c50b`: gate `ab2646e59a`, fixes `b3f086881c`, fixes `33cb64653d`, fixes `0534dd129d`, fixes
  `d0b91eea17`, fixes `81550809b8`, fixes `cd743be73e`, other `cd743be73e`. Path.
- #1556, `5b1fc01488`: gate (no word) `c02b1274ea`. Path.
- #1558, `2718564075`: gate `f7de508725`. Path.
- #1560, `d97eac0efb`: gate `5aa4004443`, other `5aa4004443`. Word.
- #1566, `8c3ab53733`: gate `73c7a9f6c6`. Passes.
- #1568, `77e10e154b`: gate `277740a4b7`. Passes.
- #1573, `f40c842813`: gate `5552c7087e`, commit `b0607a1bbd`. Word.
- #1575, `9d965e4ea4`: gate `39017f8a24`. Path.
- #1581, `01452e2c63`: gate `924b3bb61d`. Passes.
- #1583, `549e998efe`: gate `44dcdcf60e`, commit `244501b4e6`. Path.
- #1586, `7113bd1c9c`: gate `a0192e921c`. Path.
- #1587, `a072d7b51f`: gate `6f4c51aaeb`. Passes.
- #1589, `bb00e081c0`: gate `edd03a9614`. Passes.
- #1591, `5c9cbbd096`: gate `49ad3084f7`. Passes.
- #1599, `601b34fdf4`: gate `8572016676`. Passes.

## For the build

- **The path list needs a setting type of its own.** The base branch now has one for a list of free text
  (`textListField`), but its default is `[]`, so an absent list could not be told from an empty one, and it refuses a
  name that holds a bracket, as a path may. Its reader of names (`textListNames`) may still serve.
- **The approved head has no test yet.** Nothing fails today if `arc errand merge` stops sending it (project inbox
  `de1305cb`), so Success Criterion 1's test may be the first.
- **Errands for Success Criterion 6.** 22 finished Errands hold review launches: #1666, #1668 to #1673, #1675, and #1677
  to #1690. A local source reviewed 21 of them, the hosted one reviewed #1666, and 17 had findings. Their review records
  are in this repository's archive, `refs/arc/archive/2026-q4`. A plain clone does not fetch it. The head each merged is
  its merge commit's second parent.
- **A close that runs later.** A merge that landed without its close finishing is closed by `arc errand close`
  (`closeApart`), which is one of the two routes that write the close entry.
- **The last read of the host comes after the draft lock is lifted.** Where `arc errand merge` lifts the lock, it asks
  the host for its verdict once more and puts the lock back if the answer is no (`sendErrandMerge`, `stopOnHostAnswer`).
  So an act entry can stand with no merge sent. A failed check or a missing required review can also first appear there,
  after the conditions passed. Today's result then stands, and the next run reads every condition again.

## The task list's review in progress

Kept while the review runs and cut when it ends. Each look's prompt and report are under the unit's
`adversarial-review/` scratch folder, named by content hash.

**Pass 1 of 2, independent.** 19 findings, all confirmed at source: 10 major and 9 minor. 17 are fixed and 2 declined,
and no fix is new design. Prompt `4cf991d4`, report `6f12df37`. A fix check of these fixes follows, and then pass 2.

- **F1** (major): Task 3.5 says where its 70 rows come from.
- **F2** (major): Task 3.6 gives both readers the replay's assumptions about words and settings.
- **F3, F4, F5** (major, one cause): Task 1.4's cost test counts the scan in memory, tries the saves that look a name
  up, and leaves the commands built later to Tasks 2.5 and 4.6. The specification and these notes name two known costs.
- **F6** (major): Task 4.1 holds the two result states and the rule on repeated steps, and can send nothing by itself.
- **F7** (major): Task 3.4 names the three facts the merge drops today.
- **F10** (major): only a row that counts toward a check can show its success.
- **F13** (major): the close entry is prepared for the retiring write alone.
- **F14** (major): Task 5.3.a names the commit and push stops as exceptions.
- **F8** (minor): a method forbidden during a run is asked about by the next run.
- **F9** (minor): a failed condition beside an unfinished check asks where the host lets that check by.
- **F11, F12** (minor, one cause): the close's own pull, and what the look after a base move can answer.
- **F16, F17, F18** (minor): `give` names its ask; the trial's fixes get a revision task; the decision record says where
  a word differs from an ordinary approval.
- **F15** (minor, declined): a session restarted after the checkout's setting was turned off may not know that the word
  was offered. Accepted: a merge past that one ask, with every condition still passing.
- **F19** (minor, declined): three loose descriptions of today's code that change nothing in the build.

Corrections made while the fixes were checked against the code: F4's second cost reached these notes; F8 reached a test
line of Task 4.3; F6's temporary stop is marked as retired in Phase 4, and Task 4.2 names what replaces it; F18 says
that the policy still allows the method.

**Fix check, round 1 after pass 1, independent.** Six findings, all confirmed at source: 2 major and 4 minor. Five are
fixed and one is declined, and no fix is new design. Prompt `95fdc170`, report `0b77e014`. Round 2 follows.

- **F1** (major): the 70 rows are in these notes, and Task 3.5 takes its table from them.
- **F2** (major): in Task 3.6 neither reading counts an ask that no record shows.
- **F3** (minor, the cost test's cause for a second look): the sync case has both copies change one item, and every case
  that is there for one read shows that the read ran.
- **F4** (minor): the test line on a method forbidden during a run is cut from Task 4.3.
- **F5** (minor): where the lock cannot be put back, that result comes before the ask.
- **F6** (minor, declined): a log's first entry written while the close is retiring the Errand can be archived with no
  close entry. It takes a second command inside that moment, and the Errand's own record still names the landing.

**Fix check, round 2 after pass 1, independent.** Three findings, all confirmed at source: 1 major and 2 minor. All
three are fixed, and no fix is new design. Each had drawn a finding in three looks in a row, so each was cut back
instead of repaired again. Prompt `b3595a3b`, report `fe828744`. Round 3 follows.

- **F2** (major): Task 3.6's trial no longer compares Word and Settings, which no finished Errand holds. Rejected:
  listing every kind of stored answer that counts as an ask, which gives the trial a fourth rule about words that nobody
  gave.
- **F1** (minor): D7 and Task 4.3 say only that today's result and step come first where the lock cannot be put back. In
  that one case a check that failed and has since passed can merge with no new ask.
- **F3** (minor): the 70 rows keep `fixes` as one kind for two asks.

**Fix check, round 3 after pass 1, independent.** Two findings, both confirmed at source and both minor, on one cause: a
draft lock that cannot be put back. It had drawn a finding again after a cut-back, so the design question under it was
settled instead. Prompt `0ef32249`, report `25c29146`. No fourth round: both fixes take a rule out. Pass 2 follows.

- **F1, F2** (minor, one cause): a failed condition asks until the draft lock is lifted, and today's results stand after
  that, in D7, D11, Tasks 4.3 and 5.1 and the build note.

**Pass 2 of 2, independent.** 11 findings, all confirmed at source: 2 major and 9 minor. 8 are fixed and 3 declined, and
no fix is new design. Prompt `580097d8`, report `09657a9c`. A fix check of these fixes follows.

- **F7** (major, one cause with F10 and F11): D10 and Task 4.5 say what each of the two closing commands answers when
  its write is refused.
- **F10** (major): D11 and these notes say how a check that starts only on a ready request is cleared, and Task 4.2
  tests a request a person already marked ready.
- **F1** (minor): Task 3.4 keeps the newer of two check readings.
- **F2** (minor): D7 says again that a method forbidden during a run gets today's retry.
- **F4** (minor): Task 3.6 and these notes name the archive that holds the trial's review records.
- **F5** (minor): D3 and Task 2.1 describe one read for all three asks.
- **F6** (minor): only this design's reads use the submodule option.
- **F11** (minor): the digest's exception, a function's present name, and when a failed check stops today's merge.
- **F3** (minor, declined): a file name that is not valid text can hide an overlap. Both items would have to change that
  file, and the other meets the change when it next takes in the base.
- **F8** (minor, declined): the case declined as F6 in round 1, unchanged.
- **F9** (minor, declined): a restarted session, in a checkout where an uncommitted edit turned the step off, does not
  know that a word was offered. D11's limit on an ask the log does not show covers it.

Corrections made while the fixes were checked against the code: F10 reached Task 5.3.a, which names a wait that ends
with a check unfinished as no occasion for an ending, and two sentences in the specification on a review that nothing
has requested; F11's digest exception reached D2; F2's exception reached the specification's section on
`host-policy-evidence`; F5 reached D8's sentence on D3's read and the notes' sentence on how an offer counts.

**Fix check, round 1 after pass 2, independent.** Seven findings, all confirmed at source: 1 major and 6 minor. Five are
fixed and two declined, and no fix is new design. Prompt `87b0f641`, report `0945ccaf`. Round 2 follows, and the review
ends there.

- **F1** (major): Task 5.3.a excepts only a wait that ends `pending / await`. One that ends with a failed check ends the
  word, whatever else is unfinished.
- **F3** (minor): a method forbidden during a run had drawn a finding in four looks, so D7's rule is cut to three named
  failures and has no exception. Criterion 2 and Task 4.3 test conditions that fail before the run starts.
- **F4** (minor): Task 3.4 keeps the check reading that the host step went by.
- **F5** (minor): the trial's inputs had drawn a finding in five looks. Task 3.6 states one rule, that both readers get
  the same recorded set, and the build finds out what the set holds. Rejected: listing every input in the plan.
- **F7** (minor): a close whose write is refused answers `refused`.
- **F2** (minor, declined): where the host allows a merge whose required check is unfinished, a draft's person is told
  only to wait. GitHub reports such a draft as blocked.
- **F6** (minor, declined): `autonomy-levels` does not say that two spellings of a pattern share a digest. The cost is
  one ask that does not come.

Three updates for work that landed meanwhile: `host-policy-evidence` is described as it stands on the base branch
(#1704); the archive read that scanned a quarter for each folder is repaired (#1705), so one known cost is left and Task
1.4 no longer counts that scan; and the new decision record annotates ADR-054, which governs an Errand's merge approval,
in place of ADR-051.

Correction made while these were checked against the code: F3 reached D7's fourth step, which names three failures.
