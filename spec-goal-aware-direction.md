# Spec (`detailed` · `RFC`): goal-aware-direction

- **Origin:** [internal]

- **Purpose:** Give ARC a place for direction: a project's chosen order of what it wants, with the reason for each place,
  shown beside where each piece of work stands. The same shape serves one person's own order.

---

## Introduction / Context

ARC records what each design unit depends on and how urgent its owner called it. From those it can say which units are
ready. It cannot say what the project is steering toward, so it cannot say why one ready unit matters more than another.
On 2026-12-28 `arc status --project` listed 8 units in flight, 81 ready, 19 blocked and 6 paused. Priority and recorded
dependencies do not choose among 81.

The choice exists, but outside ARC. This project keeps its order of work, and the reason for each place, in a file that
people and sessions edit by hand. That file has run for eleven weeks as a trial of an earlier shape for this design,
which was outcomes in typed Now, Next and Later bands. It showed four things:

- **It grew from 42 KB to 176 KB,** mostly dated history. An entry needs a point at which it leaves, and the document
  must keep no log.
- **It drifted.** State was typed in, so shipped units were listed as active. Nothing ARC knows should be typed.
- **Daily use moved to a one-screen list,** in order, each item with its reason. Order with a reason is what gets read.
- **The typed bands said little.** Seven of ten outcomes sat in Next, so the band did not say which came first.

A mock of the current plan in the shape below came to 4 headings and 33 entries, 6.8 KB.

### Terms

- **Direction document.** An ordered list of what someone wants, with the reason for each place. The **project
  document** is the project's. A **personal document** is one person's own.
- **Entry.** A piece of work the project wants: a title, the reason for its place, and the design units that deliver it.
- **Outcome.** A heading that groups entries toward one goal, with its own reason, an optional date and an optional
  test.
- **Last list.** The one fixed heading, `## No outcome`, for entries that serve no outcome.
- **Item.** An entry or an outcome.
- **Name.** One design unit's name as typed on an entry's `Work` line.
- **Shipped.** A design unit has shipped when its archive step sets `State` to `Shipped`, which is also when a
  `Depends On` edge to it closes. "Landing" means that step.
- **Running.** A design unit that has started and has not shipped, and is neither paused nor parked.
- **Place.** The outcome an entry stands under and its position there, or an outcome's position among outcomes.
- **Clone** and **checkout.** One Git repository, and each of its worktrees. All checkouts of a clone share one store.
- **Older build.** Any build of ARC without this design. Each checkout runs its own build against the shared store
  (ADR-047), so older and newer builds work side by side.
- **State token.** The value a checkout saves to say which stored state its files reflect (`StateVersion`,
  `buildRefManifest`). It is computed from the tips of the refs ARC knows.
- **Projection index.** The file in each checkout's Git directory that records which stored version each projected file
  came from (`arc-projection/index`).

### What this builds on

Four changes come first. The design unit `shared-inbox-model` supplies the first three. Their contract, as this design
relies on it:

1. **Checked writes.** A command writes only over the versions it decided from. When something it read has changed, it
   reads again and decides again, up to three times, then refuses (`runDecision`). A request that names several entries
   leaves the ones it cannot change, names each with a reason, and writes the rest.
2. **Entry commands.** `arc route --to <list>` adds an entry read from standard input under a new ID. `arc entry edit`,
   `arc entry remove` and `arc entry removals` change an entry in place, remove it with a kind and a one-line reason,
   and find past removals. Each write reads the changed list back before it lands. A removal is recorded on its commit
   (`RemovalRecordSchema`).
3. **A review step in housekeeping** that asks about project inbox entries nobody has answered about in 90 days.
4. **A bounded search for a stale file's base.** On `main` since #1663: `readRefHistoryDetails` goes back in growing
   steps until it holds the version a stale save came from. The search a projection refresh makes does the same
   (`readHistoricalBaseContent`).

This design is built on `shared-inbox-model`'s branch, which carries the first three, and merges after that unit does.
Only § D7.1 needs the third, and that part is built last. A fifth change is on `main` since #1684: ARC asks a person
before it publishes their records. This branch takes it in before the part that stores the personal document (§ D3.4).

## Goals

1. **The project's order and its reasons live in ARC,** in one document people edit in the file or by command.
2. **One command answers where the project stands on each thing it wants.** `arc status --project` prints every outcome
   with its entries, each entry's state and its label.
3. **The document stays true without upkeep.** Nothing ARC knows is typed, a unit that lands takes its entry out with
   nobody acting, and what ARC can detect as wrong is flagged where the document is shown.
4. **Session start says why the work in hand matters:** the entry the unit serves, or that none does.
5. **No act waits on a document.** A landing, a rename, a split, a session start and a save of anything else go on
   whatever state a direction document is in.
6. **Two people, or two copies, can change the order at once** without losing an entry, and without an order nobody
   chose passing as confirmed.
7. **Older builds beside this one keep working** and leave both documents alone.

## Non-Goals

_Editable in place until activation, then frozen; changes after that append: `Amended YYYY-MM-DD — <delta> — <prompt>`_

- **Suggesting work.** ARC shows the order and ranks nothing. Choosing what to start next, reading the critical path or
  how much a unit unblocks, picking an Errand from the queue, offering paused work, and weighing capacity all belong to
  a recommender that will read this document.
- **Typed bands, a cap on a band, or a planned start date.** Now, Next and Later are worked out and never typed. "Ready,
  but not yet" is written as words in the reason. An optional not-before date is the fix if that proves a problem.
- **An outcome inside an outcome,** or a must-have mark inside one.
- **A done test on an entry.** Work counts as delivered when its units ship. Only an outcome has a test.
- **Waits and exclusions.** An entry never states what it waits on or what may not run beside it. ARC shows a wait only
  from a recorded dependency, and calls work with an unrecorded wait ready.
- **A hold as a fact.** Work held by choice is held by its place and its reason, or by pausing the unit.
- **Open decisions** as entries.
- **An entry for part of a unit.** The title can name the part; ARC shows the whole unit's state.
- **Naming a cohort or an Errand in `Work`.** Such a name is flagged. An outcome is what groups work.
- **Permission to change the order.** Anyone who can push ARC's state can change it, as for the project inbox. There is
  no role check, no owner on an entry and no recorded approval.
- **A reminder at session start** that the document is stale, or that work runs out of order.
- **A log in the document,** or a kind and a reason for an entry deleted by hand in the file.
- **Goals read from an external tracker,** and drawing the order on a roadmap view.
- **Any change to `Priority`.** Both are printed and neither is reconciled.
- **Clearing one person's document when someone else ships the work.** Only its owner's own acts change it.
- **Checking for split-off work before a delivered entry is removed.** § D6.5 states what that misses.
- **Moving an entry between a direction document and an inbox.** They hold different things. A person adds the one and
  removes the other.

## Proposed Design

One new kind of list holds direction. It is stored, projected, saved and edited as ARC's other entry lists are, with
three differences: its headings are entries too, its order carries meaning through a merge, and ARC works out everything
it shows beside an entry.

### Part 1 — The document

#### D1.1 — Two documents

| Document                                 | File in a checkout                       | Name in commands     |
| ---------------------------------------- | ---------------------------------------- | -------------------- |
| The project's, one per project           | `.arc/backlog/DIRECTION.PROJECT.md`      | `project-direction`  |
| A person's, for each person who wants it | `.arc/user/<identity>/DIRECTION.USER.md` | `personal-direction` |

Neither exists until it is first written, by a command that adds an item or by saving a new file at that path. Nothing
is migrated and no command creates an empty one. No command removes one either. A document with no item, because its
last one left or because its file was saved without any, stays stored, and ARC shows it everywhere as one not written
yet. A commitment that others rely on belongs in the project's document. The Errand queue stays the one ordered list of
a person's Errands. When a design unit has one of these command names as its slug, the unit is reached by its UID, as
one named `project` or `personal` is today (`resolveEntryList`).

The project document is a shared editing surface: `readProjectionEditRights` treats it as it treats the project inbox. A
personal document is editable by its owner alone.

#### D1.2 — The format

```markdown
# Direction: the project's order

_What this project wants, in order, each with the reason for its place. ARC shows where the work stands, so don't write
that here._

- _Order confirmed:_ `2026-12-29`

## Ready for outside eyes by the end of February

- _Id:_ `4f0c2a91`
- _Why here:_ The working deadline: it orders everything until then.
- _By:_ `2027-02-28`
- _Done when:_ the repository, its docs and the roadmap page are presentable, and CI on `main` is green

### A shared project inbox, in use

- _Id:_ `b81d7e30`
- _Work:_ `shared-inbox-model`
- _Why here:_ A must-have. Captures worth doing sit where everyone can see them.

## No outcome

### Tidy the command help

- _Id:_ `09ac51fe`
- _Why here:_ Small, and it keeps coming up.
```

- **Every second-level heading is an outcome,** except the last list's. An outcome's own text runs to the next heading.
- **Every third-level heading is an entry.** It serves the outcome above it. An entry above the first outcome, and one
  in the last list, serves none.
