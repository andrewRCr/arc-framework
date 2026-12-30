# Task List: Goal-Aware Direction

- **Design:** `spec-goal-aware-direction.md`

---

## **Phase 1:** The format and its merge

_Purpose:_ Settle the document's grammar, and what two changed copies become, before anything stores one.

_Mode:_ `layer` — closes on a format and a merge that every later part uses without changing them.

_Exit criterion:_ A direction document reads, takes IDs, merges and writes back in tests with no store behind it. The
random-merge test passes, and every other entry list merges byte for byte as it did.

### `[ ]` **1.1 Read a direction document as items in order — D1.2, D1.3**

- _Goal:_ Any code that holds a direction document's text can say what its items are, what each one's fields read, and
  where each stands, and can write the text back unchanged.

- _Context:_ `EntryListConfig` names fixed sections today, and `parseEntryList` looks one up by a stored kind. The new
  form is a configuration that both documents share, and the part that reads a text takes it directly, so this phase
  needs no stored kind. It joins `ENTRY_CONFIGS` when each kind is registered (2.1, 5.1).

    - `[ ]` **1.1.a Headings as items**
        - `EntryListConfig` gains a form in which each second-level heading is an outcome, each third-level heading an
          entry, and one named heading the last list. `splitEntryList` and `parseEntryList` read it.
        - Each item says which it is and which outcome stands above it. `section` holds that outcome's heading for
          messages and conflict records, and nothing decides from it.
        - Build `test-first` (one behavior at a time):
            - everything from an item's heading to the next one is its own, a `---` line and a comment among it
            - an entry above the first outcome serves none, as does one in the last list
            - the last list reads as last wherever its heading stands, and is written at the end
            - a heading inside a comment is no item, and one inside a code block is, as in every other list
            - text that belongs to no item, above the first one or under the last list's heading, comes back as it was

    - `[ ]` **1.1.b Fields, by the item they belong to**
        - `Why here`, `Work`, `By`, `Done when` and `Order confirmed` join `ENTRY_FIELDS` and its grammar, and
          `changeEntryFields` writes them on both kinds of item.
        - A line is read as one of them only where the list's configuration admits it. `fieldOnLine` knows one set of
          fields for every list, so a `- _By:_` line in an inbox entry's text would otherwise be taken for a field.
        - Build `test-first` (one behavior at a time):
            - `Work` reads as separate names, and it and the prose fields may wrap over several lines
            - an inbox entry whose text has a line with one of these labels comes through every edit as it was
            - a value that does not fit its field is refused, naming the item, the field and the value
            - `Work` on an outcome, or `By` or `Done when` on an entry, is kept as written and reported as misplaced
            - an item with a title and an ID alone is valid
            - `Order confirmed` with any value but a date or `unconfirmed` reads as never confirmed

    - `[ ]` **1.1.c A version of the item alone**
        - `entryVersion` covers an item's own text for these lists and leaves out its place. Moving an entry, or
          renaming its outcome, changes no entry's version. An outcome's covers its heading and own text only.
        - Every other list's versions stay as they are.

### `[ ]` **1.2 Give every item one ID — D1.2, D2.4**

- _Goal:_ Each outcome and entry carries one ID of its own, so that later merges can tell an item from its place and
  its title.

    - Build `test-first` (one behavior at a time):
        - `stampEntryIds` gives an ID to each item that has none, outcomes included
        - `restoreWriteBackIds` gives a new ID to the later of two items with one ID in a file, whichever kind each is,
          and the first keeps the old one
        - an item whose ID line was deleted gets its old ID back, by the match other lists use
        - an item whose heading changed level since the base, from an outcome to an entry or back, gets a new ID
        - two copies in one file, one under another outcome, are still two items

### `[ ]` **1.3 Merge what items say, and which remain — D2.1**

- _Goal:_ Two changed copies keep every edit and lose no item, and a clash over one item's text is a conflict in that
  item alone.

- _Approach:_ `mergeEntryText` picks the new merge from the configuration's form, so all six of its callers get it. The
  other lists keep the path they have.

    - `[ ]` **1.3.a Text and removals**
        - Build `test-first` (one behavior at a time):
            - a move in one copy and an edit in the other both hold
            - different edits of one item keep both versions as a conflict in that item
            - a removal wins over a move alone, and an edit survives a removal
            - text that belongs to no item merges by lines, as in every list

    - `[ ]` **1.3.b An outcome that comes back**
        - Which outcome each entry ends up under is decided first, by § D2.2. Where it stands there is 1.4's.
        - Build `test-first` (one behavior at a time):
            - one copy removes an outcome and the other edits it: it returns whole, with its ID, reason, date and test
            - one copy removes it with its entries, and the other adds one or edits one there: it returns the same way
            - one copy turns it into an entry, which has a new ID by 1.2, and the other adds an entry under it: it
              returns, and both entries are there
            - entries that the removal moved elsewhere stay there, unless the other copy moved them too, and an outcome
              that nobody edited and nothing ends up under stays removed

    - `[ ]` **1.3.c Every other list, unchanged**
        - The existing merge tests hold as they are. A comparison over the other lists' fixtures shows the same bytes
          before and after.

### `[ ]` **1.4 Merge where items stand — D2.2**

- _Goal:_ When a merge has the right base and each copy moved a different item, both moves hold whenever an item that
  neither moved stands between them. With any base, the order is the same whichever copy is called current.

