# Task List: Goal-Aware Direction

- **Design:** `spec-goal-aware-direction.md`

---

## **Phase 1:** The format and its merge

_Purpose:_ Settle the document's grammar, and what two changed copies become, before anything stores one.

_Mode:_ `layer` — closes on a format and a merge that every later part uses without changing them.

_Exit criterion:_ A direction document reads, takes IDs, merges and writes back in tests with no store behind it. The
random-merge test passes, and every other entry list merges byte for byte as it did.

### `[x]` **1.1 Read a direction document as items in order — D1.2, D1.3**

- _Goal:_ Any code that holds a direction document's text can say what its items are, what each one's fields read, and
  where each stands, and can write the text back unchanged.

    - `[x]` **1.1.a Headings as items**
        - `EntryListConfig` is now `SectionListConfig` or `OutcomeListConfig`, told apart by `shape`. `DIRECTION_CONFIG`
          is the one both documents share, and `parseListText` reads a text with a configuration in hand.
        - `ListEntry.item` says what an item is and where it stands. `section` is only for showing a reader.
        - `withLastListLast` writes the last list at the end. It leaves a text alone while a comment in it is never
          closed, since anything moved below that comment would be hidden.
        - A second- or third-level heading with no title, or one indented by one to three spaces, is refused at the write.
          Read past, it made the item under it part of the one above, and the two left together.

    - `[x]` **1.1.b Fields, by the item they belong to**
        - `fieldLines`, `changeEntryFields` and `splitEntryText` take the fields a list admits, which `itemFields` gives
          for an item. Without them they read the other lists' fields alone (`SECTION_LIST_FIELDS`), so a caller that
          forgets them adds a second `Work` line.
        - `readOrderConfirmed` and `writeOrderConfirmed` handle the line above the first item. Several `Work` lines read
          as one list, and a date without its backticks is refused.
        - Every value of `By` and of `Order confirmed` is checked, not only the first, and a second, different `By` is
          refused.
        - A bad `Order confirmed` value is refused at the write alone (`parseForWrite`). A stored one still reads, as an
          order that nobody confirmed.
        - A new ID goes below a field's wrapped lines also where they are indented by one space or a tab. Before, it stood
          between them and cut the value short. Every entry list shares `headingFieldsEnd`.

    - `[x]` **1.1.c A version of the item alone**
        - `entryVersion` leaves the section out for an item. A test pins the version of a stored list's entry.

### `[x]` **1.2 Give every item one ID — D1.2, D2.4**

- _Goal:_ Each outcome and entry carries one ID of its own, so that later merges can tell an item from its place and
  its title.

- _Outcome:_ `restoreWriteBackIds` settles repeated IDs first, then gives a new one to an item whose ID the base gives to
  the other kind of item, then restores deleted ones. So when an outcome's ID stands first on an entry and then on the
  outcome, both get a new one. A restored ID never crosses kinds, because the match compares the heading with its marks.

### `[x]` **1.3 Merge what items say, and which remain — D2.1**

- _Goal:_ Two changed copies keep every edit and lose no item, and a clash over one item's text is a conflict in that
  item alone.

    - `[x]` **1.3.a Text and removals**
        - `mergeEntryText` hands this form to `mergeOutcomeText`, which works on a document taken apart by
          `readOutcomeDocument`. An outcome and an entry with one ID stay two items.
        - Blank lines never clash. The last list's heading stays while an entry, its own text or a clash over that text
          needs it, and otherwise goes or comes as one copy changed it.

    - `[x]` **1.3.b An outcome that comes back**
        - Each entry's outcome is chosen first, and an outcome that an entry then needs is taken whole from the copy that
          still has it.

    - `[x]` **1.3.c Every other list, unchanged**
        - `entryConflict` and `mapConflicts` moved to `merge-conflicts.ts`, which both merges use. For one run the merge
          also ran as it was before on every input of another list, over the unit suites, the store suites that merge,
          and random merges for each configuration, and nothing differed.

### `[x]` **1.4 Merge where items stand — D2.2**

- _Goal:_ When a merge has the right base and each copy moved a different item, both moves hold whenever an item that
  neither moved stands between them. With any base, the order is the same whichever copy is called current.

    - `[x]` **1.4.a What each copy moved**
        - `unmovedItems` in `item-order.ts` gives the run that the two settling steps choose. `surelyUnmovedItems` gives
          the items that every longest run holds, for the document's history.
        - An item that one copy removed and the other edited stays, but holds nothing still, because step 2 of § D2.2
          reads only what both copies hold. Two moves with only such an item between them can disturb each other, and the
          order then reads `unconfirmed`.

    - `[x]` **1.4.b Where moved, added and kept items go**
        - `orderItems` orders one group from the IDs in each document. "The smaller ID first" is asked again for each
          part of a gap that shared items divide.
        - A plain version of the rules, written out in the test, agrees with it on every small merge.
        - _Amended in:_ 1.R (A1)

    - `[x]` **1.4.c Outcomes first, then the entries under each**
        - `outcome-merge.ts` calls it for the outcomes, for each outcome's entries, and for the two groups without one.
        - An item that both copies moved the same way still gets one blank line on each side, and so does the last entry
          of an outcome that moved.

### `[x]` **1.5 Keep or clear the order's confirmation — D1.5, D2.3**

