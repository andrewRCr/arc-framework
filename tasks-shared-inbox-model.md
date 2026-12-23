# Task List: Shared-Inbox Model

- **Design:** `spec-shared-inbox-model.md`

---

## **Phase 1:** Checked writes, entry fields and shared reads

_Purpose:_ Settle everything the inbox commands stand on before any command changes: when the store compares what a
decision was read from, the one way a command goes again or refuses, the entry fields and dates, a removal's record, and
the two reads that say what is in flight and what is open.

_Mode:_ `layer` — closes on a settled base that every later command uses without changing it.

_Exit criterion:_ A write whose observation is out of date refuses without reading its list's saved versions. The
runner, the fields, a removal's record and both reads pass their tests against the ref store, and no command's behavior
has changed yet apart from what an entry keeps when it moves.

### `[ ]` **1.1 The store compares observations before it prepares a write — D1.1**

- _Goal:_ A write decided from an out-of-date record refuses for the price of comparing versions, and never reads that
  list's saved versions first.

- _Context:_ `commitRefWrites` prepares the write before `checkRefWrites` compares. Preparing a write at an older
  version merges it (`mergeRefMutation`), which reads every saved version of the list (`readRefHistoryDetails`).

    - Run `checkRefObservations` at the start of every attempt, against the refs that attempt captured, and keep the
      comparison inside the write. Both give the same refusal, which lists the records that changed.
    - For a record the project owns, read only the registry's identity when comparing. `captureRefPointViewState` loads
      the whole registry, which gains a file for every unit abandoned or split up, and reads the identity alone only
      when that fails.
    - Build `test-first` (one behavior at a time):
        - a batch with an out-of-date observation refuses with `version-conflict`, names the record, and reads no saved
          version of the list
        - the same holds when the batch also writes that record at the older version
        - a list observed as absent, which another session has since created, refuses
        - a record whose open conflicts changed while its version did not refuses
        - a change that lands after the first comparison is still caught before the write lands
        - comparing a project record reads the same number of objects in a project with many more retired units
        - a batch with no observation still merges an older write
        - callers that observe records today, such as `applyTransform` and the lifecycle writes, get the refusals they
          get now

### `[ ]` **1.2 One runner for a decision: check, go again, refuse — D1.1, D1.2**

- _Goal:_ A command goes again when only the records around its entry changed. When the entry itself changed, it leaves
  the entry alone and gives a code the caller can act on.

- _Approach:_ Follow `mutatePersonalRecord`: read, judge, plan and write, up to three attempts in all.

    - `[ ]` **1.2.a Interleave two sessions at the store's write boundary**
        - Add a test helper over the ref store that lets another session write between a command's check and its write,
          on the first attempt or on every one.
        - Give it a switch that takes the observations out of the batch. The test of a refusal runs both ways, and must
          fail without them wherever the store alone would merge the older write. A refusal made before the write, and a
          first write that the store refuses by itself, pass either way. A race that goes again may land without them
          too, because the store can merge the older write, so its test shows that the command read its lists again and
          that the store merged nothing.
        - Have `createInboxHarness` use the production `Queue` grammar in place of the one `createReferenceFixture`
          declares.

    - `[ ]` **1.2.b Read, judge and write, up to three times**
        - A command supplies how to read its records, how to judge each entry, and how to plan the write. The runner
          observes every record that was read and writes once for all the entries that pass.
        - Build `test-first` (one behavior at a time):
            - an unrelated capture that lands after the check makes the command go again, and it lands
            - an entry that changed is left, with the version found
            - after a third failure the command says that the records kept changing and that nothing was written
            - entries that pass are written together, and those that fail are named
            - a list that does not exist yet is observed as absent
            - the project inbox before its first entry is not observed; when another session creates it first, the write
              refuses and the command goes again

    - `[ ]` **1.2.c Say why an entry was left**
        - One result shape gives the code, the reason, the remedy and, where they apply, the version found, the new home
          or the Errand's name.
        - The codes are `changed-entry`, `entry-gone`, `entry-held`, `entry-in-flight`, `entry-queued`, `entry-moved`,
          `entry-conflicted` and, for a removal, `kept-gone`.
        - `entry-gone` names the new home when a receipt records one, and otherwise says that the home is not known.

### `[ ]` **1.3 Entry fields and the two dates — D2.2, D3.1**

- _Goal:_ An entry keeps its labels, who captured it and when, through every move, return and late edit.

- _Note:_ `mover.test.ts` and `errand-return.test.ts` expect a move and a return to restamp `Created`. Those
  expectations change with the design.

    - `[ ]` **1.3.a Five fields in the entry grammar**
        - Add `Kind`, `Area`, `Waits on`, `Captured by` and `Reviewed` to `ENTRY_FIELDS` and `ENTRY_FIELD_GRAMMAR`.
          Personal inboxes, descriptions and the project inbox keep all five. An inbound list keeps `Captured by` and
          `Reviewed` (`PERSONAL_FIELDS`, `ENTRY_CONFIGS`).
        - Read `Waits on` as one line with its backticks kept, joined when it wraps as `Shapes` is (`PROSE_FIELD_LINE`),
          and write it back with no backticks added (`fieldBullet`).
        - Accept any one-line value that is not empty, unknown kinds and areas included. The other four are read in
          backticks and hold none themselves.
        - Replace or remove a field in every spelling the reader accepts. `writeEntryFields` misses one typed without
          its bullet and one whose value is on the next line.
        - Build `test-first` (one behavior at a time):
            - each field survives a read and a write on every list that keeps it, and is dropped on a move to one that
              does not
            - a wait that is one name, that mixes names and words, that has nothing in backticks, or that wraps onto a
              second line reads whole and moves whole
            - a hand-written `_Kind:_` without backticks reads as absent, and its line stays in the text
            - an empty value, a value over two lines, and a backtick in one of the four are refused with the field's
              rule
            - an entry that carries `Hold` still reads
            - a field typed without its bullet, or with its value on the next line, is replaced and is removed

    - `[ ]` **1.3.b Dates and the capturer survive a move**
        - `entryForDestination` sets `Created` only on an entry that has none. `preserveCreated` then has no use and
          goes.
        - Set `Captured by` when an entry first leaves a personal inbox, to that inbox's person, or when it is added
          anywhere else, to whoever adds it. Nothing changes it afterwards.
        - Build `test-first` (one behavior at a time):
            - a move between each pair of lists keeps `Created`, `Captured by` and `Reviewed`
            - an abandoned Errand's entry returns with all three
            - a late edit carried over an entry keeps the fields of the entry at its new home (`replacementProse`)
            - a late edit that joins as a new entry keeps its own dates

    - `[ ]` **1.3.c Age counts from the last answer**
        - Add one reading of an entry's date: `Reviewed` when it is a calendar date, and otherwise `Created`.
        - Use it in `inboundPendingFigures`, so that `inbound.retriage_after_days` counts the same way.
          `setAsidePending` passes on `Reviewed` beside `Created`, so that a malformed entry counts the same.

### `[ ]` **1.4 A removal's record on its commit — D1.7**

- _Goal:_ A removal's commit says who removed which entry and why, whatever the size of the set or the characters in a
  title.

- _Note:_ `review-orchestration-right-sizing` adds another field to `CallerProvenanceSchema` and its trailers. Expect to
  merge with it.

    - `CallerProvenanceSchema` gains `removals`: for each entry its list, ID, title, kind, reason, the entry that stays
      if there is one, who captured it and who removed it. The kind is `declined`, `folded`, `duplicate` or `done`. The
      reason is one line of at most 300 characters.
    - Write it as one JSON trailer and read it back with `parseStoreCommitProvenance`.
    - Send the commit message to Git on standard input. `commitRefTreeOid` passes it as an argument today. Use the
      `input` option of the same `exec` call, because the wrappers in `ref/repository-context.ts` recognize
      `commit-tree` there, to supply the committer and to explain a missing Git identity.
    - Build `test-first` (one behavior at a time):
        - one removal and several read back as written, with quotes, a colon and non-Latin text in a title
        - a set large enough to pass Windows' limit on a command line is written and read back
        - a reason over 300 characters or over two lines is refused
        - a commit without `removals`, and one with a trailer the parser does not know, still parse
        - every other verb's commit message is the same as before