- **The order of the document is the order of the project.** The last list is always last, wherever its heading stands
  in the file, and ARC writes it at the end.
- **An item's ID is eight hex digits** that ARC stamps at the write, as it does for other entries (`stampEntryIds`). An
  outcome is known by its ID, so renaming its heading changes no entry.
- **An item keeps its ID only while it stays what it is.** One whose heading changes level, from an outcome to an entry
  or back, is a new item, and the save gives it a new ID.
- **The heading `## No outcome` is fixed** and is part of the format. What ARC prints for that group is a label of its
  own, "No outcome yet", which can change without touching a document.
- **An item's version** covers its own text and not its place, so moving an entry or renaming an outcome changes no
  entry's version. For the other lists `entryVersion` covers the section too. An outcome's version covers its heading
  and its own text, and none of its entries.
- A person may write other text under an item. ARC keeps it and shows none of it, except to say why such text holds an
  entry back from removal (§ D6.2).

The personal template differs in its title, `# Direction: my order`, and in its note, which reads: "Once ARC publishes
this, anyone who can read the place it publishes to can read it, earlier versions included."

#### D1.3 — Fields

| Field             | On         | Value                                                     | Written by       |
| ----------------- | ---------- | --------------------------------------------------------- | ---------------- |
| `Why here`        | Both       | Prose, a sentence or two about now                        | A person         |
| `Work`            | An entry   | Design unit names, each in backticks, separated by commas | A person, § D6.3 |
| `By`              | An outcome | A date, `YYYY-MM-DD`, in backticks                        | A person         |
| `Done when`       | An outcome | Prose                                                     | A person         |
| `Order confirmed` | The top    | A date, or `unconfirmed`, in backticks                    | § D1.5           |

- **Only a title is required.** An item without `Why here` is shown with no reason.
- **A field's line starts with any bullet,** `-`, `*` or `+`, and then a space or more. A line in another form is other
  text, which § D6.2 looks at before ARC removes the entry.
- **A value that does not fit its field** is refused at the write, as in the other entry lists (`parseEntry`). The
  refusal names the item, the field and the value.
- **A comment that is never closed** is refused at the write too, naming the item it opens in. It would hide every item
  after it (`openCommentAt`), and ARC would then remove those along with a delivered entry.
- **`Work` on an outcome,** and `By` or `Done when` on an entry, is saved as written, does nothing, and is flagged (§
  D4.6).
- `ENTRY_CONFIGS` gives each list fixed section names today. It gains a form for these two lists in which the headings
  are items. No other list's grammar changes.

#### D1.4 — What `Work` means

`Work` names the design units that deliver an entry. ARC keeps the names as typed and stores no UID behind them, because
the file is the record and a person can retype a name. `strategy-storage-evolution.md`, Principle 12, would have a
stored reference carry an identity; this departs from it as `Depends On` does.

- **A name is matched by current name** against the design units ARC lists, by the rule `selectStandingLifecycleEntries`
  applies: the open unit of that name, or else the latest shipped one.
- **A name that fits no unit, or more than one open unit, is flagged and never guessed at.** So is a cohort's name, an
  Errand's, and a name that an open unit has given up in a rename.
- **Each name has its own state,** and an entry is running when any of its names is.
- **A shipped name stays on the line** until the entry leaves, so the entry shows how much is delivered.
- **One unit can stand in several entries.** Where ARC shows one entry for a unit, it is the first in the order, and ARC
  says how many others name it.
- **A limit.** When a shipped unit's name is later given to new work while an entry still lists it, the entry shows the
  new work.

#### D1.5 — The confirmed order

`Order confirmed` says when a person last stood behind the whole order.

- **A save of the file that adds, moves or removes an item sets it to that day,** by the machine's local date, because
  the whole order is in front of the person. A save that changes only text leaves it alone.
- **`arc direction confirm` sets it to the day** and changes nothing else (§ D5.5).
- **A command that adds, moves or removes an item leaves it alone** (§ D5). A command names one item and works in the
  document as it then stands, so the person may not have seen the rest of the order.
- **ARC's own changes never touch it** (§ D6), since removing a delivered entry leaves the rest in order.
- **While it reads `unconfirmed`, only a confirmation clears it.** Another move does not. A date a person types over it
  in the file counts as a confirmation.
- A missing or unreadable value counts as never confirmed. A document whose first item came by command starts without
  one.

A merge can also set it to `unconfirmed` (§ D2.3).

### Part 2 — Changing it in two copies at once

A save from a stale file, two clones that sync, and a checkout edited while another saves all merge the same way,
through `mergeEntryText`. For these two lists the merge treats an item's text and its place apart.

#### D2.1 — Text, and removal

- **Text merges item by item,** as in every entry list. When both copies changed one item's text differently, that item
  is in conflict and both versions are kept (`chooseEntries`). A different place is not a different text, so a move in
  one copy and an edit in the other both hold.
- **A removal wins over a move alone.** When one copy removed an entry and the other only moved it, it goes.
- **An edit survives a removal,** as in every entry list. An entry one copy removed and the other edited stays, with the
  edit, and the order becomes `unconfirmed`.
- **An outcome that one copy removed comes back** when the other copy edited it, even with no entry under it, or when an
  entry ends up under it once each entry's outcome is decided (§ D2.2). It comes back whole, with its ID, reason, date
  and test, where the other lists restore a section's heading alone (`retainEntrySections`). Entries the removal moved
  elsewhere stay there, unless the other copy moved them too. The order becomes `unconfirmed`.
- **The last list's own text** merges by lines, and a clash over it is a conflict like any other. Its heading stays while
  that text, an entry or a clash needs it, and otherwise goes or comes as the copy that changed it has it (A3).

#### D2.2 — Place

**The order is where the items stand. ARC stores no rank.** Today, when each copy moved a different entry,
`orderEntries` returns the order from before both, so both moves are lost and no conflict says so. For these two lists
it works out what each copy moved instead:

1. **Where the copies agree.** When the items both copies hold stand in the same order in each, that order is kept, all
   of those items are fixed, and the second step is skipped.
2. **What moved, where they do not.** This step looks first at base items that both copies still hold. In each copy, the
   ones that did not move are the longest run of them still in their base order, and the rest moved. Items that neither
   copy moved are fixed, in their base order. Then each item that one copy removed and the other's edit kept is looked
   at, in base order. It is fixed too when the copy that holds it has it on the same side of every item fixed so far as
   the base does (A1).
3. **Where the others go.** Every other item was moved, was added, or is one the other copy lacks. It goes after the
   nearest fixed item that stands before it in the copy that moved, added or kept it. Items from one copy that share
   such a gap keep that copy's order. An item that both copies moved or added in different gaps takes the earlier gap.
   Where that copy lacks a fixed item, a moved item that lands beside its place goes on the side of it that it stood on
   in the base, and an added one goes before it. None goes ahead of an item that stands before it in that copy (A1).
4. **When both copies put items in one gap,** the two groups stand one after the other, the one holding the smallest ID
   first. An item that both copies put there divides the gap: what each copy has before it stays before it. The gap is
   filled from the front. When the copies differ on which of these shared items comes next, the one with the smaller ID
   is taken, and the rest are compared again. The smallest ID decides for each part of a divided gap by itself (A3).

**Equally long runs** are settled in two steps, so that every build picks the same one. The run that leaves out the
fewest of the items the other copy moved is taken. That is what keeps a swap of two neighbors in one copy beside a move
of one of them in the other. If runs are still equal, the one whose items stand earliest in the base is taken, compared
item by item from the first. What the other copy moved is worked out for this purpose by the second of these steps
alone.

This runs once over the outcomes, and then for each outcome over the entries that end up under it. Entries above the
first heading and those in the last list are two groups treated the same way. An entry that a copy has under another
outcome counts as one that copy lacks here.

An entry's outcome is decided first. When one copy changed it, that copy's is taken. When both did and differ, an
outcome goes before no outcome, the space above the first outcome goes before the last list, and between two outcomes
the smaller ID is taken.

The order does not depend on which copy is called current. With the right base (§ D2.3), when only one copy moved
anything, its order is kept exactly, and **two moves, one in each copy, both hold whenever an item that neither moved
stands between them:** between the stretches of the list that each entry crossed. When the stretches touch or overlap,
both entries are kept, a move can be disturbed, and § D2.3 marks the order unless both copies ended with the same one. A
prototype of these rules bears this out:

- Over 1.7 million random merges of whole documents, no item was lost or doubled, either side gave the same result, and
  when only one copy moved anything its order was kept.
- With one move in each copy of one list, anywhere in it, both held in 98.7% of 150,000 merges, against 0.1% under
  today's rule. With an unmoved item between the two, both held in all of 155,480.

#### D2.3 — When the order needs a person

**Adding an item counts as changing the order,** because a confirmation covers only the order it was given for. A copy
has changed the order when it holds an item the base lacks, or when the items it shares with the base stand in another
order or under another outcome. Removing one is no change. The first of these that applies decides what
`Order confirmed` reads after a merge:

