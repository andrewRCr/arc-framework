# Task List: Errand Merge Release

- **Design:** `spec-errand-merge-release.md`

---

## **Phase 1:** The log, the rule for a word and the settings

_Purpose:_ Settles what every later phase reads: the log's entries and their one parser, when a word stands, and the
project's three settings as the base branch holds them. It also measures what a finished log costs, since nothing may be
switched on while that grows unnoticed. None of it touches the merge files that `host-policy-evidence` changes.

_Mode:_ `layer` — closes on the stored entries, the standing rule and the settings reader that both ways to give a merge
ahead use.

_Exit criterion:_ The parser round-trips every entry type and sets apart what it does not know, the standing rule gives
the right answer for each way a word can fail to stand, the settings are read from a base branch's copy alone, and the
cost test names every read that grows with finished logs.

### `[ ]` **1.1 Read and write the log's entries through one parser — D5, D10**

- _Goal:_ Every reader of an Errand's log sees the same words, endings, admissions and landings, and a reader that meets
  something it does not know can tell.

- _Note:_ `autonomy-levels` extends this module with its own types if it lands second (its Task 1.3), and this task
  extends that one if it lands first. Either way there is one parser.

    - The module sits in `lib/autonomy/` and covers `merge-word` in both forms, `act` of kind `merge`, and `close` with
      a landing. Each type has a strict schema, and the entry's one JSON object is read through the schema its `type`
      names.
    - Writing composes an entry's title, its ID (`drawEntryId`) and its one line, with each `<` stored as `\u003c`, and
      appends it under `## Log`, which the first entry creates. The kind's registration stays as it is, so the store
      still checks an entry's ID alone.
    - An append can carry an observation of the log's version and conflicts (`observeRecords`). An expected version is
      not enough, since the store merges a late write to this kind in (`mergeCapturedStaleWrite`).
    - Build `test-first` (one behavior at a time):
        - each entry round-trips through the stored text, a base branch name of 244 characters included
        - an entry over 2,000 characters as stored is refused, and a word whose list of endings no longer fits says so
        - an unknown type, a missing member, one too many and an entry with no object each read as unknown, and the rest
          of the log is still read
        - a malformed entry is told apart from an unknown one, and a log that cannot be read at all from both
        - an act entry names a word or a generation, and one with both or neither reads as unknown
        - a title that holds an entry's heading, a rule or an open comment stays a title, and the next entry is read
        - entries added in two clones all survive the merge, and any order of them gives the same reading
        - a write that carries an observation is refused with `version-conflict` once the log has changed, and nothing
          is written

### `[ ]` **1.2 Decide from a log alone whether a word stands — D6**

- _Goal:_ One rule, over a log and the merge being considered, says whether a word stands and, where none does, which
  part of the rule failed.

    - It takes the parsed log, this clone's ID (`getOrCreateMachineId`) and the head, branch and base branch, and reads
      nothing itself. `give`, the merge act and the merge command all go by it.
    - It has a second answer for the merge act: whether the log holds a word for this head that nothing readable rules
      out, where the log cannot be read whole.
    - An entry that shows a grant is unknown to this build, so a log that holds one is never read whole. The check that
      a log shows a grant is `autonomy-levels`' (its Task 4.2).
    - Build `test-first` (one behavior at a time):
        - a word stands where its clone, head, branch and base branch match and it lists every ending
        - an ending it does not list stops it, whether that ending was written before it or after
        - a word or an ending of another clone stops every word, and so does one of a second identity in the same
          directory
        - two words, where a later ask gave the second, leave only the second standing
        - each way to fail is named on its own, and two at once are both named
        - a log with an unknown entry, a malformed one or a listed ending that is missing gives no verdict, and says
          whether a word for this head is still possible

### `[ ]` **1.3 Read the three settings from the base branch's copy — D2**

- _Goal:_ Whoever may merge to the base branch decides whether a merge can be given ahead, what it never takes and how
  large it may be, and every clone reads the same answer.

    - `[ ]` **1.3.a Add the three settings and their checks**
        - `merge.given_ahead`, `merge.given_ahead_excluded_paths` and `merge.given_ahead_max_lines` join
          `ARC_CONFIG_FIELDS`, the package's `arc-config.yml` and `arc config validate`, which lists its keys by hand
          (`VALIDATION_DOMAIN_ORDER`, `OPTIONAL_INTEGER_KEYS`). The switch is a boolean field and the limit a positive
          whole number with a default of 400.
        - The path list needs a field of its own. `textListField` defaults to `[]`, which would hide an unnamed list,
          and it refuses a bracket, which a path may hold.
        - The shipped comment shows the list with quotes around the whole value. ARC's reader strips them, and without
          them a list that starts with `*` is not valid YAML for any other tool that reads the file.
        - Build `test-first` (one behavior at a time):
            - an absent list, a bare empty value and `[]` read as not named, not named and named with no paths
            - a quoted list reads as the same list without quotes
            - a value in any other form, and a limit that is no whole number of at least 1, leave the step off, and
              `arc config validate` reports each

    - `[ ]` **1.3.b Read them at a commit, with a digest of what was shown**
        - One reader takes a commit and returns on, off with the reason, or unread. It reads the file from Git at that
          commit and never from the checkout. A commit with no settings file reads as off, as its absence does today.
        - The terms digest is `canonicalDigest` over the parsed list and the limit, so spacing and quotes change
          nothing. Any other change to either does, but for two Unicode spellings of one text, which share a digest.
        - The path match is `matchesGlob` from `change-facts.ts`, exported, with `?` escaped as well. Its callers' own
          lists hold none.
        - Build `test-first` (one behavior at a time):
            - a checkout whose own copy differs from the commit's does not change the answer
            - a commit this clone does not hold reads as unread
            - `*` crosses `/` and a leading dot, case counts, a literal `?`, `[` and `.` match only themselves, and a
              path is matched whole