### `[ ]` **1.5 The entry a partial Errand holds in this clone — D1.5**

- _Goal:_ A command run in any worktree can tell which entry a partial Errand holds in this clone, from one small file.

    - Read the primary checkout's marker (`readWorktreeMarker`). Return the entry and the Errand's name, nothing, or
      that the marker or the checkout cannot be read and why.
    - Find the primary checkout from Git's own directory files (`readGitDirectories`). When they do not lead to one, ask
      `git worktree list` once. A bare repository has no primary checkout, so nothing is held. Otherwise report that the
      primary checkout cannot be found: from a linked worktree, Git lists a separate Git directory in the checkout's
      place. `store-cli-counts.e2e.test.ts` holds `arc inbox project` to an exact number of Git starts, and the view
      reads this marker.
    - An Errand opened before entries had IDs names its entry by title. Return the title, so that triage can match it.
    - Build `test-first` (one behavior at a time):
        - the held entry is found from the primary checkout and from a linked worktree, with no Git start
        - with a separate Git directory it is found from the primary checkout itself, and from a linked worktree the
          checkout is reported as not found
        - in a worktree of a bare repository nothing is held and nothing is reported
        - no marker, a design unit's marker and a full Errand's marker all give nothing
        - a marker that cannot be read is reported, and the caller can go on

### `[ ]` **1.6 One read of all open work — D1.9**

- _Goal:_ A rule can ask which open work a name or an ID belongs to, in one read whose cost does not grow with finished
  work.

    - Add one store read that returns every open design unit, cohort and Errand with its type, current name, former
      names, UID and reference. It reads the metadata files a lookup by name reads (`captureLookupTrees`), and leaves
      the archive refs out before reading, which `selectLookupTips` does not.
    - Every backend gains it, the in-memory one the tests use included. Where state is kept in checkout files it refuses
      as unsupported. The store's wrappers pass on only the methods they name, so add it to each that names
      `lookupSlugs` (`create.ts`, `selection.ts`, `ref/operation-scope.ts`, `projection/with-fan-out.ts`) and to
      `ReadOnlyStore`.
    - Add the partial Errand open in this clone, by the name in the primary checkout's marker.
    - Name each open item that could not be read, so that each caller can decide what that means.
    - Build `test-first` (one behavior at a time):
        - a design unit in each open placement, a cohort, and an Errand that is open, paused or awaiting merge are
          returned
        - a renamed unit is found by its former name
        - a completed or an abandoned item is not returned, and a reopened one is
        - a name that two open items share returns both
        - an item whose metadata file is damaged is named as unread, and the rest are returned
        - the number of objects read is the same in a project with many more finished units

## **Phase 2:** The entry commands

_Purpose:_ Move, add, edit, split and remove entries under the rule from Phase 1, one at a time or as a set. Each task
carries the race cases of the command it changes, and the shipped text that names a command it retires. Here and in
later phases, a task that adds a command or an option also adds its help and its lines in `QUICK-REFERENCE`, in the
package template and this repository's copy: `command-surface-documentation.test.ts` checks one against the other.

_Mode:_ `slice` through Phase 3 — closes on a triage, captures and Errand starts running together in one clone.

### `[ ]` **2.1 A move checks what it was decided from — D1.1, D1.2, D1.5, D1.6, D1.10**

- _Goal:_ A move lands only while its entry is as the mover saw it and may still leave, and an unrelated change to
  either list never stops it.

- _Note:_ `routing-workflow-contract.test.ts` runs commands as well as reading shipped text. Change each case with the
  task that changes the command it runs or the text it reads, from this one on. Task 2.5.c changes text that two of them
  read.

    - `[ ]` **2.1.a Check both ends of a move**
        - `routeEntry` runs on the runner. It observes both lists, the primary record of a design unit or Errand at
          either end and, for a personal entry, the mover's queue.
        - The observation replaces the write of the primary record that `bindPrimaryAuthority` makes today as a guard.
        - Every attempt judges again whether the move is allowed.
        - `mayRemoveEntry` gains the rule that only an Errand's owner takes an entry out of its description.
        - Build `test-first` (one behavior at a time):
            - an unrelated capture lands after the check: the move goes again and lands
            - the same entry is moved elsewhere after the check: the move refuses, and names the new home when a receipt
              records it
            - another session queues a personal entry after the listing: the move refuses, and the entry and the queue
              are unchanged
            - the queue changes in another way: the move goes again and lands
            - someone starts the entry before a fold moves it: the move refuses, before any text is copied
            - the destination stops taking entries after the check: the move refuses
            - an entry in flight in this clone is left, and its Errand is named
            - someone other than its owner tries to route an entry out of an open Errand: the move refuses

    - `[ ]` **2.1.b A late edit names the copy it replaces**
        - A move that would replace the copy at the entry's new home takes `--home-version`. Without it the move refuses
          and gives that copy's version.
        - A held entry may be moved only into the Errand that holds it. `mayReplaceEntry` still decides who may replace
          a copy, and any other edit joins as a new entry that cites the original.
        - Leave an entry that the listing marks as edited after it moved (`entry-moved`), and name the place that its
          latest receipt here says it went. It can only be carried to the copy there, or removed. When no copy is there,
          the remedy says to add the edit as a new entry and remove this one. The runner judges this for every command
          that starts, links, queues or moves an entry. An open Errand in that place gives `entry-held`, as above.
        - When such an entry is also in the mover's queue, the remedy that the queue's offer prints says to take it off
          the queue before carrying the edit.
        - Build `test-first` (one behavior at a time):
            - the copy changes after the comparison: the move refuses with the version found
            - the edit replaces the copy at the version given
            - a late edit of a held entry is carried into its Errand, and a move of it anywhere else refuses
            - an edit brought an entry back after it moved: it is carried to the copy where it went, and a move of it
              anywhere else is left with `entry-moved`
            - the copy has gone on from there: the move is left, and following its remedy keeps the edit as a new entry
            - the entry went to another person's personal inbox: everyone else's move of it is left, and names that
              inbox
            - the place it went to has ended: it moves as any other entry does

    - `[ ]` **2.1.c Labels, the opening sentence and the decision in the same move**
        - Add `--kind`, `--area`, `--waits-on`, `--shapes`, `--opening` and `--decided` to `arc route`, written with the
          move.
        - `--opening` puts its sentence before the entry's text. `--decided` writes today's local date as `Reviewed`,
          and nothing else does.
        - Refuse an option for a field the destination does not keep, and name the fields it keeps.
        - Read each changed list back before writing. Leave the entry (`invalid-text`) when a text or a value opens a
          comment and never closes it, or when the list would not hold just what was asked for, with every other entry
          as it was. When an entry already in the list is the cause, name it. Every later command that writes an entry
          uses the same check.
        - A move whose entry is already at the destination counts as done only when the entry there has everything the
          move asked for. Otherwise it is left as `entry-gone`, with that home.
        - Build `test-first` (one behavior at a time):
            - each option lands with the move, and `--decided` alone dates the entry
            - a wait and an opening sentence that leave a comment open, in backticks too, are each refused, and both
              lists are unchanged; a closed comment is accepted
            - the destination already holds an entry that leaves a comment open: the move refuses and names that entry
            - a request repeated as it was counts as done, and one that asks for other labels is left with the entry's
              home

### `[ ]` **2.2 An added entry gets a new ID, and old receipts go — D1.10, D3.5**

- _Goal:_ An added entry can never pass for a copy of another, and the receipts a list keeps are bounded by recent moves
  and open entries.