1. **Both copies changed the order, and not in the same way:** `unconfirmed`. They did the same when each copy's items
   that the merge keeps are the same ones, in one order and under the same outcomes, over the whole document.
2. **An entry or an outcome came back** (§ D2.1)**:** `unconfirmed`.
3. **The line turned to `unconfirmed` in either copy since the base:** `unconfirmed`. A question one merge raised is not
   answered by the next.
4. **One copy changed the order:** that copy's line. A confirmation given in the other copy was for a different order,
   so it does not carry over.
5. **Neither did, or both did the same:** the line of whichever copy changed it, the later date when both did, and
   otherwise the line as it was.

These rules are safe with the right base. Over 1.5 million random merges, with the right base, an older one or none at
all, no order that differed from both copies went unmarked, no item was lost, and no date stood over an order or an item
that its own copy did not hold. An order differs from a copy when it holds an item that the copy lacks, or has the items
they share in another order or under another outcome. A removal alone is no difference, as in the rules above (A2).
Every item added in those runs had a new ID. **With any base but the right one, an entry
the other copy added or put back can read as removed.** It takes a file that lost its base stamp and a search that
settles on another version (`recoverBase`). Every entry list has that risk today, and the entry stays in the history. A
wrong base can also mark an order that needed no question, which costs one look at the next housekeeping.

#### D2.4 — Conflicts

Conflicts are kept, shown in the file and settled as the project inbox's are, with one difference: **when a save of one
of these two documents finds a conflict, ARC does not merge that save again by lines.** For other lists it does
(`mergeCheckoutBase`), as when an editor that was never reloaded saves a second time, and that can hide the conflict and
pass over the rules above. Here the conflict is shown in the file instead, and the person settles it.

A file that already shows a conflict is brought up to date by lines, as every other list's is
(`prepareConflictedRefresh`), because its markers hold one item twice. So while a conflict is open in the file, two
people's edits to different lines of one entry can combine there.

- **An item in conflict keeps both versions.** The block prints it as conflicted with no state worked out, and session
  start passes over it.
- **Two stored items with one ID, or a stored entry without one,** make the whole document conflict
  (`wholeRecordRequired`). A save first gives an ID to an item that has none, and a new ID to the later of two copies in
  its file, so the copy that stands first keeps the old one (`restoreWriteBackIds`).
- **While ARC has stored an unsettled conflict in a document,** it makes none of its own changes to it (§ D6.1), a
  landing's removal included. A conflict shown only in one checkout's file, after a save that clashed, is an edit still
  waiting to be saved, and is treated as any such edit is.

### Part 3 — Storage

#### D3.1 — A ref for each document

| Document  | Record kind                | Ref                            |
| --------- | -------------------------- | ------------------------------ |
| Project's | `project-vector/direction` | `refs/arc/project/direction`   |
| Personal  | `user-vector/direction`    | `refs/arc/user/<id>/direction` |

`FAMILY_REGISTRY` already reserves both families and gives them no ref. Each gains its ref, its one document kind and
its own conflict-record kind, because a conflict record belongs to the family of the record it is about. Nothing a build
without this design reads is stored anywhere else: the document, its conflicts and the removals recorded on its commits
all stay on its own ref.

Putting either document in a ref that older builds read does harm. A path they do not know is reported as a malformed
record (`decodeCapturedEntry`), a conflict that names an unknown kind stops them reading every record beside it
(`establishConflicts`), and a removal for an unknown list makes a whole commit's removals unreadable
(`parseCommitRemovals`).

The personal ref's last part starts with neither `personal` nor `claims`, the two patterns older builds fetch.

#### D3.2 — The refs stay out of the state token

A build that meets a state token naming a ref it does not know cannot read the token at all (`collectEntries`). It then
lays every file again. On a copy of this repository's store, `arc status` in such a checkout took 40 to 54 seconds
against about 2, and another checkout's save no longer refreshed it. Every switch between an older and a newer build in
one clone would cost that again.

So the two families are marked as outside the token, and `buildRefManifest` leaves their refs out. A token computed with
or without direction refs is the same value, and older and newer builds read each other's. For every other purpose,
which is writing, locking, publishing, fetching, health checks and detecting that the store moved during a command, the
refs are state refs like the rest (`isStateRef`). `isManifestRef` answers both questions today and is split. Two things
follow:

- **A change to a direction document alone leaves the token as it was,** and a question about what changed since a token
  never names one (`Store.changes`). § D3.3 says how a checkout learns of a change instead.
- **A read of a direction record at a past token is refused** as unsupported. Nothing asks for one, and the projection
  reads both documents as they stand.

#### D3.3 — Each checkout lays the documents with its own build

A checkout's projection index names each record with its kind, and an older build that doesn't check for one fails on a
kind it does not know once that file changes (§ D3.5, A4). A save refreshes the clone's other checkouts, whatever build
each runs (`refreshTarget`). So a refresh by another checkout must leave the direction files out, and the checkout must
still know that it owes them.

- **Each checkout keeps a small file of its own,** `direction` in its `arc-projection` folder, holding the tip of each
  document's ref that its files reflect.
- **ARC compares those with the current tips whenever a command brings its own checkout up to date:** at its start,
  after a write of its own, and after a sync. Each of these already reads the store's version, and the listing behind
  that reads every ref under `refs/arc/` (`readRefTips`). So the version read returns the two tips beside the token, and
  no Git process is added. When one differs, the refresh lays that document, or removes the file of one that is gone,
  and then writes the new tip.
- **The comparison comes before the check that ends a refresh early** when the token has not moved (`refreshTarget`),
  since a direction change alone never moves it. It is also what gives a document's first item its file, for which the
  index holds no entry yet.
- **An edit in the file that is not stored yet is kept,** as in any projected file.
- **The file is written after the index.** A crash between the two lays the same document again, which changes nothing.
- **A refresh by another checkout neither lays a direction document nor writes this file.** The checkout's own next
  command does both.
- **When the index holds no entry for a document the file names,** ARC lays that document again. That covers an index an
  older build has rebuilt, once the old direction file is gone (§ D3.5). The check reads nothing more, because every
  command start already loads the parts of the index that hold `.arc/backlog` and the person's own folder
  (`loadProjectionGroups`).
- **An older build ignores the file.** Its cleanup of that folder removes only `index-<hash>` files
  (`collectPartitions`).

#### D3.4 — Publishing and fetching

- **The project document's ref** is published and fetched as every project ref is (`publishableRef`,
  `refs/arc/project/*`).
- **A personal document's ref** is published where and when that person's other records are, the first time included.
  That holds for a sync and for a move of the state remote alike, and this design adds no exception of its own.
  `publishableRef` admits the ref beside the personal and claims refs, and the two fetch lists gain a line for it
  (`ref/fetch.ts`, `ref/fetch-target.ts`). ARC promises no privacy for it, and its template says so.
- **The person is asked before a personal document is published,** as for their other records. ARC asks once for each
  clone and state address, and an answer already given covers this document too:
    - `publish` sends it to that address with the others, and `keep` holds it in the clone. With no answer it is held and
      everything else still publishes. A move of the state to another remote asks the person who runs it before the copy
      starts (`confirmPersonalMove`). A clone that follows the move doesn't ask again: it copies what the old address
      already holds, whatever its own answer, and an edit it holds unpublished stays held (A5).
    - The question covers the refs that one list of families names (`personalFamilyRefs`, `personalRefFamily`). This
      document's family joins that list, since a ref that `publishableRef` admits and the list lacks would be sent with
      no question.
    - What ARC says it asks about or held back names the document (`personalRecords`, `PersonalHeldSchema`,
      `formatPersonalHeld`).
    - The part that stores the document starts once this branch holds that change, and checks this section against it
      before anything else.

#### D3.5 — Beside an older build

An older build shows no direction, leaves both documents as they are, and publishes neither. Its sync fetches a copy of
the project document's ref and makes no local ref from it, and does not fetch the personal one. Going back to an older
build needs nothing stored to be removed, since such a build reads neither ref. A checkout that goes back deletes its
projection index and its direction files, as the first limit below says, and that is the way back ADR-047 asks for.

Probes of older builds on disposable copies of this repository showed what follows, except for the third row, which is
traced in the code (`visitTarget`). Tests keep every row (§ Testing). What a build does in the third and fifth rows
depends on whether it checks for an index entry of a kind it doesn't have, as every build does from `1447410618` on (A4):

| What the older build meets                                    | What happens                                                                                          |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Both refs, each with a document, a conflict and a removal     | Status, session start, inbox, save and two syncs run unchanged, and neither ref moves                 |
| Another checkout whose index holds a direction entry          | Its save refreshes that checkout's other files and leaves the entry and its file alone, edited or not |
| The same, with that entry marked as waiting                   | Its save goes through. With the check it refreshes the other files there and names the entry. Without |
|                                                               | it, it refreshes nothing in that checkout and reports the failure                                     |
| A direction entry in its own checkout's index, file unchanged | Every command runs                                                                                    |
| The same, once the file has changed                           | With the check every command runs, names the file and saves everything else. Without it `arc status`, |
|                                                               | `arc save`, `arc sync` and `arc inbox` each fail                                                      |