### `[ ]` **1.4 Measure what a finished log costs every ordinary command — Cross-cutting: Cost**

- _Goal:_ A test that stays in the suite shows what finished Errands with a log add to every command the project's cost
  rule names, and fails on any growing read that it does not name with its repair.

- _Context:_ The step may not be switched on while the test names a read, but this change can land with one named. Two
  are known. An archive quarter's list is read again for each folder (`archivedFolders`, project inbox `3f4ee1e2`). And
  a check before a write that looks another work item up by name loads every finished item's records
  (`createRefWriteViews`), which `autonomy-levels`' Task 1.1 plans to repair. By reading, neither an append to a log nor
  an Errand's close reaches that lookup or the other caller that loads whole archives (`cohort-coordinates.ts`). The
  test settles that.

- _Note:_ `autonomy-levels`' Task 1.1 measures the same commands for a grant and a log. Whichever lands second adds its
  record to this fixture instead of building another.

    - `[ ]` **1.4.a Seed finished Errands and measure each command**
        - The fixture sits beside `createProjectionTimingTemplates` and archives one set of Errands and twice as many,
          all in one archive quarter, each with a log that holds two endings, a word, an act entry and a close entry,
          and again with no log. Task 1.1's module writes the entries.
        - Measure session start, `arc status`, `arc agenda`, `arc locus`, `arc inbox`, `arc save`, `arc sync`, a refresh
          after one more close, in the default view and in the `cohort` view, and a full rebuild.
          `store-cli-counts.e2e.test.ts` covers the first five.
        - The save is measured with an ordinary edit, with one that adds a dependency to a design unit's meta and with
          one that pauses a unit until another ends. The last two look a name up (`checkMetaDependsOn`).
        - The sync has two copies that each closed several Errands since the last one, as
          `store-ref-archive-read-bounds.test.ts` prepares them. It is measured again where both copies changed one work
          item and the edit that comes in adds a dependency, since a sync checks only an item that both changed
          (`prepareSyncMerge`).
        - Measure an append to a log through Task 1.1's write. Tasks 2.5 and 4.6 add the commands that write one, as
          they are built.
        - Count the Git processes, and the objects and bytes read. `objectReadChannel` reports only how many objects a
          batch read, so it gains each object's name and size. Count the list entries `archivedFolders` examines as
          well, since that scan is in memory and no count of reads shows it.
        - A command that changes something runs on fresh state (`warmUp: false`), and its case checks that the write
          happened. Every case that is there for one read checks that the read ran.

    - `[ ]` **1.4.b Hold each growing read to its name**
        - A growing read is one that loads more log content as finished Errands are added, or whose work grows faster
          than their number. The test lists each by name with its repair, and fails on one it does not list and on a
          listed one that no longer grows.
        - Two growths are accepted and not listed: one file name and one format entry for each finished Errand, and a
          sync that lists those names again (`readSyncHistoryQuarters`).
        - Where a log write, or the close once Task 4.6 adds it, turns out to load whole archives, name it here and say
          so in the completion report, since its repair then joins what the switch waits for.

## **Phase 2:** Giving a word and taking it back

_Purpose:_ Makes the approval itself work from a terminal: a session can offer it at an ask, store the person's answer
and take it back. Nothing reads a word yet, so this phase can be tried end to end with no merge at stake.

_Mode:_ `slice` — closes on a word offered, given and taken back through the commands a session runs.

_Exit criterion:_ In a repository whose base branch has the step on, a change gate offers the word, an answer that gives
it leaves one word at the branch's head, a later ask ends it and a withdrawal says what it ended. With the step off, the
same run writes no log.

### `[ ]` **2.1 Say where a word can be offered, and why not elsewhere — D3**

- _Goal:_ A session learns in one read whether this Errand's merge can be given ahead here and, where it cannot, the one
  reason why.

    - The reads are D3's seven, in its order, and the first that fails ends them. The step being off is decided by the
      second, before any host call.
    - The base branch's copy is read at the clone's remote-tracking ref, with no fetch. A read source is found through
      `readRefDesignation` and `statePublisher`.
    - One read of the change serves all three asks: the working tree against the merge base of the Errand's branch and
      the base branch. It takes in tracked changes, committed or not, and untracked files that Git does not ignore, each
      counted as added lines. It hides no changed submodule.
    - Build `test-first` (one behavior at a time):
        - each of the seven stops the offer alone, with its own reason, and nothing after it is read
        - with the step off nothing is fetched and the host is not called
        - a clone with neither a publisher nor a read source is offered a word, and one with a read source beside its
          publisher is not
        - a log that holds another clone's entry, an unknown one or an open conflict is offered none
        - an untracked file over the limit, or in a named path, stops the offer, and an ignored one does not
        - at a later ask, a change already committed that is over the limit or in a named path stops the offer
        - a host that cannot be read stops the offer with that reason