- _Note:_ `route.test.ts` expects an added entry to write a receipt and keep its ID, and tests such as
  `source-binding.test.ts` add entries that way to set up known IDs. The second kind should seed the list directly.

    - `[ ]` **2.2.a An added entry always gets a new ID**
        - `prepareInsert` draws a new ID even when the text brings one, and writes no receipt.
        - Drop `Hold`, `Reviewed`, `Captured by` and `Created` from the text, and set that day's `Created`. Task 1.3.b
          says who `Captured by` names. `--decided` dates the entry.
        - Remedies that say to remove `_Id:_` before inserting a copy no longer need to (`idClash`,
          `returnToDestination`).
        - Build `test-first` (one behavior at a time):
            - text that brings an ID gets a new one, and the original can still be found where it is
            - the same text added twice makes two entries
            - an old entry's text, added to either inbox, brings none of its dates, its capturer or its `Hold`
            - a text that leaves a comment open is refused, and nothing is added
            - an added entry reads, moves, starts and returns as one with a receipt does

    - `[ ]` **2.2.b Each move deletes the receipts nothing needs**
        - Delete a receipt that is more than 30 days old, when its entry is in neither the project inbox nor the mover's
          own inbox and its latest receipt does not name an open Errand. Do it in the move's own write, and only in the
          inbox groups that write touches. A start, a link and an abandon move entries through `prepareEntryMove` too,
          so they do the same.
        - Ask the open-work read once for a whole request, and only when some receipt is old enough.
        - Build `test-first` (one behavior at a time):
            - an old receipt of a closed entry goes, and one just under 30 days stays
            - every receipt of an entry still in either inbox stays, however old
            - an old receipt of a still-open Errand stays, and goes once the Errand has ended
            - a second move on the same day deletes nothing more
            - a start and an abandon delete old receipts as a move does
            - another session deleted the same receipt first: the move goes again and lands
            - some open work cannot be read: nothing is deleted, and the move lands
            - two clones that each deleted receipts sync cleanly

### `[ ]` **2.3 Several moves in one request — D1.2, D1.6, D1.10**

- _Goal:_ A triage's moves land in one write, and an entry that changed stays behind without stopping the rest.

    - `arc route --file <file>` takes a JSON request, and `-` reads standard input. Each entry gives its source,
      version, destination and section, with the options of a single move, `--home-version` included.
    - Plan every move over one reading of each list, so that several moves to one list become one change to it.
    - The result names each entry with its outcome and, for one that was left, its code, reason, remedy and any version
      found. The exit code is nonzero when any entry was left. An entry that is `already-home` counts as done or is left
      by the rule for one move.
    - Build `test-first` (one behavior at a time):
        - a set where one entry changed moves the others and names that one
        - a request that names one entry twice refuses, and nothing is written
        - two entries that would bring one ID to one list both fail with `id-clash`
        - one list can be the source of some moves and the destination of others
        - a set that would take a list past its size cap writes nothing

### `[ ]` **2.4 Edit and split an entry where it is — D1.6, D1.10**

- _Goal:_ A person's answer, a correction or the text of a duplicate lands by command, on the entry as it was when they
  saw it.

    - `[ ]` **2.4.a Change an entry's labels**
        - `arc entry edit <id> --in <list> --expected-version <v>` takes the options of 2.1.c and `--clear <field>`.
          `--file` takes several entries.
        - The result gives each changed entry's new version. `--clear` takes any field a person sets, `Hold` included.
          It never takes the ID, `Created`, `Captured by` or `Reviewed`.
        - Follow the right to edit the list's file (`readProjectionEditRights`). Tell anyone else to ask the owner, or
          to move the entry out first where a move is allowed.
        - Build `test-first` (one behavior at a time):
            - an entry that changed is left, with the version found
            - an unrelated capture lands after the check: the edit goes again and lands
            - an entry in flight in this clone is left, and its Errand is named
            - a change of labels leaves `Reviewed` alone, and `--decided` dates it
            - each kind of list accepts the people who may edit its file and refuses the rest
            - in a set, only the entries that fail are left

    - `[ ]` **2.4.b Replace an entry's text, for a merge**
        - `--text <file>` replaces everything below the fields. In a set it is a field of each entry. With `--opening`,
          the sentence goes before the new text.
        - The check in 2.1.c leaves the entry (`invalid-text`) unless the list reads back with exactly that text, and
          with every heading, field and other entry unchanged.
        - Build `test-first` (one behavior at a time):
            - the text is replaced, and the heading, the ID, the fields and the `Routed from` line keep their bytes
            - the entry that stays changes after the two were compared: the edit refuses with the version found, and
              neither entry is removed
            - an empty text is refused, and so is one with a field line, a heading, a `---` line or a comment that is
              never closed. The list is unchanged each time
            - a text that names a field in the middle of a sentence is accepted
            - in a set, a text that is refused leaves only its own entry

    - `[ ]` **2.4.c Split an entry in one write**
        - `arc entry split <id> --in <list> --expected-version <v> --file <file>` replaces one entry with the parts,
          given as Markdown entries.
        - The original ID stays on the part that carries it, or on the first when none does. The others get new IDs.
          Every part keeps `Created`, `Captured by` and `Reviewed`.
        - Build `test-first` (one behavior at a time):
            - all parts land in one write, with the IDs and dates above
            - an entry that changed or is in flight is not split, and nothing is written
            - one part that cannot be read, or that leaves a comment open, refuses the whole split
            - each kind of list accepts the people who may edit its file and refuses the rest

### `[ ]` **2.5 Remove an entry with a reason, and find it later — D1.6, D1.7, D1.10**

- _Goal:_ Every removal by command, from any of the three kinds of list, has a reason that the entry's ID finds later.

- _Note:_ `removal.test.ts` expects a changed entry to be reported without a refusal. That changes with the design.

    - `[ ]` **2.5.a Remove with a kind and a reason**
        - `arc entry remove <id> --from <list> --expected-version <v> --as <kind> --reason <text>` runs on the runner.
          `--file` takes several entries from one list, and refuses a request that names two lists.
        - It observes the list, the primary record of the unit it belongs to and, for a personal entry, the remover's
          queue. `mayRemoveEntry` decides who may remove.
        - A removal as `duplicate` names the entry that stays with `--kept <list>:<id>` and `--kept-version <v>`, and so
          does one as `folded` when the text went into another entry. It observes that entry's list too. It refuses when
          that entry changed (`changed-entry`), and when it is not there or will not be once the request is done
          (`kept-gone`).
        - A partial Errand's close removes its entry as `done`, with the Errand's name as the reason. It is the one
          writer that may touch an entry in flight, and it keeps an entry that changed, as today
          (`removePartialOrigin`).
        - Build `test-first` (one behavior at a time):
            - the entry is edited after the check: the removal refuses with the version found
            - someone else starts the design unit meanwhile: the removal refuses
            - another session sent a folded entry on: the removal refuses, and gives the new home when a receipt records
              it
            - someone started the other entry of a merge: the removal refuses and names the Errand
            - two sessions each keep the entry the other removes: the first lands, and the second refuses and names the
              entry that has gone
            - one set removes two entries that each name the other as staying: both are left
            - the entry that stays changed after the two were compared: the removal refuses with the version found, and
              a merge lands at the version its edit gave
            - the entry that stays is in an Errand that closes meanwhile: the removal lands; in one that is abandoned,
              it refuses
            - `duplicate` without `--kept` or its version is refused
            - a queued personal entry is left until it is off the queue
            - an unrelated capture lands after the check: the removal goes again and lands
            - a partial close records `done` and its Errand

    - `[ ]` **2.5.b Find past removals**
        - `arc entry removals <id>...` or `--since <date>` searches the store's history once for everything it is asked.
          Make the search a store read of its own, on every backend and through the same wrappers as the open-work read,
          because `history` reads every version of one record.
        - It covers the project inbox, every design unit's list and the reader's own personal inbox. It never reads
          another person's.
        - Offer the same search limited to the project inbox and the reader's own inbox over a given period, for the
          triage and review reads.
        - Build `test-first` (one behavior at a time):
            - a removal from each kind of list is found by ID, with its list, title, kind, reason, date and people, and
              the entry that stayed
            - one ID used in two lists returns both
            - a removal from a unit that has since been renamed or ended is found
            - another person's removals are never shown
            - when an ended unit's history is not in this clone, the result says so
            - an entry deleted by hand gives no reason, and the search says nothing false about it

    - `[ ]` **2.5.c Retire `arc user inbox-remove`**
        - Remove the command, its handler, its input schema, its help and the messages that print it
          (`inboxRemoveByIdStep`), and move its tests to `arc entry remove`. Where state is kept in checkout files it
          only refuses today, so nothing is lost there.
        - Name `arc entry remove` in its place, at the steps that name the old command in `create-spec.md`,
          `activate-design-unit.md`, `verify-design-unit.md` and `route-discovered-work.md`. Change only the command
          here; Phase 5 rewrites the steps.