**Three limits follow, and all are accepted:**

- **A checkout that goes back to an older build** meets the last row. In a build without the check, the error names
  nothing, and putting the file back does not clear it. Deleting the checkout's projection index and its direction files
  does, once any edit not yet stored is copied out: the next command rebuilds the index without them. If a direction
  file was left, the older build lists it as one it cannot place. Back on the newer build, ARC reports it and asks for
  it to be deleted (`withheldProjectionMark`), and then lays the document again. Returning to the newer build is the
  other way back (A4).
- **A checkout with a direction entry marked as waiting.** An index entry is marked so while the checkout holds an edit
  ARC could not store, or after a refresh that could not read the record or write the file (`prepareIndexedFile`). Until
  that clears, a save by a build without the check leaves the checkout's other files as they were. The checkout's own
  next command brings them up to date (A4).
- **A state remote moved by a clone on an older build.** The move copies the refs its build knows and leaves both
  documents on the old remote (`readGatheringRefs`). A clone on a current build that follows the move brings along a
  document that the old address holds. One that this clone never published goes to the new remote at its next sync, as a
  sync does for any state ref the remote lacks, and a personal one only as its owner's answer allows (A5).

### Part 4 — What ARC shows

ARC works out everything below each time it prints, and stores none of it. The settings in this part, which are the
label rule, how many entries print, the length of the short list and the printed name of the last list, are first
settings to be tuned from use. Changing one rewrites no document.

#### D4.1 — Where a name stands

| The unit                                            | Printed as                      | Running |
| --------------------------------------------------- | ------------------------------- | ------- |
| In the provisional backlog                          | `not planned yet`               | No      |
| Planned, with every dependency met                  | `ready`                         | No      |
| Planned, with one unmet                             | `waits on` and each unmet name  | No      |
| Started, in `Planning`                              | `in design`                     | Yes     |
| Started, in `Active`                                | `building` and the task in hand | Yes     |
| `Integrating`                                       | `landing`                       | Yes     |
| Paused, or parked                                   | `paused`, or `parked`           | No      |
| `Shipped`                                           | `shipped`                       | No      |
| No unit, more than one open unit, or cannot be read | A flag (§ D4.6)                 | No      |

An open unit's line also prints its `Priority`. Whether a dependency is met is what `arc status --project` already works
out (`classifyProjectReadinessRecords`). The task in hand comes from the unit's task list (`readStoreTaskCursor`). When
that cannot be read the line prints `building, task unknown`, and the meta's `Next Task` never stands in for it. An
entry that names no unit, such as work done as Errands, shows no state.

#### D4.2 — Now, Next and Later

- **Now:** the entry is running.
- **Next:** it is not, and its outcome has another entry that is.
- **Later:** neither. An entry that serves no outcome is Now or Later.

Each outcome prints how many of each it holds. On the mock of the current plan this gives 8 Now, 8 Next and 17 Later,
which is how the hand-kept list groups the same work. A label is as true as the records: a unit held by choice that
nobody paused reads Now.

#### D4.3 — The Direction block

`arc status --project` opens with the block, above the In Flight tier.

```text
## Direction

**1. Ready for outside eyes by the end of February** · by 2027-02-28 · 3 Now, 4 Next, 2 Later

4. Teammates see a start at once · Next
   `errand-queue-lists` waits on `review-orchestration-right-sizing`, `shared-inbox-model` · P2
   So two people don't start the same entry. Takes the shared inbox's slot when that lands.
```

- **With no project document,** the block is one line. It says that no direction is written yet, and that
  `arc route --to project-direction` adds a first entry and its `--template` prints the shape.
- **For each outcome** it prints the outcome's place, title, date and counts, and then its entries in order. Each entry
  prints its place in the whole order, its title and label, a line for each name, and its reason.
- **An outcome prints its first ten entries** and how many follow. The line that says so names `arc direction`, which
  prints them all.
- **It closes with what no entry names:** each unit running in no entry, with its flag (§ D4.6), and how many of the
  ready units are in none.
- **With `--json`,** the result gains `direction`: whether the document is absent, readable or unreadable; its version
  and confirmation; every outcome and entry with its ID, version, place, fields, label and flags; each name with its
  state; and what no entry names, with the flag on each unit running in no entry. It is never cut to ten.
- **The personal document is not in this command,** whose output people share. Its owner reads it with
  `arc direction --personal`.

#### D4.4 — Session start

**In a session on a design unit,** one line names the first entry that names the unit, or says that none does:

```text
Direction · #9 of 33 · ARC says what the project is steering toward · So an order has a reason.
Direction · `docs-site-refresh` is in no entry of the project's order.
```

When other entries name the unit too, the line says how many. When the person's own document names it, that entry gets a
line of its own. The line stands after `locus` in `ORIENTATION_SURFACE_ORDER` and is informational, so it never stops an
automatic start. Each line depends on its own document alone: with no project document its line is left out, and a
personal entry's line still prints. A session that starts a unit which is in no entry offers to add one.

**In the primary checkout, in a session with no work item as its subject,** a list headed "First in the order, not
started" gives up to three design units: those that are planned, not started and held by no recorded dependency, each
once under its first entry. The states come from the full listing that the checkout sweep reads at the same start,
whether or not a unit is active (`selectStoreWorktreeCleanup`). When the sweep could not read a complete one, the list
is left out. A dependency missing from that listing counts as unmet. The Direction block says why, unless it follows the
name through a rename to a unit that meets it (`resolveStoreProjectDependencies`). It then shows as ready a unit that
this list leaves out. The person's own document comes first and then the project's, three in all. The list stands before
`in-flight-work-units` and is informational. A session anywhere else with no work item gets none.

Session start says nothing about the document being old, and nothing about work running out of order.

#### D4.5 — When a document cannot be used

- **An unsettled conflict:** the order is shown as it reads, with a line that says so and names the command that settles
  it.
- **A document that cannot be read:** one line in the block and one at session start, each naming the repair.

Neither stops anything. The rest of `arc status --project`, the session's start and any landing go on.

#### D4.6 — Flags

A flag stands beside the item or the unit it is about and names the command or the edit that fixes it.

| What is wrong                                              | What the flag names                              |
| ---------------------------------------------------------- | ------------------------------------------------ |
| All of an entry's work has shipped                         | `arc direction tidy`                             |
| A name fits no unit, fits more than one, or cannot be read | `arc direction check <name>`                     |
| `Work` on an outcome                                       | Put the work in an entry beneath it              |
| `By` or `Done when` on an entry                            | Put it on the outcome                            |
| An outcome's `By` date has passed                          | `arc entry edit` with a new date                 |
| An outcome has no entry beneath it                         | Whether it is done, with `arc entry remove`      |
| A unit is running in no entry of the project document      | `arc route --to project-direction`, to add one   |
| The order is `unconfirmed`                                 | `arc direction confirm`, after reading the order |
| A conflict                                                 | The conflict's own command                       |

### Part 5 — Commands

A person edits either document in its file and saves, as with the project inbox. The commands do the same and are what a
session uses. Adding, editing and removing go through the entry commands. `arc direction` is new, for what those
commands have no counterpart for.

| Command                                                                                  | What it does                                        |
| ---------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `arc route --to <list>` with an item on standard input                                   | Adds an entry or an outcome (§ D5.1)                |
| `arc entry edit <id> --in <list> --expected-version <v>`, or `--file`                    | Changes an item's fields, text or place (§ D5.2)    |
| `arc entry remove <id> --from <list> --expected-version <v> --as <kind> --reason <text>` | Removes an item (§ D5.3)                            |
| `arc entry removals <id>...`, or `--since <date>`                                        | Also finds removals from both documents             |
| `arc direction [--personal]`                                                             | Prints a whole document (§ D5.4)                    |
| `arc direction confirm --expected-version <v> [--personal]`                              | Confirms the order (§ D5.5)                         |
| `arc direction check <name>`                                                             | Says what the records show about a name (§ D5.6)    |
| `arc direction tidy`                                                                     | Removes entries whose work has all shipped (§ D5.7) |
| `arc direction history [<id>] [--personal]`                                              | Shows what changed, when and by whom (§ D7.2)       |

Every command has a `--json` result with a registered schema. `arc inbox` refuses both list names and points to
`arc direction`. `arc entry split`, and `arc route` with either document as a move's source or destination, are refused
as unsupported for these lists. **Any message about one of these documents names a next step that works on that
document.** To read an entry again that is `arc direction`, where the entry commands name `arc inbox` today
(`changedEntry`). Each `arc direction` command that takes `--personal` is given it when the document is the person's
own, wherever this spec writes the command short.

#### D5.1 — Adding

- Standard input holds one entry or one outcome, with its heading and the fields of § D1.3. `--template` prints the
  shape.