### `[ ]` **2.2 Write an ending before each ask, and offer the word with it — D4**

- _Goal:_ From the first ask that offers the word, no ask about the Errand reaches the person without an ending already
  stored, so a word given earlier cannot stand past it.

    - `arc errand merge-word ask <slug> --at <change-gate | findings | author-check | other> --json` joins a new command
      group beside `arc errand merge`, with its input declaration, help text and a readable form without `--json`.
    - `offered` returns `offerText` and the `give` step with its whole input: which ask it is, the claim, the base
      branch, the merge method and the host's policy fingerprint, the terms digest, and the ID of every ending in the
      log, this ask's included.
    - `offerText` says what D4 lists for each ask, and names `yes, and merge` as the answer that gives the merge.
    - The `give` step says when to run it: after the commit the answer released, and once any further review pass the
      same answer chose is stored. Where that pass can't be stored, it is not run.
    - The reads come before the write, so an offer is made only on reads that passed, and it is returned only once its
      ending is stored.
    - Build `test-first` (one behavior at a time):
        - each of the three asks offers the word with its own text, and `other` never does
        - a word that would be too long to store is not offered, and the answer gives that reason
        - an ask that cannot offer writes an ending where the log holds a word or an ending, and nothing where it is
          empty
        - once the log holds an entry, an ask still writes one with the step since turned off
        - an ending still goes into a log with an unknown entry, and into none that shows a grant once a build can tell
        - an ending the store refuses gives no offer, and the result says that an earlier word still stands

### `[ ]` **2.3 Store the word once its answer is carried out, one for each ask — D4**

- _Goal:_ An answer that gives the merge leaves exactly one word, at the head that answer left, and can never be carried
  to a later commit.

    - `arc errand merge-word give <slug> <input | -> --json` adds the branch's current head and this clone's ID to the
      printed input, and titles the word with the ask that input names. It checks the log, then appends with an
      observation of the version it checked.
    - Build `test-first` (one behavior at a time):
        - a word is written at the branch's head after the commit, and at the same head where nothing was committed
        - a second run at that head returns the first word, and one at a later head writes nothing and says why
        - two runs that overlap, with a commit between them, leave one word
        - each of these writes nothing, with its reason: the step now off, an ending the input does not list, an entry
          of another clone, and a claim that is no longer this Errand's
        - an input whose claim, branch or digest does not parse is refused before anything is read

### `[ ]` **2.4 Take a word back, and say what may still land — D4**

- _Goal:_ A person can take the merge back at any time, and learns whether one already sent may still land.

    - `arc errand merge-word withdraw <slug> --json` writes an ending. It needs no network.
    - Build `test-first` (one behavior at a time):
        - it ends every word this clone has read, with the step on and with it since turned off
        - with an empty log and the step off it writes nothing and says there is nothing to take back
        - where the log holds an act entry for a word and no close entry, it adds that the merge may still land and that
          a revert is then the remedy
        - where the log holds another clone's word, or none, it says to take the word back in the copy that holds it

### `[ ]` **2.5 Run a word from its offer to its end** — validate exit criterion at segment scope