- _Context:_ `orderEntries` stays for the other lists.

    - `[ ]` **1.4.a What each copy moved**
        - The longest run of base items still in base order did not move. Two settling steps choose between equal runs,
          so that every build picks the same one.
        - Build `test-first` (one behavior at a time):
            - one copy moves an item and the other nothing: the moved order is kept exactly
            - one copy swaps two neighbors while the other moves one of them
            - both copies swap the same two neighbors
            - both agree on the order of all they share: nothing counts as moved

    - `[ ]` **1.4.b Where moved, added and kept items go**
        - Build `test-first` (one behavior at a time):
            - an item goes after the nearest fixed item before it in the copy that put it there
            - an item both copies put in different gaps takes the earlier gap
            - two groups in one gap stand one after the other, the smaller ID first
            - three items that both copies put in one gap in different orders

    - `[ ]` **1.4.c Outcomes first, then the entries under each**
        - Build `test-first` (one behavior at a time):
            - an outcome moved in one copy takes along the entries the other copy left under it
            - an item that moves has one blank line on each side wherever it lands, and the last list is written last
            - an entry moved to another outcome in one copy takes that place
            - both copies move one entry to different outcomes, or one of them to none
            - an outcome is removed in one copy while each copy moves one of its entries elsewhere

### `[ ]` **1.5 Keep or clear the order's confirmation — D1.5, D2.3**

- _Goal:_ `Order confirmed` holds a date only for an order that a person had in front of them, after a save and after
  any merge.

    - `[ ]` **1.5.a After a merge**
        - `Order confirmed` is taken out before the text above the first item merges by lines, and the five rules of
          § D2.3 decide what goes back.
        - Build `test-first` (one behavior at a time):
            - both copies changed the order differently, and both changed it the same way
            - an outcome or an edited entry came back
            - the line turned `unconfirmed` in one copy while the other moved something, added something or confirmed
            - an entry is removed in one copy and edited in the other while both reorder: it stays, in its place, and
              the line reads `unconfirmed`
            - one copy changed the order, or only added an item, while the other confirmed the old one
            - neither changed the order, and one or both confirmed it

    - `[ ]` **1.5.b After an edit of the file**
        - One function takes the file's text and the text it came from. When an item was added, moved or removed it puts
          the machine's local date on the line, unless the line reads `unconfirmed`, which only a confirmation clears.
          The save calls it before anything merges (2.4).
        - Build `test-first` (one behavior at a time):
            - a change of text alone leaves the line as it was
            - while the line reads `unconfirmed`, a move leaves it so, and a date typed over it stands
            - deleting an outcome's heading alone sets the day, because an item left

### `[ ]` **1.6 Merge whole documents at random — D2.1, D2.2, D2.3**

- _Goal:_ The merge's promises hold over documents that nobody thought to write a case for.

    - A seeded test makes a base and two changed copies, with a new ID for every item added. It merges them with the
      right base, an older one and none, and prints the seed of any failure. The run in the unit tier is short, and an
      environment variable asks for more.
    - With every base it checks that nothing is lost or doubled, that no order which differs from both copies goes
      unmarked, and that no date stands over an order or an item its own copy did not hold.
    - With every base, either side gives the same items, order and confirmation. A clash holds the same two versions,
      with their sides exchanged.
    - With the right base alone, it checks that one copy's order is kept exactly when only it moved anything, and that
      both of two moves hold when an unmoved item stands between them. No other base shows which copy moved.
    - Taking out the first, second or fourth rule of § D2.3 makes the test fail. The third and the fifth rest on their
      cases in 1.5. A run of at least a million merges is made once, and its figures go in the outcome.

## **Phase 2:** The project document in the store

_Purpose:_ Make the project's document a stored record that a person edits in its file, saves and syncs, with older
builds in the same clone left as they were.

_Mode:_ `slice` through Phase 3 — closes on the project's order kept in its file and shown beside where the work stands.

### `[ ]` **2.1 Register the project document — D1.1, D3.1**

- _Goal:_ The store reads, writes, lists and merges `project-vector/direction` on a ref of its own, and every part of
  ARC that names records knows whose it is and which file shows it.

    - `[ ]` **2.1.a The family, its kinds and its ref**
        - `FAMILY_REGISTRY` gives `project-vector` the ref `refs/arc/project/direction` and drops its reserved mark.
          `KIND_SHAPES` and `KIND_MECHANISMS` gain the document and a conflict record of the same family,
          `ENTRY_CONFIGS` gains the document's list, and `LIST_KINDS` admits it, so that a removal can be recorded.
        - A write, a read, a stale write that merges and one that conflicts each work, and the conflict's record stands
          on the same ref.

    - `[ ]` **2.1.b Every fixed list that says whose a record is**
        - Many places decide from a fixed list of families or kinds. A search of `src/` for `personal`, `claims`,
          `project-inbox` and `project-registry`, in quotes and inside refs, decides which have to change. The ones in
          `src/lib/inbox/` belong to 4.1 to 4.3, and later tasks name a few more. It finds these for this one.
        - In the store: `refOwner`, `metadataStem`, `projectListInput`, and the listings that bind a project's records
          to the project (`ref/read.ts`, `ref/snapshot-read.ts`, `ref/write-views.ts`).
        - In a checkout: `readProjectionEditRights`, `projectionRecordPath` and `classifyStoreAddress`. Elsewhere:
          `fillingListWarnings`, `record-links.ts`, and the handoff's warning about growing refs, both where it measures
          them (`maintainBoundStore`) and where it judges them (`isNeverRetiringRef`).
        - A test walks every registered family that has a ref, and fails when one of these does not answer for it.

    - `[ ]` **2.1.c The file's address**
        - `.arc/backlog/DIRECTION.PROJECT.md` has a layout address, is recognized from its path, and is checked as
          projected Markdown is. Anyone may edit it, as with the project inbox.

### `[ ]` **2.2 Leave its ref out of the state token — D3.2**

