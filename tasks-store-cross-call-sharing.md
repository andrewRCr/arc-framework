# Task List: store-cross-call-sharing

- **Design:** `spec-store-cross-call-sharing.md`

---

## **Phase 1:** The latency check, on today's code

_Purpose:_ Build the check and its fixtures before anything they measure, and run them on unchanged code, so that every
later phase is measured against a record of where each command stood.

_Mode:_ `slice` — closes on a check that measures every bound command and shows that each part it measures ran.

_Exit criterion:_ On the small fixture, each measured command's run on today's code passes its evidence checks, and each
seeded failure fails its run. The first run's record holds each small case's starts, decodes and parses and whether they
repeat, the long-idle case's starts at both sizes, and hosted Linux's medians.

### `[ ]` **1.1 Publish the five diagnostics events — § 1.3**

- _Goal:_ A subscriber in the CLI's process sees every decode and parse the ref store makes, how the projection start
  ended and what a pull handed its merge. A run with no subscriber does none of that work.

    - `[ ]` **1.1.a Publish decodes and parses**
        - One module under `lib/store/` owns the channels' names and payload types. A payload is built only when its
          channel has a subscriber, and its session field reads none until a session exists. Each of the five events has
          a channel of its own, so a subscriber can take the projection start and the pull alone.
        - The publishers are those in § 1.3's table. `readRefContent` and `checkProjectIdentity` take bytes and text
          today, so their callers hand them the blob ID. A content parse includes putting a never-projected kind's JSON
          in canonical form, which `readRefContent` does before any parser runs.
        - One function builds the decode key of § 3.3, for the event now and for the session's kept decodes in Phase 3.
        - § 1.3's rule governs over its table: search `lib/store/ref/` for anything else that decodes or parses a stored
          blob on a measured path, and publish there too.
        - Build `test-first` (one behavior at a time):
            - a listing publishes one decode a record, and one parse event for each metadata parse and each content
              parse
            - a record of a never-projected kind publishes one content parse, whether or not its kind has a parser
            - a lookup by an Errand's claim publishes the parse of the claim's ID
            - a listing that returns the project identity publishes the identity check's parses apart from the record's
            - a conflict beside a record publishes its target's parse, and an archived folder its decode
            - `store.changes` over a window publishes its replay's content reads as decodes with no session
            - a missing blob publishes no decode
            - with no subscriber, no payload is built
            - with a subscriber to the projection start and the pull alone, no decode or parse payload is built

    - `[ ]` **1.1.b Publish how the projection start ended**
        - `refreshProjectionRoot` knows whether it replayed a window, rebuilt or had nothing to apply, and
          `startUnderLease` rebuilds an unusable index itself. The answer travels out on `startProjection`'s result, and
          `registerProjectionHooks` publishes it with the outcome it ignores today.
        - A window refused for any reason but `state-unresolvable` leaves the checkout behind while the start still ends
          `ready`. The event reports that as none of the three, and a measured run that carries it fails.
        - Build `test-first` (one behavior at a time):
            - a caught-up checkout reports nothing to apply, and one behind by a resolvable window reports a replay
            - a window that does not resolve reports a rebuild, and so does an unusable index
            - a window refused for another reason is not reported as nothing to apply
            - a skipped and a refused start each publish their outcome

    - `[ ]` **1.1.c Publish what a pull merged**
        - `pullRemote` publishes where it calls `onMerged`: the remote, the name of each incoming ref handed to the
          merge, and every notice the fetch and the merge raised.
        - Build `test-first` (one behavior at a time):
            - a pull whose tips are all equal names every incoming ref and carries no notice
            - a ref the merge holds back (`captureLifecycleHolds`) is named, and its notice is carried
            - a fetch that fails publishes nothing

### `[ ]` **1.2 Build the two fixture stores and their checkouts — § 1.2**

- _Goal:_ Two stores that differ only in their ended units stand in for a project early and late in its life, and
  between them hold every case the measured commands have to reach.