## **Phase 3:** The queue and Errand starts

_Purpose:_ Hold a queue set and every Errand command that touches an entry to the same rule, then give triage the one
read it plans from. The Errand commands share the files that open, link, abandon and close an Errand, so they are
changed together.

_Exit criterion:_ In one clone, a triage, captures and Errand starts run at the same time under full protection, and
every entry ends in exactly one place with its text whole. Every case in the design's race table passes, apart from the
next offer that a close prints and the report of a fold or a merge that stops, which later phases build. The test of a
refusal fails without the observation wherever the store alone would merge the older write.

### `[ ]` **3.1 A queue set refuses a changed queue and settles conflicts by name — D1.3, D1.10**

- _Goal:_ A person's queue is replaced only by someone who saw it as it is, conflicts included.

- _Note:_ `queue.test.ts` expects two independent reorders to both apply, and any set to settle every conflict. Both
  expectations change with the design.

    - `[ ]` **3.1.a Refuse a queue that changed, at the moment of the write**
        - `setErrandQueue` observes the queue at the version it was listed at, and the inbox of each entry that joins.
        - A member that joins carries its entry's version, as a new field of the request. A member already there needs
          none, and stays even when its entry has changed or gone.
        - When any entry that joins fails, the set refuses, names each one and changes nothing.
        - Build `test-first` (one behavior at a time):
            - another session changed the queue since the listing: the set refuses
            - a repair or another set lands after the check: the set refuses and does not go again
            - an entry that joins was changed, moved or started, is in flight here, or came back after it moved: the set
              refuses and names it
            - an unrelated capture lands in an inbox after the check: the set goes again and lands

    - `[ ]` **3.1.b Show conflicts and settle them by name**
        - The listing gains `conflicts`. Each gives its conflict record's key as `id`, the entry it is about, and both
          versions with their inbox, title and rank. One that is not about a single member names no entry and gives both
          texts.
        - The request gains `settles`. A set refuses with `queue-conflicted` while an open conflict is not named, and
          with `queue-changed` when it names one that is no longer open.
        - Build `test-first` (one behavior at a time):
            - a conflict is recorded after the listing: the set refuses
            - a conflict is open and not named: the set refuses and lists it
            - a set that names every open conflict lands and settles them
            - a conflict about the whole queue, left by a sync with a damaged one, is listed with both texts, and a set
              that names it settles it
            - a conflict record that cannot be read is listed with its reason and remedy, and blocks a set until
              repaired
            - a conflict record too damaged to say what it is about: the listing and the set give the store's refusal,
              and work again once it is repaired

    - `[ ]` **3.1.c Repair a damaged queue**
        - The refusal and the repair stay as they are, and the refusal also lists any conflicts. In a repair every
          member joins and carries its version.
        - Build `test-first` (one behavior at a time):
            - a damaged queue is repaired by following the refusal as printed
            - a queue that is damaged and in conflict is repaired by naming the conflicts the refusal listed

### `[ ]` **3.2 A full start is held to the entry it was given — D1.1, D1.4, D1.5, D1.10**

- _Goal:_ A start takes the entry that the person or the queue's offer was looking at, or says what changed.

- _Note:_ `review-orchestration-right-sizing` also changes `handlers/errand.ts`, `open.ts`, `open-runtime.ts`,
  `store-runtime.ts` and the partial close. Read those files as they are on `main` before starting this task or the next
  three.

    - `[ ]` **3.2.a Plan the entry's part again when a start goes again**
        - The open handler plans the entry's writes before `applyTransform` runs. Let that transaction plan them again,
          so that a retry repeats no branch or checkout step. Every attempt keeps the Errand's ID that the first plan
          drew, because the branch is named from it (`planOpenOwnerUid`).
        - Observe the entry's inbox and the queue.
        - The start takes its own member off the queue, even when it was re-ranked since. When that member is in
          conflict it settles each conflict about it, and leaves every other member and conflict alone.
        - Build `test-first` (one behavior at a time):
            - an unrelated capture lands after the check: the start goes again and opens, with one ID on its branch, its
              record and its description
            - the entry changes after the start read it: the start refuses with the version found
            - another session started the entry and that Errand is open: the start refuses and names it
            - that Errand has closed: the start refuses, because the entry has gone
            - that Errand was abandoned and the entry returned unchanged: the start opens
            - an edit brought the entry back after it went to the project inbox, to another person's inbox or into an
              open Errand: a start of it refuses and names that place, whether or not the other copy has been started
            - a member in conflict is started by name: its conflict is settled and the others stay

    - `[ ]` **3.2.b Hand on the offer's version, and work the offer out again**
        - `arc errand next`, the session agenda and the next offer a close prints give the entry's version beside its
          key. `arc errand open` takes it as `--expected-version`, with `--from-offer`, which needs both the version and
          the entry. The offer's schemas are in `errand/terminal-result.ts`, `errand/operation-result.ts` and
          `commands/errand-next.ts`; an offer from state kept in checkout files has no version.
        - After its pull, and on every attempt, a start from an offer works the offer out again. It goes ahead only
          while the offer names the same entry, and otherwise refuses with `offer-changed` and names the current one.
        - `--expected-version` alone serves a caller that has a listing. With neither, the start reads the entry then
          and holds it to that version.
        - Build `test-first` (one behavior at a time):
            - the queue changed and the offer is the same: the start opens
            - the queue changed and the offer is another: the start refuses and names the current offer
            - the pull brings a conflict about that entry: the start refuses and names the current offer
            - an entry started by name opens when it is not the queue's offer

    - `[ ]` **3.2.c Say why a start was refused, in the command's result**
        - `prepareHandlerErrandAdoption` throws a refusal as text, and the handler reports every one as the same general
          error. Give the code, the remedy and any version found in the result of `arc errand open`, printed and as
          JSON, for a refusal before the claim and for one from its transaction. The result's schemas are in
          `errand/operation-result.ts` and `errand/result-common.ts`.
        - Tasks 3.3 and 3.4 give theirs the same way.
        - Build `test-first` (one behavior at a time):
            - each refusal of a start, run through the command, gives its code: `changed-entry` with the version found,
              `entry-gone` with any new home, `entry-held` and `entry-in-flight` with the Errand, `entry-moved` with the
              place, `entry-conflicted`, and `offer-changed` with the current offer

### `[ ]` **3.3 A partial start checks before it takes the checkout — D1.4, D1.10**

- _Goal:_ Under partial protection a start that has to refuse does so before it takes the checkout, and an Errand that
  has opened stays open.

    - Check the entry, its version and the offer after the pull and before the marker is written. Those checks are
      final.
    - `completePartialQueueDrop` runs on the runner. It takes the Errand's own member off whatever else has changed, and
      never refuses with `offer-changed`.
    - Build `test-first` (one behavior at a time):
        - the offer changed: the start refuses, and leaves no marker
        - the queue changes after the Errand opens: the Errand stays open and its own member comes off
        - the entry was not queued when the start began, and is queued while the Errand opens: its member comes off
        - the queue cannot be written: the Errand stays open, and the message says which member to take off