- _Goal:_ `Order confirmed` holds a date only for an order that a person had in front of them, after a save and after
  any merge.

    - `[x]` **1.5.a After a merge**
        - `chooseConfirmation` in `order-confirmation.ts` holds the five rules. The list's configuration brings the
          functions that take the line out and put it back (`ConfirmationLine`), because `concurrency/` may not import
          from `kinds/`.
        - The line goes back where a copy put it, the higher place when both moved it, and never inside a comment.
        - The text around the items is one clash when merging it by lines would cut a comment open. An item below an open
          comment is hidden from every reader.

    - `[x]` **1.5.b After an edit of the file**
        - `confirmEditedOrder` runs once the IDs are restored. A date typed by hand gives way to today's when an item was
          added, moved or removed, and stands when it was typed over `unconfirmed`.
        - A line reading `unconfirmed` comes back when an edit takes it out without a date in its place.

### `[x]` **1.6 Merge whole documents at random — D2.1, D2.2, D2.3**

- _Goal:_ The merge's promises hold over documents that nobody thought to write a case for.

    - `outcome-merge-random.test.ts` makes 2,000 merges in the unit tier, each both ways round, and holds 23 promises that
      can be seen from the documents alone. `helpers/store/outcome-merge/` holds the generator and the checks, and its
      README says how to ask for more merges or for one seed.
    - A base is the right one in 60 of 100 merges, an older one in 25 and none in 15.
    - Without the first, second or fourth rule of § D2.3 the test fails in 463, 30 and 174 of the 2,000 seeds.
    - It found two faults in the merge, both fixed with a case of their own. A comment cut open could show a second
      heading of the last list, and an empty base beside CRLF copies gave a clash that nobody made.
    - _Outcome:_ A million merges broke no promise: 599,787 with the right base, 249,756 with an older one and 150,457
      with none. In 109,100 of them both copies had changed a text that holds a comment over several lines.

### `[x]` **1.R Keep both moves beside an entry that one copy removed and the other edited — D2.2**

- _Goal:_ Two moves, one in each copy, both hold when the only unmoved item between them is one that one copy removed
  and the other's edit kept. This carries A1 into the merge that 1.4 built.

    - In `item-order.ts`, `withThoseOneCopyHolds` fixes such an item where the copy that holds it left it in its place,
      and `pastLacked` puts what lands beside a removed one on the side that it stood on before.
    - The third step says one thing more than A1 first did: nothing goes ahead of an item that stands before it in its
      own copy. Without that, a copy that alone moved anything could lose its own order beside an entry that it removed.
    - The random merges now make copies around such an item, which changes drawn one by one almost never did. Their check
      that one copy's items stand together counts an item that holds still this way as the end of a gap.

## **Phase 2:** The project document in the store

_Purpose:_ Make the project's document a stored record that a person edits in its file, saves and syncs, with older
builds in the same clone left as they were.

_Mode:_ `slice` through Phase 3 — closes on the project's order kept in its file and shown beside where the work stands.

### `[x]` **2.1 Register the project document — D1.1, D3.1**

- _Goal:_ The store reads, writes, lists and merges `project-vector/direction` on a ref of its own, and every part of
  ARC that names records knows whose it is and which file shows it.

    - `[x]` **2.1.a The family, its kinds and its ref**
        - `project-vector` is a family of its own, with the document and its conflict record on
          `refs/arc/project/direction`. `EntryListKind` names every kind with a grammar, and `EntryKind` those whose entries
          stand in sections.
        - A stale write merges by item. One that conflicts stores the record on the document's own ref.

    - `[x]` **2.1.b Every fixed list that says whose a record is**
        - `refOwnerType` and `isProjectFamily` read the owner from the registered `scope`, and the ref store's lists ask
          them, so another family needs no line of its own there.
        - `projectDocumentPath` names the file of each document the project owns. The edit rights, the projected path and
          the link check ask it.
        - `PERMANENT_REF_PATTERNS` lists the refs that no finished work retires, for the handoff's warning about growth.
        - `registered-families.test.ts` and `store-ref-registered-families.test.ts` walk the registry, so a new family
          that one of these leaves out fails there.

    - `[x]` **2.1.c The file's address**
        - The layout address is `{ kind: "direction", scope: { kind: "project" } }`. The Markdown checks needed no change,
          because no table of theirs names the project inbox.

### `[x]` **2.2 Leave its ref out of the state token — D3.2**

- _Goal:_ A state token is the same value with and without direction refs, so older and newer builds in one clone read
  each other's, while every write, lock, sync and check still treats the ref as state.

    - `[x]` **2.2.a Two questions, two tests**
        - A family is outside the token by `outsideToken` in `FAMILY_REGISTRY`. `isLiveStateRef` asks whether a ref holds
          state as it stands, and `isStateRef` builds on it. The ref store's README says which of the three to ask.
        - `Store.changes` that names a direction record in `references` answers with nothing and is not refused.

    - `[x]` **2.2.b A read at a past token**
        - A listing at a token is refused as a read is. A listing of the document as it stands carries no token, because
          it could not be read at one again.

### `[x]` **2.3 Lay the document in each checkout by its own build — D3.3**