- _Goal:_ A state token is the same value with and without direction refs, so older and newer builds in one clone read
  each other's, while every write, lock, sync and check still treats the ref as state.

    - `[ ]` **2.2.a Two questions, two tests**
        - `isManifestRef` answers both what the token covers and what is live state. It keeps the first. `isStateRef`,
          the added-ref check in `checkPulledState` and the view of captured refs (`captureRefViewState`) ask the
          second. A family is marked as outside the token in `FAMILY_REGISTRY`.
        - The second gets a function of its own. The view asks that one and never `isStateRef`, which also admits the
          history of every finished unit.
        - Build `test-first` (one behavior at a time):
            - `buildRefManifest` gives one value with and without the ref
            - a direction ref added or moved during a command is still seen as the store having moved
            - the check of a write to the document sees the document before the write and after it
            - `Store.changes` between two tokens never names a direction record

    - `[ ]` **2.2.b A read at a past token**
        - Reading a direction record at a saved token is refused as unsupported. The remedy says to read the document as
          it stands.

### `[ ]` **2.3 Lay the document in each checkout by its own build — D3.3**

- _Goal:_ Each checkout's file is right by the end of its own next command, however the document changed, and no other
  checkout writes it.

- _Context:_ A refresh ends early when the token has not moved (`refreshTarget`), and a direction change never moves it.

    - `[ ]` **2.3.a The tips beside the token**
        - The store gains a read that returns the token with the tip of each document's ref, from the one listing that
          `version` makes. No Git process is added to a command's start.
        - Each wrapper that passes `version` on passes this too, such as `withFanOut`, the session-bound store and the
          read memo.

    - `[ ]` **2.3.b The checkout's own record of what it holds**
        - A file named `direction` beside the projection index holds the tip that each laid document reflects. It is
          written after the index. A file that is missing or cannot be read means the documents are laid again.
        - Build `test-first` (one behavior at a time):
            - a crash between the index and this file lays the same document again and changes nothing
            - an index with no entry for a document the file names lays it again
            - a document whose ref is gone has its file removed, and an edit not yet stored is kept

    - `[ ]` **2.3.c At a command's start, after its own write, and after a sync**
        - Each compares the tips before the check that ends a refresh early, and lays only what differs.
        - A full lay reads the documents as they stand. `readProjectionInventory` lists each family at a token, and no
          token names a direction record.
        - Build `test-first` (one behavior at a time):
            - a checkout with no projection yet holds the document by the end of its own first command
            - a document's first item gets its file by the end of the command that wrote it
            - a change by command and a sync that brings only a direction change each leave the file right
            - an edit not yet stored is still there after each of them

    - `[ ]` **2.3.d A refresh by another checkout**
        - It lays every other file as before, and leaves the direction file and the checkout's record of it alone. The
          first lay of a worktree that a command creates does the same (`materializeSpawn`). The checkout's own next
          command does both.

### `[ ]` **2.4 Save an edited or a new file — D1.1, D1.5, D2.4**

- _Goal:_ A person can write the document from nothing, change its order and settle a clash, with only an editor and
  `arc save`.

    - `[ ]` **2.4.a A first file and an edited one**
        - A new file at the document's path is taken in as the project inbox's is (`resolveLocatedAdoption`). Two checks
          send other new files in `.arc/backlog/` to a work item, and both let this one through:
          `resolveProjectionAdoptionIntent` and `selectProjectionAdmissionSubject`.
        - A save gives IDs, and sets `Order confirmed` by the rule of 1.5.b.
        - A value that does not fit is refused naming the item and the field, and the edit stays in the file.
        - A comment that is never closed is refused the same way, naming the item it opens in, since it would hide every
          item after it (`openCommentAt`). A test covers that and the save that goes through once it is closed.
        - Deleting the last item, or saving a new file with none, leaves an empty document stored, which reads
          everywhere as one not written yet.

    - `[ ]` **2.4.b A save that clashes**
        - `mergeCheckoutBase` tries a clash again by lines. For this list it does not, and shows the conflict in the
          file.
        - Build `test-first` (one behavior at a time):
            - a stale save that moves an entry another save edited keeps both
            - a second save from an editor that was never reloaded, with an entry in conflict, shows the conflict
            - settling the conflict in the file and saving clears it
            - a file that already shows a conflict is still brought up to date by lines
            - broken conflict markers in one item leave the others to save, as in every list. `restoreMalformedEntries`
              finds a place by its section's name today, and needs this form's places

### `[ ]` **2.5 Publish, fetch and sync it — D2.4, D3.4**

- _Goal:_ Two clones that each changed the document end with one order and both sets of changes, by syncing alone.

- _Context:_ The patterns for `refs/arc/project/*` already publish and fetch this ref. What is new is the sync's merge.

    - Build `test-first` (one behavior at a time):
        - a document written in one clone is laid in the other after each has synced
        - two clones that each move a different entry reach the same bytes, and `Order confirmed` reads `unconfirmed`
        - different edits of one entry store a conflict on the document's own ref, `arc status --conflicts` lists it,
          and settling it in the file ends it in both clones
        - two stored items with one ID, or an entry stored without one, make the whole document conflict
          (`wholeRecordRequired`)
        - moving the state remote takes the document along

### `[ ]` **2.6 Work beside an older build — D3.5**

- _Goal:_ A build from before this change runs as it did in a clone that holds a direction document, and a newer build's
  save costs it nothing.

    - `[ ]` **2.6.a A stand-in for an older build**
        - A test helper runs the same code with what this design adds taken out: the families, their kinds in the list
          that removals accept, and their fetch patterns.

    - `[ ]` **2.6.b The five rows of § D3.5, and what the probes left out**
        - Each row has a test for the project document, the two that end in a failure among them. The index that a probe
          edits is renamed to its new hash, or the build takes it for a damaged one and the test proves nothing.
        - Two more: a newer build saves beside an older checkout, which then does not rebuild its files, and a checkout
          goes back to an older build and returns.

    - `[ ]` **2.6.c Once against a real build**
        - Each case runs once against a build of the commit this branch started from, in a disposable copy of a
          repository. The outcome names the commit and any difference from the stand-in.

