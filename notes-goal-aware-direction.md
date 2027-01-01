# Notes: Goal-Aware Direction

**Decisions**

- [What ARC changes by itself](#what-arc-changes-by-itself)
- [Where each document is stored](#where-each-document-is-stored)
- [How an order is read and merged](#how-an-order-is-read-and-merged)
- [What was cut, and where it went](#what-was-cut-and-where-it-went)

**Limits and evidence**

- [Known limits](#known-limits)
- [What reads a record's history](#what-reads-a-records-history)
- [What was measured and probed](#what-was-measured-and-probed)

**For later work**

- [What the mock showed, for moving this repository's order](#what-the-mock-showed-for-moving-this-repositorys-order)
- [For whoever changes this code or its design](#for-whoever-changes-this-code-or-its-design)

## What ARC changes by itself

One rule decides every case: when ARC changes a direction document by itself, and what it does when it cannot be sure.
The spec states it (§ D6). The choices behind it, with what was set aside:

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
  retirement), but a missed extraction does leave a trace: the origin's cut map is removed when the split finishes, and
  the version before each removal is in the map's history with every destination. `readDecomposeLandedExtraction` reads
  only the latest of them, and only its new units.

- **A landing's removal comes after the archive has published.** The first form made it before, and then two landings
  that complete one entry could each miss the other and leave it.

- **A rename asks ARC's own question about the old name** (`readRenameResolution`), and asks it again when it is
  resumed. A rule of this design's own was written for a resumed rename and withdrawn. The two differ only when another
  unit has had the same name.

- **A change rests on more than the document** (A6). The rule read: "It reads the document as it stands then, and tries
  up to three times when the document changes meanwhile." That guarded the document alone. A decision also rests on which
  units are open and what a name means, and another session can change those without touching the document, or can change
  it and bring the same bytes back. Patching each act by itself was tried first and left the others open. So the write
  names the state it was decided at, and the store checks it. What it costs: any other save in the same moment makes ARC
  decide again, and after three times it leaves the order alone and says so.

- **Any other text that names open work holds an entry** (A7). ARC reads a field only in the forms it knows, and a line
  in any other form was passed over without a word. Seventeen ordinary ways to write a second `Work` line each lost the
  entry. Reading more forms does not end that list, so the check stands where ARC decides to remove. None of the 51
  entries of this repository's order had such text when the rule was made. The check finds a name by the rule that names
  are built by, words joined by single hyphens, since three reviews each found one more way to write beside it.

- **The second look reads shipped units too** (A8). For a day the design said that this look reads open units only, so that
  it never costs more as work finishes. ARC then decided from what the first listing said of the shipped units, and a
  shipped unit can be renamed too. Listing everything again is one rule with nothing to keep up to date. It is paid only
  when two saves meet, and took 0.3 seconds over 346 units.

- **A document with a broken conflict marker waits whole.** Saving the entries around the marker, as the inboxes do, lost
  an entry in three reviews in a row, each time in another way. The items of an order stand in one sequence, so a broken
  marker leaves more than one of them in doubt. Other edits stay in the file and go through once the marker is repaired.
  In the inboxes an entry whose ID still stands in the file is never taken for gone.

- **One rule in place of a list of cases.** The cost account, the repair after a split, and the remedy for an entry that
  another one covers were each wrong somewhere for as long as they listed cases. Each now states the rule that decides.

## Where each document is stored

- **The personal document on a ref of its own** replaced a place inside the personal ref, at a path older builds already
  admit. Inside that ref an older build would merge two changed copies by lines, the document's conflicts would sit in
  the folder every personal record shares, and its removals would be read at inbox triage. Splitting the personal
  document into a later unit was weighed first and dropped: it is in the unit's purpose, and a ref of its own settles
  what the split would have moved.

- **A guard for a checkout that goes back to an older build** was set aside for a stated limit. The guard would mark the
  projection index so that an older build rebuilds it and does not fail. Every checkout would then rebuild once on
  taking this unit's build, with each file read as changed until its next save.

- **The way back to an older build is deleting files in the checkout.** Removing the document would undo the write, but
  no command removes one.

- **A cut-off on a stale save's base search** was set aside. The Errand `stale-save-base-search` bounds the search to
  how far the copy is behind, and what it leaves is accepted as a limit. A cut-off would also stop saves that merge
  today when their copy is further behind than the limit.

## How an order is read and merged

- **A command that moves an entry does not confirm the order.** Having any change a person makes restart the 30 days was
  set aside. A command names one item and places it in an order that someone else may have changed since, so its date
  would cover an order nobody had seen. Typing a date in the file still confirms, because the whole order is in front of
  the person there.

- **No ban on merging by lines.** One was written and withdrawn. It would also have stopped the refresh of a file that
  already shows a conflict, which holds one item twice and so cannot be merged item by item. What stays is narrower: a
  save that finds a conflict is not merged again by lines.

- **An item whose heading changes level is a new item.** Otherwise an outcome turned into an entry in one copy, while
  the other adds beneath it, gives two items one ID, and nothing made sure that no entry was lost there. A new ID costs
  no more than a test of the limit would, and lets the rule for a removed outcome bring it back.

- **A file with a comment that is never closed is refused.** ARC reads everything after such a comment as part of the
  item it opens in. In a test with three entries it saw one, and removing that one took the other two. The other lists
  accept such a file and refuse to remove the entry (`leaveHiding`). That is too late here, because a landing removes
  entries with nobody there.

- **Code blocks are not treated apart.** Headings inside one were first to count as no items. An open block could then
  hide an item that a merge puts after it, and no other list does this.

### An entry that one copy removed and the other edited

Step 2 of the spec's § D2.2 read only items that both copies hold: "This step looks only at base items that both copies
still hold." An entry that one copy removed and the other's edit kept therefore held nothing still. When it was the only
unmoved item between two moves, one in each copy, one of the moves could be lost, against criterion 5. The order then
read `unconfirmed`, so a person would have been asked.

- **Tried on the build's own merge:** of 51,200 merges made to provoke it, the first rules lost a move in 2,011 and the
  new ones in none. 600,000 random merges of whole documents broke no promise under the new ones.
- **Rejected: choosing the fixed items in two steps,** first those that both copies hold and then the kept ones from
  each copy by themselves. It broke "an unmoved item keeps what stood on each side of it" in 2 of 60,000 merges.
- **Rejected: the third step's new rule without its last sentence.** Where one copy alone moved anything and removed an
  entry that the other edited, that copy's own order was lost in 6,672 of 210,298 lists made to meet the case, and in
  none with it.
- **Rejected: narrowing criterion 5** to items that both copies still hold. It would have cut a promise that about 20
  lines keep.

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

- **Cohort names in `Work`** were cut because outcomes already group work and no plan in use named a cohort. Keeping
  them needed either an archive lookup on `arc status --project` or five more rules. `next-work-recommender` decides
  whether they come back.

## Known limits

Each needs an unlikely sequence, or is already true of every entry list.

- **A checkout that goes back to a build without the check for unknown entries** (before `1447410618`) fails once a
  projected direction file changes, until its projection index and its direction files are deleted.

- **Split-off work that nobody named.** A split made by a build without this unit, or while another copy adds an entry,
  leaves the new units out of the entry. Nothing finds that later.

- A direction document that changes inside every attempt of another write can hold that write up. It costs time and
  loses nothing.

- A save by another checkout that refreshes this one just before its own sync does leaves the direction file one command
  late.

- An Errand named after a shipped unit reads as that unit's work.

- Two copies near the size limit can merge past it at a sync, which checks no size. Personal inbox entry `42e354e6`
  holds that for every list.

- A first personal order that was never saved is not written again after a checkout goes to an older build and back.
  Saving a copy at the same path creates it.

- When two shipped units had one name and one of them is renamed, an entry can keep the old name or come to mean the
  other unit. It reads as shipped either way.

- After an outcome was turned into an entry, a second save from an editor that was never reloaded brings the old ID
  back. If another copy also added an entry under that outcome, the document reads as in conflict, and nothing is lost.

- When other sessions keep changing a document through three attempts of `arc direction tidy`, housekeeping can ask
  about an entry that ARC would have removed.

- **A folder in the place of one of ARC's own projection files** stops every command. Nothing in ARC makes one.

- **A stored order damaged outside ARC** gets a printed repair that a fresh checkout can't carry out, since the file was
  never laid there. ARC's own writes refuse to create such an order.

- **Merging slows with the square of the entries** and is felt at thousands of them.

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
  in the Errand's record, and 0.56 s through the store at 324 versions, measured in the Errand's work while the machine
  was busy.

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

## For whoever changes this code or its design

- The store decides who owns a record from fixed lists in more than one place (`refOwner` among them), so registering
  the two families is not enough: the first sync that merges two changed copies would give them the wrong kind of owner.

- The checks that read one written item put a section heading above it (`readWritten`, `readNewEntry`, `withEntryText`).
  In these lists that heading is an item too, so each needs this form's own reading.

- **A name that exists is not a claim that holds.** A check of the draft confirmed that each cited function exists and
  did not test what the draft said about it. Two false facts and two figures credited to a record that does not hold
  them got through, and a later cost bound was stated from a function's name (`readHistoryPaths` also follows the ref's
  metadata path).

- **A projection index is content-addressed.** A probe that edits one of its files without renaming the file to its new
  hash tests nothing: the build treats the index as damaged and rebuilds it without a word.

- **A unit still being built is read from its spec, not its branch.** `shared-inbox-model`'s branch accepted a removal
  its spec refuses, because the task that builds the refusal had not run.

- **One correction to the record of the draft's first review** (draft-readiness pass 1), which takes no additions: its
  note on the round's ninth finding names `prepareCurrentWrites`, and the function that refuses a whole batch on a
  version conflict is `prepareCapturedWrites`.