- _Goal:_ Each checkout's file is right by the end of its own next command, however the document changed, and no other
  checkout writes it.

    - `[x]` **2.3.a The tips beside the token**
        - `Store.versionWithDocuments` returns the token with each document's tip from the one listing. It is optional,
          and a store without it leaves the documents alone (`readVersionWithDocuments`).
        - A round's memo answers `version` from that read, so one round can't mix two states.

    - `[x]` **2.3.b The checkout's own record of what it holds**
        - `StandingDocuments` in `projection/standing-documents.ts` holds the rule. A tip is noted only once the file is
          seen to reflect it, so a pass that left a document behind lays it at the next command.
        - The record keeps a kind it doesn't know, which a newer build laid.

    - `[x]` **2.3.c At a command's start, after its own write, and after a sync**
        - An unstored edit is kept by three layers: the start's mark, the check before a file is replaced and the one after
          it is moved aside. The tests take out every layer that holds a path, so they catch a lost edit and not one
          missing layer.
        - A stamped file that the index does not name is reported and left with its old text until 2.4.a.

    - `[x]` **2.3.d A refresh by another checkout**
        - Such a refresh is given no tips. The file, its index entry and the record then stay as they were.

### `[x]` **2.4 Save an edited or a new file — D1.1, D1.5, D2.4**

- _Goal:_ A person can write the document from nothing, change its order and settle a clash, with only an editor and
  `arc save`.

    - `[x]` **2.4.a A first file and an edited one**
        - `isWorkItemFile` tells a work item's file in `.arc/backlog/` from a cohort's document and the project's own, and
          both checks of a new file ask it.
        - `finishEdit` puts the last list at the end and the day on an order that the edit changed. The save's request
          carries that day. What the file was taken in as is kept without it, so that a second save from an editor that
          was never reloaded doesn't take it out again.
        - An edit that can't be read is refused before it merges, for this list only. A comment that is never closed is
          refused by the parser, which names the item.

    - `[x]` **2.4.b A save that clashes**
        - `mergeCheckoutText` draws each clashing item with both whole versions, and each text around the items by its
          differing lines. Every other list still tries a clash again by lines.
        - An item with broken markers gets its last good text back where it stands in the file. The whole file is held
          when they are in a text around the items, in a new outcome or in an item that changed kind, since the entries
          below would change their outcome.
        - A text with a missing or repeated ID holds that one file back with a reason (`entryMergeRefusal`), where it threw
          at the start of every command in the checkout. New entries with the same text take their IDs in order.
        - A merge that would give two items one ID keeps both whole versions in one conflict over the document.

### `[x]` **2.5 Publish, fetch and sync it — D2.4, D3.4**

- _Goal:_ Two clones that each changed the document end with one order and both sets of changes, by syncing alone.

    - `direction-sync.test.ts` covers it over two clones and a state remote. No source changed: what is fetched and
      published goes by the ref's pattern, and the sync takes its merge from the list's grammar.
    - Two items with one ID, or a stored item without one, can only come from another tool, so the test plants them.

### `[x]` **2.6 Work beside an older build — D3.5**

- _Goal:_ A build from before this change runs as it did in a clone that holds a direction document, and a newer build's
  save costs it nothing.

    - `[x]` **2.6.a A stand-in for an older build**
        - `older-build.ts` takes out of this code every family marked `outsideToken` and all that follows from it. Its
          tables match those of `57474641fd`, the commit this branch started from, line for line.
        - It has a second form without the check that `1447410618` added. A build from before that check fails on a record
          kind it doesn't have, and a later one names the record and goes on.

    - `[x]` **2.6.b The five rows of § D3.5, and what the probes left out**
        - The third and fifth rows are tested in both forms, since only a build from before that check fails there. Every
          index entry comes from a real command, so none had to be edited by hand.

    - `[x]` **2.6.c Once against a real build**
        - A build of `57474641fd` ran each case in new repositories with two clones and a remote. It differed from the
          first form in the third and fifth rows alone. It also goes on failing once the changed file is put back, which
          the second form does not, since it has later repairs.

## **Phase 3:** What ARC shows

_Purpose:_ Show the order beside what the records say about the work, in the project view, in a command of its own and
at session start.

_Exit criterion:_ In a clone with two checkouts, a person writes the document in one, then saves and syncs it. The other
shows every entry with its state, label and flags, and a session started on a named unit prints the entry it serves.

### `[x]` **3.1 Say where each name stands — D1.4, D4.1**

- _Goal:_ Every name on a `Work` line reads as one state taken from the records, or as a flag when they don't settle
  which unit it means.

    - `[x]` **3.1.a Match the names**
        - `readNames` in `lib/direction/names.ts` matches against the standing selection and says why a name has no
          state: `unmatched`, `ambiguous` or `unreadable`.
        - A unit whose stored record cannot be decoded is known there by its path alone, so its name reads as fitting no
          unit, or as shipped when an older unit had it. Whatever removes an entry has to allow for that.

    - `[x]` **3.1.b Say the state**
        - `UnitStateSchema` holds each state with the facts it needs, and `describeUnitState` is the one place that puts
          them in words. The task in hand prints with its ID and title, and a list with none left as `no open task`.
        - A pause wins over every state but `shipped`.

### `[x]` **3.2 Label and flag each item — D4.2, D4.6**

- _Goal:_ Now, Next and Later, and everything ARC can detect as wrong, are worked out in one place that every display
  reads.

- _Outcome:_ `workOutDirection` in `lib/direction/direction.ts` turns the parsed document, its conflicts and the project
  view's facts into one structure, `DirectionSchema`, a list of outcomes with their entries. A flag is a code, what it is
  about, and the command or edit that fixes it. An entry in conflict has no label but still counts as naming its units,
  so a running one isn't flagged as named nowhere.