- _Goal:_ The phase's exit criterion is shown by one run of the built commands on a stored Errand.

    - One end-to-end test runs the gate, `give`, a later `ask --at other` and `withdraw` against the store's real refs,
      and reads the log after each.
    - A second runs the same steps with the step off, and shows that no log exists and that no fetch or host call was
      made (Success Criterion 9's half for these commands).
    - `give` joins the cost test of Task 1.4, which names no further growing read for it.
    - It ends with `arc check segment`.

## **Phase 3:** The conditions

_Purpose:_ Builds every condition as a read that passes only on a result it has, behind one function that needs no word,
so `autonomy-levels` can call it for a queue's approval. It proves them on recorded merges before any merge depends on
them.

_Mode:_ `layer` — closes on one function that reads every condition at an exact head.

_Exit criterion:_ The function gives `passed`, `failed` or `unread` for each condition with its reason, the recorded
merges give the replay's verdicts, and the reviewed Errands give the same verdicts as an independent reading.

### `[ ]` **3.1 Read a change's paths and size over one exact range — D8**

- _Goal:_ The paths and the lines a merge is judged by are those of the change that would land, with nothing a person's
  Git settings can hide.

    - Both take the merge base of the head and the base commit that the final plan read. Two merge bases, or none, fail
      both conditions.
    - Paths come from `readChangedPaths` in `lib/reach-check.ts`. Two other functions have that name, in
      `checkout-work.ts` and `base-overlap.ts`. Size comes from `resolveChangeStats`. Each gains an option for
      `--ignore-submodules=none` that only these reads use, since review counts with one and the check that picks test
      suites reads with the other. The paths are read with their output kept whole, since the executor otherwise trims
      it.
    - Build `test-first` (one behavior at a time):
        - a rename counts at both ends, and the unchanged source of a copy does not count
        - a changed submodule is seen under `diff.ignoreSubmodules=all`, by each function, and without the option each
          gives the answer it gives today
        - a deleted file in a named path fails the paths, and a path that starts or ends with a space is read as it is
        - a binary file counts as a path and as no lines, and a count that is not known fails the size

### `[ ]` **3.2 Read the whole overlap with other work in flight — D9**

- _Goal:_ A merge nobody is looking at goes ahead only where ARC has read all the work in flight that this clone can
  see, and none of it changes the same files.

- _Context:_ #1697 landed the four repairs this read rests on. Every owner's work is read, paths are separated by NUL, a
  missing identity is refused and the unit a session came from is included. What remains is the complete answer.

    - One reader serves this read and `arc errand check`, which keeps its output, its exit codes and its lack of a
      fetch.
    - The complete read fetches the code remote's branches, takes one snapshot of refs, records and checkouts, and reads
      every path from it. It takes the change's paths as code targets, so none is set aside as state.
    - For each item it reads the local branch, its remote-tracking ref where the two differ, and uncommitted work. Today
      one of the two refs is read (`projectInFlightToOverlapRoster`), and an edit that an index mark hides is not
      (`readHiddenEdits`).
    - It answers `clean` with the number of items read, `overlap` with the items and paths, or `incomplete` with what it
      could not show. A failed fetch is told apart from `incomplete`, since it halts where the other asks.
    - Build `test-first` (one behavior at a time):
        - an overlap is found at a local tip, at a remote tip that is ahead, and in uncommitted work
        - an untracked file is found under `status.showUntrackedFiles=no`, and so are an edit an index mark hides, both
          ends of a rename, a path Git quotes, a changed submodule and another owner's work
        - a paused item is read, and a parked one is neither read nor listed
        - each reason for `incomplete` gives it alone: no identity, a skipped item, an indeterminate one, a note, any
          warning but `branch-residue`, and a tip that could not be read
        - a branch no record names leaves the answer `clean`
        - a change that touches only `.arc/` files is still compared
        - `arc errand check` gives the same output as before on the same work, and makes no fetch

### `[ ]` **3.3 Show that a required check ran and succeeded — D8**

- _Goal:_ ARC can tell a required check that ran and succeeded from one the host only counts as passed.

- _Note:_ Needs `host-policy-evidence` on the branch, which changes this reader.

    - The check read keeps, for each passing check, whether the host calls its result a success. Only the rows that
      count toward a check can show it. A row from a run started by hand, or from a run or attempt that a newer one
      replaced, is left out before the rows are reduced (`countRow`, `reduceCheck`). The form is the builder's. It stays
      out of every result that prints a check today, or is added there as an optional member.
    - Build `test-first` (one behavior at a time):
        - a skipped check and a neutral one still read as passed, and not as a success
        - two counting rows of one name, one skipped and one successful, read as a success
        - a check skipped by its current run is no success beside a successful row from a replaced run, a replaced
          attempt or a run started by hand
        - a check's own run, read where the branch requires none, never stands in for a required one

### `[ ]` **3.4 Check every condition in one function that needs no word — D8, D12**

- _Goal:_ One function answers every condition about the change and the host from results it was given or read at the
  exact head, so either way to give a merge ahead can use it and neither can skip one.

    - It covers Settings, Method, Paths, Size, Review, Checks, Host review and Overlap, and takes what the person was
      shown (the terms digest, the base branch, the method and the policy fingerprint) from its caller. It knows nothing
      of a word. The Word condition is its caller's, by Task 1.2's rule.
    - Each condition answers `passed` with its evidence member, `failed` with a reason, or `unread` with a repair. The
      evidence is D10's: one ID or one count for each, and it exists only where all eight passed.
    - It uses what the merge command has already read: the final plan, the closure (`readActReviewClosure`), the
      resolved method and the check read. It adds the settings at the plan's base, the branch's required checks
      (`readGhRequiredStatusPolicy`), the host's review (`readHostReview`) and the overlap read.
    - Three of those facts are dropped today, and have to be passed on. The final plan gains the name of the branch it
      fetched, since two branches can sit at one commit (`composeErrandFinalPlan`). The resolved method keeps its policy
      fingerprint (`resolveApprovedMethod`). The check read is kept after the host has been asked (`stopOnHostAnswer`),
      and it is the newer one where that step read the checks again (`explainHold`, `mostRecentChecks`).
    - **Checks go by ARC's own read, and never by the host's answer.** Where a branch names a required check and the
      host allows the merge, the merge command goes ahead with a note even where ARC reads that check as failed or
      unfinished (`weighUnsettledChecks`).
    - Build `test-first` (one behavior at a time):
        - each condition fails alone with the rest passing, and its reason names what differs
        - each unread case in D8's table is `unread` with a repair, and a failure beside it is still reported
        - Settings fails where the base branch fetched is not the one the person was shown, and for a looser list, a
          stricter one and a changed limit
        - Method fails for a changed method, for one the branch no longer allows, and for a changed policy fingerprint
          where the method still holds
        - Review fails with no source configured, with no complete pass credited and with an accepted stop that holds,
          and is unread while the closure holds a blocker
        - Checks fails where the branch requires none, where a required one failed and where all of them were skipped,
          and is unread while one is unfinished, each with the host allowing the merge
        - Host review fails for a missing review and for one that asks for changes
        - through the merge's own reads, a fetched branch of another name at the same commit fails Settings, and a
          changed policy with the method unchanged fails Method
        - where the checks are read again while the host is asked, Checks goes by the newer reading, so a check that
          succeeded at the first and is skipped at the second fails it

### `[ ]` **3.5 Give the recorded merges the replay's verdicts — D8**

- _Goal:_ The built conditions decide the 70 recorded merges as the replay did, so the evidence the step rests on is
  about this code.

    - The committed table has one row for each merge: its merge commit; its asks in order, each with its kind as the
      notes name it, the head its answer left and whether that answer gave the word; and the verdict expected, with what
      stops it. It holds nothing anyone said.
    - The rows are in `notes-errand-merge-release.md` § The replay's 70 merges, which says how to read them. They are
      copied from there before the test first runs, and never rebuilt from the totals.
    - The test builds a log from a row's asks and reads the word through Task 1.2's rule, and the paths and size through
      Task 3.1's reads of the recorded commits. It uses this repository's list from the spec's Rollout.
    - It sits in the integration tier, whose jobs check out full history. The unit job does not.
    - It expects 37 to pass, 24 to stop on a path, 2 on size and 7 on the word. #1586 stops on a path as well as its
      size: its 172 files are read from Git, where the host's list ends at 100.
    - A verdict that differs is a finding about the code or the table. Trace it before changing either, and never change
      the expected verdict to match.

### `[ ]` **3.6 Compare the conditions with an independent reading of ten reviewed Errands — D8**

- _Goal:_ On recent Errands, most of them reviewed locally, the conditions that records can show agree with a reader who
  did not build them.

    - Take at least ten of the 22 finished Errands that hold a review launch since #1664, most reviewed by a local
      source and at least three with findings. The notes' § For the build lists them and names the archive that holds
      their review records. A plain clone does not have it, so the second reader's copy is given it. Each Errand is read
      at the head it merged.
    - Run Paths, Size and Review as Task 3.4 reads them, with this repository's list from the spec's Rollout and 400
      lines. Word and Settings are left out, since no finished Errand holds a word or the settings. Tasks 1.2, 3.4 and
      3.5 test them. Where the closure reader cannot open an archived Errand, restore it in a disposable clone, never in
      this one.
    - A fresh reader gets the same Errands, the list and the limit, the spec's D8 and the records, and none of this
      run's answers.
    - Record the set, both readings and each difference in the notes, and check each merge that passes here or in Task
      3.5 for a later fault traced to it. Where a difference is the code's, its fix gets a revision task of its own in
      this phase, and the comparison is run again.

## **Phase 4:** Merging on a word

_Purpose:_ Joins the two halves in the merge command. It is the only phase in which a merge can go out unasked, so each
refusal is built beside the path it guards.

_Mode:_ `slice` — closes on an Errand that merges with no further ask, and on each case that must ask or halt instead.

_Exit criterion:_ An Errand whose change gate gave the word goes from `merge-given` to its closed landing with one act
entry and one close entry, and a run with each condition failed or unread in turn sends no merge.

### `[ ]` **4.1 Take a `given-ahead` request and find its word in a log read whole — D7**

- _Goal:_ A request that goes by a word can find one only in a log this clone has just brought up to date and read
  whole, and can never merge without one.

- _Note:_ This phase builds on the merge path as `host-policy-evidence` leaves it, and starts once that is on the
  branch.

    - `arc errand merge` takes `{"schemaVersion":1,"kind":"given-ahead",…}` beside today's request, whose shape and
      meaning stay as they are. It names no merge method.
    - The order is D7's. A landing is looked for first and only closed. Then comes one pull inside the command's live
      reads (`withLiveReads`), and the log's version and conflicts are kept for the act entry.
    - Whether the log was read whole goes by the store's own pull result, its states and each remote's outcome. The
      projected one drops them, and `consumePull` also says to proceed in cases D7 does not allow.
    - A clone with a read source is answered as an ask and never as a halt.
    - The word's method and fingerprint complete the request, which then runs today's sequence up to the point where
      Task 4.2 puts the conditions. Until that task is built it stops there with `conditions-unread`, so this task alone
      can send nothing.
        - _Retired in:_ Phase 4
    - `approval-needed` and `conditions-unread` join the result schema for this request alone. Each names its
      conditions, and the first names the rule that failed where no word stands. The first has `ask --at other` as its
      step, and the second has this same request.
    - Every step that runs the merge again prints the `given-ahead` request, and never the request as completed with the
      word's method, which could merge with no word. That holds for `exactRetry`, for the close's own retry
      (`closeMergedGeneration`) and for the command line in the step that puts the lock back (`lockAgainRemedy`). Only
      the step that merges the base in carries the completed one.
    - Build `test-first` (one behavior at a time):
        - with no word in the log nothing is sent, and the result names which part of the rule failed
        - with a standing word and no conditions built yet, the lock is not lifted and nothing is sent
        - every result that repeats the merge prints this request with its kind and no method
        - a pull that failed, one with another state reported, one with a notice about this Errand, an open conflict, a
          malformed entry, an unknown one and a missing listed ending each halt with their repair
        - a clone with no publisher and no read source reads its log as whole
        - a clone with a read source is asked, with a publisher beside it or alone, even where its pull fails
        - a landing already made is closed with no pull for a word and no word looked for, and its result leaves the
          count of repeated approvals out. The close still makes its own pull, and where that fails the result reports
          the landing with the close to finish, and no second merge is sent
        - an ending written in another clone and published is seen after the pull, and no merge is sent
        - today's request gives the same results as before, with a word in the log and without one

### `[ ]` **4.2 Check the conditions and record the admission before the lock is lifted — D7, D10**

- _Goal:_ A merge on a word is sent only after every condition passed at that head and the admission is stored, and the
  draft lock is not lifted before then.

    - The conditions are checked after the last read of today's sequence and before `releaseLock`, in place of the stop
      Task 4.1 leaves there. The act entry follows, with an observation of the log version the word was read from.
    - Where the host refuses the merge and the base has moved, the run sends nothing more, as today. The lock goes back
      on and the command looks once more (`reobserveErrandAfterBaseMove`). It answers with what that look finds, such as
      a landing or a base to merge in, and otherwise with a retry. The next run reads everything again and writes an act
      entry of its own.
    - Build `test-first` (one behavior at a time):
        - with every condition passing, the log gains one act entry naming the word, with a member for each of the eight
          conditions, and then the lock is lifted and the merge sent
        - with any condition failed or unread, the lock is never lifted, no act entry is written and nothing is sent
        - a log that changed between the pull and the act entry stops the merge, and the result says to run it again
        - a base that moves during the attempt gives a retry with the lock back on, and the next run checks the
          conditions at the new base and leaves a second act entry
        - a moved base that has to be merged in first gives today's step for that, with the lock back on
        - an act entry the store refuses for any other reason sends nothing
        - a pull request a person already marked ready merges on the word, with no lock left to lift

### `[ ]` **4.3 Ask where a condition failed, and halt where one could not be read — D7**

- _Goal:_ Where a word's merge cannot go ahead, the result alone tells the session whether to ask the person or to
  repair something and run the same step again.

    - Today's refusals are sorted by D8. A failed check, a missing review and one that asks for changes come back from
      `host-policy-evidence`'s path as `host-rules-unmet`, with a retry or a stop, and here each asks. That holds until
      the draft lock is lifted. From then on today's results stand, with this request in their step (`stopOnHostAnswer`,
      `describeRefusedErrandMerge`, `relock`), and the next run reads every condition again.
    - Every other state keeps its meaning. `review-closure-open`, `awaiting-checks` and `host-pending` are halts that
      repeat this request, and `invalidated` takes the ask step.
    - From the word on, `approvalAskedAgain` counts what no longer matches it, the policy fingerprint included, which
      today's count leaves out for an Errand (`errandMethodChanges`).
    - Build `test-first` (one behavior at a time):
        - each of the nine conditions failed alone gives an ask that names it, and a log not read whole is answered
          first
        - a failure and an unread condition read together give the ask, a path that fails beside a required check still
          running that the host lets by included
        - a required check that ARC reads as failed while the host allows the merge gives the ask, and an unfinished one
          the halt
        - a check that first fails after the lock is lifted gives today's result with this request in its step, and the
          next run asks where it still fails
        - open threads, a pending host and an open review closure leave the word standing and repeat this request
        - a base to merge in first prints today's step with the completed request, and that step cannot send a merge
        - each halt's request merges once its repair is made
        - the count is right for a changed head, method and policy, and is left out before the word is found

