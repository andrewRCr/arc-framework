# Notes: Errand Merge Release

## How the word is recorded, and why

The draft's first design held the word as a field on the Errand's own record and followed a chain of commits from the
first word's head to the head that would merge. A review of that draft showed the record side was under-designed, and
five decisions replaced it.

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

Three costs that grow with finished Errands are known by their project inbox entries: the reads that load every file of
every finished item (`725e88ea` and `f9354e0e`), and the archive read that scans a quarter once for each folder
(`3f4ee1e2`), which about fifteen callers reach. The list kept growing by one, so the draft states the project's cost
rule and lets the build's test decide what breaks it, and the step is switched on only when that test finds nothing but
the names themselves. That is a condition for switching on and not for building: the step ships switched off and writes
no log until then.

The merge's record is the one `autonomy-levels` already gives a merge given ahead: the act entry written as the merge is
admitted, naming the word and holding the evidence, and the close entry that names it once the landing is confirmed. So
a merge made this way adds no second record to the archive, and this unit's entry type covers a word and its ending
alone. Two shapes of this unit's own were tried and dropped. An ending written at admission needed an exception for a
retry of the same merge, and then a rule for which later ending barred the retry. An entry of this unit's type for each
admission left nothing to say which one landed after a retry or a merge made on the host, and would have had a granted
merge write two entries at each admission. An admission ends nothing: every run reads the log for an ending and checks
every condition afresh. After a retry, or a merge made on the host, nothing ARC reads shows which admission led to the
landing: the close is handed the same target and landing commit either way (`closeMergedGeneration`). So the close names
the landing and every act entry for that request and head, attributes it to none, and the draft states that as a limit.
A rule that attributes the landing was set aside, since it would claim more than the record can back. Whichever of the
two units lands first builds the act and close entries and their parser.

