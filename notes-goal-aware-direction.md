# Notes: Goal-Aware Direction

## What the two reviews settled

Two reviews read the draft, and neither converged. The first ended by a return to shaping. Its first pass found 24
things and the check of their fixes 16 more, and 16 of those 40 each patched one case of a rule the draft never stated:
when ARC changes a direction document by itself, and what it does when it cannot be sure. Shaping settled that rule, and
the draft was rewritten around it (its § When ARC changes a document by itself). The second review found 25 things and
the check of their fixes 13 more, most of the 13 on text the fixes had just added. It ended as accepted, with the
answers to those 13 applied and read only by the author. Both are recorded, as draft-readiness passes 1 and 2, each with
its check's set attached.

Choices made on the way that the draft does not spell out, with what was set aside:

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
was settled at the end by taking text out. The spec's review reads the storage and cost claims again.

## What was measured and probed

Each probe ran the build at `49137131f9` on a disposable copy of this repository.

- **Reading every stored version of the project inbox's list:** 0.07 s with raw Git at 318 versions, which is the figure
  in the Errand's record and the one the draft cites, and 0.56 s through the store at 324 versions, measured in the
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

## The spec's review, while it runs

Pass 1 of 2 read the whole spec from outside. It found 23 things, and all 23 held at source: 3 critical, 13 major and 7
minor as graded there. 22 were fixed in place, each as a correction to a decision the spec already made, and one was
left. No finding changed the draft's purpose, scope or success signals.

- **Merging and confirming** (F1, F2, F15, F16, F17). An order both copies agree on is kept, and only an item both still
  hold can be a fixed point. Adding counts as changing the order, so a confirmation never covers an entry its giver had
  not seen. Anything that comes back marks the order. Ties and competing homes each have one stated answer. The figures
  were replaced, because the first ones counted merges in which one side had not changed.

- **What ARC decides from** (F3, F7, F9, F11). A landing's removal moved from before the archive publishes to its
  closeout, so the second of two landings sees both. It then publishes on its own. A rename or a split is in doubt only
  when another open unit holds the old name. A split's destinations are read from its map, because lineage lists only
  the units it made.

- **The personal document's publication** (F8, F12). One rule replaced two: it is published where and when that person's
  other records are.

- **Older builds and the way back** (F4, F13, F14). No removal outside a direction document names a direction entry. A
  waiting direction entry stops an older build's refresh of that checkout, which is now a stated limit. The way back is
  deleting the projection index. The draft says that removing the document undoes the write, and no command removes one,
  so the spec corrects that sentence.

- **Commands and refresh** (F18, F19, F20). `arc direction tidy` reports each document on its own. An add that names a
  place decides from the current document. The check for a changed document also runs after a write and after a sync.

- **Statements only** (F6, F10, F21, F22, F23). The listing of refs at a write is a named cost. A reused name can hide a
  missed split. The base search reads in doubling steps. The fixed 30 days has its reason back. The claim about roles
  names its code.

- **Left as it is** (F5). A direction document that changed inside every attempt of another write could hold that write
  up. It needs another process to act in each short window, costs time and loses nothing, and is already so for every
  stored ref.

**The check of those fixes** found 11 more things, and all 11 held at source: 3 major and 8 minor as graded there. Nine
were fixed, each in a sentence or two, and two were left. Most were in text the fixes had just added.

- **Fixed.** A gap that both copies fill in different orders is filled from the front. An outcome comes back only when
  it was edited or an entry ends up under it. Two copies that reach one order by different moves keep their date. An
  inbox entry that a direction entry covers is removed as `folded`, because a `duplicate` must name the entry that
  stays. A split's repair is offered only while every name in its map fits one unit. A save from a stale file is
  compared with the version it was written over. A document the remote refuses would hold the next archive's push, as
  the project inbox would today. The second publish after a landing is a named cost. The size of the base search's first
  step was cut.

- **Left as they are.** A shipped unit's name given to new work between a landing's listing and its removal: contrived,
  and the entry's text stays in the history. A save by another checkout that refreshes this one just before its own sync
  does: its direction file is one command late, and nothing is lost.

**Pass 2 of 2,** over the whole spec, found 17 things, and all 17 held at source: 5 major and 12 minor as graded there.
Fourteen were fixed and three left. Four of the five majors were in text pass 1 had also read. The rules for order
inside a merge drew nothing. Three parts had drawn findings in three looks and were cut back to one rule each: the cost
account, the repair after a split, and an inbox entry that a direction entry covers.

- **A change to the draft's rule on confirming** (F1). In the draft, any change a person makes restarts the 30 days. In
  the spec a command that adds, moves or removes an item leaves the date alone, because it names one item and the person
  may not have seen the rest. A save of the file, or a confirmation, sets it.

- **Rules corrected** (F4, F5, F6, F7, F13). Neither document takes a line-by-line merge. The remedy for a covered inbox
  entry never asks for the direction entry's name. The claim of safety names the bases it covers. A repair is returned
  only when the records give one answer. The later of two landings always sees the earlier.

- **Session start, removals and tests** (F10, F12, F14, F17). The short list comes from the listing the checkout sweep
  reads, because the paused-work check stops when no unit is active. Each document's line depends on that document
  alone. Removals name each document as commands do. The stand-in for an older build loses everything this design adds,
  and each case also runs against a real one.

- **Cost** (F2, F8, F11, F16). The list of paths that grow became one rule: these are two more stored records, and the
  design adds no such reading of its own. A read for each open conflict joined the table.

- **Left as they are.** The fixed lists in the store that decide who owns a record (F3): the build meets them at its
  first sync. An Errand named after a shipped unit (F9). An outcome's heading turned into an entry's while another copy
  adds beneath it (F15): the document then reads as in conflict, and nothing is lost.

**The check of those fixes** found 7 more things, and all 7 held at source: 1 major and 6 minor as graded there. Six
were fixed and one was left.

- **Fixed.** Both refusals of an entry named as the one that stays give the same remedy. The merge is called safe with
  the right base only: with any other, an entry the other copy added or put back can read as removed. A repair counts
  every unit that holds a name or ever held it. The scan in memory behind the short list is a named cost. Only
  `arc entry removals` searches the two documents. The criterion on session start applies where a project has a
  direction document.

- **Left as it is.** Typing a date in the file confirms the order, because the whole order is in front of the person.

**Pass 3,** over the whole spec, was one past the usual two, because pass 2 still found majors in text pass 1 had read.
It found 11 things, and all 11 held at source: 2 major and 9 minor as graded there. Nine were fixed and two were left.
The full passes found 10, 5 and 2 majors, and no fourth is planned. None of the 11 changed how orders merge, where the
documents are stored or what ARC changes by itself.

- **Fixed.** Conflicts follow the project inbox's rules, with one difference: nothing stored comes from a line-by-line
  merge. The rule pass 2 added had also banned the refresh of a file that already shows a conflict. `--under none` takes
  an entry out of its outcome. The way back to an older build deletes the direction files with the index. Every message
  names a command that works on the document it is about. A unit running in no entry is flagged, as the draft says. An
  open conflict's read is stated once for the whole cost table. The decision record keeps the case where both copies end
  with one order.

- **Left as they are.** Two copies near the size limit that a sync merges past it, which every entry list allows today.
  A design unit named as one of the two documents is in commands.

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