### `[ ]` **4.4 Print the merge step where a word stands — D7**

- _Goal:_ A session that holds a standing word is handed the merge as its next step, after a restart as well, and one
  that does not is asked for the approval as today.

    - Where the merge act would answer `act-ready / request-approval` (`resolveErrandMergeAct`) and the log holds a
      standing word for that head, it answers `act-ready / merge-given` with the `given-ahead` request and nothing to
      supply.
    - It reads the log locally, with no pull. It answers the same where the log cannot be read whole but holds a word
      that nothing readable rules out, by Task 1.2's second answer.
    - Build `test-first` (one behavior at a time):
        - a standing word gives `merge-given`, and its printed step runs as printed
        - a host that holds the merge, an open review and a base to merge in are answered as today, with a word or
          without
        - after `ask --at other` the act answers `request-approval`, and never `merge-given` for that word again
        - a log with an unknown entry beside the word gives `merge-given`, and the merge command then halts with its
          repair
        - a log of another clone, and an empty one, give `request-approval`

### `[ ]` **4.5 Record the landing as the Errand closes — D10**

- _Goal:_ The log of an Errand that used the step ends with what landed, whichever command closed it.

    - `closeFullProtectionErrand` writes the entry where the log holds a word or an ending, in the same batch as the
      retire, so neither lands alone. It is prepared for the retiring write alone, after that write's own pull. A close
      first marks the Errand as awaiting its merge, and writes handed to the whole close would go in with that one
      (`retainCloseTarget`, `writeTransformAttempt`). The log archives with the Errand and needs nothing more.
    - The pull request's number joins `ConfirmedCloseLanding` from the approved target, and
      `ChangeRequestLifecycleEvidence` from the request `classifyExactCoordinates` matched. Nothing looks it up again.
    - Build `test-first` (one behavior at a time):
        - a merge on a word, a merge a person approved after an ending, and one made on the host each leave one close
          entry, through `arc errand merge` or `arc errand close`
        - an Errand with no log gets none, and its close writes what it writes today
        - a close run again finds the entry and writes no second one
        - a close that fails after the Errand is marked as awaiting its merge leaves no close entry, and the run that
          finishes it leaves one
        - a refused write leaves the claim in place: `arc errand merge` then reports the landing as `merged / retry`,
          and `arc errand close` gives the refusal or error it gives today
        - an Errand closed with nothing changed writes none
        - the archived log holds the close entry