- **An entry's place** is `--before <entry>`, `--after <entry>` or `--under <outcome>`, which puts it last there.
  `--under none`, or no place at all, puts it at the end of the last list.
- **An outcome's place** is `--before <outcome>` or `--after <outcome>`. With neither it goes after the last outcome.
- Placing an entry beside an outcome, or an outcome beside an entry, is refused as `invalid-input`.
- **An add decides from the document as it stands at the write,** as a move does (§ D5.2), whether or not it names a
  place. The document is among the records it checks, where an insertion today leaves its destination out
  (`insertDecision`). A neighbor that has moved is found where it stands now. When it is gone the add is refused as
  `place-gone`, and nothing is written.
- **When two people write a document's first item at once,** the second decides again over the first.
  `decisionWentStale` allows that for the project inbox alone today.

#### D5.2 — Editing and moving

- `--work`, `--why`, `--by` and `--done-when` set a field, `--clear <field>` removes one, and `--text` replaces the text
  below the fields. The options other lists take, such as `--kind` or `--waits-on`, are refused here, and these are
  refused there (`keepsEntryOptions`).
- **`--before`, `--after` and `--under` move an item.** Moving an outcome takes its entries along. `--under none` moves
  an entry to the end of the last list, also when that list is empty.
- **A place is worked out in the document as it stands at the write.** The item is checked at the version given, and the
  neighbor is looked up again on each attempt. So a move beside a neighbor that has itself moved lands beside it. When
  the neighbor is gone the item is left where it was, as `place-gone`, with the reason.
- A set of edits is one request and one write. Its moves apply in the order given.

#### D5.3 — Removing

- A removal takes one of the four kinds ARC has, which are `declined`, `folded`, `duplicate` and `done`, and a one-line
  reason. It is recorded and found as any entry's removal is: `LIST_KINDS` gains both kinds, and `readRefPastRemovals`
  searches the project document's ref and the reader's own. In results, each document goes by its command name (§ D1.1),
  for the list an entry left and for the list of the one that stays, where `namedList` would print an inbox's name
  today. The personal document is searched only for its owner. Only `arc entry removals` searches the two documents, and
  the inbox's own searches stay as they are (`searchRecentRemovals`, `findDeclined`).
- **Removing an outcome that still has entries** moves them to the end of the last list, in order and with their
  reasons. The result says how many moved. When a person deletes an outcome's heading in the file instead, what they
  wrote stands: its entries read under the outcome above, or under none.
- **An entry named as the one that stays** (`--kept`) can stand in the same document or in another list, with two
  exceptions. A removal from the project document cannot name an entry of a person's own document or inbox
  (`kept-private`), because the others who read that list could not see it. A removal from an inbox or any other list
  cannot name a direction entry. That removal is recorded on the other list's commit, and the name of a direction list
  there would keep an older build from reading any removal the commit holds (`parseCommitRemovals`).
- **Both refusals give one remedy, whichever lists are involved:** remove the entry as `folded`, with a reason in the
  person's own words. They do not ask for the name of the entry that stays, because a personal entry's name would then
  stand in a shared record. A `duplicate` cannot be removed that way, because it must name the entry that stays
  (`EntryRemovalSchema`).

#### D5.4 — Reading a whole document

`arc direction` prints every outcome and entry as the block does and cuts nothing. It adds the document's version and
each item's ID and version, which the commands above take. With `--json` it returns the same content as the block's
`direction`, and also whether the order is due to be confirmed and why (§ D7.1). `--personal` reads the person's own
document.

#### D5.5 — Confirming

`arc direction confirm` takes the version of the document the person was shown. It writes `Order confirmed` and nothing
else. When the document has changed since, it refuses and says to read the order again. It never retries by itself,
because a confirmation is for the order the person saw. Because it changes no item, it cannot bring back an entry that
has left.

#### D5.6 — Checking a name

`arc direction check <name>` looks the name up on request and prints what the records show:

| The name is                                | It says                                         | Repair a session can make         |
| ------------------------------------------ | ----------------------------------------------- | --------------------------------- |
| A former name that now belongs to one unit | The unit's current name                         | Put the current name in its place |
| A unit retired by a split                  | Each unit the split sent work to                | Put those names in its place      |
| A unit that was abandoned                  | When, and any reason recorded                   | None                              |
| A cohort                                   | That it is one, and its open units              | None                              |
| An Errand                                  | That it is one                                  | None                              |
| Held by more than one open unit            | Each holder, with its UID                       | None                              |
| A unit whose record cannot be read         | What failed and how to repair it                | None                              |
| Unknown                                    | That nothing ARC holds carries it               | None                              |

**A repair is returned only when the records give exactly one answer,** counting every unit that holds the name or ever
held it. Otherwise the command lists what they show, says what may be missing, and offers none. That decides every case
the table does not name, such as a name that two retired units once had, or records this clone does not hold in full.

A retired unit's destinations come from the split's own map, which stays in its history after the split removes it. Its
lineage record is not enough, because it lists only the units the split made (`destinationReferences`). The map holds an
existing unit by its name alone, so the name of one that got work must still fit one unit, and one that has since passed
to other work is not caught, as in § D1.4.

A repair comes back as the exact edit to make. The command changes nothing.

#### D5.7 — Tidying

`arc direction tidy` removes, from the project document and the person's own, each entry that § D6.2 would remove at a
landing, whichever unit landed. **Each document has its own result:** what was removed, and what was left with the
reason. When one cannot be written, its refusal names that document and speaks for no other, and running the command
again finishes the rest.

### Part 6 — When ARC changes a document by itself

A person writes these documents. ARC changes one by itself in three cases and no others.

#### D6.1 — The rule for all three

- **The act comes first.** ARC changes a document after the landing, the rename or the split has been stored, in a write
  of its own to that document's ref. It is never part of the act's own batch, because a batch gives one provenance to
  every ref it changes (`prepareRefCommits`) and fails as one.
- **It lands only while the records it was decided from still stand** (A6). ARC reads the document as it stands then,
  and what the change rests on beside it: which units are open, and what a name means. The write names the state of the
  store at that moment. The store compares it under its own lock and refuses the write when the document or any other
  record has changed since. ARC then looks and decides again, three times in all (`runDecision`). A landing and
  `arc direction tidy` then list every unit again, shipped ones included. A rename and a split read the open units
  (`openWork`), and by its UID one that is open no more. Each costs more the more work is finished (A8, § Cost).
- **It puts no name on an entry that another open unit has too** (A8). The entry then stays as it is, and the result
  says why. It doesn't look for a name that another open unit gave up (A10). When the renamed unit, or one that a split
  sent work to, has shipped by then, such a name can go in, and ARC shows it as unsettled.
- **When it cannot make the change, the act's result says so** in one line: which document, why, and the command that
  repairs it. That line goes in the archive's `warnings`, the rename's `advisories` and the split's `notices`. The act
  still succeeds, and nothing tries again by itself.
- **It changes the project document, and the document of the person who acted.** It never touches another person's. A
  change to a personal entry is reported only to its owner, on screen, and written nowhere shared.
- **In doubt it changes nothing.** An unsettled conflict in the document is doubt in all three cases. For a landing, so
  is a name on the entry that fits no unit or more than one. For a rename or a split, the old name fitting no unit
  afterwards is expected. For a split, doubt is another open unit that also holds it, because the entry may mean that
  one, and so is a destination that no longer has its name. For a rename, doubt is an old name that meant another unit,
  or may have, and a new name that the unit has given up since. The rename already works out the first for the other
  records that name the unit (`readRenameResolution`), and a resumed one takes it from the lookup of the old name that
  every rename makes.

#### D6.2 — A landing removes a delivered entry

When a unit ships, ARC removes each entry that names it, provided every name on the entry has shipped. **It does this in
the archive's closeout, after the archive has published,** and takes the units' states from the listing that closeout
then reads (`prepareStoredCloseout`). Two units on one entry can land from two sessions at about the same time.
Whichever is stored second finds both shipped and removes the entry.

- The removal is recorded as `done`, with the reason `Shipped:` and the names. When they do not fit in the 300
  characters a reason takes, it lists those that do and says how many more there are.
- **When an entry left, ARC publishes once more,** after the archive's own push, so its change cannot hold the archive
  back. A failure there is a warning on the archive. A change to the document that is still waiting to publish, a
  person's or ARC's own from an earlier landing, goes out with the archive in one push, as any unpublished record does
  (`publishArchive`). **So a remote that refused the document alone would refuse that archive's push too,** as it would
  for the project inbox today. The landing stays stored, and its publish finishes once the remote takes the document.
- **Between two clones** the later to publish sees both landings and removes the entry. Every archive changes a record
  both clones share (`anchorRefWriteManifest`). So when both publish at once the slower is refused, fetches the other's
  landing and publishes again, all before its closeout reads.
- **An entry whose other text names an open unit stays** (A7). Before ARC removes an entry, at a landing or by
  `arc direction tidy`, it looks at everything but the title and the fields it read, comments included. A name there
  that an open unit has or had, or that cannot be settled, holds the entry back, and the result quotes the name and says
  what to do. A person can write a second `Work` line in more ways than any list of spellings holds, and each one that
  ARC does not read is such text. Titles and reasons name other units as a matter of course, so they do not count.