### `[x]` **3.3 Open the project view with the order — D4.3, D4.5**

- _Goal:_ `arc status --project` answers first where the project stands on each thing it wants, and says so in one line
  when there is no order yet or it cannot be read.

    - `[x]` **3.3.a The block**
        - `renderDirectionBlock` in `lib/direction/render.ts`. An entry in conflict is printed also past the tenth, since
          it waits for a person.
        - A conflict over the whole document, or over an item it no longer holds, is flagged on the order itself.
        - An order that holds no item but has a conflict shows the conflict, not that nobody has written one.

    - `[x]` **3.3.b The same in `--json`**
        - `direction` is a schema of its own in the registry. State kept in the checkout has no such document, so it
          reads `absent` there and the printed view is unchanged.
        - The project behind the recorded read counts has an order now. Both kinds of session start rise by one read. The
          view rises by one to three: the order, the task list of a unit being built that it names, and the project's own
          identity. The rise is the same at either size.

### `[x]` **3.4 Print the whole document — D4.5, D5.4**

- _Goal:_ A person or a session reads the full order in one command, with the IDs and versions that every later change
  takes.

    - `arc direction` is built from `readDirectionResult` in `lib/direction/result.ts`. A document that can't be read is
      a refusal with exit code 1, and one that nobody has written is no error.
    - `judgeConfirmation` says whether the order is due to be confirmed. An absent order never is, nor one dated in the
      future. The text says when the order was confirmed, and `--json` alone says whether it is due.
    - A stored order with no item reads as absent without a listing of design units.
    - Flags name `arc direction check` and `arc direction tidy`, which later tasks register. Until then
      `command-surface-documentation.test.ts` lists both as awaited.

### `[x]` **3.5 Say what the records show about a name — D5.6, D7.2**

- _Goal:_ A session can repair a flagged name when the records give exactly one answer, and is told what they show when
  they don't.

    - `[x]` **3.5.a Every unit that holds the name, or held it**
        - `readNameRecords` in `lib/direction/name-records.ts` gives everything that has the name or had it, and what
          this clone lacks. A record that can't be read may have had any name, so it holds back every repair.
        - A chain of renames is followed by UID, and by name alone only where no other unit has or had that name. A conflict
          on any record along it holds the repair back.
        - A history read gives each version's `author` and `date` when asked by `attribution`, from the commits it holds.

    - `[x]` **3.5.b What each case says**
        - `arc direction check <name>` gives the answer (`readNameCheck` in `lib/direction/name-check.ts`). It lists each
          entry that names it, with its `Work` line before and after. An entry in conflict gets no edit until that is
          settled.
        - The printed edit holds the whole of a comment that goes on below the line.
        - ARC records no reason for abandoning a unit, so the answer gives the date and says that no reason is recorded.
        - When no design unit's record can be read, the command refuses, since any of them may have had the name.

    - `[x]` **3.5.c Where a split sent the work**
        - A unit that the split made is followed by its UID, so a rename of it does no harm. An existing one is known by
          its name in the split's map alone, so that name must never have belonged to another unit. A destination that has
          itself retired holds the repair back and is not followed further.

### `[x]` **3.6 Name the entry a unit serves at session start — D4.4, D4.5**

- _Goal:_ A session on a design unit opens by saying why that unit matters, or that the order does not name it.

    - `[x]` **3.6.a The slot**
        - `direction` in the session envelope, filled by `readSessionDirection` in `lib/direction/session.ts`. It is left
          out when the order has nothing to say, so a project that keeps none has the envelope it had.
        - `readDirection` in `lib/direction/read-direction.ts` reads the document and its open conflicts for every
          display, and never throws.

    - `[x]` **3.6.b The line**
        - The surface `direction` stands after `locus`. A unit named only by entries in conflict gets the command that
          settles them, because "in no entry" would be false.
        - A conflict over the whole document gets a line of its own beside the order as it reads.

    - `[x]` **3.6.c The offer when a unit starts**
        - `compileStartDirection` reads the document of the project whose unit starts. When it can't be read, the start
          says so in place of the offer.

### `[x]` **3.7 List what stands first and has not started — D4.4**

- _Goal:_ A session in the primary checkout with nothing in hand sees up to three units the order puts first and
  nothing recorded holds back.

    - `findFirstReady` works them out from the listing that the cleanup sweep hands on (`onUnitsListed`), with no read of
      its own. The surface `direction-first` stands before `in-flight-work-units`.
    - "Nothing in hand" is a primary checkout that is free, unmanaged or on an ended unit. One that holds an Errand gets
      no list.
    - A dependency renamed since it was written down counts as missing here, because following the name takes more reads.
      The project view may show that unit as ready.
    - Readiness is worked out only when an entry names a unit that could be on the list.

### `[x]` **3.8 Hold the reads steady as work finishes**

- _Goal:_ Keeping and showing the order costs the same with a thousand finished units as with ten.

    - `direction-read-counts.test.ts` runs seven commands in projects of both sizes, each with no order, with a settled
      one and with one that has two conflicts open. It holds what the order adds to each command's queries of the store,
      and every query of the project without one, to the same number at both sizes.
    - A save's reads of the document are held to those of the inbox saved beside it, since that number is the store's own
      way of saving any list.
    - Each open conflict adds a read to every command that shows or lays the order, two to a save, and each named unit that
      is being built adds one to the project view. What a project's history adds is nothing.

