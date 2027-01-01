# Task List: Autonomy Levels

- **Design:** `spec-autonomy-levels.md`

---

## **Phase 1:** Measured cost and the stored records

_Purpose:_ Show what a finished Errand's grant and log cost before anything writes one, then settle the records and
settings that every later phase reads. Paths in this list are relative to `packages/arc-framework/` unless they start
with `.arc/`.

_Mode:_ `layer` — closes on stored records whose cost is measured and whose one state read is settled.

_Exit criterion:_ The cost measurement shows no growth but what D2.10 names. In a test store a grant and a log are
written, synced, conflicted, ended and archived, an entry grant is written, synced, conflicted and removed, and one read
answers for each state D2.3 names.

### `[ ]` **1.1 Measure what a finished grant and log cost every ordinary command — D2.10**

- _Goal:_ No command that the project's cost rule names reads more of a finished Errand's grant and log than two file
  names and two format entries, listed as often as D2.10 allows a sync to, and a test that stays in the suite shows it.

- _Context:_ The three record kinds are registered on `main`, and the archive reads in the spec's § Prerequisites are
  narrowed there. A full rebuild already leaves both kinds unread (`store-ref-archive-listing-bounds.test.ts`). Nothing
  outside a test store writes a grant or a log before Task 6.6.

    - `[ ]` **1.1.a Seed finished Errands and measure every command the rule names**
        - The fixture sits beside `createProjectionTimingTemplates` and archives one set of Errands and twice as many,
          each with a grant and a log and again without them, written as plain records that hold every field D2.2 names.
        - Measure session start, `arc status`, `arc agenda`, `arc locus`, `arc inbox`, `arc save`, `arc sync`, a
          projection refresh after one more close, and a full rebuild. `store-cli-counts.e2e.test.ts` covers the first
          five only.
        - The refresh is measured in the default view and in the `cohort` view, which lists other units' work by a
          route of its own (`desiredProjectionPaths`). The sync is measured with one finished Errand's history changed
          in both clones and with one archive quarter moved in both, as `store-ref-archive-read-bounds.test.ts`
          prepares them. Each case checks that it took its path.
        - The save is measured with an ordinary edit, with one that adds a dependency to a design unit's meta and with
          one that pauses a unit until another ends, and the sync also with such an edit to merge. All but the first
          look another work item up by name, which loads every finished item's records today (`checkMetaDependsOn`,
          `createRefWriteViews`).
        - A second sync case has items that were closed in the other clone since the last sync, with one such close and
          with ten, at both sizes. What the grants and logs add to it is names, format entries and folder metadata
          alone. It opens no grant or log, and starts no Git process that it does not start without them.
        - Time that sync once with ten closes, with the grants and logs and without, on an archive of at least 300
          finished items, which is about what this project's fourth quarter of 2026 held. The times go in the
          completion report, and no test holds them. Where the difference is more than about 50 ms, stop for the Owner
          before the growth is accepted.
        - A command that changes something runs with `warmUp: false` on fresh state, since the helper otherwise runs it
          once before it measures. Each such case also checks that its write and the refresh happened.
        - Measure one log write as well, with two other checkouts and with four. Like any store write it starts a
          refresh of each one (`withFanOut`), so its cost grows with the live checkouts and never with finished Errands.
          Each of them first runs a command of its own, since a refresh passes over a checkout that has no saved state
          yet (`leftToOwnCommand`), and the test checks that each was refreshed.
        - Count the Git processes ARC starts, which `measureStoreCli` reports without the ones Git starts itself, and
          the objects and bytes read. `objectReadChannel` (`lib/store/diagnostics.ts`) reports today only how many
          objects a batch read. It gains each object's name and size, so the test also shows that none is a finished
          Errand's grant or log.

    - `[ ]` **1.1.b Remove whatever grows with finished Errands**
        - Each growth past what D2.10 accepts is removed in this task, the lookup in a write check among them. No
          approval takes the place of that. Where that repair would be larger than this task should carry, the project
          manager is told before it is built. A cohort's close loads the same records (`preparedCohortParents`), and
          the rule does not name that command.
        - A fixed rise in an exact row of `storeLatencyBounds` goes to the Owner with both counts and the reason, before
          the row changes.
        - The test compares the two sizes, so it fails when a later change brings a growing read back.

### `[ ]` **1.2 Store an Errand's grant with its terms — D2.1, D2.2**

- _Goal:_ A grant holds every term the person's answer covers, and a build that cannot read one whole treats it as
  releasing nothing.

- _Shape:_ One list of the terms, in `lib/autonomy/`, drives the confirmation's text and ID (Task 2.2), the comparison
  (Task 1.6) and the start (Task 5.2). For each term it says what a change to it does, as D2.2 does. So no term is
  compared without being shown, and none is shown with that left unsaid.

    - The parser goes in `lib/store/kinds/autonomy/` and registers through `defineKindRegistration`. The fields are
      D2.2's.
    - `acts` admits `publish` and `review`. Task 5.5 adds `merge`.
    - `store-ref-autonomy-records.test.ts` stores grants that hold only a level. This task gives the work item's a whole
      one and Task 1.4 the entry's, and each short one stays as a write that is refused.
    - Build `test-first` (one behavior at a time):
        - a grant round-trips with every field, and its subject names the UID and the claim ID
        - a missing field, an unknown member or a newer format version reads as unreadable and says to update, and never
          throws
        - a write at a version that has moved on re-reads, reports what it found and applies nothing
        - no checkout has a file for it after a refresh or a full rebuild

### `[ ]` **1.3 Keep the autonomy log, and read from it what is owed — D2.1, D2.5**

- _Goal:_ Any session reads from one list what happened to a run and what the person still owes an answer to, whatever
  has become of the grant.

    - The entry types are D2.5's. Each has a strict schema, and the reader takes the entry's one JSON object through
      the schema its `type` names. `merge-word` gets its schema with the first step of the merge given ahead. Until
      then it is a type this build does not know.
    - The kind's registration stays as it is, so the store checks an entry's ID alone. Entries take their IDs from
      `drawEntryId` and merge by `mergeEntryText`, as an Errand's description does.
    - Where the first step of the merge given ahead landed first, it built the parser, the act and close entries of a
      merge in the form D2.5 gives, and the halt on an unknown entry. This task then extends them, in the same module
      (D4.5).
    - One reader in `lib/autonomy/` returns every unanswered stop in one fixed order, the provisional decisions still
      owed, the reversals and what was done about each, and whether the log's `change` entries show that the Errand ever
      had a grant.
    - Build `test-first` (one behavior at a time):
        - each entry type round-trips, one over 2,000 characters as stored is refused, and an entry already written is
          never changed
        - an unknown type, an unknown member, a missing one and an entry with no object each read as an entry this
          build does not know, and another entry can still be added to that log and synced
        - an act entry names a generation or a merge word, and one with both or with neither reads as an entry this
          build does not know
        - a merge's act entry and its close entry take D2.5's form, and evidence with a member missing or one too many
          reads as an entry this build does not know, while the act entry of a merge the person answered for holds none
        - entries added in two clones all survive the merge
        - a stop is owed until an answer names it, and a provisional decision until it is confirmed or reversed
        - stops left open in two clones are both owed after the merge, and an answer to one leaves the other
        - two answers to one question both stand, an end among them ends the grant, and a reversal among them is carried
          out
        - entries with their times shuffled give the same reading
        - an answer whose text holds an entry's heading and ID, a section heading, a rule and an unclosed comment stays
          text inside its entry, and the entry after it is still read
        - no checkout has a file for the log, and a write to it marks no file as changed
        - a log that holds only answers is no sign of a grant
        - a change to the grant and its entry land in one batch, and neither lands alone

### `[ ]` **1.4 Store a grant for a queue entry in the giver's records — D2.1, D3.4**