### `[ ]` **4.6 Run one Errand from its gate to its closed merge** — validate exit criterion at segment scope

- _Goal:_ The phase's exit criterion is shown against the store's real refs and a host that records what it was sent.

    - The end-to-end host stand-in (`installReviewScenarioHost`) records only the base and the landing commit of a
      merge. It gains the head and method it was sent and each release of the draft, and controls for a skipped check
      and for a method the repository stops allowing.
    - One test takes an Errand from its change gate through `give`, review, publication, `merge-given` and the merge to
      its close. It fails if the head or the method is dropped from what is sent.
    - A second walks each condition failed and each unread case, and shows that nothing was sent and the draft was not
      released.
    - A third runs an Errand from gate to merge with the step off. It writes no log, and its fetches and host calls are
      the ones it makes without this change (Success Criterion 9).
    - The merge, with its act entry, and the close that writes its entry join the cost test of Task 1.4.
    - Each new file is named `landing-review-*.e2e.test.ts`, so that the landing check runs it.
    - It ends with `arc check segment`.

## **Phase 5:** Shipped text and the decision record

_Purpose:_ Brings every shipped statement about a merge approval into line with the decision, within the size each
loaded file may hold. It comes last, so that the text describes what the commands answer.

_Mode:_ `replication` — closes on every statement the search finds, each amended or kept with a reason.