## **Phase 3:** What ARC shows

_Purpose:_ Show the order beside what the records say about the work, in the project view, in a command of its own and
at session start.

_Exit criterion:_ In a clone with two checkouts, a person writes the document in one, then saves and syncs it. The other
shows every entry with its state, label and flags, and a session started on a named unit prints the entry it serves.

### `[ ]` **3.1 Say where each name stands — D1.4, D4.1**

- _Goal:_ Every name on a `Work` line reads as one state taken from the records, or as a flag when they don't settle
  which unit it means.

    - `[ ]` **3.1.a Match the names**
        - Names are matched against the standing entries that the project view already reads
          (`selectStandingLifecycleEntries`), with no lookup of their own.
        - Build `test-first` (one behavior at a time):
            - the open unit of a name wins over a shipped one, and else the latest shipped one is taken
            - no unit, two open units, a unit that cannot be read, a former name, a cohort's and an Errand's each flag

    - `[ ]` **3.1.b Say the state**
        - Each row of § D4.1 has a case. Whether a dependency is met comes from `classifyProjectReadinessRecords`, and a
          unit that waits lists each unmet name.
        - The task in hand comes from the unit's task list, read once for each unit that is building and named. When it
          cannot be read the line says `building, task unknown`, and the meta's `Next Task` is not used.
        - An open unit's line also carries its `Priority`. An entry with no name has no state.

### `[ ]` **3.2 Label and flag each item — D4.2, D4.6**

- _Goal:_ Now, Next and Later, and everything ARC can detect as wrong, are worked out in one place that every display
  reads.

    - Build `test-first` (one behavior at a time):
        - an entry is Now when any of its names runs, Next when only another entry of its outcome does, and else Later
        - an entry that serves no outcome is Now or Later, and each outcome counts its three
        - each row of § D4.6 gives its flag, and the flag names its command or its edit
        - a paused or a parked unit does not make its entry Now
        - a unit running in no entry is flagged, and the ready units in none are counted
        - an item in conflict has no state and carries the conflict's flag alone

### `[ ]` **3.3 Open the project view with the order — D4.3, D4.5**

- _Goal:_ `arc status --project` answers first where the project stands on each thing it wants, and says so in one line
  when there is no order yet or it cannot be read.

    - `[ ]` **3.3.a The block**
        - It stands above In Flight, in the layout of § D4.3. An outcome prints its first ten entries and how many
          follow, and that line names `arc direction`.
        - It closes with the units running in no entry and the count of ready units in none.
        - An absent document, an empty one and one that cannot be read each take one line, and the rest of the view
          prints as before.

    - `[ ]` **3.3.b The same in `--json`**
        - The result gains `direction`, never cut to ten, with everything § D4.3 lists. Its schema is registered, and an
          existing reader of the result keeps working.
        - The personal document is in neither form.

### `[ ]` **3.4 Print the whole document — D4.5, D5.4**

- _Goal:_ A person or a session reads the full order in one command, with the IDs and versions that every later change
  takes.

    - `arc direction` prints every item as the block does and cuts nothing. It adds the document's version and each
      item's ID and version. An unsettled conflict shows the order as it reads, with a line that names the command that
      settles it.
    - `--json` returns the block's `direction`, and whether the order is due to be confirmed and why: 30 days or more
      since the date, `unconfirmed`, or no date.
    - The command, its help, its schema and its place in the command inventory are registered as `arc entry` is, with
      every result and refusal in `--json`.

### `[ ]` **3.5 Say what the records show about a name — D5.6, D7.2**

- _Goal:_ A session can repair a flagged name when the records give exactly one answer, and is told what they show when
  they don't.

    - `[ ]` **3.5.a Every unit that holds the name, or held it**
        - The lookup gathers the open units, the shipped ones, former names, retired units and their lineage, cohorts
          and Errands, and notes what this clone does not hold in full.
        - A read of the history can ask who recorded each version and when. `HistoryEntry` gains both as optional
          fields, since a store may not have them. They come from the commits that `readHistorySnapshots` already holds,
          by the rule of `readStoredMergeLabel`, and take no read of their own, however long the history. A test counts
          that. A read that does not ask, such as a save's or a refresh's, does not work them out.

    - `[ ]` **3.5.b What each case says**
        - Build `test-first` (one behavior at a time):
            - a former name that belongs to one unit gives its current name as an exact edit
            - an abandoned unit says when, from the history of its lineage record, and any reason recorded
            - a cohort lists its open units, and an Errand says it is one
            - two open holders are each listed with a UID
            - a unit whose record cannot be read gives the failure and its repair
            - a name that two retired units once had, or records held in part, offers no edit
        - `arc direction check` is registered in every place `arc direction` is, with every result and refusal in
          `--json`.

    - `[ ]` **3.5.c Where a split sent the work**
        - A retired unit's destinations are read from its cut map's history, since its lineage lists only the units the
          split made. An existing unit counts only when the map sends work to it. The map holds that unit by name alone,
          so the name must still fit one unit, or no edit is offered. A unit that got no work holds no edit back.

### `[ ]` **3.6 Name the entry a unit serves at session start — D4.4, D4.5**

- _Goal:_ A session on a design unit opens by saying why that unit matters, or that the order does not name it.

    - `[ ]` **3.6.a The slot**
        - The session envelope gains one optional slot for the order, filled by a probe in `createStoreSessionProbes`.
          An agenda built from an older envelope still compiles.

    - `[ ]` **3.6.b The line**
        - `ORIENTATION_SURFACE_ORDER` gains it after `locus`, as informational.
        - Build `test-first` (one behavior at a time):
            - it prints the first entry that names the unit, with its place, and how many others do
            - it says when the unit is in no entry
            - it is left out when there is no document, and is one line with the repair when the document can't be read
            - an entry in conflict is passed over
            - none of these stops a start with `--next`

    - `[ ]` **3.6.c The offer when a unit starts**
        - A start with `--start` on a unit in no entry adds one sentence that offers to add it, naming
          `arc route --to project-direction`. It is no question of its own.
        - The start reads the document itself, because the session's slot answers for the checkout it runs in.

