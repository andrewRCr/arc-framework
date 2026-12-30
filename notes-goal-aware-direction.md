# Notes: Goal-Aware Direction

## What the draft's two reviews settled

Two reviews read the draft, and neither converged. The first ended by a return to shaping. Its first pass found 24
things and the check of their fixes 16 more, and 16 of those 40 each patched one case of a rule the draft never stated:
when ARC changes a direction document by itself, and what it does when it cannot be sure. Shaping settled that rule, and
the draft was rewritten around it (now the spec's § D6). The second review found 25 things and
the check of their fixes 13 more, most of the 13 on text the fixes had just added. It ended as accepted, with the
answers to those 13 applied and read only by the author. Both are recorded, as draft-readiness passes 1 and 2, each with
its check's set attached.

Choices made on the way that the spec does not spell out, with what was set aside:

- **No act waits on a document** replaced two earlier answers. The first made every change of ARC's a separate write
  after the act. The second kept that for a landing and had a rename and a split update the document as part of the act,
  refusing when they could not. The refusal was dropped because it stops an act for a document's sake and still misses
  the ordinary cases: a split made by a build without this unit, and an entry added in another copy as the split is
  made.

- **A check for split-off work before a delivered entry is removed** was drafted and withdrawn. It read each named
  unit's finished splits and kept an entry whose split-off work was not named. An entry it keeps reads as all shipped
  from then on, so housekeeping would remove it unasked, and telling such an entry from any other needs a read of a
  shipped unit's records, which a clone may not hold. It also cannot tell a missed update from a name a person took out.
  A smaller form, at the landing only and reading only the landing unit, was weighed and set aside for the first of
  those reasons. What is left is a stated limit.

- **What the store keeps of a split.** An extraction writes no lineage record (`prepareDecomposeLineage` runs only for a
  retirement), which the first review took to mean that a missed extraction leaves no trace. It does leave one: the
  origin's cut map is removed when the split finishes, and the version before each removal is in the map's history with
  every destination. `readDecomposeLandedExtraction` reads only the latest of them, and only its new units.

- **The personal document on a ref of its own** replaced a place inside the personal ref, at a path older builds already
  admit. Inside that ref an older build would merge two changed copies by lines, the document's conflicts would sit in
  the folder every personal record shares, and its removals would be read at inbox triage. Splitting the personal
  document into a later unit was weighed first and dropped: it is in the unit's purpose, and a ref of its own settles
  what the split would have moved.

- **A guard for a checkout that goes back to an older build** was set aside for a stated limit. The guard would mark the
  projection index so that an older build rebuilds it and does not fail. Every checkout would then rebuild once on
  taking this unit's build, with each file read as changed until its next save.

- **A cut-off on a stale save's base search** was set aside. The Errand `stale-save-base-search` bounds the search to
  how far the copy is behind, and what it leaves is accepted as a limit. A cut-off would also stop saves that merge
  today when their copy is further behind than the limit.

- **Cohort names in `Work`** were cut because outcomes already group work and no plan in use named a cohort. Keeping
  them needed either an archive lookup on `arc status --project` or five more rules. `next-work-recommender` decides
  whether they come back.

**The risk accepted when the review stopped.** No independent look has read the last 13 answers. One of them leaves a
major finding as a stated limit: a checkout that goes back to an older build fails once a projected direction file
changes. Cost, older builds and split-off work each drew findings in three or four looks whatever was repaired, and each
was settled at the end by taking text out. The spec's review read the storage and cost claims again.

## What was cut, and where it went

The spec's Non-Goals say what this unit does not do. Where another unit takes the matter up:

- **The recommender this unit was created for:** `next-work-recommender`, planned after `work-item-relations` and this
  unit. It also takes offering paused work, the capacity mode, the Errand queue's part, whether a direction signal
  should weaken `Priority`, and whether an entry may name a cohort (its inbound entry `fca2f91f`).
- **Waits not recorded as dependencies, and work that must not run side by side:** `work-item-relations`, by its inbound
  entries `43e7700f`, which corrects its line that the project document keeps no orderings, and `06c70087`.
- **Drawing the order on the roadmap view:** `roadmap-tooling` (`25680869`), with the rule for Now, Next and Later.
- **Goals held in a tracker:** `external-pm-composition` (`6f2232d4`). No unit builds the reading yet.
- **Enforced permission to change the order:** `arc-coordination-service` (`53840ab9`), provisional.
- **An open decision with no unit** goes to the project inbox as a `Decide` entry. One that shapes a unit sits on that
  unit's inbound list, which has no kind, so nothing lists it as open.

A reminder at session start was cut because it adds work and noise to every start. A check for work running out of order
was cut because it would fire on plans that are fine: a wait nobody recorded looks like work skipped, and in the mock
five of the plan's eleven waits were unrecorded.

## What the mock showed, for moving this repository's order

The mock put the whole plan of 2026-12-28 into the document's shape.

- **An outcome for what comes after the first deadline.** The first try left 17 of 33 entries with no outcome. The plan
  names a private beta for most of them. As a third outcome it takes 11 of the 17, and 6 serve none.
- **Six entries mean part of a unit.** Each names the part in its title, and ARC shows the whole unit's state.
- **Eight entries name more than one unit,** and work built as Errands names none.
- **Ties become choices.** The hand-kept order is partly a tie, and the document has no way to write one.
- **One entry is ready but should wait,** a docs pass that starts in mid-January. That goes in its reason, in words.
- **Two entries read Now though they are held by choice,** because nobody paused their units.
- **What it leaves outside:** 59 of the 81 ready units, and none of those running.

## What reads a record's history

The spec accepts that the store does for these two records what it does for every one. The paths known to read or carry
a record's history, for whoever writes the cost tests:

- the search for a stale file's base, at a save (`readRefHistoryDetails`) and at a refresh
  (`readHistoricalBaseContent`), both bounded since #1663;
- a sync of two changed copies, which reads each side's versions since they parted (`readSyncRecordLabel`);
- a sync that withdraws an ended unit, which walks every state ref's history (`describeWithdrawJournal`). Project inbox
  entry `cbbf243b` would limit it to the refs the act touched, and is not needed first;
- a clone's first fetch of the project document's ref (`fetchRefRemote`).

The removal search and `arc direction history` need the store's history whole. Nothing trims it today, and
`history-policy` plans to keep it as it is.

## What was measured and probed

Each probe ran the build at `49137131f9` on a disposable copy of this repository.

- **Reading every stored version of the project inbox's list:** 0.07 s with raw Git at 318 versions, which is the figure
  in the Errand's record, and 0.56 s through the store at 324 versions, measured in the
  Errand's work while the machine was busy.

- **The sync withdrawal's walk:** 656 refs under `refs/arc` in this repository's clone, and 5 ms for the project inbox's
  ref at 324 commits.

- **An older build beside both documents' refs.** Each ref held a document, a conflict record of a kind that build lacks
  and a removal it cannot decode, and a remote held a different version of each. Every command and two syncs ran as they
  did without the refs, and neither ref moved on either side. The build fetched a copy of the project document's ref and
  made no local ref from it, and it did not fetch the personal one.

- **An older build with the document inside a ref it reads,** the placement set aside. With the personal document's path
  present, nothing was reported and that build's save kept the document. With a path it does not admit inside a ref it
  lists, every command warned and none stopped.

- **Two changed copies merged** (`chooseEntries`, `orderEntries`). An entry added on one side and a name added to
  another entry on the other merge to both, with no conflict. An entry one side removed and the other edited is kept.
  Two entries moved, one on each side, come back in the order from before both.

- **An index entry of a kind the build lacks.** With the entry's file as projected, `arc status`, `arc save`, `arc sync`
  and the project view ran as usual. Once the file changed, each of them and `arc inbox` failed with an uncaught
  `TypeError`, thrown where `malformedKeyProblem` reads the kind's registry entry. Putting the file's bytes back did not
  clear it, and neither did deleting the file. Removing the checkout's projection index did: the next command rebuilt it
  without the entry, and the file stayed on disk, owned by no record. Project inbox entry `ec80aa05` holds the fix.

- **An index of another format.** With the header's format number raised by one, every command ran: the build rebuilt
  the index and reported every Markdown file as changed until the next save. An edit left pending in the project inbox's
  file was still in the file and not stored after the next save and sync, and why was not traced.

- **A state ref gone from a remote the clone had synced with.** The next sync published it again, and the local ref did
  not move.

- **The split maps in this store.** Seven units hold one, all from December 2026: six open and one shipped. Two units
  have two finished splits each, and a map is rewritten before it finishes. Two maps send work to an existing unit, and
  two name a cohort's coordination document, which is no unit.

- **A check for unnamed split-off work, tried on the mock of the whole plan.** For three of the six open origins, an
  open unit their work went to is in no entry. Those splits were made before any direction document existed, so this
  shows that such a check holds landings after older splits and wherever a person leaves a split-off unit out, as the
  plan leaves out 59 of 81 ready units. It does not show how often that would happen in use.

- **Random merges under the spec's rules** (a prototype of its § D2, not the build). Whole documents, about 1.78 million
  merges with the right base, an older one and none: no item lost or doubled, the same result from either side, and one
  copy's order kept whenever only it moved anything. The confirmation line, about 1.56 million merges over the same
  three bases, and 3 million more in chains of merges where each builds on the last: no order that differs from both
  copies went unmarked, and no date stood over an order or an item that its own copy did not hold. With the first,
  second or fourth rule of § D2.3 taken out, the same test fails.

- **Two moves, one in each copy of one list.** Moved anywhere: both held in 98.68% of 150,000 merges, against 0.13%
  under `orderEntries` today. Moved one place each: 93.42% against 3.61%. With an unmoved item between the two moves:
  155,480 of 155,480.

- **Listing every ref in the store,** which each store write does: 665 refs, 449 of them histories of finished units, in
  3.5 to 5.1 ms over five runs.

- **The scan behind the short list.** Grouping a listing by name in memory, as `selectStandingLifecycleEntries` does,
  took 0.08 ms for 1,000 units and 0.6 ms for 5,000, on made-up units.

## What the spec's review settled

Three full reviews read the spec, each followed by a check of its fixes. They are recorded as spec-finalization passes 1
to 3, each with its check's set attached. With a shared cause counted once, the full reviews found 10, 5 and 2 major
problems, and the last check found none. Every fix corrected a decision the spec already made.

What was decided on the way, with what was set aside:

- **A command that moves an entry does not confirm the order.** In the draft, any change a person makes restarts the 30
  days. A command names one item and places it in an order that someone else may have changed since, so its date would
  cover an order nobody had seen. Typing a date in the file still confirms, because the whole order is in front of the
  person there.

- **One rule in place of a list of cases.** The cost account, the repair after a split, and the remedy for an entry that
  another one covers each drew a finding in every look while they listed cases. Each now states the rule that decides. A
  return to shaping over them was weighed and set aside, since no design question was open.

- **A landing's removal comes after the archive has published.** The first form made it before, and then two landings
  that complete one entry could each miss the other and leave it.

- **No ban on merging by lines.** One was written and withdrawn. It would also have stopped the refresh of a file that
  already shows a conflict, which holds one item twice and so cannot be merged item by item. What stays is narrower: a
  save that finds a conflict is not merged again by lines.

- **The way back to an older build is deleting files in the checkout.** The draft says that removing the document undoes
  the write. No command removes one, so the spec corrects that sentence.

- **The first merge figures were wrong.** They counted merges in which one side had not changed. The figures above
  replaced them.

Left as they are, each needing an unlikely sequence or already true of every entry list:

- A direction document that changes inside every attempt of another write can hold that write up. It costs time and
  loses nothing.

- A shipped unit's name given to new work between a landing's listing and its removal takes the entry out early. Its
  text stays in the history.

- A save by another checkout that refreshes this one just before its own sync does leaves the direction file one command
  late.

- An Errand named after a shipped unit reads as that unit's work.

- Two copies near the size limit can merge past it at a sync, which checks no size. Personal inbox entry `42e354e6`
  holds that for every list.

- A unit whose slug is `project-direction` or `personal-direction` is not told apart everywhere: some commands make that
  switch only for `project` and `personal`.

- A first personal order that was never saved is not written again after a checkout goes to an older build and back.
  Saving a copy at the same path creates it.

**For the build.** The store decides who owns a record from fixed lists in more than one place (`refOwner` among them),
so registering the two families is not enough: the first sync that merges two changed copies would give them the wrong
kind of owner.

**The risk accepted when the review stopped.** No full review has read the fixes to its last two major findings, and
only the author has read the last check's four. The cost section and the paragraph on conflicts drew a finding in nearly
every look, so the task list's review and the code reviews are where both get checked against real code.

## The task list's review, while it runs

Pass 1 of 2 found 29 things in the task list. Checked against the code, 10 are major, 18 minor and one is not supported.
The approved answers are 23 fixes and 6 left as they are, then one check of the fixes, then pass 2 once that check is
settled. The brief and the report are the look files `7c24df80022536f022460f8e92365dcde38dbe8c10a95a2d724c0a8273afb451.md`
and `1831c08e232012c7a99d0b6c6d30fd6353f95343edc84fcada711d1b9fc4524c.md` in the unit's `adversarial-review/` scratch
folder.

- **Fixed, each a local correction:** F3 to F5, F7 to F17, F19, F21 to F25 and F27 to F29.
- **Left:** F1, F2 and F18, which the spec's review had already accepted; F20, whose text ARC never stores itself; F26,
  which changes nothing that is built. F6 is not supported: equal text is the order the person saw.
- **Three shared causes:** a task that needs what a later one builds (F8 to F11), a case the spec names and the tasks
  left out (F13, F14, F22, F24, F25, F27), and lists of record families kept by hand in the source (F19, F21, F28).
- **Made while carrying these out:** the spec's § Testing now counts reads for every row that success criterion 17
  covers, as F25's tasks do.

**The check of those fixes** read them alone and found 9 things, all real: 1 major and 8 minor. All 9 were approved as
local corrections, with no second check, because the major one removes a sentence and the others are a line or two each.
Its brief and report are the look files `e1a155e1394ed58c970eacc4cee8603067143f564fa6bc978d2cfb61e5ac5dd6.md`
and `e7694eb20ee4656d99dc2fd8826924a46c2ba02e040ca766fe0fe90a29f82079.md`.

- **F6, major, a fix that was wrong:** the action for pass 1's F15 named `mergeCandidate`, which runs only for files that
  don't end in `.md`. The sentence is gone.
- **F1, F3, F4 and F5, fixes that had not reached every place:** the right-base condition in § D2.2, task 1.4's Goal and
  success criterion 5, with the like gap in criterion 6; a save and a sync in the tasks' criterion 17; the registration
  line in each of the four tasks that need it; and the request that works after it gave up.
- **F2, F7, F8 and F9:** two copies with no version in common, a run that may ask nothing, the code behind a split's
  early refusal, and checks by a family's `scope` in place of its name.

**Pass 2 of 2** read the whole list again and found 12 things, all real: 2 major and 10 minor. The approved answers are
10 fixes and 2 left as they are, then one check of the fixes, and no third full review. Its brief and report are the
look files `2299b21e6e57e8739d5ba0065025bf6c977212c3911f924f7f4dd5454bdb13ed.md` and
`bf5106243a66d8fb42027ef2d6762c16a61f0c93ce166675897558da8b4a4bf9.md`.

- **F1, major, a new rule:** an item whose heading changes level gets a new ID, so an outcome turned into an entry comes
  back when the other copy added an entry under it. The spec's review had accepted that case as a limit, on the basis
  that nothing would be lost, and nothing in the task list made sure of it.
- **F8, major:** a sync's published copy is the current one when the history replays it.
- **F2 to F7, F9 and F11, minor:** code blocks hide no heading, a rename follows `readRenameResolution`, a file saved
  without items makes an empty document, housekeeping repairs names before it tidies, the short list can leave out a unit
  the Direction block shows as ready, every add checks the document it read, who recorded a version comes from commits
  already read, and a split's existing unit counts only when work went to it.
- **Left:** F10, an Errand named after a shipped unit, which the spec's review had accepted; F12, since the first test of
  an edit fails at once without it.
- **Made while carrying these out:** a resumed rename asks `readRenameResolution` again, which answers the same after the
  rename for an open unit. The test of a settled conflict covers only a settlement that changes the text.
- **Why no third full review:** pass 1 found tasks out of order and tests that could not pass, and pass 2 found neither.
  What was left is how existing code meets unusual cases, which the build's own tests and the code reviews also check.

## For whoever grounds the spec

- **A name that exists is not a claim that holds.** The author's check before the second review confirmed that each
  cited function exists and did not test what the draft said about it. Two false facts and two figures credited to a
  record that does not hold them got through, and a later cost bound was stated from a function's name
  (`readHistoryPaths` also follows the ref's metadata path).

- **A projection index is content-addressed.** A probe that edits one of its files without renaming the file to its new
  hash tests nothing: the build treats the index as damaged and rebuilds it without a word.

- **A unit still being built is read from its spec, not its branch.** `shared-inbox-model`'s branch accepted a removal
  its spec refuses, because the task that builds the refusal had not run.

- **One correction to the record of pass 1,** which takes no additions: its note on the round's ninth finding names
  `prepareCurrentWrites`, and the function that refuses a whole batch on a version conflict is `prepareCapturedWrites`.