- _Goal:_ A person's approval of an entry waits in that person's own records, with the entry's text as it was approved,
  and no one else's start can use it.

    - `personal/autonomy-grant` holds D2.2's terms with no clone, no generation and no starting commit, the entry's ID
      and version (`entryVersion`), and its text.
    - Build `test-first` (one behavior at a time):
        - it round-trips, and an unreadable one is not used
        - a sync carries it with the giver's personal records once they have answered that those publish from this
          clone (`publicationDecision`), leaves it out until then or where they answered `keep`, and another identity's
          read does not find it
        - one in conflict is not used until its entry is approved again
        - no checkout has a file for it, and no path is reported as misplaced

### `[ ]` **1.5 Add the project ceiling and the settings a grant reads — D1.5, D2.7**

- _Goal:_ A project can turn grants off, and every reader can tell a setting someone chose from one nobody set and from
  one that cannot be read.

    - `autonomy.ceiling` joins `ARC_CONFIG_FIELDS` (`lib/config/schema.ts`) with the values `task` and `merge-ready` and
      the default `merge-ready`. Its line in the shipped `arc/system/arc-config.yml` lands with it, since
      `inventory.test.ts` holds the two to one order.
    - `readConfigSettings` passes an invalid ceiling through as written, since only the keys in `TOLERANT_POLICY_KEYS`
      fall back. For a file it cannot read it gives every default, with a warning. The ceiling's reader allows no grant
      in either case. It also joins `VALIDATION_DOMAIN_ORDER`, the list that `arc config validate` reports from.
    - The ceiling stays out of `TOLERANT_POLICY_KEYS`. `openFromCheckout` refuses on any warning, so an invalid ceiling
      would otherwise stop an Errand with no grant from publishing.
    - `resolveGitConfigOverride` gives an invalid or empty value the default and the source `default`, as it does an
      absent one, and throws where Git cannot read the setting (`gitConfigGet`). Its callers keep both. The grant's
      readers also get whether the setting is present and whether it could be read, for `arc.commitInterlock` and
      `arc.pushInterlock`, which are Git configuration alone. An invalid value, an empty one and a failed read each
      withhold.
    - `arc.diffCommand` is read from Git configuration alone, and never from a tracked file.
    - Build `test-first` (one behavior at a time):
        - the ceiling's two values, its absence, an invalid value and an unreadable file, of which the last two allow
          no grant, and the invalid one is an error in `arc config validate`
        - an Errand with no grant publishes as today under an invalid ceiling
        - each of the two settings absent, chosen, invalid, empty and failing to read, of which the last three are named
        - an `arc.diffCommand` in a tracked file has no effect

### `[ ]` **1.6 Answer in one read whether a grant is in force — D2.3**

- _Goal:_ Every later surface asks one function and gets one answer: no grant, in force, suspended and by what, in
  conflict, unreadable, or running in another clone.

- _Shape:_ `readAutonomyStanding` returns the standing, the generation, the changed coordinates, what is owed (Task 1.3)
  and whether this clone runs the grant. The boundaries, the acting commands, session start, recovery, status and
  `arc autonomy show` all call it, and none reads the records another way.

    - `[ ]` **1.6.a Compare the coordinates and rank the states**
        - The coordinates are the terms D2.2 marks as suspending, and the ceiling and `branch.protection`, both read
          live. Of who reviews, only the configured sources are compared. No record holds the source a person chose,
          and a request's `invocation` also carries one that a command filled in (`followUp`). The clone is the ID
          `getOrCreateMachineId` gives. This read never creates one, and a clone that has none is not the one the grant
          names.
        - For a grant that came through a start, the concern is compared with the version of the description that the
          start wrote, and never with the entry's own (Task 5.2). For one given on an open Errand, it is the claim's
          intent and the description's version as they then stood.
        - The read writes nothing. The first boundary or acting command that finds a changed coordinate logs the
          suspension.
        - Build `test-first` (one behavior at a time):
            - each coordinate changed gives a suspension that names it, the ceiling, protection that is no longer full
              and an entry linked to an Errand that had none included
            - a suspension already in the log stands after the coordinate changes back, until a resume answers it
            - a change the grant made itself, such as the change request it opened, is no change
            - a moved head, a moved base, a changed pass ceiling, a changed review strictness and a request that names
              another configured source suspend nothing
            - an end in the log ends the grant it names, whichever version of the grant the store kept
            - a claim ID other than the live record's is no grant
            - another identity in the same clone reads as another clone
            - a grant in conflict and one this build cannot read each release nothing and say how to go on

    - `[ ]` **1.6.b Carry a grant and its log through a sync, a conflict and the archive**
        - Two test clones write, sync in either order, conflict on a grant (`reconcileSyncRecords`), discard the
          conflict (`runRefConflict`) and close the Errand. After each sync both clones read the same standing, changed
          coordinates and owed answers, and only the clone the grant names reads that it runs the Errand.

## **Phase 2:** The verbs and the boundary

_Purpose:_ Give a person a way to raise, end and answer, and give a session one command that says continue or stop.

_Mode:_ `slice` through Phase 4 — closes on one open Errand run under a grant from its raise to its closed merge.

### `[ ]` **2.1 Decide each kind of stop from the level, the settings and the ceiling — D1.1, D1.2, D1.5, D3.6**

- _Goal:_ One rule says of each kind of stop and each act that it is released, or held and by which setting, or never a
  level's to release.

- _Note:_ The interim of D3.6 has two halves, commits and pushes, and each is one function that the boundary and the
  acting commands share. If `arc release commit` or `arc release push` is already always on when this is built, that
  half is D1.5's rule from the start.

    - The rule covers `task` and `merge-ready`. It has no rows for the levels this design does not build.
    - For a commit or a push it reads the setting alone, and neither `arc.releaseOptedIn` nor an answer to another ask
      (D3.6). The opt-in picks the command that a released one runs (`resolveReleaseRouting`).
    - Every surface that names a level takes its words from here, with the next stop and what is held.
    - Build `test-first` (one behavior at a time):
        - a table over the four kinds of stop, both levels and each setting's states
        - commits and pushes for absent, chosen and unreadable values, released or held alike with `arc.releaseOptedIn`
          and without it
        - the push half follows `arc.pushInterlock` alone, whatever the commit setting is
        - with only the commit command always on, commits follow the full rule and pushes the interim
        - a merge, a gate stop and a break-out are released at no level

### `[ ]` **2.2 Raise a grant only on an answer to its exact text — D1.4, D2.6, D2.8**

- _Goal:_ No grant exists that a person did not answer for, and the text they answered shows every term it holds.

    - `[ ]` **2.2.a Compose the confirmation and its ID**
        - The text is built from Task 1.2's list of terms and covers each point D2.8 names. The ID is a digest of the
          text, the terms and the current generation. Nothing pending is stored.
        - Titles, concerns and plans are quoted as data.
        - Build `test-first` (one behavior at a time):
            - the text shows every term, and the reads the pass ceiling does not count
            - with review switched off it says in words that nobody will review the change
            - it says which settings on this machine hold commits or pushes now, and that a later change can release
              them
            - the pre-flight names the commands the harness must run unprompted and any setting that is invalid, empty
              or unreadable, and refuses nothing

    - `[ ]` **2.2.b Give the grant with `arc autonomy set`**
        - `arc autonomy` is a new command group in `src/cli.ts`, with a handler and a command-input registration for
          each verb, and `--json` on all five.
        - Build `test-first` (one behavior at a time):
            - the first call returns `confirmation-required`, and the same call with the ID writes the grant and its
              entry
            - each term changed between the text and the answer returns the new text, and so does an ID given for other
              work
            - a raise is refused for a design unit, under `branch.protection: partial` and at `autonomy.ceiling: task`,
              and each refusal says where a level applies
            - a raise over a standing grant logs that grant's end in the same batch
            - the grant records `relayed`, this clone and the span's first commit

### `[ ]` **2.3 End a grant, resume it and move its run — D2.3, D2.6**