### `[ ]` **3.4 Link, abandon and close follow the same rule — D1.1, D1.3, D1.5, D1.10**

- _Goal:_ Linking, abandoning and closing an Errand each check what they read, and none loses an entry or a late edit.

    - `[ ]` **3.4.a Link an entry to an open Errand**
        - `arc errand link` takes `--expected-version`, or reads the entry then when it is not given, as a start by name
          does. It observes the entry's inbox, the queue, and the Errand's record and description. A refused link gives
          its code, remedy and version in the command's result.
        - Build `test-first` (one behavior at a time):
            - the entry changed: the link refuses with the version found
            - an unrelated capture lands after the check: the link goes again and lands
            - the Errand closes or is abandoned after the check: the link refuses

    - `[ ]` **3.4.b Return the entries of an abandoned Errand**
        - A full abandon observes the description, the inbox each entry returns to and the Errand's record. It dates
          nothing.
        - Build `test-first` (one behavior at a time):
            - a late edit is carried into the Errand that holds the entry, and the abandon then returns the edited text
            - an unrelated capture lands after the check: the abandon goes again and lands
            - a partial abandon whose entry has left the inbox ends and frees the checkout

    - `[ ]` **3.4.c Close a partial Errand**
        - The close observes its entry's inbox and goes again when only that inbox changed. It keeps an entry that
          changed, and still refuses first when the queue cannot be read (`settleStorePartialCapture`).
        - Build `test-first` (one behavior at a time):
            - the entry is edited after the close checked it: the entry stays, the Errand ends and frees the checkout,
              and no removal is recorded
            - an unrelated capture lands after the check: the close goes again, removes the entry and records `done`
              once

### `[ ]` **3.5 What a failed start undoes, keeps and says — D1.4, D1.10**

- _Goal:_ After a failed start a person knows where the entry is and what to do next, and doing it works.

- _Context:_ When the undo itself fails, `rollbackAfterRefusal` and `rollbackAfterFailure` give only the undo's reason,
  and the return's own message sends the person to an abandon that refuses while there is no branch.

    - The entry returns only when the start was fully undone, through the code an abandon uses (`prepareErrandReturn`).
    - Follow each case below as its message says until the Errand runs.
    - Build `test-first` (one behavior at a time):
        - the checkout step fails and is undone: the entry returns, and the message says that it left the queue
        - setup leaves a checkout or a marker behind: the Errand keeps its entry, and the message names what was left
        - an edit brought the entry back to its inbox meanwhile: the Errand keeps its entry, and the message gives both
          reasons. It says to put the first right and open the Errand again by its name alone

### `[ ]` **3.6 The triage read — D1.8**

- _Goal:_ A triage plans from one read that says what it needs about each entry, the queue and the units that entries
  name.

    - `[ ]` **3.6.a Entries, the queue and past removals**
        - `arc inbox personal --triage` returns the undecided entries, the entries set apart with their reasons, and the
          queue with its version and conflicts. It gives facts and no recommendation.
        - Add the setting `inbox.review_after_days`, 90 by default. Follow `inbound.retriage_after_days` through
          `schema.ts`, `validate.ts`, the packaged `arc-config.yml` and the tests that list every setting.
        - The search for past removals covers two of those periods, once for the whole batch.
        - Build `test-first` (one behavior at a time):
            - an undecided entry comes with its version, its fields, whether it carries `Hold`, and its past removals
            - an entry that is queued, in flight, edited after it moved, in conflict or malformed is set apart with that
              reason
            - an entry in flight whose Errand began before entries had IDs is matched by title
            - a queue member whose entry is gone is listed with where the entry went
            - a plain `arc inbox personal` returns and reads what it does today

    - `[ ]` **3.6.b The units that entries name**
        - For each name in a `WU_Target` field, without any `(planned)` or `(provisional)` after it, give every open
          item it fits, with its current name, type and owner. For a design unit add its state and its scope window as
          `projectScopeWindow` gives it without a checkout.
        - Read one record for each unit named, and no checkout.
        - Build `test-first` (one behavior at a time):
            - a unit in the backlog or in planning reads `open`, a paused one does not, and one being integrated reads
              `closed`
            - a unit being built reads as unknown, and the result points to `arc status <slug> --json`
            - a unit named by a former name comes back under its current one
            - a name marked `(planned)` or `(provisional)` finds its unit
            - an ended unit and a name nothing has are both reported as not open
            - `TBD` is not looked up, and a cohort is named as a cohort

### `[ ]` **3.7 A triage while captures and starts run** — validate exit criterion at segment scope

- _Goal:_ Triage, capture and starting work can go on at the same time in one clone, shown by one run of all three.

    - In one clone under full protection, run sets of moves, edits and removals, several captures and several Errand
      starts as separate processes at the same time.
    - Afterwards every entry is in exactly one place with its text whole, and the queue holds what was queued and not
      started.
    - Run the race tests with the observations taken out. Record that the test of each refusal fails wherever the store
      alone would merge the older write.
    - Follow the remedy of every new refusal as it is printed. The command then succeeds, and other entries, members and
      conflicts are as they were.
    - Request `arc check segment`.

## **Phase 4:** What a place means, and choosing from it

_Purpose:_ Make an entry's place, labels and waits say what has been decided about it, and let a person pick work from a
short view of the project inbox.

_Mode:_ `slice` through Phase 5 — closes on one entry carried from capture through triage, choosing, a start and a
review.

### `[ ]` **4.1 Waits, and what is ready — D2.4**

- _Goal:_ "Can this start?" has the same answer wherever an entry is shown, offered or reviewed.

- **Additional Context:** `spec-shared-inbox-model.md` § D2.4, for the two tables this implements.

    - Read each value in backticks as a date, an entry's ID, a slug or something that cannot be checked, in that order.
      Then give the entry one status from its kind and its wait.
    - Ask the open-work read once for everything a caller shows, and only when something waits on a name or an ID.
    - Let a caller name an Errand to treat as ended.
    - A write that sets a wait warns when a name in it matches nothing open.
    - Build `test-first` (one behavior at a time):
        - each row of both tables
        - a date is open on its own day and over the day after, by the local calendar
        - a design unit, a cohort and an Errand, each before and after it ends
        - a renamed unit by its former name, and a name that fits two open items
        - a partial Errand open in this clone
        - an entry in the project inbox, in the reader's own inbox, in an open Errand, and in another person's inbox
        - eight hex digits that are also a unit's name are read as an entry
        - while some open work cannot be read, a name that matches nothing is unknown, and never over

### `[ ]` **4.2 The opening sentence, kinds and areas — D2.3**

- _Goal:_ An entry in the project inbox says in its first sentence what goes wrong and for whom, and its labels put it
  with related work.

    - `[ ]` **4.2.a Read the opening sentence**
        - It is the first paragraph after the fields, when that is not a list item. A reader shows its first sentence,
          up to 200 characters.
        - An entry without one shows only its title.

    - `[ ]` **4.2.b The project's list of areas**
        - Add the setting `inbox.areas`: names in brackets, separated by commas, with spaces allowed inside a name. It
          is empty by default.
        - Wire it as `inbox.review_after_days` is wired. `review.standard_sources` is written in brackets today, but its
          values are fixed, so `schema.ts` gains a list of free text.
        - A write that names an area not on the list lands and warns with the list.

    - `[ ]` **4.2.c The template for a project inbox entry**
        - The template that `arc route --template` prints has the opening sentence, and the fields its author fills in:
          `Waits on`, `Kind` and `Area`. `entryTemplate` takes them from the list's grammar.
        - Build `test-first` (one behavior at a time):
            - the template, filled in and added, reads back with its sentence, kind, area and wait
            - the other lists' templates offer only fields those lists keep

### `[ ]` **4.3 The project inbox view — D2.5**