- **A limit** (A9). ARC finds a name there as units are named. One with a Markdown escape in it, such as `open\-unit`,
  passes for other text, and the entry leaves.
- An outcome is never removed this way.
- Repeating the archive of a unit that has already landed reads a new listing and runs this again. It finds nothing to
  do, or finishes what an interrupted run missed.

ARC removes delivered entries, and does not ask about them, because that is the bound on what the document costs to
read. A document that waits for a person to clear it grows with finished work wherever people stop tidying. What is lost
is an entry titled for more than its units deliver. A person who wants the larger thing kept in view writes it as an
outcome.

#### D6.3 — A rename rewrites the name

ARC puts the new name in place of the old one wherever an entry's `Work` lists it exactly, unless the old name meant
another unit, or may have (§ D6.1).

#### D6.4 — A split adds the units the work went to

- ARC adds each new design unit the split made, and each existing design unit it sent work to, to every entry that names
  the origin. They stand in the origin's place when the split retires it, and after it when the origin stays. A name
  already on the line is not repeated.
- **An existing unit counts whether the work went to the unit or into part of its draft,** since the draft is that
  unit's own (`checkDecomposeHomes`).
- **One destination is not added:** a cohort's coordination document, which is no design unit.
- **The preview shows the change** before anyone approves the split: for each entry, its title and its `Work` before and
  after, and any destination not added. It is information, not part of what the approval covers (`applyAuthority`). A
  change to the document between the preview and the split therefore blocks nothing, and the write uses the entries that
  name the origin at that time.

#### D6.5 — What this misses

- **A split whose update missed an entry.** It happens when an older build makes the split, when the write could not be
  made, when an entry naming the origin arrives from another copy, and always for the document of anyone but the person
  who split. If the split retired the origin, its name fits no unit and is flagged, unless an earlier unit of the same
  name had shipped. The entry then reads as that unit's and is removed as done. If the origin stays, nothing flags it:
  when the origin ships, the entry is removed as done though split-off work is open. That work then shows only among the
  ready units no entry names, and once started among those running. The entry's history shows what left. Closing this
  would take reading each named unit's finished splits, and a lasting mark on each entry held back. A shipped unit's
  records may not be in the clone (`resolveArchivedReferences`), so even that would not close it.
- **A landing or a rename made by an older build.** It changes no document. The entry is flagged as all shipped, or as
  holding a name no unit has.
- **An act that sync later withdraws,** because another clone ended the unit differently (`withdrawUnpublishedRefEnds`).
  ARC's change to the document is not undone. After a withdrawn landing the entry is gone and nothing flags it. After a
  withdrawn split the added names stay, and one that no longer fits a unit is flagged.
- **An entry a merge brings back** after a landing removed it, because the other copy had edited it. It reads as all
  shipped and is flagged, and the order reads `unconfirmed`.

### Part 7 — Upkeep

#### D7.1 — Housekeeping's third step

After the review of the project inbox, housekeeping (`arc-housekeep`) does this for the project document and the
person's own, and skips a document that does not exist or holds no item:

1. **It makes each repair that `arc direction check` returns** for a flagged name and reports it.
2. **It runs `arc direction tidy`** and reports what left. It asks nothing. This comes second because a repair can show
   that all of an entry's work has shipped.
3. **It puts every flag that is left to the person in one ask,** each with a recommendation. An outcome with no entry
   beneath it is among them: is it done? So is a unit running in no entry: where does it go?
4. **It asks whether the order still holds,** when `Order confirmed` is 30 days old or more, reads `unconfirmed`, or
   holds no date. It shows the whole order once. On a yes it runs `arc direction confirm` with the version it showed.
   When that refuses because the document changed, it shows the order again.

The 30 days are fixed, with no setting until there is a case for one. A person can confirm at any time, so only a longer
interval is out of reach. Between confirmations nothing catches an order that has changed only in someone's mind, since
no record contradicts it. A project that never housekeeps is never asked, and the block still shows its flags. The
session-start offer to housekeep stays as it is and does not look at the documents.

#### D7.2 — The history of an entry

`arc direction history <id>` answers how an item came to be where it is, and what an entry said before it left. Without
an ID it covers the whole document. It lists changes newest first. Each has the date, the author the store recorded, and
what changed: added, removed, moved, its text or a field, with the text before and after.

- **A change is reported once, under the version that made it.** That version is known by its commit, because the same
  text can come back later. A version made from one other is compared with it.
- **A version a sync made from two copies** is compared with what § D2 gives for those two and the version they parted
  from, or an empty document when each copy was begun on its own. The published copy is the current one there, as it was
  in the sync (`reconcileSyncRecords`). Only a difference from that is reported. So a sync that only brings two copies
  together reports nothing of its own, also when it leaves a conflict open, and one that settled something reports only
  that. A save from a stale file is not one of these: the store records only the version it was written over
  (`prepareRefCommits`), so it is compared with that, and what it brought is reported under it.
- **What moved** is decided by the longest runs of § D2.2. When several are equally long, an item counts as moved unless
  all of them hold it. So two neighbors that swapped both show as moved, because the store does not record which of them
  a person moved.
- **A removal** made with a kind and a reason shows both.
- It reports what the store recorded and guesses at nobody's intent.
- **A limit** (A9). Several blank lines count as one, also in a code block, so a change that only adds or removes more
  of them is not reported. Nor is a first one between two lines that are written as fields, also where one of them is
  text (A10), since ARC moves blank lines beside fields itself.

A read of the store's history can ask for more about each version. It can ask who recorded it and when, which ARC reads
for a single commit today (`readStoredMergeLabel`). It can also ask for the version's own commit and those it was made
from, and for one made from two copies the version they parted from, or that there is none. That read leaves out nothing
that another version names, where today's drops a merge that changed nothing (`historyDetails`). A read that asks for
none of this does no more than it does now, in a save and a refresh too. The command runs only on request, and its cost
grows with that document's history.

#### D7.3 — Shipped text

The change carries the text that teaches it: the housekeeping workflow's third step, the session-start workflow, the
planning-module and state-storage strategies, the file classification, the command reference, and the methods that tell
a session where a project's order lives. Text that sends a reader to a hand-kept order, or says ARC has none, is
corrected. A contributor's brief already tells a contributor to leave planning records alone, and that covers the
project document. `strategy-storage-evolution.md` gains the case in Principle 7 of a list whose order is its positions.

#### D7.4 — This repository's own order

The last step before the change ships moves this repository's order into `DIRECTION.PROJECT.md`: its outcomes, its
entries and their reasons, in the shape the mock tested. From then on the hand-kept order is not edited. Waits and
capacity stay outside until ARC holds them.

### Decision records

The change delivers one new decision record, **"Keep direction as an authored order",** numbered when its file is
written. It records these decisions together, since each rests on the others:

- two documents in one shape as stored records, each on a ref of its own that no build without this design reads, left
  out of the state token, and laid in each checkout only by that checkout's build (§ D1.1, § D3);
- an entry as an ordered piece of work under an outcome or in the last list, its `Work` naming design units as typed
  with no UID behind them (§ D1.2, § D1.4);
- **the order kept by position through a merge, with no stored rank,** and marked unconfirmed when both copies changed
  it, unless they ended with the same one (§ D2). This departs from `strategy-storage-evolution.md`, Principle 7, which
  gives ordered queues fractional ranks. It records why: the queue is never written out as a file, while this order is
  changed by moving text in one, so ranks would have to be recomputed from positions at every save;
- state, waits and the labels read from the records and never typed (§ D4);
- the three changes ARC makes by itself, that no act waits on a document, and that in doubt ARC changes nothing (§ D6);
- an entry leaving when delivered or dropped, with no log in the document (§ D6.2, § D5.3);
- the whole order confirmed by a person, asked at housekeeping or given by command, never at session start (§ D1.5, §
  D7.1);
- anyone who can push ARC's state changing the order, with the store's history as the record of who changed what;
- order and reasons here, and waits elsewhere.

Other decisions and their dispositions:

- **`none`, first settings expected to change** (a temporary or experimental choice): the label rule, the 30 days, the
  ten entries, the three units at session start and what they are drawn from, and the last list's printed name.
- **`none`, tactical choices:** the file and command names, the field names, `arc direction` beside the entry commands,
  the small file each checkout keeps, how a name's repair is returned, and a session making a checkable repair at
  housekeeping.
- **`none`, meeting none of the criteria:** publishing the personal document by the rule a person's other records follow.

The storage-coupling register, which `cohort-state-storage.md` keeps, gains a row for each of these: the state token
leaves two families out; each checkout keeps a file of the direction versions it reflects; an older build that moves a
state remote leaves both refs behind; an older build's save cannot refresh a checkout whose direction entry is marked as
waiting; and a checkout that returns to an older build with a direction entry in its index. Its row on these two
documents, under their earlier names, is closed and still expects a role gate or a check at the store. It is rewritten
to say what was built.