### `[ ]` **3.7 List what stands first and has not started — D4.4**

- _Goal:_ A session in the primary checkout with nothing in hand sees up to three units the order puts first and
  nothing recorded holds back.

    - The states come from the listing that `selectStoreWorktreeCleanup` reads at that start, handed on and not read
      again. The envelope carries the units found and never the listing. The surface stands before
      `in-flight-work-units` and is informational.
    - Build `test-first` (one behavior at a time):
        - each unit is listed once, under its first entry
        - a unit that is started, paused, provisional or waiting is passed over, and so is one whose dependency the
          listing lacks
        - it prints when no unit is active anywhere
        - it is left out when the sweep has no complete listing, and in a linked checkout with no work item

### `[ ]` **3.8 Hold the reads steady as work finishes**

- _Goal:_ Keeping and showing the order costs the same with a thousand finished units as with ten.

    - A test counts this design's own reads at a command's start, in a save, in a sync, in a checkout's refresh after a
      change, in `arc status --project` and in both kinds of session start. It finds the same number with 10 and with
      1,000 shipped units.
    - `store-cli-counts.e2e.test.ts` runs with a direction document in its fixture. If a row has to move, both counts
      and the reason go to the maintainer before it does.

### `[ ]` **3.9 An order from its file to a session's start** — validate exit criterion at segment scope

- _Goal:_ The phase's exit criterion holds with the built CLI, in a clone of two checkouts and a state remote.

    - Run `arc check segment`, and record the scenario and its result.

## **Phase 4:** Writing it

_Purpose:_ Let a session change the document by command, and let ARC keep it true when work lands, is renamed or is
split.

_Mode:_ `slice` — closes on an order that stays right through commands and through the three acts that change it.

_Exit criterion:_ Two sessions change one document at once by command, and the unit that an entry names then lands. Both
changes hold, the delivered entry is gone with its reason recorded, and the landing reports nothing left undone.

### `[ ]` **4.1 Add an entry or an outcome — D5.1**

- _Goal:_ A session can put an item where it belongs in the order as the order stands at the write, or is told that the
  place is gone.

- _Approach:_ `resolveEntryList` learns the document's name. The lists' own rules for judging and planning live beside
  the inbox ones and run through `runDecision`, so checking, going again and refusing stay one mechanism.

    - `[ ]` **4.1.a Placing one**
        - `arc route` takes `--before`, `--after` and `--under`, with the defaults of § D5.1. `--template` prints the
          shape of an entry and of an outcome.
        - Build `test-first` (one behavior at a time):
            - each option, and no option, puts an entry where § D5.1 says, with the last list empty or not
            - an outcome goes beside an outcome, or after the last one
            - an entry beside an outcome, or an outcome beside an entry, is `invalid-input`
            - standard input that holds two items, or none, is refused
            - a design unit whose slug is `project-direction` is still reached by its UID
            - `Order confirmed` stays as it was

    - `[ ]` **4.1.b While others write**
        - Every add checks the version of the document it read, whether or not it names a place. An insertion today
          leaves its destination out (`insertDecision`).
        - Build `test-first` (one behavior at a time):
            - a neighbor moved by another session is found where it stands now
            - a neighbor that is gone refuses the add as `place-gone`, and one beside an item that is there then lands
            - two sessions write the document's first item at once, and both items are in it
            - two sessions add to the end of a last list that has items: the later one stands last, and the
              `Order confirmed` line stays as it was

### `[ ]` **4.2 Edit and move an item — D5.2**

- _Goal:_ A session can change what an item says and where it stands, without undoing what someone else did meanwhile.

    - `[ ]` **4.2.a Fields and text**
        - `--work`, `--why`, `--by`, `--done-when`, `--clear` and `--text` work on these items, by option and in a
          request file. A request may still name entries of several lists.
        - An edit reads back whole before it lands, as in the other lists (`readBackLists`).

    - `[ ]` **4.2.b Places**
        - A write that moves items is read back against the order those moves give when they are applied one after
          another. `readBackLists` holds every other entry to its old order, so a move here and an outcome's removal in
          4.3 have a check of their own.
        - Build `test-first` (one behavior at a time):
            - an entry moves beside another, under an outcome and to the last list, empty or not, and keeps its ID and
              version
            - an outcome moves with its entries
            - the item is held to the version given, and the neighbor is looked up again on each attempt
            - a neighbor that is gone leaves the item where it was, as `place-gone`, and the rest of the request lands.
              The item then moves beside one that is there
            - moves in one request apply in the order given, also when two go beside the same neighbor
            - two sessions move different entries at once and both moves hold

### `[ ]` **4.3 Remove an item, and find it later — D5.3**

- _Goal:_ What leaves the order leaves with a reason that anyone can find, and no removal makes another list's record
  unreadable to an older build.

    - `[ ]` **4.3.a Removing**
        - The removal is recorded on the commit that makes it.
        - Build `test-first` (one behavior at a time):
            - an entry goes with its kind and its reason
            - an outcome goes, its entries move to the end of the last list in order, and the result counts them
            - `--kept` names an entry of the same document or of another list

    - `[ ]` **4.3.b The names that may not be given**
        - A removal from any other list can't name a direction entry as the one that stays. The remedy is `folded`, with
          a reason in the person's own words.
        - A test writes that `folded` removal, and both the stand-in for an older build and the real build of 2.6.c read
          every removal on the commit.

    - `[ ]` **4.3.c Finding it**
        - `arc entry removals` searches the document's ref and gives it by its command name, both for the list an entry
          left and for the list of the one that stays. The inbox's own searches give what they gave.