- _Goal:_ A person can always end a run, a run left in one clone goes on in another with its whole log, and nothing
  brings an ended or replaced grant back.

    - `set task` ends the grant under any protection, ceiling or setting. From a clone the grant does not name it writes
      the end to the log alone.
    - Resuming a left Errand writes the new clone into the grant in the resume's own batch. `transitionStoreErrand`
      gives a resume no other write today, neither one passed to it nor one planned inside it (`transitionStorage`). It
      gains two, the grant and its log entry.
    - Moving a run that was not left is a raise asked for as a move, in the clone that takes it over. Its confirmation
      names both clones.
    - `arc errand open` re-enters the Errand there first. It looks only for a local branch, and otherwise starts a new
      one from the base (`recoverOpenIdentityBranch`). So the printed move has three steps: bring down a branch the
      first clone pushed, as a local branch of the same name, then the open, then the raise.
    - Build `test-first` (one behavior at a time):
        - a coordinate back as it was lets the same grant resume, with an entry that names the suspension, and one still
          changed needs a new confirmation that names the change
        - `task` from another clone, before and after the sync that carries it
        - an Errand left in one clone and resumed in the other, with a stop unanswered
        - a run moved without leaving, then a late entry from the first clone, synced in either order
        - a conflict on the grant cleared by a new approval or by `task`, in that write, and discarded by
          `runRefConflict`, after which an ended grant stays ended
        - in a clone the grant does not name, `set` refuses anything but `task` and a move, names that clone and prints
          the move
        - a move there returns its confirmation, and the answer gives the run to that clone, with the first clone's
          pushed commits on its branch
        - a resume that fails and is rolled back ends nothing and leaves the grant naming that clone, and the next
          resume, in either clone, writes its own and goes on

### `[ ]` **2.4 Log what happened, take answers and show the record — D2.5, D2.6, D2.11, D3.8**

- _Goal:_ Every ask of a run is a stop with its own answer in one record that anyone can read back, and a session never
  has to remember what was said.

    - `[ ]` **2.4.a Write entries with `arc autonomy note`**
        - It logs a deviation, a provisional decision, a stall, a concern found along the way or an ask no boundary
          makes, and it returns what goes above that ask: the level, what is owed and that a merge given ahead has
          ended. Task 2.5.d adds the span's range. `--break-out` returns the composed ask, and takes an overlap's work
          item and path, so the same match is known later (Task 2.6).
        - Build `test-first` (one behavior at a time):
            - each kind of note, and the level and the owed decisions that a logged ask returns
            - a provisional decision records what was undecided, chosen and set aside, and its commit or its files
            - a concern found along the way is a deviation with its proposed route, stops nothing, and is in the next
              ask

    - `[ ]` **2.4.b Take the person's word with `arc autonomy answer`**
        - A stop's own result lists its answers as commands, and `answer` admits only those.
        - Build `test-first` (one behavior at a time):
            - each stop's offered answers, and one it did not offer, which returns the offered ones
            - a question already answered is refused, and two answers that arrive by sync both stand
            - `note` and `answer` refuse in a clone the grant does not name
            - an answer that names another complete pass records that pass
            - no answer gives a merge ahead, and one that reverses a decision gives no merge and no promotion
            - an answer records a change of direction and any surprise the person named

    - `[ ]` **2.4.c Show a work item's record with `arc autonomy show`**
        - It prints the level, the grant, the approved plan and the log, for a finished Errand too, and each of D2.11's
          signs can be read there or in the act's own record.
        - It is the only command that reads another work item's grant.

### `[ ]` **2.5 Answer continue, stop or break-out at each boundary — D2.7, D3.6**

- _Goal:_ A session learns from one command whether it may go on, relays only the text written for the person, and is
  given its next command.

    - `[ ]` **2.5.a Return the three states with their three audiences**
        - `arc autonomy boundary commit|publish|merge` returns `state`, `report`, `continuation` and `recorded`. It
          reads the standing (Task 1.6), then the rule (Task 2.1).
        - Build `test-first` (one behavior at a time):
            - an unanswered stop returns again in any session until it is answered, and two are asked one after the
              other
            - a suspended, conflicted or unreadable grant stops with the choice to resume, replace or end it
            - a log entry this build does not know stops with the update as its way on and logs nothing, while `note`,
              `answer` and `set task` still write
            - a released act returns its command and the generation read
            - the text for the person is empty when there is nothing to say

    - `[ ]` **2.5.b Release a commit, or hold it with one ask**
        - Until the commit command is always on, this boundary writes the commit's act entry.
        - A handoff's checkpoint commit and that of a base merge made by hand ask no boundary and write no entry (D3.6).
          An approved fix's commit asks like any other.
        - Build `test-first` (one behavior at a time):
            - a released commit, a held one, and the same commit after its answer
            - a setting changed between two commits of one run, each read at its own commit
            - a held commit's ask carries every act held there, and names a provisional decision's files first

    - `[ ]` **2.5.c Release publication, or ask for it**
        - `publish` and `merge` are asked once `arc review resolve` answers `act-ready`, and read nothing from the host.
        - `merge` returns today's merge ask until Task 4.1 composes the granted one.
        - _Retired in:_ Phase 4

    - `[ ]` **2.5.d Compose the stop report and the span's range**
        - The report follows D2.7's order. It gives the span's first and last commits and a command that shows the
          span, from `arc.diffCommand` where that is set. What `arc autonomy note` returns for an ask that no boundary
          makes takes its range, its commits and its uncommitted work from the same code.
        - Where the grant names no starting commit, its first span starts where review starts the change
          (`resolveObservedReviewDiffBase`), after a fetch of the base branch (`observeReviewBaseTip`). Where the fetch
          fails, the report says so and uses the base this clone last fetched (`readLocalReviewBaseTip`). Nothing is
          stored for it.
        - A later span starts at the head the last answered stop was shown at, which that stop's entry records (D2.7).
        - Build `test-first` (one behavior at a time):
            - a span with uncommitted work shows it apart, with the names of new files
            - a second report in another session starts at the head the last answered stop recorded: one after a
              findings ask shows the fix that was approved there, and one after a held commit shows that commit
            - a run whose base was updated during its start shows none of the base's commits, also in a second clone
              whose base is behind, and one whose base cannot be fetched says so
            - a span with a base merge inside lists its commits in place of one diff
            - a span with both
            - the part above a findings ask, for each of those three spans, with the level and above the report that
              review prints word for word (`renderFindingsReport`)
            - clean checks are one line and routine completions a count, and every report names the level

### `[ ]` **2.6 Raise the break-outs the CLI can see — D1.3, D3.9**

- _Goal:_ A path another work item touches stops a granted run once, and what the read could not see is never taken as
  no overlap.

- _Note:_ The spec's § Prerequisites says what today's overlap read covers and what it leaves out. The first step of
  the merge given ahead needs the complete read as well. If it has not built it by then, this task does: a path read
  that loses nothing, for every other in-flight work item, at every tip this clone can see and in its uncommitted work,
  on one observation.

    - Each boundary makes the read `arc errand check` makes (`runStoreErrandOverlap`), over the paths the change
      touches.
    - The break-outs that come from review and from the base merge are Tasks 3.2 and 3.4's.
    - Build `test-first` (one behavior at a time):
        - an overlap breaks out, and once answered the same work item and path does not stop the run again, while a new
          path does
        - an incomplete read goes on, is read again at the next boundary and is reported
        - with no grant the overlap stays advice
        - a fetched branch that no record names, and parked work, neither stop the run nor count as unsettled, while a
          record that could not be read leaves the read incomplete

## **Phase 3:** The acting commands under a grant

_Purpose:_ Make every command that publishes, spends review or changes the head check the grant for itself, so no act
rests on a session's word.

### `[ ]` **3.1 Check the grant and log the act in one shared step — D2.4**

- _Goal:_ An acting command cannot run under a grant that is missing, ended, suspended, replaced or another clone's,
  whether or not the session said that a grant exists.