- _Goal:_ A person sees from one screen what is ready, what waits and why, what needs a decision and what cannot start.

    - `[ ]` **4.3.a A status for each entry**
        - The JSON keeps every field of `InboxRowSchema`. It adds each entry's status or why it is set apart, its wait
          with what each name resolved to, whether it is due, its age in days and its opening sentence.
        - Build `test-first` (one behavior at a time):
            - each status, and each reason for being set apart, appears on the entry it belongs to
            - an entry in flight here, in conflict or edited after it moved never counts as ready
            - an entry is due by `Reviewed`, by `Created` when `Reviewed` is missing or is not a date, and at once when
              it has neither

    - `[ ]` **4.3.b The printed view**
        - Print, in order: counts by area and kind with the age of the oldest; entries that need a decision; entries due
          for review; ready, waiting and unclear entries by area; and entries set apart with their reasons.
        - Each entry has its `[ ]`, ID, version, kind, age, title, opening sentence and any wait or new home. `--area`
          and `--kind` narrow all of it.
        - An area that is not on the project's list shows under "not on the list". With no list set, group by kind and
          by the areas entries carry.
        - Malformed entries are still named on standard error.

    - `[ ]` **4.3.c Keep it within a second**
        - Read open work only when an entry waits on a name or an ID.
        - Time `arc inbox project` in this repository over several runs and record the median. It must stay within 1 s.
        - Its row in `store-cli-counts.e2e.test.ts` stays as it is.

### `[ ]` **4.4 The queue offers only what is ready — D1.10, D2.7**

- _Goal:_ The queue never offers work that cannot start, says why it passed something over, and offers at once what a
  close has just unblocked.

    - `[ ]` **4.4.a Pass over what is not ready**
        - `inspectMember` passes over an entry whose status is not ready and one in flight in this clone, and gives the
          reason. `arc errand next` and the session agenda name every member passed over before the one offered.
        - The offer's other checks stop reading finished work (`openErrandHolding`, `markSurvivors`), by using the
          open-work read.
        - Build `test-first` (one behavior at a time):
            - a member that waits, needs a decision or needs a look is passed over with its reason
            - a member whose wait is over is offered
            - when open work cannot be read, a member that depends on it is passed over and the offer says so
            - a person can still start any of them by name

    - `[ ]` **4.4.b Treat the closing Errand as ended**
        - The next offer is chosen before the Errand is retired, in the full close (`prepareInbox`) and the partial one
          (`settleStorePartialCapture`). Work it out as the queue will stand once that Errand has ended, and print it
          only when the close succeeds.
        - Build `test-first` (one behavior at a time):
            - a queued entry waits on the closing Errand: the close offers that entry, and starting from the offer works
            - the closing Errand holds a queued entry: the close reports the entry as finished with it, offers the next
              ready one, and leaves the queue as it was
            - an edit brought such an entry back to its inbox: the close offers what a start from that offer then
              accepts
            - the close refuses after the offer was worked out: it prints no offer and calls nothing finished, and the
              close that then succeeds does

    - `[ ]` **4.4.c Say "queued"**
        - Replace "execute-bound" in the text a person sees, starting with `buildErrandNextResult`. State kept in
          checkout files keeps the term.

### `[ ]` **4.5 Hold is retired, and the picker lists what waits — D2.1, D2.6**

- _Goal:_ No entry stays out of sight in a personal inbox because someone once said "not now".

- _Note:_ `inbox-state.test.ts` expects `Hold` to keep an entry out of the count. That changes with the design.

    - `[ ]` **4.5.a `Hold` no longer hides an entry or reminds about it**
        - `queuedInboxState` counts an entry that carries `Hold` as undecided. `Hold` no longer causes a reminder, and
          `Remind` works as it does now.
        - `extractReminderEntries` also serves state kept in checkout files, which keeps its present behavior.

    - `[ ]` **4.5.b The picker lists every personal Errand entry**
        - `projectErrandCaptures` lists every entry in the `Errand` section, whether or not it carries a flag, apart
          from those marked as edited after they moved.
        - The picker hands on the version it showed, as `--expected-version`. A pick compiles the agenda a second time
          with the entry's key alone (`pickErrand`, `resolveErrandCapture`), so carry the version through that step to
          the launch.
        - Build `test-first` (one behavior at a time):
            - an entry with no flag is listed and can be started
            - the start's pull changed the entry: the start refuses, and picking again shows the new text

### `[ ]` **4.6 The short-list workflow — D2.6**

- _Goal:_ A person picks a session's Errands from five to ten candidates that have just been checked against the code.

    - `[ ]` **4.6.a Write `choose-errands.md`**
        - Load `strategy-workflow-authoring.md` first. The steps: take ready entries and those whose wait looks over;
          prefer defects that still bite, work that unblocks other work, and groups; check each candidate against the
          code; present each with its sentence, its reason and a rough size; queue the picks in the person's order.
        - Queue each pick at the version that was shown. Under `external`, start a pick by its name and do not queue it.
          Draft a missing opening sentence and show it, without saving it.
        - Recommend removing a candidate that is no longer true, and leave the removal to the person.

    - `[ ]` **4.6.b Reach it from the Errand picker**
        - The picker that `arc-session --errand` shows when no work is named (`pickErrand`) gains the choice "Pick from
          the project inbox", which opens this workflow. No kind in `OfferChoiceSchema` leads to a workflow, so the
          choice compiles an agenda that hands this one on, as a launch does `run-errand.md`.

## **Phase 5:** Triage and review

_Purpose:_ Rewrite housekeeping around the decisions that need a person, and add the review that keeps the project inbox
from filling with entries nobody has decided about. Shipped text is edited in the package and synced to `.arc/`.

_Exit criterion:_ In both protection modes, one entry goes from capture through triage, the queue, a start, an abandon
and a review, and still has its first `Created`, its `Captured by`, and in `Reviewed` the date of the last answer. A
triage of a mixed batch moves only what the design lets go ahead and stops once for the rest.

### `[ ]` **5.1 The review read — D3.2, D3.3**

- _Goal:_ Housekeeping gets every project entry nobody has answered about for the review period, in the order to take
  them, and none whose answer could not be carried out.

    - `arc inbox project --review` returns every due entry with its past removals. First come those more than 30 days
      overdue, then those the reader captured, then the rest, each oldest first.
    - Past half of `PROJECTED_RECORD_MAX_BYTES` it also returns the entries not yet due, closest to their review date
      first and marked as such.
    - Build `test-first` (one behavior at a time):
        - every entry the view calls due is returned, and no other
        - the order holds for overdue entries, the reader's own and other people's
        - an entry the view sets apart is left out
        - an entry in the reader's queue is left out when the offer would not pass over it, and returned when it would
        - a removed entry that came back shows its earlier reason
        - a list just under half the cap returns only due entries, and one just over returns both groups

### `[ ]` **5.2 The reports and the size warning — D3.3, D3.4**

- _Goal:_ Housekeeping can say how the pool is moving, and a list says that it is filling up before a write is refused.

    - `[ ]` **5.2.a Four reports with the review**
        - `--review` also returns how many entries arrived and left in the last 30 days; the reader's captures that
          someone else declined in that time; how many entries wait on unstarted design units, with the age of the
          oldest; and the entries set apart, with their reasons. Each is read once. The list as it stood then is a store
          read of its own, passed on by the same wrappers: the newest version of a record saved by a given time, found
          by following the first parent of each commit on its ref.
        - Build `test-first` (one behavior at a time):
            - movement compares the list with its newest version at least 30 days old, and in a list where two clones'
              histories meet, entries that came in from the other line since then count as arrivals
            - a younger list is compared with its first version, and the report says so
            - someone else's decline is reported from the project inbox and from an open unit's list, and the reader's
              own is not
            - a unit that has started is not counted among the unstarted ones

    - `[ ]` **5.2.b A list nearing its cap says so**
        - A write that leaves any inbox or inbound list over 80% of the cap says so and names the list. That covers
          every command that writes one, `arc save` included. Measure the list as stored after the write, because two
          edits can pass 80% only once they are merged.
        - Build `test-first` (one behavior at a time):
            - a capture, a move that fills one of its two lists, an edit, a split, an abandon and an `arc save` each
              warn and name the list
            - a save merges with another session's capture, and only the merged list is over 80%: the save warns
            - a refused write warns about nothing