### `[ ]` **4.4 Confirm the order — D5.5**

- _Goal:_ `Order confirmed` takes a day by command only for the exact order the person was shown.

    - `arc direction confirm` is registered in every place `arc direction` is, with every result and refusal in
      `--json`.
    - Build `test-first` (one behavior at a time):
        - `arc direction confirm` at the current version writes the day and changes nothing else
        - it refuses when the document has changed, says to read the order again, and does not go again by itself. With
          the version then read it goes through
        - it clears `unconfirmed`, and it needs `--expected-version`
        - an entry that left meanwhile does not come back

### `[ ]` **4.5 Remove what has shipped, on request — D5.7, D6.1**

- _Goal:_ ARC has one way to change a document by itself: after the act, in a write of its own, and never when it is in
  doubt.

- _Approach:_ `arc direction tidy` is the first user of it. The landing, the rename and the split each add only what
  they change (4.7 to 4.9).

    - `[ ]` **4.5.a A change of ARC's own**
        - It reads the document as it stands, decides, and goes again up to three times. What it could not do comes back
          as one line: the document, the reason and the command that repairs it.
        - It changes nothing in a document with an unsettled conflict stored.

    - `[ ]` **4.5.b Entries whose every name has shipped**
        - Build `test-first` (one behavior at a time):
            - an entry goes when all its names have shipped, and stays while one is open or fits no unit or several
            - it is recorded as `done`, with the names, and a list too long for the reason says how many more
            - an outcome never goes, and an entry with no name never goes
            - `Order confirmed` stays as it was
        - `arc direction tidy` prints what it removed, and what it left with the reason. It is registered in every place
          `arc direction` is, with every result and refusal in `--json`.

### `[ ]` **4.6 Point every other command to one that works — D5.2, D5.3**

- _Goal:_ Whoever tries the wrong command on this list, or reads a message about it, is given a next step that works.

    - `arc inbox`, `arc entry split` and a move into or out of the document are refused, each naming what to use.
    - An option that belongs to other lists is refused here, and these options there (`keepsEntryOptions`).
    - A message about this list or an entry of it names `arc direction` where the shared ones name `arc inbox`, the
      warning that a list is filling up among them.
    - A request that gives up after three attempts names the document, says that nothing was written and says to run it
      again. `recordsKeptChanging` says only "the records" today. A test forces three collisions and finds nothing
      written. It then runs the same request again and finds the change made once.
    - A test takes every command that a flag, a refusal or a printed line can name, and finds that the CLI accepts it.

### `[ ]` **4.7 A landing removes the entry it completes — D6.1, D6.2, D6.5**

- _Goal:_ Delivered work leaves the order when it lands, with nobody acting, and no landing waits for it or fails
  because of it.

    - `[ ]` **4.7.a In the archive's closeout**
        - It runs after the archive has published, on the units' states that `prepareStoredCloseout` then reads. When an
          entry left, ARC publishes once more, and a failure there is a warning.
        - Build `test-first` (one behavior at a time):
            - two units on one entry land from two sessions, and the second removes it
            - they land from two clones, and the later to publish removes it
            - an archive run again finds nothing to do, or finishes what an interrupted run missed

    - `[ ]` **4.7.b With the document in every state**
        - The landing succeeds with the document absent, readable, in conflict, unreadable and changing throughout, and
          `warnings` says what was not updated in the last three.
        - A remote that refuses the document's ref alone leaves the landing stored and its remedy the archive's own.

    - `[ ]` **4.7.c What it costs, and what it leaves**
        - A landing makes the same number of this design's own reads with 10 and with 1,000 shipped units.
        - Work landed by an older build leaves its entry flagged as all shipped. A landing that a sync later withdraws
          leaves the entry gone. An entry that a merge brings back is flagged, and the order reads `unconfirmed`.

### `[ ]` **4.8 A rename rewrites the name — D6.1, D6.3**

- _Goal:_ An entry goes on naming the same unit after the unit is renamed.

    - Build `test-first` (one behavior at a time):
        - each entry that lists the old name exactly takes the new one, and the rest of its line stays
        - when the old name meant another unit (`readRenameResolution`), an open one or one that shipped later, nothing
          changes and `advisories` says so
        - a resumed rename asks that again and finishes the change, also when an older unit of that name has shipped and
          the renamed one is open
        - the five states of 4.7.b each leave the rename standing
        - it makes the same number of this design's own reads with 10 and with 1,000 shipped units

### `[ ]` **4.9 A split adds the units its work went to — D6.1, D6.4, D6.5**

- _Goal:_ Work that a split sends elsewhere stays in the order under the units that now hold it, and the person who
  approves the split sees that change first.

    - `[ ]` **4.9.a The names**
        - Build `test-first` (one behavior at a time):
            - a split that retires its origin puts the new units in the origin's place, and one that keeps it puts them
              after
            - an existing unit that took work is added, also when the work went into its draft, and one that the map
              names and sends nothing is not
            - a name already on the line is not repeated, and a cohort's document is not added
            - the origin's name fitting no unit afterwards is no doubt, and another open holder of it is. The second is
              tested on the document's update alone, because a split still refuses two open holders before it starts
              (`acquireDecomposeOrigin`)

    - `[ ]` **4.9.b The preview**
        - Both previews show each entry's title, its `Work` before and after, and any destination not added.
        - It is no part of `applyAuthority`. A document changed between the preview and the split blocks nothing, and
          the write uses the entries that name the origin then.

    - `[ ]` **4.9.c The result**
        - `notices` of both kinds of split says what was not updated, in the five states of 4.7.b.
        - A split made by an older build that retired its origin leaves the name flagged.
        - A split makes the same number of this design's own reads with 10 and with 1,000 shipped units.