- _Shape:_ The step has a check and an entry. The check takes the act, its exact target and the generation it was given,
  if any, and returns an admission or a refusal that names the condition and the boundary to ask. The entry is written
  where the command admits the act or finds it admitted. Its batch observes the grant and the log at the versions the
  check read (`checkRecordObservations`), since a write to the log alone merges with whatever arrived since. Tasks 3.2
  to 3.4 and 4.2 call it, and the commit command does once it is always on.

    - Build `test-first` (one behavior at a time):
        - no grant and no generation goes ahead on the person's own approval, and writes no entry unless a merge goes
          by a merge word
        - a standing grant and no generation refuses, and so does any generation but the one in force
        - an unanswered stop refuses every act, apart from a commit call that carries that stop's own answer, and an
          owed provisional decision refuses the merge
        - where the commit command is always on, a call with no answer, with another stop's, with the right one, and
          with the right one again
        - with a held commit's stop and another one open, each takes its answer through `arc autonomy answer`, and the
          commit then goes ahead on the logged one
        - a log entry this build does not know refuses every act, with a grant or without, and logs no stop
        - the same command goes through after each condition is repaired
        - an act found already admitted writes a second entry with the same target
        - a lost race on the log re-reads and refuses, and never admits twice

### `[ ]` **3.2 Launch each owed look under the grant and count its passes — D2.2, D2.4, D3.7**

- _Goal:_ A granted run gets every look the review policy owes with no ask, spends no complete pass the person did not
  approve, and makes the pass they chose.