### `[x]` **3.9 An order from its file to a session's start** — validate exit criterion at segment scope

- _Goal:_ The phase's exit criterion holds with the built CLI, in a clone of two checkouts and a state remote.

    - **Scenario:** a new project with a state remote, three planned units, and a second checkout from `arc start` on one
      of them. The document was written by hand in the first checkout, with one outcome, four entries and a name that
      fits no unit, then saved and synced.
    - **Result:** the save gave each item its ID and dated the order. The second checkout laid the same file at its next
      command. `arc direction` and `arc status --project` showed each entry with its state and label there, and the
      flag on the name with the command that explains it.
    - A session started in the second checkout printed the entry that its unit serves. One started in the first, with
      nothing in hand, printed the first unit that has not started.

## **Phase 4:** Writing it

_Purpose:_ Let a session change the document by command, and let ARC keep it true when work lands, is renamed or is
split.

_Mode:_ `slice` — closes on an order that stays right through commands and through the three acts that change it.

_Exit criterion:_ Two sessions change one document at once by command, and the unit that an entry names then lands. Both
changes hold, the delivered entry is gone with its reason recorded, and the landing reports nothing left undone.

### `[x]` **4.1 Add an entry or an outcome — D5.1**

- _Goal:_ A session can put an item where it belongs in the order as the order stands at the write, or is told that the
  place is gone.

    - `[x]` **4.1.a Placing one**
        - `direction-place.ts` reads the place a request names and works out what it comes to. `direction-draft.ts` holds
          the document between its read and its one write, and reads that write back whole before it is sent.
        - A comment above the heading of a new item is refused, as text there is, since neither would be kept.
        - `resolveEntryList` refuses the document by name, and `resolveAnyList` admits it for a command that takes one.
        - An item pasted with an ID gets a new one, because the old one belongs to the item it was copied from.

    - `[x]` **4.1.b While others write**
        - The document is among the records an add is decided from, so every add checks its version, and the place is
          worked out again on each attempt.

### `[x]` **4.2 Edit and move an item — D5.2**

- _Goal:_ A session can change what an item says and where it stands, without undoing what someone else did meanwhile.

    - `[x]` **4.2.a Fields and text**
        - `direction-fields.ts` holds the fields that a command sets. One that the item's sort has no use for is refused
          by option. A hand edit may still write it, and it can always be cleared.
        - An item's edit lands whole or not at all: a field changed together with a move beside a missing neighbor
          changes nothing.

    - `[x]` **4.2.b Places**
        - `planItemEdits` applies a request's edits in the order given, each in the order that those before it leave, and
          makes one write of them. The write is read back against that order.

### `[x]` **4.3 Remove an item, and find it later — D5.3**

- _Goal:_ What leaves the order leaves with a reason that anyone can find, and no removal makes another list's record
  unreadable to an older build.

    - `[x]` **4.3.a Removing**
        - `planItemRemovals` takes a request's entries out before its outcomes, so the count an outcome gives covers what
          stays (`entriesMoved`).

    - `[x]` **4.3.b The names that may not be given**
        - `refuseKept` decides from the names alone, before a list is read. A new refusal, `kept-direction`, gives the
          `folded` command for the entry.
        - The test has a stand-in of its own for an older build. The real build's own cases stay with 2.6.c.

    - `[x]` **4.3.c Finding it**
        - The store's search covers the document only for `all`, which `arc entry removals` asks for, so the inbox's
          searches read what they read.

### `[x]` **4.4 Confirm the order — D5.5**

- _Goal:_ `Order confirmed` takes a day by command only for the exact order the person was shown.

    - `confirmDirection` tries once. It has the store refuse when the document changed, since a write over an older version
      would otherwise merge.
    - Its refusal doesn't give the version it found, so nobody confirms an order they weren't shown. A conflict that is
      still open doesn't stop a person from confirming.

### `[x]` **4.5 Remove what has shipped, on request — D5.7, D6.1**

- _Goal:_ ARC has one way to change a document by itself: after the act, in a write of its own, and never when it is in
  doubt.

    - `[x]` **4.5.a A change of ARC's own**
        - `changeDirection` in `own-change.ts` takes a decision and makes the write. It never throws, and gives back the
          one line for what it could not do.

    - `[x]` **4.5.b Entries whose every name has shipped**
        - `judgeDelivery` and `decideDelivered` in `delivered.ts` decide it from a listing that the caller has read, so
          that a landing can use the same decision.
        - Nothing is removed while a design unit whose name isn't known can't be read, because an older unit of the same
          name may have shipped. The result names that record and its repair.
        - `arc direction tidy` ends with exit code 1 only when something needs repair.

### `[x]` **4.6 Point every other command to one that works — D5.2, D5.3**

- _Goal:_ Whoever tries the wrong command on this list, or reads a message about it, is given a next step that works.

    - `direction-refusals.ts` holds what the commands answer that don't take this list. For a move in or out it says to
      add a new item there and then to remove the old one as `folded`.
    - For several parts it gives an order of adding them that comes out right, and for a move to the personal inbox the
      section that one needs.
    - `direction-named-commands.test.ts` takes every command that this list's code can name and has the CLI's own parser
      accept it.
    - `inboundSelector` in `store/list-names.ts` holds the names that select a list, so a design unit called
      `project-direction` is named by its UID in the two places that wrote its slug.