### `[ ]` **4.10 Two sessions and a landing on one document** — validate exit criterion at segment scope

- _Goal:_ The phase's exit criterion holds with the built CLI, over a state remote and two sessions.

    - Run `arc check segment`, and record the scenario and its result.

## **Phase 5:** The personal document and history

_Purpose:_ Give each person an order of their own, and show how any item came to be where it is. The phase starts once
this branch holds the question that ARC asks before it publishes a person's records (#1684).

_Mode:_ `slice` through Phase 6 — closes on both documents kept, shown, housekept and explained, with this repository's
own order in one of them.

### `[ ]` **5.1 Store a person's document — D1.1, D3.1, D3.4**

- _Goal:_ A person can keep an order of their own in their own file, that nobody else can edit from a checkout of
  theirs.

    - `[ ]` **5.1.a Take in the publishing change first**
        - Merge `main`, unless this branch already holds #1684, and hold § D3.4 against what it does before writing any
          code. If they differ, the spec is corrected first.

    - `[ ]` **5.1.b The second kind**
        - `user-vector/direction` and its conflict record take the ref `refs/arc/user/<id>/direction`, outside the state
          token, and are registered as 2.1.a registers the project's. The test of 2.1.b over every registered family
          now covers it.
        - `readProjectionEditRights` gives it to its owner alone. It gets a layout address at
          `.arc/user/<identity>/DIRECTION.USER.md`. The Markdown checks leave it out, as they do that person's other
          files (`isMarkdownPathExcluded`).
        - Every check that limits or refuses `personal` or `claims` records by name asks the family's `scope` in
          `FAMILY_REGISTRY` instead, so it covers this one. A test opens one of its conflicts by token with no identity
          set, is told to set one, does so and reads the conflict.
        - The checkout's own record of what it holds takes the second tip, and a save or a refresh of one document
          leaves the other alone.
        - The template's title and note are those of § D1.2.

### `[ ]` **5.2 Publish it with its owner's other records — D3.4, D3.5**

- _Goal:_ A person's order goes where and when their other records go, never sooner or elsewhere, and an older build
  neither fetches it nor moves it.

    - Build `test-first` (one behavior at a time):
        - `publishableRef` admits it for its owner and for nobody else, and both fetch lists ask for it
        - with no answer yet, an ordinary sync and the sync after a first pull each ask and leave it unpublished until
          the person answers `publish`, also when it is their only change. The list of families that the question covers
          gains it (`personalFamilyRefs`, `personalRefFamily`)
        - `keep` holds it, where no one can be asked it is held too, and project state still publishes in both. What ARC
          asks about and says it held back names it (`personalRecords`, `PersonalHeldSchema`, `formatPersonalHeld`)
        - a move that copies the state to another remote sends nothing of it until the person confirms
          (`confirmPersonalMove`)
        - once the owner's answer is `publish`, it goes with their other records: the first time, at a later sync, and
          when the state remote moves
        - the rows of 2.6 hold for it, with the stand-in and with the real build, and with a remote that an older build
          moved among them

### `[ ]` **5.3 Show it to its owner — D4.4, D5.4**

- _Goal:_ A person sees their own order where they work, and it never appears in what they share.

    - `arc direction --personal` prints it. `arc direction check` answers as before, since it looks at names alone.
    - Build `test-first` (one behavior at a time):
        - a session on a unit that the person's document names prints a second line for that entry, with or without a
          project document beside it
        - the short list takes the person's units first and then the project's, three in all
        - `arc status --project` shows nothing of it, in text or in `--json`
        - one document that can't be read leaves the other's line in place

### `[ ]` **5.4 Change it by command and by ARC's own acts — D5.1, D5.2, D5.3, D5.5, D5.7, D6.1**

- _Goal:_ Everything Phase 4 built works on a person's own document, and nothing it does leaves a trace that others can
  read.

    - `[ ]` **5.4.a The commands**
        - `personal-direction` works in each entry command, and `confirm` takes `--personal`. Each message about this
          document names a command that acts on it, and the test of 4.6 covers them.
        - `tidy` does both documents, each with its own result. Run again after one could not be written, it finishes
          the other.
        - A removal from the project's document can't name an entry of a person's document or inbox as the one that
          stays (`kept-private`), and gives the remedy of 4.3.b.

    - `[ ]` **5.4.b A landing, a rename and a split**
        - Each also changes the document of the person who acted, and no other person's.
        - A test runs each with a personal entry that names the unit. It searches every shared ref and every commit
          message on one, and finds nothing of the entry. What was not updated is said on screen alone.
        - One document in conflict does not hold up the other.

    - `[ ]` **5.4.c What two documents cost**
        - The counts of 3.8 and of 4.7 to 4.9 hold with a personal document beside the project's.

### `[ ]` **5.5 Read what each version was made from — D7.2**

- _Goal:_ A reader of a record's history can say which versions each one was made from, and where two copies parted.

    - A read can also ask for each version's own commit and those it was made from, and for one made from two copies the
      version they parted from, or that there is none. That read leaves out nothing that another version names. Every
      other reader gets what it gets now (`historyDetails`).
    - Build `test-first` (one behavior at a time):
        - a version made from one other names it, and one a sync made from two copies names both and where they parted
        - two copies that each began the document parted from none, and a failed read is not taken for that
          (`syncRefMergeBase`)
        - a merge that changed nothing is there when a later version was made from it
        - the search for a stale file's base still stops as early as it did

### `[ ]` **5.6 Print an item's history — D7.2**