Four more choices, each with what was measured. A word names no pull request, since what lands does not depend on which
request carries it, and it changes nothing about how the request is identified. Today's merge path identifies it in
three places (`checkActTarget`, `liveTarget`, `readMerged`), which disagree when a closed request sits beside the open
one, so the draft states the outcome alone: where identification fails, nothing merges on the word and the word stands.
The disagreement is there under today's ask too, and is project inbox entry `14115948`. A word from a findings ask needs
no witness of its own: the merge's review condition goes by review's closure (the word's binding, below). Naming a
record for each path was tried first and was faulted in three looks running, since six archived hosted sets with no fix
hold receipts and no performance record. The checks condition is two reads, that the host requires a check on the base
branch and that every required check passed, because a green result can come from optional runs where none is required;
a repository that requires none is outside the step, and this one requires `ci-ok`, which passed on all 37 merges the
replay passes. Size is what `resolveChangeStats` counts from the merge base. Describing the count in words left two
readings of a copied file, since a copy of an unchanged 451-line file counts 451 lines or none by the copy detection
used, so the draft names the function. Its count equals the host's on all 70 replayed merges, which gives the replay's
verdict at 400 lines on each, and counting against the base branch's tip differs on 12. It reads a committed range, so
the offer at a change gate counts some other way, and the merge's count decides. An older build lays no file for an
Errand's log, so no word can be written there by hand.

Two more. What `autonomy-levels`' spec must change is stated as a rule, that every passage restating this unit's asks,
conditions or record follows the draft, because a list of passages missed one in three reviews running. Known today, for
the inbound entry that unit gets when the draft is approved: the new entry type (D2.5); the three asks (D2.7, D3.11, §
Prerequisites); an act entry that names a word and holds the merge's evidence (D2.4, D2.5); what the close names
(D3.12); and that spec's own list of this unit's conditions (§ Prerequisites, D2.8), which predates the two reads for
checks, the size count and the host's merge policy being shown. And the merge command halts on a log entry whose type or
fields its build does not know. The log's kind manages no fields, so today's parser checks an entry's ID alone
(`parseEntryList`), and a build from between the two units' landings would otherwise merge on a word after a later build
gave the Errand a grant. Stating that as a limit was the alternative; halting costs one refusal with a remedy.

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
- **Review's own closure is the read, and the draft adds no review rule.** The condition goes by the closure every act
  reads (`readActReviewClosure`) and asks three things a missing refusal cannot show: review is on, a complete pass is
  credited as covering the head, and no accepted stop stands in place of one. Rejected: a second read by review's
  stored-outcome rule (`reviewOutcomeIsSettled`), which asks more of a response than the closure does: that the approval
  is the current one, that a fix's record matches its look, and that hosted findings have their receipts. No act calls
  that rule. It also reads a fix set withdrawn at an accepted stop as unsettled for good, where the closure lets the
  merge go once a later pass replaces the stop. Each form in which the draft restated review's rules was faulted at the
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

## The host's review, the draft lock, and what switch-on waits for

- **The host's review passes only on a clear verdict, and a failure brings the ask.** A review the host requires that is
  still missing fails the condition, and so does one that asks for changes (`hostReviewStatus`). A halt with the word
  standing, for a required review not yet given, was added and then cut. Where the draft lock is on, a host asks for its
  review only when the request leaves draft (ADR-031), and the lock is released only as the merge runs, so the halt
  would wait for a review that nothing can request. Today's merge ask is where a person can release the request for that
  review (`run-errand`, its integration interlock). The cost is stated in the draft: where a host requires a review, a
  word will seldom reach a merge. Rejected: a word that also releases the lock, which gives it a second authority and
  leaves the request unlocked through review; and dropping the condition, since today's merge does not read the host's
  review requirement and an actor allowed past the base branch's rules could land past it.
- **A word never releases the draft lock.** So nothing the host starts at the release arrives on a word: its request for
  a required review, and a required check that a project starts only once the request leaves draft, which this
  repository's CI file names as a choice some projects make. Such a check never reports while the word waits, and its
  halt does not clear by waiting. The person takes the word back, and today's merge ask offers the release. Rejected:
  having the merge command tell a check that will never start from one that is slow, which the host does not show. This
  project runs its checks on drafts.
- **Switch-on waits for review to store a pass chosen inside the ceiling.** Where a findings ask offers another complete
  pass inside the ceiling, review keeps no record that the person chose it (`spec-autonomy-levels.md`, § Prerequisites).
  A word given in the same answer could then outlast the pass if the session ended before launching it. Past the ceiling
  the choice is stored (`settleHoldingPass`) and holds a merge through review's closure (`heldPassClosure`), so storing
  it inside the ceiling too closes the gap with nothing built here, and the review condition's four things stay as they
  are. The fix is built as #1687. For an Errand under full branch protection it stores the choice with the approval
  where the answer approves a fix, and by a command the session runs where every finding was declined; so the session
  stores a chosen pass before it writes the word. It stores none for a stack member or where the store keeps no state
  off the branch, and neither can carry a word to a merge. Rejected: a rule that an answer choosing a further pass gives
  no word, which this unit would carry only until review's fix lands; and stating the gap as a limit, since the loss is
  a merge without a review pass the person asked for.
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

## The specification's review, while it runs

Kept only until the review ends, then cut to the decisions it settled.

**Pass 1 of 2** read the whole specification and found it not ready for task generation. It returned 17 findings: graded
4 critical, 12 major and 1 minor by its reviewer, and 1 critical, 11 major and 5 minor once each was checked against
source. Prompt `ece4d148ce17…`, report `b820ba675981…`, both in the unit's scratch folder under `adversarial-review/`.
Approved: 16 fixed, 1 declined. All fixes are local corrections but F5's, which is new design.

- F1, fixed (D2): the path matcher escapes `?` too.
- F2, fixed (D8, D9): every read of changed paths or sizes passes `--ignore-submodules=none`.
- F3, declined: two encodings of one accented pattern share a terms digest. The loss is one ask that does not come, and
  the merge still checks paths against the list in force.
- F4, fixed (D4, D6): one ask gives one word. A repeated `give` returns the word it wrote, or writes nothing at another
  head.
- F5, fixed (D7, D4, D13): what a stop does to a word. A result whose next action is `stop` or `request-approval` ends
  it, whichever command gave the result; a wait or a retry leaves it; a refusal that is one of D8's failures always
  asks; and what the command stops on first is answered first.
- F6, fixed (§ Cross-cutting Considerations): the same rules hold whichever of this unit and `host-policy-evidence`
  lands first.
- F7, fixed (D4, D7, D11): the log is compared up to the act entry only, and the seconds after it are a stated limit.
- F8, fixed (D4, D5, D13): a log takes its first entry only while the base branch's copy has the step on.
- F9, fixed (D7): a result given before the word is found leaves out the count of repeated approvals.
- F10, fixed (D12): the queue step moves here only by amending the specification with its full rules.
- F11, fixed (D4): the two ways a chosen further pass is stored before the word, and what happens where it cannot be.
- F12, fixed (D10): the close entry's pull-request number comes from the request the close confirmed.
- F13, fixed (Cost, Rollout, criterion 10): the archive growth is an exception to the project's cost rule, and the cost
  test names three known reads until they are repaired.
- F14, fixed (criterion 5): the replay's table says which answers gave the word.
- F15, fixed (D8, D10, D12, criterion 2): no separate Grant condition; nine conditions remain.
- F16, fixed (D14): ADR-051 is annotated with what the new record replaces, and not superseded.
- F17, fixed (D5): the figure for how many endings fit is cut.

**Fix check, round 1,** read pass 1's fixes and found that they did not hold. It returned 8 findings: graded 1 critical,
4 major and 3 minor by its reviewer, and 1 major and 7 minor once each was checked against source. Prompt
`0aa8af74113f…`, report `1be85643b355…`, in the same folder. Approved: 6 fixed, 2 declined, every fix a local
correction.

- F1, fixed (D4, criterion 8): `give` writes against the version of the log it checked, so two runs at once leave one
  word.
- F2, fixed (D11): a stop whose ending was never written is a stated limit. The loss is one ask.
- F3, fixed (D7, § Cross-cutting Considerations, criterion 4): a wait that completes ends nothing, whatever it reports.
- F4, declined: a withdrawal that straddles the act entry misses the warning that a merge may still land. The loss is
  the warning alone.
- F5, declined: a log that only a withdrawal started, with the step on for the base branch and off in the checkout, gets
  no later endings. Nothing is lost, since no word can exist there without an offer.
- F6, fixed (D7): a method the host no longer allows counts as a changed policy in the count of repeated approvals.
- F7, fixed (Cost, Rollout, criterion 10): the exception covers a log's file name and format entry handled a fixed
  number of times, the sync of an archive quarter two copies both changed included. The cost test names every read that
  does more.
- F8, fixed (D8): the Overlap row is back in the conditions table, which renders nine rows.

**Fix check, round 2,** read those fixes and found that several did not hold. It returned 4 findings: graded 2 major and
2 minor by its reviewer, and 4 minor once each was checked against source. Prompt `c50decc974b3…`, report
`50eb0a11fdcd…`, in the same folder. Approved: 4 fixed, each a local correction that cuts text back to its rule. Three
causes had each drawn a finding in three looks running: what a stop does to the word, the count of repeated approvals,
and the archive's cost. No third round was run.

- F1, fixed (D7, § Cross-cutting Considerations): only an ending ends the word, and the session writes one before it
  shows a result that stops. The promise about a rerun is cut.
- F2, fixed (criterion 4): a result that waits, retries or completes writes no ending.
- F3, fixed (D7): a refused merge method is counted by what no longer matches the word, not as a changed policy.
- F4, fixed (Cost, Rollout, criterion 10): a measurement decides which reads a log may add to, in place of a list of
  them.

Changed with them: the overlap repairs are cited as the Errand `errand-overlap-coverage`; and #1687 and `725e88ea` have
merged, so neither is still named as something the step waits for. D4 now names the member that carries review's command
for a pass chosen where every finding was declined.

**Pass 2 of 2** read the whole specification again and found it not ready for task generation. It returned 13 findings:
graded 1 critical, 10 major and 2 minor by its reviewer, and 3 major and 10 minor once each was checked against source.
Prompt `44bf1b37b838…`, report `36c8483c6fbc…`, in the same folder. Approved: 10 fixed, 3 declined, every fix a local
correction.

- F1, fixed (D2, D8, criterion 2): the Settings condition also fails where the plan fetched a base branch that is not
  the word's.
- F2, declined: a path that starts with a colon is read as a Git pattern, so the overlap read can miss it. It takes a
  file named that way, changed by two work items at once.
- F3, fixed (D9, criterion 7): untracked files are listed whatever Git's settings say, and an edit that an index mark
  hides counts.
- F4, declined: the host's review verdict names no base. It takes a retarget in the seconds one command runs, a gap
  today's merge has too.
- F5, declined: a pull request's own run could stand in for a required check. It takes a change to the branch's rules in
  the seconds one command runs.
- F6, fixed (D11): an account that may bypass the repository's rules can merge past an open conversation, until
  `host-policy-evidence` lands. This repository lets no account bypass them.
- F7, fixed (D7): a log that cannot be read whole still leads to the merge step, which halts with the repair.
- F8, fixed (criterion 3): the same request merges only after a repair that asks the person nothing and leaves the head
  as it was.
- F9, fixed (Cost, criterion 10): a sync's rereading of archived names, once for each item closed elsewhere, is
  accepted as it stands. The archive's cost had come up in four looks, so this was put as a decision.
- F10, fixed (Rollout): switching the step on, not the first merge, waits for the repair to how review records a result.
- F11, fixed (D2): a line limit that is not a whole number of at least 1 leaves the step off.
- F12, fixed (Rollout): the replay's weekly rerun is back.
- F13, fixed (D7): the exit code can be 0 for a stop.

**Fix check after pass 2, round 1,** approved with those fixes: running. The review ends there if it finds nothing
critical or major, with no third full pass.