### `[x]` **4.7 A landing removes the entry it completes — D6.1, D6.2, D6.5**

- _Goal:_ Delivered work leaves the order when it lands, with nobody acting, and no landing waits for it or fails
  because of it.

    - `[x]` **4.7.a In the archive's closeout**
        - `followLanding` takes out each entry that names the unit that landed, by the decision that `arc direction tidy`
          makes for every entry, on the listing that the closeout reads. `settleDirection` in `archive-store.ts` then
          publishes once more when an entry left.
        - `followAct` in `direction/after-act.ts` is what all three acts go through, and the one place that names the
          project's document.

    - `[x]` **4.7.b With the document in every state**
        - `direction-states.ts` holds the five states as one table of tests that each act runs, and a store that throws
          at a chosen step.
        - An archive that isn't told who acts takes no entry out and says so, since a removal records the person.

    - `[x]` **4.7.c What it costs, and what it leaves**
        - A landing adds one read of the document and no listing at either size. An entry that stays because a name on
          it is in doubt gets no line in the result, since its own flag says why.

### `[x]` **4.8 A rename rewrites the name — D6.1, D6.3**

- _Goal:_ An entry goes on naming the same unit after the unit is renamed.

    - `followRename` puts the new name in with `replaceName`, which the repair of `arc direction check` uses too.
    - What the old name meant is settled as the rename is prepared (`PreparedStoreRename.resolution`). Asking again
      after the write can give another answer where a unit in another clone once had that name. A resumed rename does
      ask again.
    - Two shipped units with one name count as doubt, whichever of them is renamed.

### `[x]` **4.9 A split adds the units its work went to — D6.1, D6.4, D6.5**

- _Goal:_ Work that a split sends elsewhere stays in the order under the units that now hold it, and the person who
  approves the split sees that change first.

    - `[x]` **4.9.a The names**
        - `readSplitWork` in `decompose/split-work.ts` says from the acquired cut which units hold the work, with the name
          each has now, since a map can hold one that its unit gave up.

    - `[x]` **4.9.b The preview**
        - `previewSplit` and `followSplit` go by one decision. Each preview carries it as `direction`, left out when no
          entry names the origin.

    - `[x]` **4.9.c The result**
        - A finished split can't run again, so what it missed is told with `arc direction check` and the names to put in
          by hand.

### `[x]` **4.10 Two sessions and a landing on one document** — validate exit criterion at segment scope

- _Goal:_ The phase's exit criterion holds with the built CLI, over a state remote and two sessions.

    - **Scenario:** two people's clones of the project of 3.9. At the same time one changed an entry's reason with
      `arc entry edit` and the other added an entry with `arc route`. Both synced at once, and then the unit that the
      first entry named was activated, merged and archived.
    - **Result:** both changes held, and both clones showed the same order. The landing took the delivered entry out and
      reported nothing left undone. `arc entry removals` and `arc direction history` gave its reason, the shipped unit,
      with who removed it and its text.
    - With nothing running under the outcome any more, its entries read `Later`, as § D4.2 has it.

## **Phase 5:** The personal document and history

_Purpose:_ Give each person an order of their own, and show how any item came to be where it is. The phase starts once
this branch holds the question that ARC asks before it publishes a person's records (#1684).

_Mode:_ `slice` through Phase 6 — closes on both documents kept, shown, housekept and explained, with this repository's
own order in one of them.

### `[x]` **5.1 Store a person's document — D1.1, D3.1, D3.4**

- _Goal:_ A person can keep an order of their own in their own file, that nobody else can edit from a checkout of
  theirs.

    - `[x]` **5.1.a Take in the publishing change first**
        - The merge of `shared-inbox-model` (`40c3889e3b`) brought #1684 in. § D3.4 matches it, but for what it says of
          a clone that follows a move.

    - `[x]` **5.1.b The second kind**
        - `user-vector/direction` shares `DIRECTION_CONFIG` with the project's document. `personalDocumentPath` is one table
          of the files that a person has one of, which three modules had each spelled.
        - The read of the version names every person's document with its owner, and each checkout takes its own. Asking
          for the identity there would have added a Git process to each command's start.
        - A conflict in a person's own records needs an identity by its family's `scope` (`isPersonsConflict`).

### `[x]` **5.2 Publish it with its owner's other records — D3.4, D3.5**

- _Goal:_ A person's order goes where and when their other records go, never sooner or elsewhere, and an older build
  neither fetches it nor moves it.

    - `PERSONAL_FAMILIES` in `personal-answer.ts` is the one list behind what a push sends, what a fetch asks for, what
      the question covers and what each message names. A test holds it to every family that belongs to one person.
    - A clone that follows a move asks nothing. It copies what the old remote holds by then, and an edit that its owner
      keeps back stays in the clone. The question before a move now says so.
    - Every row of 2.6 runs for both documents, and one more has an older build move the state remote.

### `[x]` **5.3 Show it to its owner — D4.4, D5.4**

- _Goal:_ A person sees their own order where they work, and it never appears in what they share.

    - `DirectionChoice` in `direction/read-direction.ts` says which document a command reads, and `DIRECTION_NAMES` is
      the one table between a document and its name in commands.
    - A person's own order may leave units out, so a start says nothing when it doesn't name the unit, and a unit that runs
      in no entry is flagged in the project's order alone.
    - `arc direction history` takes `--personal` too. The command above it takes the option wherever it stands, so without
      this it would have shown the project's history to a person who asked for their own.
    - `arc status --project` prints nothing that the file holds in a warning either. It names the file and `arc save`.