- _Goal:_ Anyone can see how an item came to be where it is, and what an entry said before it left, each change once and
  under the person who made it.

    - `[ ]` **5.6.a What one version changed**
        - Build `test-first` (one behavior at a time):
            - an item added, removed, moved, or changed in its text or one field, with the text before and after
            - what moved is decided by the longest runs of 1.4.a. When several are equally long, an item counts as moved
              unless all of them hold it, so two swapped neighbors both show
            - a removal by command shows its kind and reason
            - the same text coming back later is a change of its own

    - `[ ]` **5.6.b What a sync settled**
        - A version made from two copies is compared with what the merge gives for them and the version they parted
          from, or an empty document when there is none. The published copy, which is the version's second parent, is
          the current one, as it was in the sync (`prepareSyncMerge`, `reconcileSyncRecords`).
        - Build `test-first` (one behavior at a time):
            - a sync that only joins two copies reports nothing, also when each copy began the document on its own
            - one that leaves a conflict open reports nothing, and a later settlement that changes the text is reported
              once, under the person who made it
            - one that settled a conflict reports that alone
            - a save from a stale file reports what it brought, against the version it was written over

    - `[ ]` **5.6.c The command**
        - `arc direction history` covers the document, or one item by ID, newest first, with `--personal` and `--json`.
          It finds an item that has left. It is registered in every place `arc direction` is, with every result and
          refusal in `--json`.

## **Phase 6:** Housekeeping, shipped text and this repository's order

_Purpose:_ Put the document to use: the step that keeps it true, the text that teaches it, the record of why it is built
this way, and the first real order.

_Exit criterion:_ In a copy of this repository whose two documents each hold a delivered entry, a former name and an
outcome with nothing under it, one housekeeping run removes the first, repairs the second and asks a person once about
the third. A run over this repository's own order then leaves nothing in it that the records settle.

### `[ ]` **6.1 Housekeeping's third step — D7.1**

- _Goal:_ Housekeeping clears what has shipped and repairs what the records settle without asking, and asks once about
  everything else.

    - `[ ]` **6.1.a The step**
        - `drain-inbox.md` gains it after the review of the project inbox, for the project's document and the person's
          own, and skips one that does not exist or holds no item. It makes each edit that `arc direction check`
          returns, then runs `arc direction tidy`, then puts the flags that are left in one ask with a recommendation
          for each.
        - It asks whether the order still holds when `arc direction --json` says it is due, and confirms with the
          version it showed. When that refuses, it shows the order again.
        - The workflow's own opening, the skill's and the close's report say what the step adds.

    - `[ ]` **6.1.b The step, run**
        - The test that runs the workflow's requests against the CLI (`inbox-workflow-requests.e2e.test.ts`) covers each
          command and request the step shows, a refused confirmation and the one that follows it among them.

### `[ ]` **6.2 The shipped text that says where an order lives — D7.3**

- _Goal:_ Every shipped text that tells a reader where a project's order is, or how to choose from it, names the
  document.

    - `[ ]` **6.2.a The texts that teach it**
        - `strategy-planning-module.md` gets its table row and a section on what the document holds.
          `strategy-state-storage.md` and `strategy-file-classification.md` get its place, its ref and its name.
          `strategy-team-coordination.md` gets who may change it, and `session-init.md` its two surfaces.
        - `QUICK-REFERENCE.template.md` gets the commands.
        - `discover-next-work.md` says to read the block that opens `arc status --project` for the order, and to propose
          from it. ARC still ranks nothing.

    - `[ ]` **6.2.b Nothing left that contradicts it**
        - A search of the shipped files for text that sends a reader to a hand-kept order, or says ARC has none, comes
          back empty. Edits go to the package's copy and reach `.arc/` by the package sync.

### `[ ]` **6.3 The decision record and the storage records**

- _Goal:_ Someone who later asks why the order has no ranks, or why its refs are outside the state token, finds the
  answer and what was set aside.

- **Additional Context:** `strategy-adr-methodology.md`

    - `[ ]` **6.3.a "Keep direction as an authored order"**
        - It records the decisions that the spec's § Decision records lists, together, with their alternatives, and
          reads without the spec. Its number is taken when the file is written, after a fetch.

    - `[ ]` **6.3.b The principle it departs from**
        - Principle 7 of `strategy-storage-evolution.md` gains the case of a list whose order is its positions, and
          points to the record.

    - `[ ]` **6.3.c The storage-coupling register**
        - `cohort-state-storage.md` gains the five rows that the spec names. The older row about these two documents
          still expects a role gate or a check at the store. It is rewritten to say what was built.

### `[ ]` **6.4 This repository's order — D7.4**

- _Goal:_ This repository's order and its reasons are read, changed and confirmed in ARC, and the hand-kept order is no
  longer edited.

- **Additional Context:** `notes-goal-aware-direction.md` § What the mock showed, for moving this repository's order

    - The outcomes, entries and reasons are prepared in the document's shape, with every `Work` name one that fits an
      open unit. The order is re-sorted, and the maintainer confirms it before the save, since the save marks it as
      confirmed that day.
    - `arc status --project`, a session start on a named unit and `arc save` then run in this repository, once with this
      branch's build and once from a checkout on `main`'s.

### `[ ]` **6.5 Housekeeping over both documents** — validate exit criterion at segment scope

- _Goal:_ The segment's exit criterion holds in a prepared copy, and then on this repository's own order.

    - The copy is a disposable clone with a store of its own. Its entries are written after the landing and the rename
      they need, since ARC would otherwise have updated them already. One former name belongs to a unit that has
      shipped, so its repair is followed by the entry's removal in the same run.
    - Run `arc check segment`, and record both runs and their results. The maintainer answers what each run asks, which
      is one ask in the copy and may be none after it.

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

- `[ ]` All quality gates pass (tests, linting, type checking)

- `[ ]` Ready for integration

---