_Exit criterion:_ The search finds no shipped statement that a merge always takes its own ask, every loaded file is
within its limit with no limit raised, and the decision record reads Accepted.

### `[ ]` **5.1 Write the decision record and annotate ADR-051 — D14**

- _Goal:_ A reader who has only the decision records knows that a merge still takes a person's approval, when they may
  give it, what it covers and what it does not.

    - It is ADR-055, which is reserved for this unit. Fetch and check that the number is still free when the file is
      written. `lint:adr -- next` skips the gap.
    - Its content is D14's, both ways to give a merge ahead included, with D11's limits and the cost it accepts.
    - It builds on ADR-054, which says what a merge approval covers and when it ends. State where a word differs. A host
      policy that changed and still allows the method, a failed check and a missing required review each bring the ask
      again when the merge checks its conditions, where an approval given at the merge ask stays in force, since nobody
      has looked since the word was given. None of them ends the word by itself: the ending stored before that ask does.
    - ADR-051 gains a dated annotation that points to it and names what it replaces for an Errand.

### `[ ]` **5.2 State the exception in the rules every session loads — D13, D14**

- _Goal:_ Every session loads one rule that says an Errand's merge may be approved ahead and by whom, and nothing beside
  it says otherwise.

- _Note:_ `DEV-RULES.ARC.md` is at 38,484 of 39,000 bytes on `host-policy-evidence`'s branch.

    - § Merge authority gains that an Errand's approval may be given ahead, at its own asks and on the checked
      conditions, and that it is still a person's and never inferred.
    - The exact-head sentence of § Review-Increment Invariant names that one exception.
    - Read these beside it and change only what it makes wrong: § Rule Authority's stop for acts that cannot be undone,
      the Errand base merge in § Review-Increment Invariant, and § Recommend at forks and approval gates, where a merge
      keeps its own question.
    - The interlock's line in `AGENT-BRIEF.ARC.md` § Vocabulary follows.

### `[ ]` **5.3 Bring the Errand and review workflows to the new commands — D13**

- _Goal:_ A session running an Errand offers the word, gives it, and merges on it by following results, with no new
  branch to learn.