### `[x]` **5.4 Change it by command and by ARC's own acts — D5.1, D5.2, D5.3, D5.5, D5.7, D6.1**

- _Goal:_ Everything Phase 4 built works on a person's own document, and nothing it does leaves a trace that others can
  read.

    - `[x]` **5.4.a The commands**
        - `direction-name.ts` holds what each document is called, its kind and the command that shows it, and every message
          takes its words from there. A request that edits items of both documents plans each from its own text.
        - `tidy` always reports both documents, so a person who keeps no order reads that nothing was removed from theirs.
        - `arc direction check` takes `--personal` too, since housekeeping makes the repairs that it returns for each
          order. The flags of an own order name it that way.
        - An entry of a person's own order may give way to one in their inbox. The project's may give way to neither.

    - `[x]` **5.4.b A landing, a rename and a split**
        - `followAct` in `after-act.ts` changes the project's document first and then that of the person who acted, each
          in a write of its own. Without an identity it changes the project's alone.
        - A landing pushes once more for both. An own order that waits for its owner's answer, or that they keep in the
          clone, is not reported as unpublished.
        - `expectNoTrace` searches every ref but the owner's, their commit messages and the files that a commit could take.

    - `[x]` **5.4.c What two documents cost**
        - `direction-read-counts.test.ts` also counts what an own order adds beside the project's. It is the same with
          10 and with 1,000 shipped units in all seven commands, and each act reads the second document once.

### `[x]` **5.5 Read what each version was made from — D7.2**

- _Goal:_ A reader of a record's history can say which versions each one was made from, and where two copies parted.

    - A history read that asks for `ancestry` gets each version's commit, the commits it was made from, with the clone's
      own copy first, and `partedFrom` on one that a sync made. A null there means that each copy was begun on its own.
    - That read walks the record's whole ref and is never cut short, because Git leaves out the commit where two copies
      parted when it is asked for the record's own paths alone. Every other read does what it did.

### `[x]` **5.6 Print an item's history — D7.2**

- _Goal:_ Anyone can see how an item came to be where it is, and what an entry said before it left, each change once and
  under the person who made it.

    - `[x]` **5.6.a What one version changed**
        - `compareDirections` in `changes.ts` works from two texts alone. A change in form only, such as a comment on a
          field's line, shows the item's whole text before and after.
        - A comment changed along with a title or a field is listed beside it.
        - A version that can't be read as a direction document is listed as one, and the next is compared with the last
          that can.

    - `[x]` **5.6.b What a sync settled**
        - `traceDirection` in `history.ts` works out what the merge gives for a sync's two copies, by today's merge
          rules. A later change to those rules would show in older syncs as a change of their own.

    - `[x]` **5.6.c The command**
        - `arc direction history` covers the document or one item by ID, newest first, with `--personal` and `--json`.
          It finds an item that has left, and says with it who took it out and why.

## **Phase 6:** Housekeeping, shipped text and this repository's order

_Purpose:_ Put the document to use: the step that keeps it true, the text that teaches it, the record of why it is built
this way, and the first real order.

_Exit criterion:_ In a copy of this repository whose two documents each hold a delivered entry, a former name and an
outcome with nothing under it, one housekeeping run removes the first, repairs the second and asks a person once about
the third. A run over this repository's own order then leaves nothing in it that the records settle.

### `[x]` **6.1 Housekeeping's third step — D7.1**

- _Goal:_ Housekeeping clears what has shipped and repairs what the records settle without asking, and asks once about
  everything else.

    - `[x]` **6.1.a The step**
        - `drain-inbox.md` § 6 repairs names in both documents, runs `arc direction tidy` once for both, and puts every
          flag that is left in one ask with the orders that are due. Its closing sections are § 7 and § 8 now.
        - An order that still holds is confirmed before any other answer is carried out, since each other change gives the
          document a new version.
        - Edits go in one request for each document, so nothing of a person's own order stands in one about the project's.
        - An entry that has no replacement yet, or is in conflict, goes to the ask. Once a conflict is settled, the names
          left on that document are checked again and the tidy runs again. `arc direction tidy` exits 1 when a record that
          can't be read is all that holds an entry back.

    - `[x]` **6.1.b The step, run**
        - `inbox-workflow-requests.e2e.test.ts` runs every command and request of the step for both documents, with a refused
          confirmation and the one that follows it.

### `[x]` **6.2 The shipped text that says where an order lives — D7.3**

- _Goal:_ Every shipped text that tells a reader where a project's order is, or how to choose from it, names the
  document.

    - `[x]` **6.2.a The texts that teach it**
        - `strategy-planning-module.md` § Direction says what a direction document holds, who changes it and what ARC changes
          by itself. The other texts name the document and point there.
        - `discover-next-work.md` proposes from the order's first entry that can be taken up. With no order, it shows the
          Ready tier and leaves the choice to the person.
        - Where a group was cut, a session reads `arc direction` before it chooses.
        - `decompose-design-unit.md` shows the preview's direction beside what is approved, and keeps a person's own entries
          out of anything shared.

    - `[x]` **6.2.b Nothing left that contradicts it**
        - The search found 14 such places in the shipped files, and none is left. Three were outside the planned texts:
          `draft-design.md`, `02_define-project.template.md` and `strategy-concurrent-work.md`.