### Build order

One design unit, in seven phases. Each of the first six closes with something that can be exercised.

1. **The format and its merge** (§ D1, § D2): parsing, stamping, the two-part merge and its random-merge test, with no
   storage.
2. **The project document in the store** (§ D3 without the personal part): the ref, the token, the per-checkout file,
   and the older-build tests.
3. **What ARC shows** (§ D4) and `arc direction`, `check`.
4. **Writing it** (§ D5, § D6): the entry commands, `confirm`, `tidy`, and ARC's own three changes.
5. **The personal document and history** (§ D3.4, § D7.2). It starts once the change to how personal records are first
   published is on `main`, and checks § D3.4 against that change first.
6. **Housekeeping, shipped text, the decision record and this repository's order** (§ D7).
7. **Verification.**

This stays one design unit. No part is useful to a user without phases 1 to 3, and the personal document shares its
shape, storage rule and commands with the project's, so the parts are one concern. The change is forecast at 20,000 to
30,000 changed lines, more than half of them tests: `shared-inbox-model`, with a task list of about the same size, came
to about 26,800. That is past the size, about 10,000, at which this project decides whether to split and does not assume
it, and the decision is to keep the unit whole. The size makes it too big to review in one sitting, not too big to plan,
so its code is reviewed in chunks. A split would fall between showing the document (phases 1 to 3) and writing it by
command (phases 4 and 5). It would add a second round of reviews and approvals, and would leave the first half with
delivered entries that nobody removes, although their removal is what bounds its cost.

## Alternatives & Rationale

- **Ranks stored with each entry,** as the Errand queue has. Set aside: a person reorders by moving text in the file, so
  ARC would have to compare positions at every save to correct the ranks, and the ranks would then add only a line in
  every entry that a person never writes and can break. What it gives up: when a file has lost track of the version it
  came from, ranks can settle some orders that this design marks for a person.
- **Typed Now, Next and Later bands on outcomes.** Tried by hand for eleven weeks. Most outcomes sat in one band, and a
  band is one more fact to keep true.
- **One flat list with no outcomes.** Simpler, and it fits today's grammar. In a side-by-side mock, 33 lines with no
  grouping hid which work serves the deadline.
- **Deriving direction from `State`, `Depends On` and `Priority`.** Eighty-one ready units show it does not choose, and
  the reason for an order is in no field.
- **A rank field on each unit's meta.** An entry is not always a unit, a reason needs a home, and reordering would write
  other owners' records.
- **An outcome as a plain section heading with no ID.** A merge that restored one would bring back a bare heading
  without its reason, date or test, as `retainEntrySections` does today, and renaming a heading would read as a change
  to every entry under it.
- **One name to an entry,** or taking each name out as it ships. The first splits 8 of the mock's 33 entries. The second
  rewrites a line a person typed at every landing, and turns a landing in one copy and an edit in another into a
  conflict.
- **Next as the first three entries not running,** wherever they stand. It keeps Next short in a long outcome, and gave
  8, 3 and 22 on the mock. The rule by outcome matches how the hand-kept list is read. Labels on outcomes alone say
  less: two outcomes are in work at once, so both would read Now.
- **The personal document inside the ref that holds a person's other records.** It would need no new line for publishing
  or fetching. But an older build would merge two changed copies of it by lines, and its conflicts and removals would
  sit among records that build reads.
- **The direction refs inside the state token,** as every other state ref is. Simpler, and it costs every older checkout
  in the clone a full rebuild after each save by a newer build (§ D3.2).
- **Asking a person to clear delivered entries.** It keeps a person in every removal, and gives up the bound on the
  document's size. Kept for outcomes.
- **Refusing a rename or split that cannot update a document,** or flagging a split in place of adding names. The first
  stops an act for a document's sake and still misses a split made by an older build. The second hides split-off work
  until its origin lands.
- **A role check, a named owner and a recorded approval** for changing the order. Enforced permission for each record is
  a service's job, and building it for one record would settle it for the others by accident.

## Cross-cutting Considerations

### Authority and trust

- **Anyone who can push ARC's state can reorder the project's direction,** and the remedy comes after the fact, through
  the history. No role gates a stored record in ARC today: `readProjectionEditRights` decides from the kind of record,
  the person, the unit's owner and the checkout, and `arc.role` only adds an advisory to a commit-message check
  (`validateFooter`).
- **A personal document is its owner's to change and is not private.** Its text stays in the owner's own records: ARC
  writes nothing about a personal entry to a shared record, a commit message on a shared ref included.
- **Names and prose in a document are shown, never run.** The commands a flag prints are built from IDs and names that
  passed their field's check.

### Cost

By the project's rule, a change must not add work that grows with a project's history to session start, `arc status`,
`arc inbox`, `arc save`, `arc sync` or a projection refresh.

| Where                             | What is added                                                                     | What it grows with              |
| --------------------------------- | --------------------------------------------------------------------------------- | ------------------------------- |
| Each command start, write or sync | Comparing two ref tips already read                                               | Nothing                         |
| A checkout after a change         | One record read and one file for each document that changed                       | The document's size             |
| `arc status --project`            | One record read, and one task-list read for each unit building and named          | Entries, and units being built  |
| Session start on a design unit    | One record read, or two with a personal document                                  | Entries                         |
| Session start between units       | The same, over the full listing the checkout sweep already reads                  | Entries, and units in memory    |
| A landing, a rename or a split    | One read and at most one write per document, and a second publish after a removal | Entries                         |
| `check`, `history` and `removals` | Their own lookups, on request only                                                | Lineage, the document's history |

- **What bounds the entries.** Delivered entries leave. Outcomes, entries that name no unit and work that never starts
  leave by a person's act, so their number follows what people write. `PROJECTED_RECORD_MAX_BYTES`, 1 MiB, is the hard
  limit.
- **An open conflict costs at most one more read** wherever its document is read or its file is written
  (`readRecordConflicts`, `readConflicts`), in every row above.
- **Unit states cost nothing extra.** `arc status --project` already reads the listing they come from, shipped units
  included (`readLifecycleView`). A name that listing lacks is flagged with no lookup.
- **There is no one-time step.**
- **The count test.** `store-cli-counts.e2e.test.ts` holds these commands to exact numbers of reads. If a row must move,
  the build brings both counts and the reason to the maintainer first.

**Two exceptions to that rule are accepted.** The first: each document is one more stored record. Whatever the store
does for every record, refresh, write, sync or publish it does for these two as well, and some of that grows with a
project's history, as it does for the project inbox. That sentence decides what counts, and this design adds no such
reading of its own. Three cases are worth naming, and they are not a full list:

- **A write to a document,** by a person or by ARC, lists every stored ref, and finished units leave refs behind
  (`readRefTips`). In this repository 665 refs, 449 of them from finished units, took 4 to 5 ms. Editing any other
  stored file costs the same.
- **The second publish after a landing removed an entry** repeats what every publish reads, the records of finished
  units included (`pullPushBasis`).
- **The short list at session start** looks through the full listing in memory, finished units included, for the units
  the entries name. It reads nothing more. Such a scan took about 0.1 ms for 1,000 units. `arc status --project` already
  makes one.

**The second is the repeated look of a change that ARC makes by itself** (A8). When another save lands while ARC follows
up a landing, a rename or a split, it looks again, and that look reads shipped units too: all of them after a landing,
and one that is open no more after a rename or a split, which the store finds among all the others. Listing all 346
units of this repository again took 0.3 seconds. Without such a save there is no second look. What ARC decided from the
older listing would rest on a shipped unit that can have another name by then. One case needs no other save (A10). A
rename of a shipped unit that is run again looks the unit up by its UID. That reads nothing more, unless the records of
claims are damaged. It then searches the shipped units once more, as the rename itself does twice.

The project inbox shows what a record's own history costs: it gathered 318 versions in four weeks, and reading every one
took 0.07 seconds.

### Compatibility

The two families are new to the store, so no stored data changes shape. The entry grammar, the removal record's list of
kinds and the store's history result each grow, and none loses a value. A removal from a direction document is recorded
only on that document's ref, which a build that does not know the list never reads, and a removal from any other list
never names a direction entry (§ D5.3). A checkout's projection index keeps its format number.

### Failure behavior

| What fails                                             | What the person sees                                                              |
| ------------------------------------------------------ | --------------------------------------------------------------------------------- |
| A document cannot be read                              | One line with the repair, wherever it would have been shown. Everything else runs |
| ARC's own change after an act cannot be made           | The act succeeds, with one line naming the document, the reason and the repair    |
| A command's item changed since it was read             | That item is left, with the version found. The rest of the request lands          |
| A command's neighbor is gone                           | `place-gone`. A moved item is left where it was, and an added one is not written  |
| The document kept changing through three attempts      | A refusal that names the document, says it was not written, and says to retry     |
| A confirmation for a document that has changed         | A refusal that says to read the order again                                       |
| A field's value does not fit, in the file or a command | A refusal that names the item and the field. The edit stays in the file           |
| A comment in the file is never closed                  | A refusal that names the item it opens in. The edit stays in the file             |