- _Approach:_ Extend `createProjectionTimingTemplates` rather than write a second builder. `ProjectionTimingCounts`
  gains the new roles, and the templates its current callers ask for stay as they are. Every UID and batch ID in the new
  fixtures is derived, not random, so two builds hold the same records in the same order.

    - `[ ]` **1.2.a Seed ended and renamed units**
        - Clone each new role through `importStream` from a prototype that the store's own lifecycle writes produce, as
          the builder does for its present roles.
        - § 1.2's table gives the counts. Some live units are renamed, 60 of the large store's abandoned units are
          renamed before they end, and each rename is in the registry's `lineageFormerSlugs`.
        - The cases run in an integration test over reduced counts.
        - Build `test-first` (one behavior at a time):
            - each role's count reads back through `store.list`, and the two stores' live listings are equal
            - an abandoned and a decomposed unit each resolve to their transition record by current name and by former
              name

    - `[ ]` **1.2.b Seed the live workload**
        - Live units: at least 60 distinct dependency names, each a former name of a live unit or the name of an ended
          unit. Each former name sits on an edge that changes its unit's depth or readiness.
        - The current unit: a cohort, a task list, notes, and at least 800 distinct slug-shaped words across its
          records, some of them former names and some names of ended units.
        - The person: working memory whose prose names a renamed unit, for Phase 4's report. No inbox entry's
          `WU_Target` names one: the agenda would stop at the repair it offers (`compileUserReferences`), before its
          freshness note. Entries are seeded in the personal, current unit's and project lists, each list saved.
        - Build `test-first` (one behavior at a time):
            - no dependency name is a live unit's current name, and the distinct names and words reach their counts
            - resolving a seeded former name changes the depth or readiness that `arc status --project` derives
            - each of the three lists reads back with its entries

    - `[ ]` **1.2.c Link the checkouts and remotes**
        - One local repository serves as the state remote (role `push`, the same refs as the store) and as `origin`. It
          holds the base branch and the current unit's branch.
        - The current unit's checkout is on its branch, level with its upstream and with commits of its own. The base
          has moved since it branched, and the primary's base is level with the remote's.
        - Twenty linked checkouts, each claimed as `addLinked` claims one, caught up with the store.
        - Each case runs in a copy, whose remote URLs and worktree links have to name the copy
          (`PreparedRepositoryTemplate`'s `multi-clone` rewrites).
        - Build `test-first` (one behavior at a time):
            - a copy's `git worktree list` names 21 checkouts, all inside the copy
            - the state remote's refs equal the store's, and a pull in the copy changes nothing
            - the unit's branch is level with its upstream and diverged from the base

    - `[ ]` **1.2.d Seed the two windows**
        - The current unit's handoff anchors sit 250 store writes back, other units' writes among them. Inside that
          window the unit closes a task and changes its notes, its cohort's document changes and another unit changes.
          The handoff's commit is in the fixture's Git history.
        - The long-idle case is a separate copy at each size, where one linked checkout's projection is 250 store
          commits behind.
        - Build `test-first` (one behavior at a time):
            - `store.changes` from the handoff version returns the seeded changes and the other units' writes
            - the long-idle checkout's index names a version 250 commits back, and its window resolves

### `[ ]` **1.3 Drive the built CLI and compare its counts — § 1.1, § 1.3, § 1.4, § 1.5**

- _Goal:_ One file in the e2e tier reports, for each measured command at each store size, how many Git processes its run
  started and what it decoded and parsed, and fails on any difference from a set row.

    - `[ ]` **1.3.a Run a command and count its work**
        - A test helper runs `bin/arc.js` in a fixture checkout, once to warm up and once measured. Starts come from
          `GIT_TRACE2_EVENT`, and events from a module preloaded into the CLI's process that writes what it receives to
          a file.
        - A start is a trace session whose ID has no parent component, so a process that Git itself starts is not
          counted.
        - Build `test-first` (one behavior at a time):
            - a command that fetches counts the fetch and none of the fetch's own children
            - events and starts from the warm-up are not in the measured run's counts
            - a run that exits with an error fails its case with the command's output

    - `[ ]` **1.3.b Compare the counts with the bounds table**
        - The table sits beside `projectionPerformanceBounds`, keyed by command, case, store size and, for time,
          platform. It also names each kind whose results are not kept. It starts with no row and no kind named.
        - The comparison is a pure function over the measured counts, so its rules are tested without a fixture.
        - Build `test-first` (one behavior at a time):
            - a count above its row fails, and so does one below it, naming the command, the store size, the count and
              its row
            - starts that differ between the two sizes fail even where each meets its own row
            - one key decoded or parsed twice in one session fails; the same key in two sessions, or outside any, does
              not
            - a repeated decode or parse of a kind the table names as not kept passes, and a parse reported as not kept
              of any other kind fails

    - `[ ]` **1.3.c Measure every command at both sizes**
        - The nine cases of § 1.4 run in the current unit's checkout at each size, and the long-idle `arc status --json`
          runs first in its own copy with no warm-up.
        - Every count is Linux, so the fixtures and the measured cases run only there. The nightly whole-suite run takes
          the e2e tier on Windows and macOS.
        - A case with no row is measured five times. The file prints each run's counts, whether they agree and any key
          repeated in one session, and compares them with nothing. A long-idle repeat takes a fresh copy.
        - _Retired in:_ Phase 6
        - The two session-start commands are left out at the large size, where one run on today's code takes minutes and
          `arc check increment` runs a changed e2e file.
        - _Retired in:_ Phase 3
        - The fixture builds and the measured runs each carry a named, explicit time limit.

### `[ ]` **1.4 Require evidence that each measured part ran — § 1.3**

- _Goal:_ A run that skipped, refused or never reached a part it claims to measure fails, whatever its counts are.

- _Context:_ § 1.3's list is the evidence known now, and its rule governs: a measured part that the list does not show
  gets evidence of its own here.

    - `[ ]` **1.4.a Show the projection start and the pull**
        - Every run's projection start ended `ready`, with nothing to apply outside the long-idle case. In the two
          session-start commands the pull names exactly the state refs that `fetchRefRemote` fetches from the state
          remote for this identity, history refs aside, with no notice; that list comes from the fixture, not from the
          pull's event. The long-idle case shows its projection's state before and after, and a replayed window.
        - Each case runs against a fixture copy changed to cause it.
        - Build `test-first` (one behavior at a time):
            - a ref the merge holds back fails the run
            - a seeded state ref that the pull's event leaves out fails the run
            - session start with its remote sync turned off, so that it never pulls, fails
            - a skipped projection start fails
            - a caught-up checkout whose index is made unusable after the warm-up rebuilds and fails its case
            - a long-idle checkout whose window does not resolve rebuilds and fails its case

    - `[ ]` **1.4.b Show that the unit's branch was compared**
        - Both status envelopes: every slot `ok`, every `remoteEvidence` `exact`, `worktree` `clean` and, at session
          start, `baseDistance` `diverged`. The agenda carries `base-drift`, and neither `degraded-slot` nor
          `no-upstream`.
        - Build `test-first` (one behavior at a time):
            - with no `origin`, the two session-start runs and the handoff run each fail
            - with no branch checked out in the unit's checkout, the same three fail

    - `[ ]` **1.4.c Show each command's own output**
        - Each command's output carries what § 1.3 lists for it from the seeded records.
        - Build `test-first` (one behavior at a time):
            - a dependency edge to a target the store does not hold fails the `arc status --project` case
            - a freshness note that reports itself unavailable fails the agenda's case
            - a list that was never saved fails its `arc inbox` case
            - a checkout missing from the roster fails the `arc locus` case

### `[ ]` **1.5 Time each command beside the fan-out — § 1.6**

- _Goal:_ The timing file measures what a person waits for each bound command on the small store, and a median over a
  set bound fails the file instead of only being recorded.

    - `[ ]` **1.5.a Fail the ten-file fan-out over its bound**
        - `store-ref-projection-timing.test.ts` checks only that its medians are finite. The ten-file fan-out's median
          now has to meet `tenFileFanOut` on each platform, after the measurements are written, so a failed run still
          records them.
        - Build `test-first` (one behavior at a time):
            - a median over its bound fails, naming the case, the median and the bound
            - a median at its bound passes
            - a case with no bound on this platform is recorded and passes

    - `[ ]` **1.5.b Time the nine commands**
        - Each case runs the built CLI in the small fixture's unit checkout: one warm-up, then the file's 11 samples,
          with no Git trace and a subscriber to the projection-start and pull channels only, so the decode and parse
          channels have none and do no work. The medians join `projection-timing.json`.
        - No command has a bound yet. The large store's cases join in 6.3, once session start no longer grows with the
          store.
        - Each sample shows its projection start and, in the two session-start commands, its pull, as 1.4.a requires,
          and passes 1.4.b's and 1.4.c's checks of its output once its clock stops, so a sample that skipped a part
          fails its case and sets no bound.
        - Build `test-first` (one behavior at a time):
            - a sample whose projection start is skipped fails its case
            - a session-start sample with its remote sync turned off fails its case
            - a sample whose freshness note reports itself unavailable fails its case

### `[ ]` **1.6 Run the timing files on hosted Linux — § 1.6**

- _Goal:_ Hosted Linux runs both timing files wherever Windows and macOS do, so a time regression that moves no count
  shows the next night at `main`'s head.

- **Additional Context:** `notes-store-cross-call-sharing.md` § For the build, on the other work that changes these two
  jobs and the rule files.

    - `ci.yml`'s `portability-timing` and `full-portability.yml`'s `full-portability-timing` each gain `ubuntu-latest`
      and a Linux step that logs the machine's load beside the other two. `ci.yml`'s wait for load to settle already
      reads `loadavg` off Windows, so only its comment changes.
    - `review-gate-workflows.test.ts` pins both matrices and the steps before `measure`, and changes with them.
    - `reportArtifact` (`lib/portability-verdict/reports.ts`) admits only Windows and macOS reports, so the verdict
      script passes over a Linux timing report. A test pins that, since the script compares the Windows and macOS pair.
    - `DEV-RULES.PROJECT.md` describes `portability_timing_only` as the Windows and macOS timing job, and names Linux
      too.
    - `ci.yml`'s `portability_timing_only` input describes its run as Windows/macOS operation timing, and names Linux
      too.

### `[ ]` **1.7 Record the first run — § 1.1, § 9** — validate exit criterion at segment scope

- _Goal:_ The check is shown to measure what it claims on code that nothing has sped up, and each command's starting
  point is on record.

    - Run the e2e file: every case at the small size, the long-idle case at both, and each command except the two
      session-start ones at the large size.
    - Dispatch the timing job at the pushed head (`gh workflow run ci.yml --ref <branch> -f
      portability_timing_only=true`) for hosted Linux's medians.
    - Record in `notes-store-cross-call-sharing.md`: each case's counts and whether five runs agree, the long-idle
      case's starts at the two sizes, the medians and the CI run ID.
    - A long-idle case whose starts differ between the sizes goes to `amend-design`, as § 1.2 says. A count that varies
      is traced before Phase 6 sets its row.
    - Request `arc check segment`.

## **Phase 2:** The read session

_Purpose:_ Give each bound command one snapshot of the store to read through. One command reads through it first, and
the session's end, version and refusals are settled on that path before the larger commands move to it.

_Mode:_ `slice` through Phase 3 — closes on bound commands that read one snapshot at a cost in Git starts that does not
follow the store's size.

### `[ ]` **2.1 Read `arc inbox` through one session — § 2.1, § 2.2, § 2.10**

- _Goal:_ `arc inbox` answers each of its three selectors from one listing of the store's refs and one object reader,
  and prints what it printed before.

    - `[ ]` **2.1.a Open a read-only view over one capture**
        - The session binds the selected repository, lists the tips once, history refs included, and keeps one
          `RefOperationScope` open until it closes. Its context carries that capture, and `readRefTips` answers from it.
        - The view offers `read`, `list`, `version`, `history`, `changes` and `lookup`, and neither batched read.
          `write`, `batch`, `push`, `pull` and `maintain` throw a programming error.
        - From here each decode and parse event carries the session it ran through.
        - The cases run in both layouts.
        - Build `test-first` (one behavior at a time):
            - two reads and a listing share one tip listing and one object reader
            - once the capture and the reader are open, a point read and a slug lookup each start no Git process of any
              kind
            - a read after another process's write still gives the snapshot's answer
            - each of the five other operations throws, and the store is unchanged
            - closing ends the reader's process, after a success and after a thrown error

    - `[ ]` **2.1.b Hand out a store handle**
        - The handle is composed with the store in `lib/store/create.ts`, where the ref ports are known, so the `Store`
          contract gains nothing. It is an explicit object that lives for one command: never module state, never keyed
          by an executor, never reached through an ambient context.
        - It opens its session at the first read and passes everything but a push to the live store, ending the session
          first at a write or a pull (2.4). Like the view, it offers no push: a push through it throws a programming
          error, and a command that pushes uses the store it composes. The tracked-state check
          (`findTrackedStateRefusal`) still runs once for each composed store.
        - Build `test-first` (one behavior at a time):
            - a command that never reads starts no Git process for a session
            - reads that arrive together open one session
            - over a `HEAD` that tracks ARC state, each read returns today's refusal
            - with `ARC_IN_REPO_STORE` set, the handle opens no session and reads as today
            - a push through the handle throws a programming error

    - `[ ]` **2.1.c Give `arc inbox` the handle**
        - `openInboxRuntime` composes the store with the identity it resolves, and its dormant arm still returns before
          any identity is read. `arc route` and the Errand queue share it and act on what they read, so only the listing
          (`handleInbox`) reads through a handle.
        - Build `test-first` (one behavior at a time):
            - each selector's output equals the live store's on one fixture
            - the store reads no identity configuration of its own during the listing
            - `arc route` still reads the live store

### `[ ]` **2.2 Answer every other read from the session — § 2.5**

- _Goal:_ Whatever a command asks through its session, the answer describes one moment, including the reads that today
  go to live refs whatever version they sit beside.

    - `[ ]` **2.2.a Pin lookups, reads by UID and history**
        - `readUidAttempt` asks for a ref by name, and through a session it asks for the captured tip.
          `historyRefRecord` walks from captured tips.
        - The session keeps its own lookup capture. It neither reads nor fills the module-level one in
          `readCapturedLookupTrees`.
        - That capture is not checked again, so a point read by name leaves out the live store's
          `revalidateLookupAcquisition`. A capture that met a missing object is not kept.
        - Each pinned read below follows another process's rename, change or end of the unit.
        - Build `test-first` (one behavior at a time):
            - a lookup by slug, by claim and by branch answers as the snapshot has it
            - a read by UID and a `history` call do too
            - an entry put in the module-level capture before a fetch is not served
            - with another unit's directory removed after the capture and the reader reopened, a read of an archived
              unit by name answers, and a new session refuses it as the live store does
            - a ref listing that fails is reported by each read that needed it, and none answers as empty

    - `[ ]` **2.2.b Read other versions through the session**
        - The session keeps each version's manifest capture it reads, and does not check it again. `changes` forwards
          its input whole and keeps its own memo for its window.
        - Build `test-first` (one behavior at a time):
            - two listings at one saved version read its manifest once
            - with an unrelated directory of that manifest removed between them and the reader reopened, the second
              still answers, and a new session refuses the version
            - a read that names the session's own version comes from the capture
            - `changes` between two versions equals the live store's answer
            - a version this repository does not hold is refused as today

### `[ ]` **2.3 Retain the session's version once — § 2.4**

- _Goal:_ A session writes at most one version keeper, and a failure to write it costs only the call that needed it.

    - Retention runs over the session's captured tips through `saveCapturedManifest`, and the session remembers a
      success. A call that arrives while an attempt runs shares it, and tries again if that attempt failed.
    - The cases run on both ref formats.
    - Build `test-first` (one behavior at a time):
        - opening a session retains nothing
        - the first listing that names no version retains it, and so does a first `version()`; later ones write nothing
        - a listing refused at its own admission, and one that names a version, retain nothing
        - a held keeper lock refuses that one call, and the next such call retains the version
        - two calls made together retain the version once; when that attempt meets a held keeper lock, its own call
          refuses and the waiting one tries again
        - where a competing checkout's token is the one kept, the version is returned as today

### `[ ]` **2.4 End the session at a write or a pull — § 2.3**

- _Goal:_ A command that writes or pulls partway reads its own change afterwards, and a pull that brought only missing
  history leaves it reading the state it had.

    - `[ ]` **2.4.a End it before a write**
        - The session ends before the write reaches the live store. The next read waits for the write to settle and
          opens a new session, and reads already running finish on the ended one.
        - Build `test-first` (one behavior at a time):
            - a read after the command's own write sees it
            - a refused write and a thrown one each let the next read open a session
            - a read in flight when the write starts gives the old snapshot's answer

    - `[ ]` **2.4.b Carry on after a pull that brought only history**
        - A pull ends the session whether it comes through the handle or through the context's sync port, which keeps
          the live store.
        - When it settles, the handle selects the location again and takes the next capture. The command goes on only
          where the location and every state ref (`isStateRef`) are as the ended session had them, new history refs
          aside; 2.5 covers the other case.
        - Build `test-first` (one behavior at a time):
            - a review read refused for missing history pulls through the handle (`retryEndedItemHistory`) and succeeds
              on a new session at the same version
            - a handoff read does the same through the sync port (`readStateHistory`)
            - a pull that fails and moves nothing lets the next read go on

### `[ ]` **2.5 Stop the command when the store moved — § 2.3, § 2.6**

- _Goal:_ No command prints a report that joins two stores or two states. It exits with a recoverable refusal that says
  what moved and to run the command again, and the rerun succeeds.

    - `[ ]` **2.5.a Find a changed location**
        - `LocalRefusalSchema` gains `store-moved`, a recoverable refusal naming the moved store. Its condition says
          whether the location or the state moved.
        - The session records its location at opening, and selects it again from the context with no repository bound:
          before it retains a version, and at the check at its end. Where a write or a pull ends the session early, that
          check comes before the operation reaches the live store. A read failure that `storeDirectoryVanished`
          attributes to the bound store refuses too, instead of restarting.
        - The cases run from each layout.
        - Build `test-first` (one behavior at a time):
            - a store directory placed under an open session refuses before the version is retained, and so does one
              removed
            - each refuses at the check at the end when it comes after retention
            - each refuses before a write through the handle, a pull through it and a pull through the sync port, and
              the live store is not called
            - a read that fails because the bound directory is gone refuses with `store-moved`

    - `[ ]` **2.5.b Find a state that a pull moved**
        - Build `test-first` (one behavior at a time):
            - a pull that brings history and also moves a ref refuses, and its condition says the state moved
            - so does a pull that changes a history ref the ended session held, although the version is the same
            - a store whose location changes while the pull runs refuses, and its condition says the location did
            - the rerun succeeds without that pull

    - `[ ]` **2.5.c Stop the whole command**
        - The handle keeps a move that any of its sessions finds, and every later read through it refuses. The handler
          runs the check at the end once its results are composed and before it prints, and exits 1 with `store-moved`
          in the command's own refusal shape: for `arc inbox`, `InboxResultSchema`'s `refused` state.
        - Build `test-first` (one behavior at a time):
            - a move found by a read whose caller swallows the error still stops `arc inbox`
            - the rerun lists the inbox from the new location

### `[ ]` **2.6 Read `arc status`, `arc status --project` and `arc locus` through a session — § 2.1, § 2.2, § 2.10**

- _Goal:_ The remaining commands that do not pull each report one snapshot, and an edit that the end hook takes in
  afterwards still lands.

    - `[ ]` **2.6.a Give the two status modes the handle**
        - `createSessionStatusContext` hands the handle to the modes that are measured. `readUserInbox` and the
          projection view's status (`readProjectionViewStatus`) read through it, and `storeSync` keeps the live store.
        - The status modes that are not measured (a named unit, `--user`, `--conflicts`, `--recover`) keep the live
          store, and with it the restart of one operation when the store moves.
        - `--fetch` pulls before the first read, so no session is open when it runs.
        - Build `test-first` (one behavior at a time):
            - each mode's output equals the live store's on one fixture, with and without `--fetch`
            - each mode lists the store's tips once for its own reads
            - a move found inside a probe exits with `store-moved` in place of the report
            - an edit that the end hook takes in (`runSecondCheck`) lands after the session has ended, and the printed
              report keeps its snapshot

    - `[ ]` **2.6.b Give `arc locus` the handle**
        - `handleLocus` composes the store with the identity it resolved and passes the handle to
          `runDerivedLocusStateProbe`. Its catch turns any error into `locus-read-failed`, so it asks the handle whether
          the store moved instead of reading the error.
        - Build `test-first` (one behavior at a time):
            - the roster and the entering frame equal the live store's on a fixture of several claimed checkouts
            - the store reads no identity configuration of its own
            - a sibling's review read whose history is missing here pulls it and succeeds
            - a move found inside the probe exits with `store-moved`

### `[ ]` **2.7 Keep the session across delivery's landing fetch — § 2.3**

- _Goal:_ Reading a delivery position in the middle of session start neither changes what the session's reader resolves
  nor runs Git's maintenance under an open reader.

    - `[ ]` **2.7.a Fetch the landed commit with no ref mapping**
        - `observeGitDeliveryLandingResult` passes `--refmap=`. Delivery execution calls the same function and takes the
          same argument.
        - The cases run on both ref formats, with a configured refspec that maps the landed commit to
          `refs/replace/<id>`.
        - Build `test-first` (one behavior at a time):
            - the fetch brings the commit and writes no ref under `refs/replace/` or `refs/arc/`
            - a landing is still derived for the merge, squash and rebase strategies

    - `[ ]` **2.7.b Run delivery's Git through the session's scope**
        - The handle binds an executor through its session's scope, whose `invoke` closes the object reader before a
          `fetch`, `maintenance` or `gc`. With no session open the executor passes through.
        - Build `test-first` (one behavior at a time):
            - a fetch through the bound executor starts only after the reader has exited
            - the next read opens a new reader over the same capture, with no second tip listing

### `[ ]` **2.8 Read session start, the agenda and handoff through one session — § 2.1, § 2.2, § 2.7, § 2.8, § 2.9**

- _Goal:_ Each session command's probes, the agenda compiled from them and the compaction seed describe one snapshot,
  taken after the pull, and nothing in those commands writes what it read.

- _Note:_ `handlers/status.ts` is 914 lines against a limit of 1,000, so new wiring goes in `handlers/status/`.

    - `[ ]` **2.8.a Open after the pull settles**
        - Where the user identity is known, which is where session start pulls (`userSlot` runs no probe without one),
          `composeSessionInitStatus` has the handle wait for its pull (`getStoreUser`), with a rejection caught, before
          the first read opens a session. With no identity the handle waits for nothing and starts no pull. Nothing the
          pull waits for may read through the handle.
        - Build `test-first` (one behavior at a time):
            - the first probe to read waits, and sees what the pull merged
            - a pull that rejects leaves the probes reading local state, as today
            - with remote sync off, the session opens at the first read
            - with no user identity, the first read through the handle starts no pull

    - `[ ]` **2.8.b Read every probe and the agenda from it**
        - The store-backed probes, the projection-removal slots, the project identity reader and
          `compileSessionInitAgenda` take the context's handle. Delivery's executor is the one 2.7 binds.
        - Build `test-first` (one behavior at a time):
            - session start's envelope and the agenda equal the live store's on one fixture
            - after the pull, the probes and the agenda's compile share one tip listing
            - a move found inside a probe stops each command with `store-moved`, the agenda in its own refusal shape

    - `[ ]` **2.8.c Write the compaction seed from the same snapshot**
        - The session's version is taken before the check at the end, and `writeSessionCompactionSeed` writes the seed
          with it once the check has passed. The check sits outside that function's catch, which turns an error into a
          failed seed and lets the command go on.
        - Build `test-first` (one behavior at a time):
            - the seed names the version that the printed result was read at
            - a pull that also moves a ref, and a store that moves while the pull runs, each stop the command with no
              seed written, and the rerun writes one
            - a move found while that version is retained stops the command with no seed written

    - `[ ]` **2.8.d Give handoff the handle**
        - Build `test-first` (one behavior at a time):
            - the handoff envelope equals the live store's on one fixture
            - a baseline whose history is missing here is pulled once, and the command goes on at the same version
            - when that pull also moves a ref, the command stops with `store-moved`

    - `[ ]` **2.8.e Stop re-reading at session start**
        - `createStoreUserReferencePrepareContext` ends with `revalidateLifecycleRecords`. Session start's call skips
          that check. `arc user reconcile-references` keeps it, in its preview as in its apply, and the apply keeps its
          second one under its lock (`runPreparedUserReferenceReconcile`). The checks of § 2.8 that compare two reads
          stay as written and read the snapshot.
        - `reconcile-revalidation-git-starts.test.ts` counts the check's starts at session start, and asserts instead
          that session start re-reads nothing.
        - Build `test-first` (one behavior at a time):
            - session start reads no acquired record a second time to compare it
            - `arc user reconcile-references --apply` refuses when an acquired record changes before its first check,
              and when one changes before its check under the lock
            - `arc user reconcile-references` without `--apply` reports the plan unavailable when an acquired record
              changes while it is prepared, as today

    - `[ ]` **2.8.f Fail on a write through the handle**
        - The test fixtures that compose session start, the agenda and handoff supply a handle that fails on any write,
          so a probe that starts writing fails its own tests.
        - Build `test-first` (one behavior at a time):
            - the three commands pass with that handle
            - a probe changed to write through it fails

## **Phase 3:** Reads sized by need

_Purpose:_ Take repeated decoding, parsing, ranking and history walks out of the session's reads, which is what makes a
command's Git starts independent of the store's size.

_Exit criterion:_ On copies of one fixture, each bound command prints what the build before Phase 2 prints, checkout
paths and times aside, and one session decodes and parses nothing twice, a kind that the bounds table names as not kept
aside. Each command that does not pull starts the same number of Git processes at both store sizes, the long-idle case
included, and its median on hosted Linux at the small size is within its bar.

### `[ ]` **3.1 Decode each key and parse each blob once a session — § 3.3**

- _Goal:_ Within one session, the second read of a record, a metadata blob or an archived folder gets the first one's
  result and cannot change it, while every read still finds out when its object is gone.

- _Note:_ `capturedGroupMetadata`, `preserveSiblingLineage` and `withdrawComposedMetadata` edit parsed metadata in
  place. They are write paths and never read through a session, so no frozen result may reach them.

    - `[ ]` **3.1.a Keep decoded records and archived folders**
        - The session keeps each outcome by the decode key that 1.1 builds. Every call still acquires the trees and
          blobs of what it reads through the reader, and an outcome is kept only where the read acquired every blob it
          needed.
        - Build `test-first` (one behavior at a time):
            - the same record read twice, and listed twice, is decoded once for each mode
            - one blob whose content does not parse gives a point read, a listing and a read at a version each its own
              answer
            - an archived folder read while its metadata blob is missing is decoded once the blob is there
            - a read whose object has gone fails as today after the reader reopens, although its decode was kept

    - `[ ]` **3.1.b Keep metadata and content parses**
        - Metadata is kept by blob ID, and the namespace's slug rule in `parseRefMetadata` runs at each use. What
          `readRefContent` makes of a blob, its text and its parser's result together, is kept by blob ID and record
          kind. The checks that parse apart (the project identity's, a conflict's target and a claim's ID) are kept by
          blob ID and check.
        - Build `test-first` (one behavior at a time):
            - point reads of two transition records parse the registry's metadata once
            - one metadata blob read under a namespace that requires a slug and under one that does not gives each its
              own answer
            - a listing that returns the project identity runs that check's parse once
            - three records beside one conflict parse its target once, and two lookups by one Errand's claim parse its
              ID once
            - a transition record read alone and in a listing has its JSON put in canonical form once
            - a record read in a second mode, after another process replaces its blob and the reader reopens, has its
              text and its fields from the same bytes

    - `[ ]` **3.1.c Freeze what is kept**
        - Records, metadata and folders are frozen recursively at first decode. A folder's `rawPath` bytes stay private
          to the session and are copied when returned. A result that is not value-like is not kept, and its parse event
          says so.
        - Build `test-first` (one behavior at a time):
            - changing a returned record, its fields, its metadata or a folder's entries throws
            - changing a returned `rawPath` leaves the next caller's copy as it was
            - a parser that returns a map is run for each read, and its event reports the result as not kept
            - a parser that returns `undefined` fields is kept

    - `[ ]` **3.1.d Use a listed transition record's parsed fields**
        - `validateTransitionRecordEnumeration` takes parsed fields for records read from the store
          (`storeLineageEnumeration`, `queryUidDisposition`). Its callers that enumerate a Git tree or index hold raw
          bytes, and it still parses those.
        - Build `test-first` (one behavior at a time):
            - the unit's reconcile parses each listed transition record once
            - a listed record without parsed fields answers `namespace-corrupt`, and so does one whose name is not a
              slug
            - the Git tree and index callers answer as before

    - `[ ]` **3.1.e Show that the check sees a lost cache**
        - Build `test-first` (one behavior at a time):
            - a session built without its decode cache fails the check's decode rule while its parse counts hold
            - what a `history` or `changes` call replays through a session is counted with no session

### `[ ]` **3.2 Decide placement before decoding — § 3.2**

- _Goal:_ A listing asked for certain placements decodes only the units there, and still reports every defect it reports
  today.

    - The live listing, its archived half and the listing at a version all decide from metadata.
      `filterListingLocations` filters the decoded records of all three today.
    - An excluded record goes through a validation-only pass, which shares one function with `decodeRecord` for every
      rule that `decodeRecord` applies before content. It publishes a decode in its own mode.
    - After the content, the pass keeps the refusals that `decodeRecord` can still make: an owner in the content that
      differs from the ref's (`parsedOwnerProblem`), and the record checked against the whole of `StoreRecordSchema`,
      built as `decodeRecord` builds it, so its diagnostic is today's.
    - The conflicts beside an excluded record are checked as `attachOpenConflicts` checks those beside a returned one.
    - Build `test-first` (one behavior at a time):
        - only the units in the requested placements are decoded as records
        - an excluded record with malformed content is reported as today, and so is one in a format newer than the build
          supports
        - an excluded conflict record that names another owner is reported as today, and so is a unit whose placement is
          missing or not one its kind allows
        - an excluded cohort whose metadata carries links is reported with today's whole diagnostic
        - a damaged conflict beside an excluded unit is reported as today, live and at a version
        - with every record excluded, a listing at a version is complete and empty and a live one is absent
        - one blob read for validation only and in a listing gives each its own answer

### `[ ]` **3.3 Resolve names from an index — § 3.1**

- _Goal:_ Resolving a name through a session costs the same however many units the store holds, with the answer that
  ranking every unit gives today.

    - The session's lookup capture builds one index from each current and former slug to the trees that can answer it.
      Every place that ranks a slug takes its candidates from the index: `slugCandidates`, `hasConclusiveLookupMatch`
      and `resolveCapturedReference`. The tiers of `rankNameTrees` apply to those candidates unchanged.
    - The cases compare the session with the live store, on the stores that the `store-ref-lookup*` suites build.
    - Build `test-first` (one behavior at a time):
        - a current name comes before a former one, and a live unit before an ended one
        - a tie is refused with the same candidates and the same repair
        - a name shared by a work unit and a cohort, and an owner whose primary is gone, resolve as today
        - an unreadable ref still refuses a name that it could hold
        - many lookups in one session build the index once

### `[ ]` **3.4 Carry former names on listed transition records — § 4**

- _Goal:_ Whoever lists transition records holds each ended unit's former names, with no further read.

    - `[ ]` **3.4.a Attach the registry's names**
        - `decodeRecord` sets `aliases` on a transition record from its owner's `lineageFormerSlugs` entry, and
          `StoreRecordSchema` admits them there. The stored record, its format and its version do not change.
        - The store's reference model (`__tests__/helpers/store/read.ts`) carries them too, so the conformance suite
          covers both.
        - The cases run live and at a version.
        - Build `test-first` (one behavior at a time):
            - a listed and a point-read transition record carry their owner's former names, and an owner never renamed
              carries none
            - a change to the registry's names alone leaves the record's version as it was
            - `aliases` on any other record that is not a primary is still refused

    - `[ ]` **3.4.b Record the change in the cohort's shared contracts**
        - `cohort-state-storage.md` § Shared contracts gains a dated entry, in the form of the ones there: a transition
          record read from the store carries its owner's former names as `aliases`, and no stored format changes.

### `[ ]` **3.5 Build the former-name maps from the registry — § 4**

- _Goal:_ No command walks a unit's history to learn its former names, and every consumer decides an ambiguous name
  where it decides it today.

    - `[ ]` **3.5.a Build the reconciles' maps from listed records**
        - One function builds the map from the listed records' `aliases` under the rules of `appendHistoryAliases`, for
          `resolveTerminalAliases` and `storeLineageEnumeration`.
        - Build `test-first` (one behavior at a time):
            - a unit renamed away and back and then ended maps only its other names
            - two ended units that share both names are one target
            - a former name that two ended units with different final names held keeps both targets: the user-reference
              authority refuses it, the unit's reconcile answers `ambiguous` for that origin alone, and its scan of
              prose returns one transition for each target
            - the same name held now by a live unit resolves to that unit, and a query that names a UID is unaffected

    - `[ ]` **3.5.b Move the two fallbacks to the map**
        - `terminalAliasRecord` and `terminalPrerequisiteRecord` keep their listing and every refusal, read their listed
          records' `fields`, and look the name up in the same map.
        - `readTerminalReferenceAliases` then has no caller and goes with its file. A test that seeds a former name only
          in a unit's history seeds the registry instead.
        - The cases run for each fallback.
        - Build `test-first` (one behavior at a time):
            - a former name resolves to its ended unit with no history read
            - an incomplete listing and a conflicted transition record are each refused as today
            - a name that two ended units held is refused for that name alone

    - `[ ]` **3.5.c Measure session start at the large size**
        - With a walk for each ended unit gone, the e2e file takes the two session-start commands at the large size.
          Until Phase 4 their starts still grow there with the pull's lock on each ref.

### `[ ]` **3.6 Compare each command with the build before Phase 2** — validate exit criterion at segment scope

- _Goal:_ The session is shown to have changed what the commands cost and nothing that they print.

    - Build the last commit before Phase 2 in a checkout of its own. Run each measured command from both builds on
      copies of one small fixture, and compare the outputs with checkout paths and times normalized.
    - Run the e2e file at both sizes: its report shows no key decoded or parsed twice in a session, a kind named as not
      kept aside, and each command that does not pull, the long-idle case included, has equal starts at both.
    - A kind that the run reports as not kept is named in the bounds table now, with the reason its result is not
      value-like.
    - Dispatch the timing job at the pushed head, and compare hosted Linux's medians for the commands that do not pull
      with their bars.
    - Record the counts, the medians and the CI run ID in `notes-store-cross-call-sharing.md` beside the first run's,
      with session start's first counts at the large size.
    - Request `arc check segment`.

## **Phase 4:** Session start's report and its pull

_Purpose:_ Remove what session start still spends outside its store reads: a project-wide report in a unit's checkout, a
worktree scan an item, and a lock a ref in the pull.

_Mode:_ `slice` — closes on session start, its pull included, inside its bar.

_Exit criterion:_ In a unit's checkout, each session-start command starts the same number of Git processes at both store
sizes with its pull included, and its median on hosted Linux at the small size is within 2 s. The primary checkout
reports the stale personal references that the unit's checkout no longer does.

### `[ ]` **4.1 Report personal references in the primary checkout only — § 5**

- _Goal:_ Session start in a unit's checkout reports on that unit, and a person still learns of stale names in their
  inbox, working memory and scratch folders whenever they open the primary, whether or not it holds a unit.

    - `[ ]` **4.1.a Run the probe by checkout instead of by unit**
        - `runSessionInitStatus` runs `userReferenceReconcile` where the user identity is known and the published
          worktree identity is `primary`, after that identity resolves.
        - The probe takes no unit. Its store arm calls `createStoreUserReferencePrepareContext` with no `workUnit`, and
          its in-repository arm leaves the session notes out.
        - Build `test-first` (one behavior at a time):
            - a linked checkout holding a unit has no slot
            - the primary has one with a unit and without
            - an unknown user identity gives none anywhere
            - a failed checkout-identity probe, which publishes `primary`, gives the slot; a failed worktree probe,
              which publishes no identity, gives none

    - `[ ]` **4.1.b Require the slot by the same rule**
        - `commands/status/schema.ts` requires the slot exactly where 4.1.a runs it, and refuses it elsewhere.
        - Build `test-first` (one behavior at a time):
            - an envelope that lacks the slot in the primary is refused, and so is one that carries it in a linked
              checkout
            - the rule holds for a published `primary` that came from a failed checkout-identity probe
            - with that probe failed and the user identity known, `arc status --session-init --json` prints no envelope,
              as today (`assertSessionInitProbeResult`)

    - `[ ]` **4.1.c Follow the slot in the agenda**
        - Build `test-first` (one behavior at a time):
            - the primary's agenda with no unit offers `user-references:apply` for a stale `WU_Target` in the inbox,
              seeded in this case's own copy
            - the unit's agenda offers none, and a renamed unit named in the unit's own records is still reported by its
              reconcile

### `[ ]` **4.2 Supply one checkout observation to `holders`' callers — § 7**

- _Goal:_ However many units qualify, in-flight work, paused work and materializable work learn which checkout holds
  each from one worktree listing.

    - `createStoreSessionProbes` gives `createLocusPorts` one `CheckoutObservation` for the command. The scans that § 7
      lists as keeping theirs are unchanged.
    - Build `test-first` (one behavior at a time):
        - with several units in flight and several paused, those callers start one `git worktree list` between them
        - each names the same holder that it names today
        - a listing that fails is reported by each caller as today

### `[ ]` **4.3 Skip incoming refs whose tips are equal — § 6**

- _Goal:_ A pull that finds nothing new takes no lock and starts no Git process for each ref, and still restarts when
  another process moves a ref under it.

    - `[ ]` **4.3.a Return before the lock**
        - In `mergeCapturedSyncRef`, after the endpoint check and before the archive quarters are read: a ref with no
          route whose captured local tip equals the incoming one is returned unchanged. It first makes the deadline test
          that its lock makes today (`refSyncDeadlineExpired`), and refuses the same way.
        - Build `test-first` (one behavior at a time):
            - an equal tip takes no lock and starts no ref listing
            - a missing endpoint is still held back with its notice
            - a held lock on a skipped ref neither refuses the pull nor times it out
            - a deadline that has expired at a skipped ref's turn refuses as it does at a locked one
            - a local tip ahead of the incoming one, and a ref with a route, still take their locks

    - `[ ]` **4.3.b Check the skipped refs after the merge**
        - `mergeRefSets` reports which refs it skipped and the last value that its own transactions gave each ref.
          `mergeCapturedRefState` compares them in the `captureMergeRefs` capture that follows each of its two merges,
          and restarts on a difference.
        - Build `test-first` (one behavior at a time):
            - a skipped ref that another process moves during the merge restarts the pull, in the first merge and in the
              second
            - a route's deleted source and a routed destination, each skipped as a ref of its own, do not restart it
            - an archive quarter skipped in the first merge and rebuilt in the second does not restart it

    - `[ ]` **4.3.c Hold the same rules in a remote re-copy**
        - `prepareRefCopy` passes a lock that does nothing and a capture in logical ref names. A remote move, a follow
          and a leave each reach it through `prepareRemoteReCopy`.
        - The cases run in a remote re-copy.
        - Build `test-first` (one behavior at a time):
            - an equal tip is skipped, and the copy holds every ref it should
            - a ref moved during the merge restarts the copy
            - the merge's own changes to a skipped ref do not

### `[ ]` **4.4 Measure session start whole** — validate exit criterion at segment scope

- _Goal:_ Session start is shown to cost the same in Git processes at both store sizes with its pull included, and to
  meet the bar a person waits on.

    - Run the e2e file's two session-start cases at both sizes. Their evidence passes, and their starts are equal.
    - Run `arc status --session-init --json` in the small fixture's primary checkout and in its unit's checkout. Only
      the primary reports the seeded stale personal references.
    - Dispatch the timing job at the pushed head, and compare hosted Linux's medians for the two commands with 2 s.
    - Record the counts, the medians and the CI run ID in `notes-store-cross-call-sharing.md`.
    - Request `arc check segment`.

## **Phase 5:** The ref-update session

_Purpose:_ Share one `update-ref --stdin` process across a store operation's ref transactions, apart from the latency
work.

_Mode:_ `layer` — closes on a retained process that keeps every transaction condition on Linux and Windows.

_Exit criterion:_ Consecutive transactions of one operation in one repository share a process under all seven conditions
on both platforms, and the two counted store files' Git starts each fall by at least 10%.

### `[ ]` **5.1 Run consecutive transactions through one process — § 8**

- _Goal:_ A store operation's ref transactions in one repository cost one Git process between them, and each still
  commits, fails and reports on its own.

    - `[ ]` **5.1.a Retain the `update-ref` process**
        - Beside `updateRefTransaction` in `lib/git/`, a session owns one `update-ref --no-deref --stdin` process and
          runs one transaction at a time, reading Git's reply to `start`, `prepare` and `commit`. Nothing else runs
          between `prepare` and `commit`.
        - The session is an option on `execInput`, as `batchReader` is on `rawExec`. `updateRefTransaction` still sends
          each transaction's whole command text through the port, and the shipped adapter (`createExecaGitExecInput`)
          runs it through the session it is given.
        - A failed transaction ends the process. Its failure is read back as `updateRefTransaction` reads it today, so
          the caller gets a lost race, a refusal or the error that it gets now.
        - The cases run on both ref formats.
        - Build `test-first` (one behavior at a time):
            - consecutive transactions share one process, and each is committed before its call returns
            - between transactions no ref lock is held, so another process can write the same ref
            - a later transaction commits against another process's ref write and its `pack-refs --all`
            - a stale expected value reports the lost race with its refs, keeps what was already committed, and leaves
              the next transaction to open a new process
            - a process that dies between transactions fails the next one with its exit status
            - an executor that wraps the port sees each transaction's commands, and one that throws before or after a
              commit interrupts its caller there

    - `[ ]` **5.1.b Give the store's transactions the scope's session**
        - `updateStoreRefTransaction` takes the session for its context's repository from the operation scope. Outside
          any scope it keeps today's process, and so does version retention (`saveCapturedManifest`) everywhere, since a
          read session's scope lasts a whole command. It recognizes a held native lock by the failed command's
          arguments, which a session's failure therefore carries.
        - Admission stays `bindDeadline`'s rule: a transaction is admitted while the deadline's signal is live, and once
          admitted it finishes.
        - The cases run in both layouts.
        - Build `test-first` (one behavior at a time):
            - one store call with several transactions starts one process, and the layout migration starts one in each
              of its two repositories
            - a transaction outside a scope starts its own
            - a `version()` through a read session that writes the keeper leaves no update process when it returns, and
              the session reads on
            - a held native lock is reported with its path and age as today
            - a transaction is admitted past the clock end while the signal is live, and refused once the signal has
              aborted

### `[ ]` **5.2 Close the process with its operation scope — § 8**

- _Goal:_ No retained process outlives its store operation, the directory it opened or the configuration it started
  with, on Windows as on Linux.

    - `[ ]` **5.2.a Await it when the scope ends**
        - `withRefOperation` ends each session and waits for its process where it closes the object readers, before
          anything removes the repository's directories.
        - Build `test-first` (one behavior at a time):
            - after a success, a refusal, a thrown error and an interrupt, the process has exited before the call
              settles
            - the repository's directory can be removed as soon as the call settles

    - `[ ]` **5.2.b Close it at a directory event or a configuration change**
        - The scope's `refresh` closes each session and waits for it. `directoryEvent` calls it before the rename or
          removal, and so do a read, a write, a pull and a push that restart. A copy that restarts (`prepareRefCopy`)
          does not call it, and keeps its process for the same repository.
        - `invoke` closes the session when the call's own command changes configuration (`changesConfiguration`).
          `nested` closes it after a nested store call, whose own scope can change configuration unseen.
        - Git's maintenance needs no closure. With Git 2.56 on Windows, `repack`, `gc` and a fetch's own maintenance
          each removed the packs they replaced while a retained process had read from them.
        - Build `test-first` (one behavior at a time):
            - the layout switch starts only after the process has exited, and so does a pull's restarted attempt
            - a transaction after the call's own hook-path change runs the new hook, and so does one after a nested
              store call that changed it
            - maintenance beside a retained process removes the packs it replaces, and the next transaction commits

### `[ ]` **5.3 Count the saving and report it on Windows — § 8**

- _Goal:_ The store suites are shown to start at least a tenth fewer Git processes where the design said they would, and
  what that is worth in Windows seconds is on record.

    - Count the top-level Git processes of `store-ref-follow-copy-handoff.test.ts` and
      `store-ref-copy-journal-exits.test.ts` from `GIT_TRACE2_EVENT` on Linux, at the parent of the commit that adds the
      session and at the phase's head. Each falls by at least 10% of the parent's count.
    - Time one of the two files on Windows at the same two commits. The result gates nothing.
    - Run this phase's tests on Windows as well as Linux.
    - Record the counts, the Windows times and any CI run ID in `notes-store-cross-call-sharing.md`.

## **Phase 6:** Bounds and decision records

_Purpose:_ Turn the measurements of the finished build into rows and bounds that fail a regression, and record the two
decisions behind them.

_Mode:_ `slice` — closes on a check that fails a regression.

_Exit criterion:_ The check passes in CI's `e2e` job at its set rows. A seeded extra Git start, decode or parse fails
it, as does a removed one, with a message naming the command, the store size, the count and its row. The timing files
pass their bounds on Linux, macOS and Windows.

### `[ ]` **6.1 Show that every count repeats — § 1.1**

- _Goal:_ Each row can be exact, because the same build gives the same counts on every run and on every machine that
  checks them.

    - Five measured runs of each case agree on a development machine and in CI's `e2e` job, dispatched at the pushed
      head (`gh workflow run ci.yml --ref <branch>`), and the two places agree with each other.
    - A count that varies is traced to its cause and made steady. One that cannot be goes to `amend-design`, not into a
      margin. In planning, one of three `arc status --session-init` runs started 815 processes against 572 in the other
      two, with other sessions running and no cause found.
    - Any kind that a run reports as not kept is named in the bounds table, with the reason its result is not
      value-like.

### `[ ]` **6.2 Set the count rows — § 1.1, § 1.5**

- _Goal:_ From here on, a change that makes a measured command do more or less than it did fails a pull request until
  its row says so.

    - The table gets a row for each command, case and store size, at the count that 6.1 measured and with no margin.
      Starts are equal at the two sizes.
    - A case with no row fails, so deleting a row does not turn its check off. The five-run arm goes, and each case is
      measured once.
    - The table's comment says what a row is, that a command doing less lowers its row in the same change, and that no
      waiver exists.
    - Report the file's time in its e2e shard against that job's budget in `test-cost-budgets.json`.
    - Build `test-first` (one behavior at a time):
        - a measured case with no row fails, naming the command, the case and the size
        - a row for a case that is not measured fails

### `[ ]` **6.3 Set the time bounds — § 1.1, § 1.6, § 1.7**

- _Goal:_ A bound command that gets slower without moving a count fails the next night's timing run on each platform.

    - `[ ]` **6.3.a Time the large store's cases**
        - The nine cases run on the large fixture beside the small one's, in the same file and within its job's limit.

    - `[ ]` **6.3.b Set each platform's bounds**
        - Dispatch the timing job at the pushed head and set each command's bound at each size on Linux, macOS and
          Windows from its measured medians, as the timing suites set theirs. No small-size bound on Linux is above its
          command's bar.
        - The cases fail on a median over bound, through the assertion that 1.5 adds. A case with no bound on a platform
          that the job runs fails.

    - `[ ]` **6.3.c Report a miss at the larger size**
        - If a 2 s command misses its bar at 2,000 units, its bound there is what the fixture measures, and
          `amend-design` records the miss. It attributes the part in the command's reads and the part in the pull's own
          work, as § 1.7 says. The counts still block.

### `[ ]` **6.4 Record the latency bar and its check — § 10**

- _Goal:_ Someone whose change fails the check can learn what the bar is, why a lower count fails too and why there is
  no waiver, without this work's planning files.

- **Additional Context:** `strategy-adr-methodology.md`

    - A new ADR at the next free number holds what § 10's first entry lists.

### `[ ]` **6.5 Record sharing within a command and a store call, superseding ADR-043 — § 10**

- _Goal:_ One current record says what a command may reuse, for how long and what always stays fresh, and nothing in
  ADR-043 still reads as the rule.

- **Additional Context:** `strategy-adr-methodology.md`

    - `[ ]` **6.5.a Write the sharing ADR**
        - It holds what § 10's second entry lists: the read session, the ref-update session and its hook-path and
          reflog-time limits, the change to ADR-043's rule 2, and the alternatives declined in § Alternatives &
          Rationale.
        - It restates the rules of ADR-043 that still stand, with the read session added to rule 5's holders.

    - `[ ]` **6.5.b Supersede ADR-043**
        - Its status names the new record, and any strategy, rule or code comment that cites it for a rule in force
          cites the new one. Only completed work's records cite it now, and those stay as they are.

### `[ ]` **6.6 Fail the check with seeded regressions** — validate exit criterion at segment scope

- _Goal:_ The finished check is shown to fail for each kind of regression it exists for, and to pass on the build that
  set it.

    - In throwaway builds, seed one change at a time in a measured command: an extra Git start, an extra decode, an
      extra parse, and one of each removed. Each fails with the command, the store size, the count and its row. A decode
      repeated in one session fails as a repeat.
    - Dispatch CI at the pushed head with `run_portability_pair=true`. The `e2e` job passes at the set rows, and the
      timing job passes on Linux, macOS and Windows.
    - Request `arc check segment`.

## **Phase 7:** Verification

### `[ ]` **7.1 Complete verification** — load and follow `verify-work-unit.md`

- _Goal:_ Every success criterion below has evidence at the verified head, hosted Linux's run of the timing job among
  it, and the quality gates pass there.

---

## Success Criteria

- `[ ]` At 200 units, hosted Linux's medians are within 2 s for the two session-start commands and handoff, and within
  1 s for `arc status`, `arc status --project`, `arc locus` and each `arc inbox` selector, shown by the Linux leg of
  `portability-timing` dispatched at the verified head with `run_portability_pair=true` (SC1)

- `[ ]` Each measured command starts the same number of Git processes at 200 and 2,000 units, the long-idle case
  included (SC2)

- `[ ]` No measured run decodes a decode key, or parses a metadata blob or a blob's content for one kind or check, twice
  in one read session, except a kind that the bounds table names as not kept (SC3)

- `[ ]` CI's `e2e` job runs the check, and one Git start, decode or parse more or fewer than a row fails it with the
  command, the store size, the count and the row (SC4)

- `[ ]` Every measured run shows its projection start, its pull where it has one, its replayed window in the long-idle
  case, its slots and advisories, and its seeded output, and each seeded skip or refusal fails its run (SC5)

- `[ ]` Both timing jobs run on Linux, Windows and macOS, and a median over its bound fails them, the ten-file fan-out's
  included (SC6)

- `[ ]` Session start carries the user-reference slot exactly where the user identity is known and the published
  worktree identity is `primary`. Where the checkout-identity probe fails with the user identity known,
  `runSessionInitStatus`' result carries it and the command prints no envelope (SC7)

- `[ ]` `readTerminalReferenceAliases` is gone, and no path reads a unit's history for former names (SC8)

- `[ ]` Delivery's landing fetch writes no ref under `refs/replace/` or `refs/arc/`, whatever refspecs are configured
  (SC9)

- `[ ]` `store-ref-follow-copy-handoff.test.ts` and `store-ref-copy-journal-exits.test.ts` each start at least 10% fewer
  Git processes on Linux than at the parent of the change that adds the ref-update session (SC10)

- `[ ]` Any miss of 2 s at 2,000 units is attributed in a design amendment, with that size's bound set from the
  measurement and its counts still blocking (SC11)

- `[ ]` Each test that the spec's § Testing lists exists and passes, the ref-update session's on Windows as well as
  Linux (SC12)

- `[ ]` A store that moves, or a pull that moves the state, in the middle of a bound command stops it with `store-moved`
  before any output or compaction seed, and the rerun succeeds

- `[ ]` The latency ADR and the sharing ADR are accepted, ADR-043 is superseded, and the state-storage cohort's shared
  contracts name the transition record's `aliases`

- `[ ]` All quality gates pass (tests, linting, type checking)

- `[ ]` Ready for integration