### `[ ]` **5.3 Housekeeping asks only for decisions — D2.8, D3.2**

- _Goal:_ A person is asked once in a triage, only about what needs a person, and everything else is carried out and
  reported.

- **Additional Context:** `spec-shared-inbox-model.md` § D2.8 and § D3.2, for the stops, the order of a fold and a
  merge, and the table of recommendations.

- _Note:_ `routing-workflow-contract.test.ts` pins much of the text this task and 5.4 rewrite. Change each expectation
  with the rule it checks.

    - `[ ]` **5.3.a Plan a triage from the one read**
        - Load `strategy-workflow-authoring.md` first. Rewrite `drain-inbox.md` §§ 1 and 2 around
          `arc inbox personal --triage`.
        - Check each entry against the code before placing it. These lookups only read, so they can run side by side.
          Count the answers against the entries, because a lookup can come back short.
        - Settle the four record questions for every entry, including one filed as an Errand.
        - Before a move to the project inbox, compare the entry with entries and open Errands in the same area.
        - Keep the overlap advisory (`arc errand check`) for work proposed to run now.

    - `[ ]` **5.3.b Ask once, then carry it out**
        - Replace § 3 with the two lists: what goes ahead, and what stops. All stops go in one ask, grouped by unit or
          by cause.
        - A proposed design unit names its commitment level, priority, cohort and, when it is planned, its `Class`,
          which `arc stub` requires. A message worth sending to a live unit's session joins the same ask. Without one,
          the entry waits in that unit's list.
        - Read a started unit's scope window with `arc status <slug> --json` just before each move to it.
        - Write moves, edits and removals as sets, by command. A fold moves its entry first, and a merge edits the entry
          that stays first. The removal that ends a merge names that entry at the version the edit gave it. A queued
          entry comes off the queue before a late edit of it is carried.
        - Mark with `--decided` every move and edit the person answered about, and none that was made without asking.
        - An entry the person says to leave stays undecided. Entries that carry `Hold` are asked about once, as a group.
        - The report names each move made without asking, with the four answers behind it and, for an unstarted unit,
          why nothing is lost by waiting. It also names whose list each entry joined, and what was left and why. When a
          fold's or a merge's removal refuses, it names both places that now hold the text, or says that the second is
          not known, and asks which stays. When a merge's removal refuses because the entry that stays has changed or
          gone, it says so, and the other keeps its place.
        - Keep the rule for an outside tracker (§ 4), the offer to go through a unit's own list again, the closing step
          that lists ended design units' scratch folders, and the hand-off of chosen work to `run-errand`.

    - `[ ]` **5.3.c Review the project inbox, ten at a time**
        - Add the second step: ten entries in one ask, each checked against the code and given a recommendation from the
          table, with how many remain.
        - Nothing leaves without the person's answer. Each entry is asked about at most once in a run, and an unanswered
          batch does not hide the next one.
        - Keeping an entry runs `arc entry edit --decided`, and adds an opening sentence where there is none.
        - Past half the cap, go on with entries not yet due until the list is back under half, the person stops, or all
          have been asked about. If it is still over half then, say so and name the largest entries.
        - Give the four reports at the end, and offer `choose-errands.md`.

    - `[ ]` **5.3.d Say so in the `arc-housekeep` skill**
        - The skill says that housekeeping triages the personal inbox and then reviews the project inbox.

### `[ ]` **5.4 Routing and planning move an entry before taking its text — D2.8**

- _Goal:_ Nobody can start an entry as an Errand while a plan is taking in its text.

    - `[ ]` **5.4.a The routing method**
        - In `route-discovered-work.md`, bring the two drain doors' stops in line with the triage. Name the commands for
          a removal, a `_Shapes:_` change and a split, in place of saving the file.
        - Give the order for a fold at the planning doors and the drain's: move the entry to the unit's list, work its
          text in, then remove it as `folded`.

    - `[ ]` **5.4.b Planning and activation**
        - In `strategy-planning-module.md` § Shared-Inbox Write Discipline and the planning workflows that take in
          entries (`draft-design.md`, `create-spec.md` and the `generate-tasks` template), an entry from either inbox
          joins the unit's list first and is settled there in the same pass.
        - `activate-design-unit.md` § 5 runs in every mode. It removes an entry a plan took in earlier only when the
          plan covers everything the entry says now, and otherwise asks the unit's owner.
        - `create-spec.md`, `activate-design-unit.md` and `verify-design-unit.md` remove from a unit's list with
          `arc entry remove`, never by deleting the row.
        - Take "held or not" out of the three workflows that list captures naming a unit: `create-spec.md`, the
          `generate-tasks` template and `activate-design-unit.md`.

    - `[ ]` **5.4.c An Errand or a design unit**
        - In `classify-design-unit.md` § Boundary tests, the agent settles it when the four answers are clear and match
          how the entry was filed. Anything else stays the Owner's.

### `[ ]` **5.5 The Errand workflow checks an entry before it opens — D1.4, D2.7**

- _Goal:_ No Errand opens on work that is already done, and a session whose start was refused knows its next step.

    - In `run-errand.md`, check the entry against the code before the Errand opens, however it was chosen. Ask to remove
      one that is already resolved, as `done`.
    - Pass on `--from-offer` and the version for an offer, and the version alone for an entry picked from a listing.
    - Bring the account of a start and a late link in line (§ Launch, steps 3 and 4). An edit made meanwhile refuses the
      start, the Errand's own member comes off even when it was re-ranked, and a link takes the version.
    - Bring `strategy-work-organization.md` § Entry path in line in the same way. An entry edited in another clone still
      stays in its inbox, and a member re-ranked there still stays queued.
    - Say what to do after each refusal: `offer-changed`, `changed-entry`, `entry-gone`, `entry-moved`, `entry-held` and
      `entry-in-flight`; and after each of the three failed starts.

### `[ ]` **5.6 Work counts, and the build before this one**

- _Goal:_ The new reads cost nothing that grows with finished work, and a checkout still on the older build keeps
  working beside this one.

    - `[ ]` **5.6.a Count the work of the new reads**
        - Add a second project to `store-cli-counts.e2e.test.ts`, at both sizes, with waiting entries, a queue and old
          receipts. Give both sizes the same number of abandoned and split-up units, because listing receipts already
          reads a file for each (`projectionLatencyCounts` has more of them in the larger one). Run the view with a
          named wait, an offer with a queued waiting entry, a move between inboxes that deletes old receipts, and the
          triage read with a named unit.
        - Check that each command decided what it was meant to, and that none starts Git more often or reads more
          objects in the larger project, which has more finished units.
        - The rows for today's commands keep their numbers. Raising one needs the Owner's approval, with both counts and
          the reason.
        - Bring `DEV-RULES.PROJECT.md` § Cost at scale in line, which says what this test covers.

    - `[ ]` **5.6.b Run the build before this one against these lists**
        - In a disposable clone, build the CLI from this branch's merge base. Have it list, move, start and carry
          entries from lists this build wrote.
        - Each does what the design's table of older builds says. Record the result of each in the completion note.

### `[ ]` **5.7 One entry from capture to review** — validate exit criterion at segment scope