- _Context:_ Review stores a complete pass the person chose inside the ceiling too (the spec's § Prerequisites). A run
  then follows the step review prints, and nothing here repeats that rule.

    - The check comes first in `prepareLocalReview` and in the hosted request, before either can replay a look.
      `prepareReviewLaunch` is too late for it: a pending look found again, a launch that carries only a code read and a
      hosted request resumed with no new launch all pass without it.
    - The entry is written where review stores the launch (`publish` on the local launch port, `hostedLaunchWriter`) or
      finds it already stored. It says that the launch was released, and not that the look ran (D2.11).
    - Each review result from `arc review resolve` on carries the generation it read, so a run's first launch has one
      although the session writes that request by hand. The results and the requests they print are strict schemas, so
      each gains one optional field of the same name, `autonomyGeneration`, which is absent where no grant stands. It
      sits on a command's input and result alone, and never in the policy request that review stores and compares on a
      replay (`canonicalReplayPolicyRequest`).
    - The cap is the lower of the grant's and the current setting. It stands in for `review.standard_max_passes`
      wherever review reads that for this Errand: in `resolveConfiguredLanePolicy`, `hosted-reservation-discharge.ts`
      and `lane-read-composition.ts`. There is no second check, so review tells a retry from a new pass as it does today
      (`resolveSettlementPolicyAdmission`). Act entries are never counted, since an interrupted launch is logged again.
      A read of a fix or of a moved base is outside it, unless only a hosted source can make that read.
    - Build `test-first` (one behavior at a time):
        - the first review of a run, after a released commit and after a held one
        - a pass past the cap, and one the policy does not owe, each break out
        - reads of fixes and of moved bases leave the count as it was, and one that only a hosted source can make adds
          to it
        - a review source that is unavailable or ambiguous breaks out where the choice changes cost, coverage or the
          order of review and publication
        - after an answer that names another complete pass, the next look is that pass in a session that did not hear
          the answer, and a fix after it takes its usual read; the same where nothing was fixed, and the command the
          ask names stored the choice
        - a launch interrupted and retried at the last allowed pass counts once
        - an approved response is repeated after a resume has changed the generation
        - a hosted launch that review refuses to resume stops the run, with no new launch at that head
        - a run left and resumed in another clone with a local and with a hosted review pending

### `[ ]` **3.3 Publish under the grant, from the Errand's own branch only — D3.2, D3.7**

- _Goal:_ A clean granted run opens its change request with no ask, and never takes another branch's or another
  repository's request for its own.

    - `arc review change-request open` calls Task 3.1's step in `openFromCheckout`, and records the request it opened as
      the grant's coordinate. That is no change to the grant, so its generation stays.
    - `listByHead` asks the host for no head repository. The lookup gains it, as `confirmLocalCandidate` reads
      `isCrossRepository`.
    - The push it asks for follows Task 2.1's rule under a grant, in place of `requiresApproval`.
    - Build `test-first` (one behavior at a time):
        - a clean run publishes, and the same command run again finds that request and opens no second
        - a request from a fork with the same branch name stops the run
        - a chosen setting that holds pushes holds publication, with the branch already on the remote too
        - publication refuses while a stop is unanswered, and goes through after the answer
        - a first review that would now follow publication, after the local reader is lost, breaks out

### `[ ]` **3.4 Bring the base in under the grant, and stop for any other base merge — D2.4, D2.7, D3.6, D3.9**

- _Goal:_ The base merge a merge result names adds no stop, one made any other way stops before its commit, and every
  answer short of ready has one defined next step.

    - `arc errand merge` runs the base merge through `runErrandBaseReconcile`. The input of `reconcile-base`, which
      makes the merge, takes `autonomyGeneration` beside `request`, whose `identity.generation` is the claim's.
    - `continue-conflict` and `after-conflict-push` follow a resolution made by hand, so they run only once that
      break-out has its answer. They make no act: they check the merge the session committed and name the review it
      owes (`planErrandConflictReview`). So they take no generation and check no grant, and the saved conflict holds
      none (`ConflictRecordSchema`). A review request they print carries the generation then in force (Task 3.2).
    - The push that result asks for (`planConflictPush`) follows Task 2.1's rule too.
    - Its commit is outside the commit setting, and its act entry names the overlap it met.
    - Build `test-first` (one behavior at a time):
        - a clean base merge under a grant, with commits held too, and one that leaves a read owed
        - a base merge with an approved fix still unread, and one that the command opening the change request asks for
        - a hand-resolved conflict, and a clean merge made by hand, each stop before the commit, before publication and
          after it
        - a conflict goes on by `continue-conflict` and by `after-conflict-push` whether the grant stands, was
          suspended and resumed, or was ended by the break-out's answer or the held push's, and the review they name is
          still checked
        - a comparison that still cannot run after its named remedy breaks out
        - a wait for checks that ends and a host that cannot be read halt with the command kept, are logged as stalls,
          and owe no answer
        - a failed check inside the concern is corrected and the run goes on
        - a result whose remedy is outside D3.2 breaks out, whatever it is called

### `[ ]` **3.5 Give an Errand with no grant standing the asks it owes — D2.5, D2.7**

- _Goal:_ A person who gives no grant meets today's stops and no others, and one whose grant ended is shown what the run
  did before anything more is spent or published.

    - At `publish` an Errand whose grant ended partway owes its change gate. A review command refused for want of that
      approval names this boundary, whether or not the change request is open.
    - Build `test-first` (one behavior at a time):
        - an Errand that never had a grant: an overlap at launch, a clean publication and a `judgment` Errand, each at
          today's stops, with nothing written
        - a grant ended after a released commit, with a local review still to come and with a hosted one after
          publication, takes the change gate at that act and then goes on
        - a grant ended after a look's answer approved a fix, whose read then runs with no further ask
        - what is owed leads today's asks after the grant is suspended, ended and replaced

## **Phase 4:** The merge ask and the end of a run

_Purpose:_ Compose the one ask a granted run comes back with, end the grant with the Errand, and show both to a session
that starts or recovers.

_Exit criterion:_ Against a test host, one open Errand is granted a run, builds, is reviewed and published, answers its
merge ask, merges and closes. Every stop and act in its log was computed by a boundary or a command, and the same run
stops and goes on again after a review with findings, a suspension and a compaction.

### `[ ]` **4.1 Compose the merge ask from the log and from review's own answer — D3.10**

- _Goal:_ The person decides the merge from an account of the run that no session wrote, which leads with whatever still
  needs their word.

    - The `merge` boundary composes the ask in D3.10's order, for a granted Errand and for one whose grant ended. Task
      5.5 has it try a merge given ahead first.
    - Review's answer for the exact head comes from `readActReviewClosure`, and never from the session's statement, an
      outcome alone or `readErrandRoutedObligation`.
    - The request itself is the completed one that `arc review resolve` and the merge-method result supply.
    - The stop this ask logs holds the whole merge request it asked about: the change request, its base branch, the head
      and the merge method. Task 4.2 compares with all of it.
    - Build `test-first` (one behavior at a time):
        - a settled review, an accepted stop, and review switched off with no look and with a look review still credits
          (`creditedLook`), each with something riding and without
        - an Errand the session calls exempt owes a review, and reaches no ask before it settles
        - each base merge appears with the overlap it met, and an overlap read that did not settle comes before the
          account of the run
        - each reversed decision appears with what was done about it, or that nothing has been yet
        - each concern found since the last ask appears with its proposed route, and nothing is routed before the answer

### `[ ]` **4.2 Merge only once each question has its answer — D2.4, D2.5, D3.10**

- _Goal:_ No merge lands past a question the person has not answered, and an answer that reverses something brings the
  correction first.

    - `arc errand merge` calls Task 3.1's step before it takes the host's merge. One reply may carry every answer.
    - Once the log shows that the Errand has had a grant, the merge goes ahead only on the logged answer to the merge
      ask for that exact merge request. This check is built here whether or not the first step of the merge given ahead
      has landed, and that step's asks read it. Task 5.5 adds the merge given with a queue.
    - Build `test-first` (one behavior at a time):
        - a merge refused while a riding decision is owed, then made after its answer
        - a reversal gives no merge, and the ask that follows the correction leads with it, where the choice was
          committed and where it was dropped before a commit
        - a merge command run again after the landing only closes the Errand, with no generation and no answer
        - an Errand with an ended grant and something owed is refused the same way
        - the merge command run with no merge ask, or on an answer given for another change request, base branch, head
          or method, refuses and names the `merge` boundary
        - a base that moves after the answer makes a new head, whose merge is asked for again
        - each acting command against each state D2.4 names: nothing happens, and the same command goes through once the
          condition is repaired

### `[ ]` **4.3 End the grant when the Errand ends, and keep it when the Errand is left — D2.3, D3.12**

- _Goal:_ Every way an Errand ends also ends its grant and closes its log in one write, and leaving one loses nothing.

    - The end and the close entry join the batch that retires the claim (`transitionStoreErrand`), for a merge
      (`closeMergedGeneration`), a close and an abandon. A start that rolls back retires its claim through
      `transformStoreErrand`, which Task 5.2.c covers. A full close passes no other record to that batch today
      (`closeFullProtectionErrand`). An abandon plans the entry's return inside the transition
      (`planHandlerErrandReturn`), and writes planned there replace any passed beside them (`writeTransformAttempt`),
      so these two join that plan.
    - The close entry names what landed, or the proof that nothing changed (`closeOrdinaryErrand`). What landed takes
      D2.5's form. Its `pullRequest` is the number of the request the close already confirmed, which
      `ConfirmedCloseLanding` does not pass on today. An Errand with no grant gets a close entry too where its log
      holds a merge word or an ending.
    - Every command that closes the Errand gives the proposed route of each concern no ask has shown, in the text the
      session relays: the close's `notice` after a merge, and `recommendedPromptText` after a close or an abandon. The
      notices already there go the same way (`cleanTerminalErrandReview`). Each text has a length limit in its schema
      (`DetailSchema`, `LocusOpaqueTextSchema`). The merge cuts a longer one without saying so (`fitDetail`), and a
      longer one after a close or an abandon would fail the result of something that has already happened. So what does
      not fit is given as a count with `arc autonomy show`.
    - Build `test-first` (one behavior at a time):
        - a merge by the command, a merge whose own close stopped and which `arc errand close` then finished, a merge
          made outside the run and then closed, and a close that changed nothing, whose report says so, each with a
          concern no ask has shown, and the first with more of them than its `notice` holds
        - an abandon, after which the entry is back in the inbox with no grant and nothing is owed, and whose text gives
          a concern no ask has shown
        - an Errand left as `paused` and as `awaiting-merge` keeps its grant, its log and what is owed
        - a batch that is refused retires nothing and ends nothing

### `[ ]` **4.4 Settle what is owed before a promotion — D3.12**

- _Goal:_ A design unit never starts with a question its person was owed and never saw.

    - `arc errand promote` refuses until every owed decision has its answer and the log says what was done about each
      reversal (Task 1.3). The promotion's batch (`writeReplacement`) also ends the grant and closes the log, which
      stays with the work item's UID under its new name.
    - Build `test-first` (one behavior at a time):
        - a promotion refused with a decision owed, then made after its answer
        - one answer that reverses a decision and asks for the promotion gives no promotion, also where that session
          stops before the correction and another runs the command
        - after a promotion the design unit is at today's stops, and `arc autonomy show` prints the log

### `[ ]` **4.5 Show the grant at session start, in recovery and in status — D2.9**

- _Goal:_ A session that starts or recovers on a granted Errand learns the level, what is held and what is owed before
  it acts, and other checkouts do nothing new.

    - Session start gets a rendered step in `compileTransientResume`, and recovery the same line in `readyPage`. Both
      name `arc autonomy show` as a required read. No agenda step can hold a command to read, since `read` takes a file
      and `exec` ends in a recompile or a hand-off, so the rendered text names it and `run-errand`'s resume requires it
      (Task 6.2).
    - `arc status` shows the line for the current Errand when it has a grant or owes something.
    - Build `test-first` (one behavior at a time):
        - a grant in force, one with commits held, one suspended and one unreadable, on all three surfaces
        - an unanswered stop and a provisional decision, each read by another session after a compaction
        - an Errand with no grant and nothing owed shows no line
        - every row of `store-cli-counts.e2e.test.ts` is unchanged by a run, and a granted Errand's own checkout is
          measured as a location of its own

### `[ ]` **4.6 Run one open Errand from its raise to its closed merge** — validate exit criterion at segment scope

- _Goal:_ The exit criterion of this segment holds from end to end against a test host.

    - The scenario extends the drivers in `__tests__/helpers/landing-errand.ts`. It runs once clean, and once through a
      review with findings, a suspension and a compaction.
    - Request `arc check segment`.

## **Phase 5:** Grants given before the work starts

_Purpose:_ Let one answer approve queued Errands or a plan, so a clean run asks less than it does today.

_Mode:_ `slice` — closes on queued Errands that start, run and hand over to the next with no ask in between.

_Exit criterion:_ Against a test host, two approved entries run one after the other, each stopping only at its merge
ask. A `judgment` Errand runs from its plan's approval, one Errand that changed nothing closes with no ask, and an entry
edited after its approval starts with no grant and one question.

### `[ ]` **5.1 Approve named queue entries in one answer — D3.1, D3.4**

- _Goal:_ One answer approves exactly the entries it listed, at the text it showed, and dropping an entry from the queue
  withdraws its approval.

    - `arc autonomy set merge-ready --entries <id>...` composes one confirmation and writes one entry grant for each
      entry. `arc autonomy set task --entries <id>...` removes the grants of the entries it names, asks nothing and
      leaves them queued.
    - `setErrandQueue` writes the queue alone today. It becomes one batch that also removes the grant of each entry it
      drops, and of any whose entry has left the queue another way.
    - Build `test-first` (one behavior at a time):
        - two entries listed by ID, title and concern, and one answer that grants both or neither
        - an entry not in the giver's queue is refused
        - a dropped entry loses its grant in the same write, and an entry queued again later has none
        - an approval withdrawn with `task`, whose entry keeps its place and starts with no grant and no question about
          it
        - an entry edited and put back exactly keeps its grant, and one with a new label does not

### `[ ]` **5.2 Start an approved entry with its grant, or say what changed — D3.5**

- _Goal:_ An approved entry starts with exactly the grant the person gave, or with none and one question that shows what
  changed.

    - `[ ]` **5.2.a Move the grant in the start's own batch**
        - `readErrandStartRecords` reads the entry grant with the entry and the queue. `planErrandCapture` plans its
          removal and the Errand's grant inside the claim's own write. It runs up to three times (`DECISION_ATTEMPTS`),
          each time against the grant's version from the first read, as it does for the entry.
        - The claim ID is drawn inside the open (`mintClaimId` in `lib/errand/open.ts`), and the plan is not given it
          today (`planCompanions`), so the open hands it over there. The grant names no starting commit, since the
          branch does not exist yet and the base may still be updated.
        - The grant also records the version of the description the start writes. `entryForDestination` changes the
          entry's text and section, and so its `entryVersion`, on the way there. Later reads compare with the recorded
          version, and the approved text is kept apart.
        - Only a start moves a grant. A link calls the same two functions (`prepareErrandLinkEntry`) and moves none, so
          the plan is told which of the two it serves.
        - Build `test-first` (one behavior at a time):
            - a matching start writes the Errand's grant with the new claim and this clone, and removes the entry grant
            - the concern is the entry's approved text, whatever intent the session passed
            - a changed pass ceiling does not stop the match
            - an approval withdrawn, replaced or put in conflict between the read and the claim refuses the whole open,
              and another entry added to the inbox in that moment does not
            - a start that named the entry with no version, run again, resumes the Errand with its grant
            - the first read after a start finds nothing changed, and one after a later edit finds the concern changed
            - an approved entry linked to an open Errand gives it no grant: one that had a grant is suspended, and one
              that had none stays at today's stops

    - `[ ]` **5.2.b Open with no grant and show what changed**
        - Build `test-first` (one behavior at a time):
            - an edited entry, a changed base branch and a changed configured source each open with no grant, the change
              shown and a new confirmation
            - another identity's start, protection that is not full, and a lowered ceiling each open with no grant and
              say why, and under either of those two settings an edited entry does the same, with no confirmation shown
            - an Errand opened with no entry takes its grant once it is open

    - `[ ]` **5.2.c End the grant when a start rolls back**
        - `rollbackOpenClaim` retires the claim and returns the entry in one write. The entry goes back with no grant,
          and the log closes as an abandon's does. An open that keeps its claim keeps its grant, as where the entry
          could not go back (`return-refused`).

    - `[ ]` **5.2.d Raise an overlap found at the launch before anything is built**
        - For every start, `arc errand check` runs before the open, on the paths the session means to touch. Where the
          Errand opens with a grant, the session raises an overlap it found with `arc autonomy note --break-out` before
          it builds, so the stop has a log. With no grant it stays advice.

### `[ ]` **5.3 Offer or start the next approved entry at a close — D3.4, D3.5**

- _Goal:_ A queue the person approved runs from one Errand to the next with no ask, and stops when the approval or the
  order no longer holds.

    - `selectQueueExecutionOffer` says whether the entry it offers has an approval, and judges nothing about it. `arc
      errand close` and `arc errand next` both carry that, since the merge command closes the Errand and offers
      nothing.
    - Where it has one, the continuation is the open that an accepted offer makes today (`--expected-version`,
      `--from-offer`), which already refuses once the queue offers another entry or the entry has changed. The session
      supplies the Errand's slug and asks nothing for it.
    - The continuation also marks that open as one nobody was asked about. The open alone then decides whether the
      approval can be used, with its own checks (Task 5.2.b) in the checkout it runs from. Where it cannot, the open
      changes nothing and its result asks: with what changed and a new confirmation, or, where the ceiling or
      `branch.protection` forbids a run, with that setting named and no confirmation. Where the approval is gone, the
      session reads the offer again. An offer the person accepted opens without a grant and says why (Task 5.2.b).
    - From that ask, a run approves the queued entry with the confirmation shown (`set merge-ready --entries`) and runs
      the same open again. A start without a run always withdraws the approval first (`set task --entries`), whichever
      reason the ask gave. It then opens the entry as an accepted offer, which asks nothing more.
    - That open, run again, first looks for the open Errand of its slug whose grant came from this entry, and resumes
      it. Today the offer is checked first (`readErrandStartRecords`), and a start that names a version never resumes
      (`prepareFullErrandStart`). So it would be refused with the next entry as the offer, and the Errand it opened
      would be left idle.
    - Build `test-first` (one behavior at a time):
        - an approved next entry after a close and after a merge
        - the same automatic start run again resumes the Errand it started, also where the next entry in the queue is
          approved too
        - a queue reordered between the offer and the start changes nothing, and the entry that is then first starts on
          its own approval, with no ask
        - an entry edited in that moment and not approved again changes nothing, and the start from the offer read next
          asks, with what changed, while an entry the person names then starts as today
        - an entry edited and approved again between the offer and the start is offered again and starts on the newer
          approval, with no ask
        - a slug that is already taken is refused, and the start goes ahead under another with no ask
        - an entry edited since its approval, one whose base branch changed, and one whose approval is in conflict each
          open nothing and ask once, with the change and a new confirmation, and start with a grant on one answer and
          with none on the other, with no second question
        - an approved entry under a ceiling of `task`, and one where protection is not full, unchanged since its
          approval and edited, each open nothing and ask once, with the setting named and no confirmation, and start
          with no grant on that answer, also where the setting is put back before the start
        - where the checkout that closed the last Errand and the one that opens the next differ in either setting, the
          second one's decide
        - an entry with no grant is offered as today, and one passed over is reported with its reason

### `[ ]` **5.4 Approve a `judgment` Errand's plan and its run together — D3.1, D3.3**

- _Goal:_ One yes before the build approves both the plan and the run, and the run is then held to that plan.

    - The session passes the plan to `arc autonomy set`, which returns the plan, what a run hands over and one question.
      The plan's text is stored on the grant.
    - The plan alone is the named alternative. It gives no grant and stores nothing. Inside an Errand that has a grant
      it also ends that grant, as `set task` does, since the person keeps today's stops.
    - Build `test-first` (one behavior at a time):
        - the plan is part of the confirmation's ID, so an edited plan returns a new text
        - a plan approved inside an open `determinate` Errand replaces its grant, and the plan alone ends it, also for a
          session that resumes later
        - `arc autonomy show` prints the stored plan to a later session

### `[ ]` **5.5 Merge on an approval given with the queue, where the run never stopped — D2.2, D3.11**

- _Goal:_ A `determinate` Errand whose approval included the merge lands with no ask when nothing at all brought the
  person in, and in every other case comes back to the merge ask.

- _Note:_ This task is built only once `errand-merge-release` has landed its conditions, its decision record and the
  merge command's check of them. If it has not, D3.11 and this task stay unbuilt until that unit's spec is amended to
  take them. With them go criteria 3, 29 and 38, and the two success lines on a merge given ahead itself: the one on
  the log and the review record it needs (criterion 35), and the one on its act entry (criteria 39 and 40). Logging
  every ask stays here, and so does the check that a log shows a grant (Task 4.2).

    - `[ ]` **5.5.a Add the merge to a grant, and take it back**
        - `acts` admits `merge`, with `--entries` only, and only where the first step could offer a merge word (the
          spec's § Prerequisites). The confirmation shows its conditions, the merge method, the methods the host allows
          (`resolveMergeMethod`), the project's paths and size limit, and that any stop ends it.
        - `merge.given_ahead`, `merge.given_ahead_excluded_paths` and `merge.given_ahead_max_lines` are read from the
          base branch's copy on the remote, with the first step's own reader. The grant keeps what the confirmation
          showed in the form that step's check takes: the digest of the paths and the limit, the base branch, the
          method and the host's policy fingerprint.
        - Build `test-first` (one behavior at a time):
            - no merge is offered with the step off, with no path list, with a size limit that is no whole number of at
              least 1, with review switched off, with no merge method that resolves, with no required check on the base
              branch, in a clone with a read source, alone or beside a publisher, and where the settings copy or the
              host cannot be read. The rest of the approval still holds
            - an empty path list offers it
            - a raise on an open Errand offers no merge, and once the log shows a grant neither does any ask that can
              give a merge word
            - a merge word given before the grant no longer counts once the log shows one, while it stands and after it
              ends
            - taking the merge back leaves the rest of the grant, asks nothing and is logged
            - one taken back in one clone gives no merge in another, where the sync keeps that copy of the grant, where
              it drops it, and once the conflict is discarded
            - a run moved without leaving loses it, and one left and resumed keeps it

    - `[ ]` **5.5.b Check the run and the shipped conditions at the exact head**
        - The first step's one function checks the shipped conditions, from what the grant holds. That step's own
          request goes by a merge word and can never merge without one, so this merge names the grant's generation in a
          request that is not that one.
        - The merge command also reads every look review has ended for this Errand (`createReviewOutcomePort`), at any
          head and from any launch.
        - While the grant gives the merge, nothing has ended it and nothing is owed, the `merge` boundary returns
          `continue` with the merge command and logs no stop. Where a condition fails, that command logs the end of the
          merge given ahead with the condition, and names the boundary. Only what D3.11 names ends it.
        - Build `test-first` (one behavior at a time):
            - a run whose conditions all hold merges through the boundary, with no stop in its log
            - each shipped condition failed in turn logs that end once, and the boundary, once the change is ready
              again, gives the merge ask with that condition named and never returns the command again
            - each kind of stop, answered and not, ends it: a boundary's, a break-out, a held commit, a suspension, a
              findings ask and an author check's
            - a reversal, an owed decision, and a look with findings that the log does not name each end it
            - a changed path, size limit, merge method or list of methods the host allows, looser or stricter, brings
              the merge ask
            - a place that can no longer offer it, a `branch.base` that names another branch than the one approved,
              every required check skipped, and a missing or blocking host review each bring the merge ask
            - each halt the spec's § Prerequisites names ends nothing, and the same command merges once it is repaired:
              a log with an open conflict, a malformed entry or an unknown one, and one this fetch did not reconcile.
              It is logged as a stall, save where the store takes no write to that log, as with a malformed entry
              (`prepareRefPut`)
            - an attempt the host did not confirm, run again, checks every condition afresh, merges once and leaves two
              act entries
            - an accepted stop, and review switched off, are no settled review
            - an Errand left and resumed, one whose review was still open, one whose base the merge command brought in,
              one whose failed check was put right first, one whose check started again just before the merge, and one
              halted by a stall still merge
            - a base that moves after the approval: the merge goes ahead at the new head only where every condition
              holds there
            - each case of Task 3.4 again, with a merge given ahead
            - a concern found on the way, which no ask showed, is in the close's `notice`
            - the act entry names the grant's generation and holds the evidence in D2.5's form, in at most 2,000
              characters with a base branch name of 244, and the close entry names what landed

### `[ ]` **5.6 Run approved entries of each tier end to end** — validate exit criterion at segment scope

- _Goal:_ The exit criterion of this phase holds from end to end against a test host.

    - Where Task 5.5 is built, a third entry merges on its given word with no ask.
    - Request `arc check segment`.

## **Phase 6:** Shipped text and decision records

_Purpose:_ Bring the rules, workflows and records into line with what the code now does, and retire the old term.
Framework text is edited in the package and synced to `.arc/`.

_Mode:_ `replication` — closes on every file D4.1 and D4.2 name, checked by one test for the retired term.

_Exit criterion:_ The retired term is in no file D4.1 names, each file D4.2 lists carries its change within its read
limit, and the new ADR, its cross-references and the `PROJECT-PRD` text are in place.

### `[ ]` **6.1 State the Approval-Gate Invariant and the rules that follow it — D1.6, D1.7, D4.2**

- _Goal:_ A session that reads only the rules knows what a grant releases, what it never releases, and that nothing but
  the grant itself is permission.

    - `DEV-RULES.ARC` takes D1.6's text and D4.2's changes by section, and every link to the old section follows.
      `AGENT-BRIEF.ARC` takes its three new terms and the corrected "Interlock" entry.
    - `DEV-RULES.ARC` also takes D4.2's rule for every ask of a run that no boundary makes, and a contract test holds
      it there. No workflow states that rule again but `session-recover` (Task 6.2.c).
    - `DEV-RULES.ARC` is 38,285 bytes on `main` against a limit of 39,000 (`read-budget.json`), so text it gains is
      mostly paid for by text it loses.
    - The sentence on a merge given ahead joins only where that step has shipped.

### `[ ]` **6.2 Bring the Errand and review workflows under the boundary — D3.2, D3.3, D3.8, D3.9, D4.2**

- _Goal:_ A session carries a granted Errand from start to close by following typed results, with no condition about
  levels in the text it reads.

- _Note:_ `run-errand` is 38,971 bytes and `code-review` 38,999 on `main`, against 39,000. Each gains text only as it
  loses as much. The limit is not raised.

    - `[ ]` **6.2.a `run-errand`**
        - The offer of a run with its plan, the three boundaries, the start with a grant, the record read before a
          resume, the agent's own break-outs, what D2.7 says for each answer short of ready, the tests for an undecided
          point, and the next entry after a close.
        - Every commit and push the text holds follows Task 2.1's rule, a build repair and a push to an open change
          request included.
        - On a granted run a concern found along the way is logged with its proposed route, and the run goes on. One
          that cannot wait breaks out, and so does a finding that the Errand itself needs a written design.
        - `arc errand check` before the open is stated once, for every start the text names: the launch, the next
          Errand at a close, and a blocking Errand after a leave. So is the check of the entry against the code, which
          comes before a start nobody was asked about too. An entry already resolved opens no Errand and asks to be
          removed.
        - The report at a close names the level in its header and shows the text that the closing command gives for the
          person.

    - `[ ]` **6.2.b `code-review`**
        - A grant is the exception to the rule that publication keeps its ask.
        - The commit and the push of approved fixes follow Task 2.1's rule too, whatever their report named.

    - `[ ]` **6.2.c `drain-inbox`, `choose-errands`, `init-design-unit`, `session-recover` and `session-handoff`**
        - The offer to approve queued entries, in both workflows that set the queue, which leaves out and names each
          whose approach still needs settling, one queued earlier included; what a promotion's ask carries; and that a
          recovery stop holds under every grant.
        - The session that stopped logs a recovery stop: the stop before the person sees it, shown below what `arc
          autonomy note` returned, and the answer before anything goes on, there or in a fresh session.
          `session-recover` states this itself, since a stopped recovery may not have reloaded the rules. Where it
          cannot write the stop, it tells the person so, and that a merge given ahead still stands. The answer then
          counts as it does today.
        - The finalize pass in `session-handoff` runs `arc errand close` itself, so it shows the closing text as
          `run-errand` does, and its report names the level in its header.
        - Its push of an Errand's checkpoint follows Task 2.1's rule. It is asked for only where the branch has
          something to send.

    - `[ ]` **6.2.d The tests that hold these workflows**
        - The contract tests that read `run-errand` and `code-review` follow the new text,
          `run-errand-review-request.test.ts` and `locus-methodology-contracts.test.ts` among them. One holds
          `session-recover` to logging the stop before it is shown and the answer before any way on that it allows, and
          to its way on where the stop cannot be logged. One checks that the overlap check comes before each start
          `run-errand` names, and one that both workflows that close an Errand show the closing text, and that both
          name the level in the header of their report with that text and without any.

### `[ ]` **6.3 Update the strategies and the reference text — D4.2**

- _Goal:_ A person deciding whether to use a level finds one account of it, and no shipped page still calls the task
  interlock an always-stop.

    - `strategy-session-operations`, `strategy-workflow-authoring` and `strategy-work-organization` take the levels and
      the grant. `strategy-team-coordination` takes `autonomy.ceiling`, whose line in the shipped `arc-config.yml` is
      Task 1.5's.
    - `QUICK-REFERENCE`, the template and this project's copy, takes the five verbs and both settings.
      `command-surface-documentation.test.ts` checks its commands.

### `[ ]` **6.4 Replace "review increment" everywhere it ships — D4.1**

- _Goal:_ No shipped file and no printed message uses a term whose definition a grant has made false.

- _Approach:_ The check for the term comes first and fails on today's text. It joins lines before it matches, since
  `assess-parallel-fit`, `session-loop` and the root `README.md` each split the term across a line. It matches the
  hyphenated form as well, and links to the section Task 6.1 renames.

    - Scope: `arc/`, `templates/`, the synced `.arc/system/` and `.arc/reference/` copies, the root `README.md`,
      `.arc/reference/PROJECT-PRD.md`, and the project strategies.
    - Two printed messages, in `lib/session-init/current-wu-reconcile.ts` and
      `scripts/review-gate/core/response-plan.ts`, and the tests that hold them.
    - A task's boundary says "task", an Errand's "increment", and the general rule "autonomy span". ADRs, archived
      records, research and `docs/` keep the term.
    - An inbox capture for `docs-content-sweep` records the change for the later rewrite of `docs/`.

### `[ ]` **6.5 Amend `PROJECT-PRD` and write the decision records — D4.3, D4.4**

- _Goal:_ The project's own principles and decisions say what the code does, and a reader of an older record is led to
  the new one.

- _Note:_ The Owner is asked before the ADR that supersedes ADR-016 is written. The ask shows what it will record.

    - The two principles and the Out of Scope entry take D4.3's text as written.
    - The new ADR records what D4.4 lists. ADR-016 is marked superseded, and ADR-001, ADR-018, ADR-030 and ADR-051 take
      their cross-references. If a later record has replaced ADR-018, that one takes it.

### `[ ]` **6.6 Run one real Errand of each tier in this repository — D3.1**

- _Goal:_ Two real Errands, one `determinate` from the queue and one `judgment` from its plan, have run under a grant,
  and every stop and act in their logs was computed by a boundary or a command.

- _Note:_ An Errand's checkout is cut from `main`, so `npx arc` there runs `main`'s build, which has none of this. Both
  runs call this branch's build by its path and follow this branch's workflow text.

- _Context:_ The project manager supplies the two queue entries. Each Errand still brings its merge to the person.

    - Before either run writes a grant, Task 1.1's measurement passes on this branch with `main` merged in.
    - Read each log back with `arc autonomy show`, and record any stop that carried no decision.

### `[ ]` **6.7 Check every file the sweep names** — validate exit criterion at segment scope

- _Goal:_ The exit criterion of this phase holds, with the term check, the read limits and the package sync all passing
  on one tree.

    - Request `arc check segment`.

## **Phase 7:** Verification

### `[ ]` **7.1 Complete verification** — load and follow `verify-design-unit.md`

---

## Success Criteria

- `[ ]` Under full protection, with commits and pushes released, a `determinate` Errand from an approved entry whose
  review finds nothing and which meets no break-out runs from its start to its merge ask with no stop (criterion 1)

- `[ ]` A `judgment` Errand under the same settings stops once before its build, for its plan, and then runs the same
  way (criterion 2)

- `[ ]` Where the merge given ahead has shipped, a `determinate` Errand approved with its merge lands with no ask when
  every condition holds, and the merge names the word and the evidence it relied on (criterion 3)

- `[ ]` One real Errand of each tier has completed such a run in this repository, with every stop and act computed by a
  boundary or a command (criterion 4)

- `[ ]` At settings nobody chose, a granted Errand stops at its first commit while the interim holds, and its
  confirmation said so. With only the commit command always on, commits are released by the full rule and pushes by the
  interim (criteria 5, 28)

- `[ ]` An Errand with no grant, and one under partial protection, meets the stops it meets today, apart from being
  offered a run (criterion 6)

- `[ ]` No raise takes effect without an answer to the exact text, and an ID whose terms changed or that was given for
  other work returns the new text (criterion 7)

- `[ ]` Each coordinate changed suspends the grant at the next boundary, changed back it resumes on the person's word,
  and left changed it needs a confirmation that names the change (criterion 8)

- `[ ]` A granted Errand runs in one clone, moves with its whole log when it is left, needs a new confirmation when it
  is not, and stays ended or replaced in both clones after a sync and after a discarded conflict (criterion 9)

- `[ ]` Every acting command refuses each state D2.4 names and goes through after its repair, and an Errand whose grant
  ended after a released commit spends and publishes nothing before the person has seen that commit (criterion 10)

- `[ ]` An edited entry, a dropped one and one opened by another person start with no grant, and after a close or a
  merge an approved entry starts only while the queue still offers it (criteria 11, 24)

- `[ ]` Every provisional decision leads the next ask with its commit or files and takes its own answer, no merge or
  promotion goes ahead before that, and a reversal brings its correction first (criterion 13)

- `[ ]` An overlapping path stops a run once, and an overlap read that did not settle is in the merge ask (criterion 14)

- `[ ]` `autonomy.ceiling: task` refuses a new grant, suspends a live one and leaves an entry's grant unused (criterion
  15)

- `[ ]` After a compaction the recovery page shows the grant and what is owed, and the session reads the plan and the
  open span before it resumes (criterion 16)

- `[ ]` No command that D2.10's rule names reads a finished Errand's grant or log or starts a process for one, a refresh
  after a close and a full rebuild included (criterion 17)

- `[ ]` Every stop report gives the span's range and a command that shows it, or its commits where a base merge is
  inside, with uncommitted work apart (criterion 18)

- `[ ]` Each limit's sign can be read with `arc autonomy show` or in the act's own record (criterion 19)

- `[ ]` The Approval-Gate Invariant, the new ADR, the cross-references and the `PROJECT-PRD` text are in place, and the
  retired term is in no file D4.1 names (criterion 20)

- `[ ]` The confirmation names the reads the pass ceiling does not count, and a run makes them with no stop and spends
  no complete pass on them, unless only a hosted source can make them (criterion 22)

- `[ ]` Where `host-policy-evidence` has shipped, a base merge known to be needed before the merge ask comes before it,
  and the person is asked once. One needed only after the ask makes a new head and asks again, unless the merge was
  given ahead and its conditions hold there (criterion 27)

- `[ ]` A merge given ahead and taken back in one clone gives none in another, and a changed merge method brings the
  merge ask (criterion 29)

- `[ ]` The merge ask states what review itself answers for the exact head, says in words when review is switched off,
  and an Errand the session calls exempt is read (criterion 33)

- `[ ]` The base merge a merge result names adds no stop, any other stops before its commit, a lost host or an ended
  wait halts with its command kept, and a hosted launch review will not resume is not launched again (criterion 34)

- `[ ]` Every ask of a run is a stop with its own answer, one that review composes included (criterion 35)

- `[ ]` A recovery stop that cannot be logged says so when it asks, and the answer counts as it does today (criterion
  41)

- `[ ]` A merge given ahead goes through only on a log with no stop, no reversal and nothing taken back, and a review
  record with no findings (criterion 35)

- `[ ]` Another complete pass chosen at a findings ask is the next look, in any session (criterion 36)

- `[ ]` A log that holds an entry this build does not know releases nothing and logs no stop, the command says to
  update, and another entry can still be added to it (criterion 37)

- `[ ]` A queue's confirmation offers the merges only where a merge word can be offered, shows the paths, the size
  limit, the merge method and the methods the host allows, and a later change to any of them brings the merge ask
  (criterion 38)

- `[ ]` An Errand that has had a grant is offered no merge at a change gate and no merge word, and none given before
  counts, and the close entry names what landed, also where the log holds only an ending (criteria 35, 39, 40)

- `[ ]` The act entry of a merge given ahead names what released it and holds one ID or count for each condition both
  steps share (criteria 39, 40)

- `[ ]` Every way a run can end, a merge, a close, a close with nothing changed, an abandon, a promotion, a rolled-back
  start and the person's own word, ends its grant and leaves a log that says which (D3.12, criterion 24)

- `[ ]` All quality gates pass (tests, linting, type checking)

- `[ ]` Ready for integration