### `[x]` **6.3 The decision record and the storage records**

- _Goal:_ Someone who later asks why the order has no ranks, or why its refs are outside the state token, finds the
  answer and what was set aside.

- **Additional Context:** `strategy-adr-methodology.md`

    - `[x]` **6.3.a "Keep direction as an authored order"**
        - ADR-059. It reads `Proposed` until the change is ready to merge, and `Accepted` with the day from then on.

    - `[x]` **6.3.b The principle it departs from**
        - Principle 7 says that a list which people reorder by moving text in its file stores no rank, and points to
          ADR-059.

    - `[x]` **6.3.c The storage-coupling register**
        - `cohort-state-storage.md` holds the five rows. The two about older builds tell apart builds with and without
          `1447410618`, which decides whether such a build refreshes a checkout's other files or fails there.
        - The older row says that neither document has a role gate or a check at the store.

### `[x]` **6.4 This repository's order — D7.4**

- _Goal:_ This repository's order and its reasons are read, changed and confirmed in ARC, and the hand-kept order is no
  longer edited.

- **Additional Context:** `notes-goal-aware-direction.md` § What the mock showed, for moving this repository's order

    - `DIRECTION.PROJECT.md` holds 51 entries: 20, 2 and 21 under three outcomes, and 8 in the last list. It is confirmed
      and published. Until this branch merges, a change to it needs this branch's build.
    - `main`'s build ran the three commands from a bare checkout of this repository, and in a copy of it from one with
      its files laid. It never moved the document's ref, and no other checkout holds the file.
    - `renderOrder` puts a blank line between entries, in `arc direction` and in `arc status --project`. Read whole, the
      order ran together without one.

### `[x]` **6.5 Housekeeping over both documents** — validate exit criterion at segment scope

- _Goal:_ The segment's exit criterion holds in a prepared copy, and then on this repository's own order.

    - **In a disposable copy,** both documents held a delivered entry, two former names and an outcome with nothing under
      it. One run repaired all four names and removed four entries with nobody asked: the two delivered ones, and the two
      whose repaired name belongs to a unit that has shipped. It asked once, about the two empty outcomes. With those
      answered, neither document had a flag left or an order due to be confirmed.
    - **On this repository's own order,** the step found no flag and no order due. It removed nothing, asked nothing and
      left the document's ref where it was. No personal document exists here.

## **Phase 7:** Verification

### `[ ]` **7.1 Complete verification** — load and follow `verify-design-unit.md`

---

## Success Criteria

- `[ ]` This repository's order and its reasons are in `DIRECTION.PROJECT.md`, and the hand-kept order is no longer
  edited.

- `[ ]` `arc status --project` prints every outcome with its entries, each name's state and each entry's label, and
  `arc direction` prints any it left out.

- `[ ]` A landing removes the entry it completes with nobody acting, and records why. An entry with a name still open
  stays.

- `[ ]` A session start in a design unit's checkout names the entry the unit serves, or says none does, when the project
  has a direction document. It never stops an automatic start.

- `[ ]` Two copies that each move a different entry merge with both moves, when the merge has the version they parted
  from and an item that neither moved stands between them. The order then reads `unconfirmed`.

- `[ ]` No random merge loses an item, lets which copy is current decide the items, their order or the confirmation,
  leaves an order that differs from both copies unmarked, or leaves a date over an order or an item its own copy did not
  hold.

- `[ ]` An outcome that a merge brings back keeps its ID, reason, date and test.

- `[ ]` A landing, a rename and a split each succeed with the document absent, in conflict, unreadable or changing
  throughout, and each says what it did not update.

- `[ ]` A split's preview shows each entry it will change, with its `Work` before and after.

- `[ ]` A person can add, edit, move and remove entries and outcomes in the file and by command. An add or a move beside
  a neighbor that another session has moved lands beside it.

- `[ ]` A confirmation is refused when the document has changed since the version it names. A command that adds, moves
  or removes an item never confirms the order.

- `[ ]` `arc direction check` returns a repair only when the records give exactly one answer: the current name for a
  former one, or a split's destinations for an origin it retired.

- `[ ]` An older build beside this one runs status, session start, inbox, save and sync as before, moves neither ref,
  and does not rebuild its files because a newer build saved.

- `[ ]` A personal document is published exactly when and where its owner's other records are. ARC never shows it to
  anyone else, and leaves no trace of it in a shared record.

- `[ ]` Housekeeping clears delivered entries without asking and asks about other flags once. It asks about the order
  only when that was last confirmed 30 days ago or more, or is not confirmed.

- `[ ]` An item's history reports each change once, with its date and author, and a sync that only joins two copies
  reports none.

- `[ ]` The reads this design adds do not grow with finished work at a command's start, in a save, in a sync, in a
  checkout's refresh, in `arc status --project`, at either kind of session start, or in a landing, a rename or a split.

- `[ ]` No random merge loses an item, lets which copy is current decide the items, their order or the confirmation,
  leaves unmarked an order that differs from both copies, or leaves a date over an order or an item its own copy did not
  hold. An order differs from a copy when it holds an item that the copy lacks, or has the items they share in another
  order or under another outcome. A removal alone is no difference.

- `[ ]` All quality gates pass (tests, linting, type checking)

- `[ ]` Ready for integration

---