- _Note:_ On `host-policy-evidence`'s branch `code-review.md` is at its 39,000-byte limit and `run-errand.md` is 57
  bytes under. Each addition is paid for in the same file, and no limit is raised.

    - `[ ]` **5.3.a `run-errand.md`**
        - It gains the rule to run `ask` before any ask about the Errand and before showing a result that stops for the
          person, where the checkout's `merge.given_ahead` is `true` or this Errand has been offered the word. It names
          the exceptions: a stop that only holds a commit or a push for the person, which D4 leaves out; a stop whose
          own step merges the base in, which D7 leaves out; and a wait that ends with a check unfinished, which D7
          counts as a wait although the session shows its step and stops.
        - It gains `act-ready / merge-given`, which goes past the interlock to the wait, and `approval-needed`.
        - That rule covers the findings ask and the author check's ask too. Each of the three shows `offerText`
          unchanged and takes `yes, and merge` as the answer that leads to `give`.
        - It loses what a result already says: how to fill in `mergeMethod`, who owns lock recovery, that the merge
          checks again, and what the base commit is not. Steps 5 and 6 repeat the most.

    - `[ ]` **5.3.b `code-review.md`**
        - § Following a printed step says that a merge printed as `merge-given` needs no ask of its own.
        - Tighter wording in that section pays for it. § Findings round keeps its sentence that merge authority never
          carries to a moved head.

### `[ ]` **5.4 Update the strategies, the settings file and the reference text — D13**

- _Goal:_ The strategies and the settings file describe the step as built, and a project can tell from them whether to
  turn it on.

    - `strategy-integration.md` § What must hold, § Where Integration Stops and § Terminal Integration Authority; the
      integration interlock in `strategy-session-operations.md`; `strategy-workflow-authoring.md` § Interlock markers.
    - `arc-config.yml` says what each setting does, that the base branch's copy counts, and that the step stays off
      until a list is named. `strategy-configurability-architecture.md`, which lists every setting, gains the three and
      says what the switch changes.
    - The command's own text: `errand merge` and `errand open` help, the summaries, and the merge act's printed
      sentences.
    - `TECHNICAL-OVERVIEW.md` § Self-Hosting Review Gate, and a row in the state-storage register for the three entry
      types of `work-item/autonomy-log`: what an older build does with them, and that no Errand runs on one while a word
      stands.

### `[ ]` **5.5 Check every statement the search finds** — validate exit criterion at segment scope

- _Goal:_ The phase's exit criterion is shown by a fresh search, and not by the list this plan started from.

    - Search the shipped text and the printed text for each way of saying that a merge takes its own ask, that authority
      never reaches a later head, or what an approval binds. Record each place as amended, or as kept with its reason.
      `code-review.md` § Findings round and `DEV-RULES.ARC.md` § Scaled Process, Invariant Discipline are kept.
    - The package's source and the installed copy match, and `npm run lint:arc:read-budget` passes with
      `read-budget.json` unchanged.
    - It ends with `arc check segment`.

## **Phase 6:** Verification

### `[ ]` **6.1 Complete verification** — load and follow `verify-design-unit.md`

---

## Success Criteria

- `[ ]` An Errand whose change gate gave the word merges with no further ask when every condition holds. Its log holds
  the word, one act entry naming it with an ID or a count for each condition, and a close entry naming the landing. The
  test fails if the word's head or method is not sent to the host.

- `[ ]` Each of the nine conditions, failed alone, gives `request-approval` with that condition named, sends no merge
  and does not release the draft lock. Method is shown for a changed method and for one the host no longer allows, and
  Settings also where `branch.base` names a branch that is not the word's.

- `[ ]` Each unread case is a halt that names its repair, sends no merge and writes no ending, and the same request
  merges once the repair is made, while the word still stands.

- `[ ]` A `given-ahead` request with no standing word never sends a merge, in each case the specification lists, and an
  ask names which rule failed. A stop followed by `ask --at other` never leads back to `merge-given`, and a result that
  waits, retries or completes writes no ending.

- `[ ]` The built path, size and word conditions give the 70 recorded merges the replay's verdicts: 37 pass, 24 stop on
  a path, 2 on size and 7 on the word. The committed table holds nothing anyone said.

- `[ ]` On at least ten Errands reviewed since launches were recorded, most of them locally and at least three with
  findings, the conditions that records show agree with an independent reading, and no later fault is traced to a merge
  that passes. The notes hold the set and both readings.

- `[ ]` The overlap read is shown clean, overlapping at each kind of tip and in each kind of uncommitted work, and
  `incomplete` for each of its reasons.

- `[ ]` Each of the three asks offers the word where it can be offered and gives the reason where it cannot. A plain yes
  writes no word, one answer leaves at most one word, and none reaches a later head.

- `[ ]` A person can take a word back, with the step on or since turned off, and is told where a merge may still land.

- `[ ]` With the step off, an Errand run from its gate to its merge writes no log, even where `withdraw` is run, and
  makes no fetch and no host call that it does not make today.

- `[ ]` The cost test runs every command the project's cost rule names, and names each growing read with its repair.

- `[ ]` Every loaded file is within `read-budget.json` with no limit raised, no shipped statement says that a merge
  always takes its own ask, the new decision record reads Accepted and ADR-051 points to it.

- `[ ]` This change lands with the step off in this repository and in a new install.

- `[ ]` All quality gates pass (tests, linting, type checking)

- `[ ]` Ready for integration