- _Goal:_ The whole path works as a person meets it, in both protection modes.

    - Carry one entry through capture, triage, the queue, a start, an abandon, a review and a removal, in both modes,
      and check its dates, its capturer and its labels at each step.
    - Carry a second entry through a backlog unit's list and on to the project inbox. Its labels go there, and its dates
      and its capturer stay.
    - Triage two entries older than the review period, one moved on the person's answer and one without asking. Only the
      first has that day in `Reviewed`, and the review that follows asks only about the second.
    - Run a triage of a mixed batch: entries that go ahead, one of each stop, one that carries `Hold`, one in flight and
      one that changes midway. It stops once and moves only what the design lets go ahead.
    - In a triage, let another session send a fold's entry on before its removal, once to an inbox and once to another
      unit, and start the other entry of a merge before its removal. The report names both places each time, or says
      that the second is not known.
    - Run a review with more due entries than one batch, leaving the first unanswered, and one past half the cap where
      every entry is kept.
    - In two clones, keep an entry at a review in one and start it in the other. After a sync it is marked while that
      Errand is open, and a later start names the ended Errand.
    - Walk through a triage and a review for one person and for the design's three.
    - Request `arc check segment`.

## **Phase 6:** Shipped text, records and this repository's inbox

_Purpose:_ Bring every remaining text that teaches the old rules into line, record the decisions, and put this
repository's own entries in the shipped form.

_Mode:_ `replication` — closes on the listed texts, records and entries all changed and checked as one batch.

_Exit criterion:_ A search of the shipped text finds no use of the terms the design retires, every row of the design's
table of changed text is done, and every entry in this repository's project inbox reads with its opening sentence, kind,
area and any wait.

### `[ ]` **6.1 The strategies, rules and settings that still teach the old places — D2.1**

- _Goal:_ A reader of any shipped text learns the same five places, each defined once.

    - `[ ]` **6.1.a Define the places once**
        - `strategy-session-operations.md` § INBOX.USER defines the places and each term. Its retain flag goes.
        - `DEV-RULES.ARC.md` § Discovered Work Routing says where a decided entry goes.

    - `[ ]` **6.1.b The project inbox serves every mode except `external`**
        - Change `strategy-planning-module.md` and its line in `STRATEGY-INDEX.md`, `strategy-work-planning.md`,
          `strategy-team-coordination.md`, `strategy-session-operations.md` § INBOX.USER, `README.md`,
          `01_verify-and-configure.md` and the `pm.mode` comment in `arc-config.yml`. Roadmap and backlog conventions
          stay with `arc-in-git`.
        - Say what happens to entries already in the project inbox after a change to `external`.

    - `[ ]` **6.1.c The capture skill, the reference and the settings**
        - The `arc-inbox` skill names the new commands and fields. It lets a session that has already decided with its
          person add an entry to the project inbox.
        - Read `QUICK-REFERENCE`, command help and `arc-config.yml` through once for every new command, field and
          setting.
        - Advise citing an entry by its ID rather than by its inbox, and running housekeeping before someone leaves a
          project.

### `[ ]` **6.2 The decision record and its two pointers**

- _Goal:_ A later reader finds in one record what each place means, how entries leave it, and why.

    - Load `strategy-adr-methodology.md`. Write the ADR from the rows of the design's decision table that name ADR-053,
      with the alternatives that were set aside.
    - `review-orchestration-right-sizing` also adds an ADR. Take the next free number on `main` when this is written,
      and correct the number in the spec if it is not 053.
    - ADR-037 and ADR-042 each gain a pointer that says which clause is replaced and that ADR-042's clauses still hold
      between clones.

### `[ ]` **6.3 The storage-coupling register**

- _Goal:_ Later storage work can see each stored shape this change added.

    - In `cohort-state-storage.md`, add the design's rows: the five entry fields, with `Hold` still read; the removals
      trailer; and receipts that are no longer written for an added entry or kept past their use.
    - Close the open row about moving an entry from an inbox to a design unit's list. Save with `arc save`.

### `[ ]` **6.4 This repository's areas and entries — D2.3, D3.6**

- _Goal:_ This repository's own pool works with the shipped view, review and queue.

    - `[ ]` **6.4.a Set this repository's areas**
        - Set `inbox.areas` in `.arc/system/arc-config.yml` to the design's nine, and bring the header of
          `INBOX.PROJECT.md` in line with the shipped fields.

    - `[ ]` **6.4.b Bring every entry to the shipped form, in one save**
        - Draft the text first: each entry's opening sentence, its earliest kept date in `Created`, `Kind` and `Area` in
          backticks, and waits that name in backticks only what they wait for the end of. Set no `Reviewed`.
        - The Owner reads the drafted opening sentences before they are saved.
        - Apply the draft to a freshly refreshed copy and save at once, while nothing else changes the list. Leave out
          any entry that has gone since the draft.
        - Afterwards `arc inbox project` shows every entry with a sentence, a kind and an area, and no wait resolves to
          a name it did not mean.

    - `[ ]` **6.4.c Hand over to the shipped rules**
        - Delete the working-memory entry `a84df9d5`, on the Owner's word.
        - Add one project inbox entry for each of the two outcomes that show only in use, each waiting for a date. The
          first date is a month after reviews start coming due. The second is when every live checkout should have
          merged this, and its entry says to check that first. Queue both on the Owner's word, so that the queue's offer
          brings each one up once its date has passed.

### `[ ]` **6.5 No old term is left** — validate exit criterion at segment scope

- _Goal:_ Nothing ARC ships still teaches the rules this replaces.

    - Search the package and this repository's filled copies for the `Hold` flag, retaining an entry in the personal
      inbox, `arc user inbox-remove`, "execute-bound", text that ties the project inbox to `arc-in-git`, and text that
      bars adding a decided entry to it. Each hit left is state kept in checkout files or the routing method's own
      `hold`.
    - Check every row of the design's table of changed text against the file it names.
    - Request `arc check segment`.

## **Phase 7:** Verification

### `[ ]` **7.1 Complete verification** — load and follow `verify-design-unit.md`

---

## Success Criteria

- `[ ]` Every case in the design's race table has a passing test. Where the store alone would merge the older write, the
  test of a refusal fails without the observation. A command that goes again is shown to have read its lists again, with
  nothing merged by the store.

- `[ ]` In one clone under full protection, a triage, captures and Errand starts run together, and every entry ends in
  exactly one place with its text whole.

- `[ ]` A triage of a mixed batch moves only what the design lets go ahead, and stops once for everything else.

- `[ ]` `arc inbox project` shows this repository's pool by area and kind with each entry's status, and a person can
  pick a session's Errands from it or from a short list without opening an entry.

- `[ ]` An entry captured, triaged, queued, started, abandoned and kept at a review still has its first `Created`, its
  `Captured by`, and in `Reviewed` the date of that last answer, in both protection modes.

- `[ ]` A wait on a design unit, a cohort, an Errand, an entry and a date each has the right status before and after it
  ends. A wait on a partial Errand has it in that Errand's own clone.

- `[ ]` A removal from a personal inbox, the project inbox and a design unit's list is each found by the entry's ID,
  with its reason.

- `[ ]` `arc inbox project` stays within 1 s in this repository. No command that `store-cli-counts.e2e.test.ts` covers
  gains work that grows with finished units, and the view, an offer and a move that need the open-work read do none.

- `[ ]` After a move, the inbox groups it wrote to hold no receipt over 30 days old whose entry is closed, and still
  hold every receipt of an open entry.

- `[ ]` No shipped text or prompt teaches the `Hold` flag, retaining an entry in the personal inbox or
  `arc user inbox-remove`, ties the project inbox to `arc-in-git`, or bars adding a decided entry to it. "Execute-bound"
  appears only for state kept in checkout files.

- `[ ]` The working-memory entry `a84df9d5` is deleted, and the storage-coupling register has the design's rows.

- `[ ]` Every entry in this repository's project inbox has an opening sentence, and labels and waits that the shipped
  reader reads. Each that kept an earlier date has it in `Created`.

- `[ ]` The build before this one lists, moves and starts entries from lists this one wrote.

- `[ ]` The two outcomes that show only in use are each an entry in the project inbox that waits for a date and is in
  the maintainer's queue.

- `[ ]` All quality gates pass (tests, linting, type checking)

- `[ ]` Ready for integration