### Testing

- **The merge** gets a test over random whole documents, with the right base, an older one and none, and a new ID for
  every item added. Nothing is lost or doubled, and either side gives the same result, apart from which version of a
  clash is called current. No order that differs from both copies goes unmarked, and no date stands over an order or an
  item that its own copy did not hold. With the right base alone, since no other shows which copy moved, one copy's
  order is kept exactly when only it moved anything, and both of two moves hold when an unmoved item stands between
  them.
- **Named merge cases** cover an outcome moved with its entries, a move across outcomes, an outcome removed while the
  other copy adds under it or edits it, with and without entries, a swap of neighbors beside a move, neighbors swapped
  in both copies, an entry removed in one copy and edited in the other while both reorder, an entry moved in one copy
  and left with no outcome by the other, an add beside a confirmation, three items both copies put in one gap in
  different orders, an outcome removed while both copies move one entry to different places, a second save from an
  editor that was never reloaded, with an entry in conflict, and each rule of § D2.3.
- **Every other entry list** keeps its merge byte for byte. The existing merge tests hold unchanged.
- **Older builds** are stood in for by the same code with everything this design adds taken out: both families, their
  kinds in `LIST_KINDS`, and their fetch patterns. Each case also runs once against a real build from before this
  change. The tests keep the five rows of § D3.5, and add what the probes did not cover: a newer build saving beside an
  older checkout, a checkout that returns to the newer build, a build that has the entry commands but not this design,
  and an inbox removal that tries to name a direction entry, is refused, and goes through as `folded` with a record the
  older build reads.
- **The state token** is the same value with and without direction refs, and a sibling refresh leaves a direction
  document owed until the checkout's own next command, a crash between the two writes included.
- **A checkout's own refresh:** a document's first item, a change by command and a sync that brings only a direction
  change each have the file right by the end of that command, with an edit not yet stored kept.
- **The personal document** is published exactly when and where that person's other records are: the first time, at a
  later sync, and when the state remote moves. It stays unpublished until the person answers `publish`, also when it is
  their only change, and `keep` holds it.
- **Session start:** a primary checkout with no unit active prints the short list, and leaves it out when the sweep has
  no complete listing. A personal document prints its line with no project document beside it.
- **ARC's own changes:** each of the three with the document absent, readable, conflicted, unreadable and changing
  throughout; in each the act succeeds and says what was not updated. Two units on one entry land from two sessions and
  from two clones, an archive is repeated, and a remote refuses the document's ref alone. A rename runs with another
  unit holding the old name, once an open one and once one that shipped later. A split refuses two open holders before
  it starts, as today (`acquireDecomposeOrigin`), so its rule is tested on the document's update alone.
- **Moving an entry out of its outcome:** `--under none` puts it in the last list, empty or not, with its ID and version
  unchanged.
- **Going on after a refusal:** a tidy that wrote one document of two finishes the other when it is run again, and an
  add or a move whose neighbor was gone succeeds with one that is there.
- **Cost:** everything in the first six rows of the cost table makes the same number of this design's own reads with 10
  and with 1,000 shipped units.

### Alignment

- Checked against the project vision's _Operational friction down, judgment friction up_ principle: passes. ARC works
  out state, labels and removals, and a person keeps the order, the reasons and the confirmation.
- Checked against its _Configurable methodology, open ecosystem_ principle: passes. A project that writes no direction
  sees one line, and one whose goals live in a tracker need not use it.
- Checked against its Out of Scope list: passes. This is no board, estimate or sprint plan, and it does not optimize
  throughput.
- Checked against the technical overview's § 2 Architecture Components: passes. It adds no tool, dependency or service.

## Success Criteria

1. **This repository's order and reasons are in `DIRECTION.PROJECT.md`,** and the hand-kept order is no longer edited.
2. **`arc status --project` answers where the project stands.** It prints every outcome with its entries, each name's
   state and each entry's label, and `arc direction` prints any entries it left out.
3. **A landing removes the entry it completes,** with nobody acting, and records why. An entry with a name still open
   stays.
4. **Session start in a unit's checkout names the entry it serves,** or says none does, when the project has a direction
   document. It never stops an automatic start.
5. **Two copies that each move a different entry merge with both moves,** when the merge has the version they parted
   from and an item that neither moved stands between the two moves. The order then reads `unconfirmed`.
6. **No random merge** loses an item, lets which copy is current decide the items, their order or the confirmation,
   leaves an order that differs from both copies unmarked, or leaves a date over an order or an item its own copy did
   not hold.
7. **An outcome a merge brings back** keeps its ID, reason, date and test.
8. **A landing, a rename and a split each succeed** with the document absent, conflicted, unreadable or changing
   throughout, and each says what it did not update.
9. **A split's preview shows each entry it will change,** with its `Work` before and after.
10. **A person can add, edit, move and remove entries and outcomes** both in the file and by command, and an add or a
    move beside a neighbor another session has moved lands beside it.
11. **A confirmation is refused** when the document has changed since the version it names. A command that adds, moves
    or removes an item never confirms the order.
12. **`arc direction check` returns a repair only when the records give exactly one answer** (§ D5.6): the current name
    for a former one, and the split's destinations for a retired origin.
13. **An older build beside this one** runs status, session start, inbox, save and sync as before, moves neither ref,
    and does not rebuild its files because a newer build saved.
14. **A personal document** is published exactly when and where its owner's other records are, is never shown to anyone
    else by ARC, and leaves no trace in a shared record when ARC changes it.
15. **Housekeeping clears delivered entries without asking,** asks about other flags once, and asks about the order only
    when it was last confirmed 30 days ago or more, or is not confirmed.
16. **An item's history** reports each change once, with its date and author, and a sync that only joins two copies
    reports none.
17. **The reads this design makes do not grow with finished work** in any command of the cost table's first six rows.
    What the store reads for every record, refresh, write, sync or publish is not counted (§ Cost).
18. **No random merge** loses an item, lets which copy is current decide the items, their order or the confirmation,
    leaves unmarked an order that differs from both copies, or leaves a date over an order or an item its own copy did
    not hold. An order differs from a copy as § D2.3 says: a removal alone is no difference (A2).

## Open Questions

None that would change the design. The build settles whether the added read moves a row of the count test (§ Cost), and
brings that to the maintainer if it does.

## Amendments

- **A1** — 2026-12-31 — design: an entry one copy removed and the other's edit kept can hold still when moves are worked
  out. _Supersedes:_ § D2.2 steps 2-3. _Trigger:_ 1.4 door. _Work:_ 1.R. _Revalidated:_ 1.R.
- **A2** — 2026-12-31 — design: a removal alone does not make an order differ from a copy.
  _Supersedes:_ Success Criteria > 6. _Trigger:_ door. _Work:_ none. _Revalidated:_ pending → verify-design-unit.
- **A3** — 2026-12-31 — spec-depth: the last list's own text gets a merge rule, and a divided gap is ordered by parts.
  _Supersedes:_ none. _Trigger:_ door. _Work:_ none. _Revalidated:_ pending → verify-design-unit.
- **A4** — 2026-12-31 — design: what an older build does with an entry it doesn't know depends on its own check for one.
  _Supersedes:_ § D3.5 table, limits. _Trigger:_ 2.6 door. _Work:_ none. _Revalidated:_ pending → verify-design-unit.
- **A5** — 2026-12-31 — design: only the clone that moves the state asks before the copy, not one that follows.
  _Supersedes:_ § D3.4 ¶3. _Trigger:_ 5.2 door. _Work:_ none. _Revalidated:_ pending → verify-design-unit.
- **A6** — 2027-01-01 — design: ARC's own change lands only while the records it was decided from still stand.
  _Supersedes:_ § D6.1 ¶2. _Trigger:_ pass-3-F3 review. _Work:_ review-fix. _Revalidated:_ review-fix.
- **A7** — 2027-01-01 — spec-depth: ARC never removes an entry itself while its other text names an open unit.
  _Supersedes:_ none. _Trigger:_ pass-3-F1 review. _Work:_ review-fix. _Revalidated:_ review-fix.
- **A8** — 2027-01-01 — design: a second look at the units reads shipped ones too, a named exception to criterion 17.
  _Supersedes:_ § D6.1 ¶2. _Trigger:_ fix check. _Work:_ review-fix. _Revalidated:_ review-fix.
- **A9** — 2027-01-01 — spec-depth: two limits are named, of a unit's name in an entry's text and of blank lines.
  _Supersedes:_ none. _Trigger:_ fix check. _Work:_ review-fix. _Revalidated:_ review-fix.
- **A10** — 2027-01-01 — spec-depth: three more limits are named, of a name that a unit gave up, of a blank line between
  fields and of a repeated rename beside damaged claims.
  _Supersedes:_ none. _Trigger:_ fix check. _Work:_ review-fix. _Revalidated:_ review-fix.

---
