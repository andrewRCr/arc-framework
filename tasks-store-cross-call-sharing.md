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

### `[x]` **1.1 Publish the five diagnostics events — § 1.3**

- _Goal:_ A subscriber in the CLI's process sees every decode and parse the ref store makes, how the projection start
  ended and what a pull handed its merge. A run with no subscriber does none of that work.
    - _Amended in:_ 6.R5 (A6)

    - `[x]` **1.1.a Publish decodes and parses**
        - `lib/store/diagnostics.ts` owns the five channels (`arc:store:decode`, `:metadata-parse`, `:content-parse`,
          `:projection-start`, `:pull`), their payload types and `decodeKey`. Each payload and key is built behind its
          own channel's `hasSubscribers`; sessions read `null` and content parses `kept: false`.
        - Decodes publish from `decodeRecord`, `decodeArchiveFolder` and `HistoricalReadMemo.content`; parses from
          `parseRefMetadata`, `readRefContent` (one event a run, canonical form or parser), and the checks apart from it:
          project identity, conflict target, claim ID and both terminal-lineage checks. The search added the forwarding
          record's control blob and the pull's advisory parser checks (`sync-checks.ts`). Callers pass the blob ID; the
          excluded-record validation publishes once Phase 3 builds it.
        - Tests: `store-ref-read-events.test.ts` (integration) and `diagnostics.test.ts` (each decode-key input).

    - `[x]` **1.1.b Publish how the projection start ended**
        - `refreshProjectionRoot` reports `replayed`, `rebuilt` or `none` through an `onApplied` callback, and `null` for
          a window refused for any reason but `state-unresolvable`; `startUnderLease`'s own rebuild of an unusable index
          reports `rebuilt`. A ready `startProjection` result carries the answer as `applied`, and
          `registerProjectionHooks` publishes it with the outcome; a start that is not ready publishes `applied: null`.
        - Tests: `store/projection/start-diagnostics.test.ts` (integration).

    - `[x]` **1.1.c Publish what a pull merged**
        - `pullRemote` publishes right after `onMerged`: the remote, every name in the incoming map handed to
          `mergePulledRefState` (held-back and equal-tip refs included), and the fetch's and merge's notices, each once.
          Both fetch-failure paths return before it.
        - Tests: `store-ref-pull-diagnostics.test.ts` (integration), including a fetch rewrite's notice.

### `[x]` **1.2 Build the two fixture stores and their checkouts — § 1.2**

- _Goal:_ Two stores that differ only in their ended units stand in for a project early and late in its life, and
  between them hold every case the measured commands have to reach.

- _Approach:_ Extend `createProjectionTimingTemplates` rather than write a second builder. `ProjectionTimingCounts`
  gains the new roles, and the templates its current callers ask for stay as they are. Every UID and batch ID in the new
  fixtures is derived, not random, so two builds hold the same records in the same order.

    - `[x]` **1.2.a Seed ended and renamed units**
        - `createProjectionTimingTemplates(projectionLatencyCounts)` builds the pair (`baseline` small, `archive` large)
          from prototypes the store's own rename, abandon, decompose and archive writes produce
          (`ref-projection-timing-prototypes.ts`), with UIDs and batch IDs derived from a fixed seed. Live: 20 active,
          70 backlog, 60 renamed backlog. Ended, small: 25 abandoned, 25 decomposed (one renamed). Large: 175 abandoned
          (60 renamed), 175 decomposed (one renamed), 1,500 archived over 2024 Q1 to 2025 Q4. The full pair builds in
          about 4.5 s.
        - Tests: `store-ref-projection-lifecycle-fixture.test.ts` (integration, reduced counts).

    - `[x]` **1.2.b Seed the live workload**
        - `ref-projection-timing-workload.ts` authors the workload with the store's own writes while targets are live,
          then clones it with derived IDs into both sizes: 120 edges over 62 distinct names (the 60 renamed units'
          former names and two ended units'). Each renamed target depends on an ended unit, so resolving its former name
          moves its dependent a band deeper, and each such edge carries `dependency-retired`.
        - `timing-active-0000` is the current unit: a cohort, an open task, notes with 805 distinct slug-shaped words,
          and a saved inbound capture. One personal and one project capture are saved, and working memory names a
          renamed unit, which the reconcile reports as an advisory with no apply action.
        - Tests: `store-ref-projection-workload-fixture.test.ts` (integration, reduced counts).

    - `[x]` **1.2.c Link the checkouts and remotes**
        - `ref-projection-timing-checkouts.ts` adds twenty linked checkouts under `.arc-fixture/worktrees/`, one a
          `feat/<unit>` branch for each active unit, marked as `addLinked` marks one. A bare `origin` inside the template
          (`arc-state=push`) holds `main`, the current unit's branch with two commits of its own, and every state ref;
          the base then moves one commit. Copies take the `multi-clone` rewrites, then materialize all 21 projections in
          place, since holder files name absolute paths: about 7 s a small copy and 67 s a large one.
        - A copy rewrites each file in place, since Windows refuses to recreate the hidden `.git` file Git leaves in a
          linked checkout (`41b111b6c3`).
        - Tests: `store-ref-projection-checkouts-fixture.test.ts` (integration).

    - `[x]` **1.2.d Seed the two windows**
        - `ref-projection-timing-windows.ts` writes the handoff through the handoff writer at the unit branch's first
          commit, then 250 writes: a task close, a notes save, a cohort-document save and 246 other units' notes saves.
        - `copyProjectionTimingRepository(template, { longIdle: true })` lays out the current unit's checkout at the
          handoff's saved state and the rest at the live version, so that checkout's start replays the 250-commit window.
          A long-idle copy takes about 7 s small and 68 s large.
        - Tests: `store-ref-projection-windows-fixture.test.ts` (integration).

### `[x]` **1.3 Drive the built CLI and compare its counts — § 1.1, § 1.3, § 1.4, § 1.5**

- _Goal:_ One file in the e2e tier reports, for each measured command at each store size, how many Git processes its run
  started and what it decoded and parsed, and fails on any difference from a set row.

    - `[x]` **1.3.a Run a command and count its work**
        - `measureStoreCli(args, { cwd, channels, timeout, warmUp })` (`helpers/store/measure-cli.ts`) runs `bin/arc.js`
          with `--import measure-cli-preload.mjs`, which appends each event of the named channels to a file. Each run
          writes its own trace and event files, and only the measured run's are read. A start is a trace `start` whose
          `sid` holds no `/`. A failed run throws with the command, its exit status, stdout and stderr.
        - Tests: `store-cli-measurement.e2e.test.ts`.

    - `[x]` **1.3.b Compare the counts with the bounds table**
        - `storeLatencyBounds` (`projection/latency-bounds.ts`) keys rows by command, case (`caught-up`, `long-idle`)
          and size, each row holding exact counts and per-platform median bounds, and lists `notKeptKinds`; both start
          empty. `compareStoreLatencyCounts` returns every failure as data: a count off its row, starts that differ
          from the other size's, a key repeated in one session, and a session parse not kept. A case with no count row
          returns none.
        - Tests: `unit/lib/store/projection/latency-bounds.test.ts`.

    - `[x]` **1.3.c Measure every command at both sizes**
        - `store-cli-counts.e2e.test.ts` (Linux only) runs the nine cases in `timing-active-0000`'s checkout, each case
          and size in a fresh settled copy, after the long-idle `arc status --json`, which takes a fresh long-idle copy
          a sample with no warm-up. A case with a count row runs once through `compareStoreLatencyCounts`.
        - A case with no row is measured five times. The file prints each run's counts, whether they agree and any key
          repeated in one session, and compares them with nothing. A long-idle repeat takes a fresh copy.
        - _Retired in:_ Phase 6
        - The two session-start commands are left out at the large size, where one run on today's code takes minutes and
          `arc check increment` runs a changed e2e file.
        - _Retired in:_ Phase 3
        - Named limits: 6 min for the templates, 2 min a CLI run, and a per-case budget of copies and runs. The whole
          file took 25 to 32 minutes on Linux runners; every case's five runs agreed, with no repeated key.

### `[x]` **1.4 Require evidence that each measured part ran — § 1.3**

- _Goal:_ A run that skipped, refused or never reached a part it claims to measure fails, whatever its counts are.
    - _Amended in:_ 6.R5 (A6)

    - `[x]` **1.4.a Show the projection start and the pull**
        - `cli-run-evidence.ts` requires one projection start ended `ready` with nothing applied, or in the long-idle
          case `replayed` with the index moved across the seeded window; and at session start one pull from `origin`
          naming exactly the fixture's published state refs (`publishedTimingRefs`), history refs aside, with no notice.
        - Tests: `store-cli-evidence.e2e.test.ts`, a fixture variant per failure: a held projection lock, an unreadable
          index after warm-up, an unresolvable long-idle window, remote sync off, a state ref the remote lacks, and a
          lifecycle-held ref.

    - `[x]` **1.4.b Show that the unit's branch was compared**
        - `requireBranchEvidence` checks both status envelopes' slots, `remoteEvidence`, `worktree` and `baseDistance`,
          and the agenda's advisories. Tests: no `origin`, and a detached checkout, each failing all three commands.

    - `[x]` **1.4.c Show each command's own output**
        - `cli-output-evidence.ts` holds one check per command's § 1.3 output, from coordinates the workload exports
          (`timingDependencyEdges`, `timingInboxSeeds`, `timingTask`, `timingCohort`).
        - Tests: a dangling dependency, a freshness note that cannot compare, a project inbox never saved, and a sibling
          checkout removed.

- _Outcome:_ Every sample in `store-cli-counts.e2e.test.ts` passes these checks before its counts are kept. The
  template's base commit now tracks both development rules files under `.arc/system/rules/`, as an installed checkout
  does; without them session start's `domainRules` slot failed and the agenda raised `degraded-slot`. The agenda's
  remaining `missing-file` notes name context files the fixture omits, which cost a file check and no store or Git work.

### `[x]` **1.5 Time each command beside the fan-out — § 1.6**

- _Goal:_ The timing file measures what a person waits for each bound command on the small store, and a median over a
  set bound fails the file instead of only being recorded.
    - _Amended in:_ 6.R (A1)
    - _Amended in:_ 6.R3 (A4)

    - `[x]` **1.5.a Fail the ten-file fan-out over its bound**
        - `projectionTimingFailure` (`helpers/store/projection/timing-bound.ts`) names the case, the median and the bound
          when a median exceeds a set bound, and passes a median at its bound or a case with none. The timing file
          applies it to the ten-file fan-out after writing `projection-timing.json`.
        - On four Linux runners of the local pool the case measured 766 to 1,163 ms against Linux's 750 ms, and each
          failed run kept its measurements.

    - `[x]` **1.5.b Time the nine commands**
        - The timing file times each caught-up command in a test of its own: one warm-up, then 11 samples with no Git
          trace and a subscriber to the projection-start and pull channels only, each passing the counts file's checks
          (`helpers/store/cli-invocations.ts`) once its clock stops. Medians join `projection-timing.json` (`commands`).
        - `createSmallProjectionTimingTemplate` builds the smaller store alone, for this file and the evidence suite.
        - The commands run after the native measurements, so those keep the settled machine their bounds were set on;
          the report is rewritten with the commands once they finish.
        - Tests: a held projection lock, remote sync off, and a freshness note that cannot compare, each failing a sample.

### `[x]` **1.6 Run the timing files on hosted Linux — § 1.6**

- _Goal:_ Hosted Linux runs both timing files wherever Windows and macOS do, so a time regression that moves no count
  shows the next night at `main`'s head.

    - `ci.yml`'s `portability-timing` and `full-portability.yml`'s `full-portability-timing` run on `ubuntu-latest`
      beside Windows and macOS, and log the Linux VM's load (`uptime`, its CPUs and memory, `vmstat`, the busiest
      processes) before they measure. The load wait already took its `loadavg` path on Linux; only its comment changed.
    - `review-gate-workflows.test.ts` pins the three-platform matrices and the three load steps, and a
      `portability-verdict` test pins that the verdict passes over a Linux timing report.
    - `DEV-RULES.PROJECT.md` and the `portability_timing_only` input name Linux beside Windows and macOS.

### `[x]` **1.7 Record the first run — § 1.1, § 9** — validate exit criterion at segment scope

- _Goal:_ The check is shown to measure what it claims on code that nothing has sped up, and each command's starting
  point is on record.

    - The counts file ran every case at the small size, the long-idle case at both and each command but the two
      session-start ones at the large size: five agreeing runs a case, no key repeated in one session, and the long-idle
      case at 105 starts at both sizes.
    - Timing runs `48873919982`, `48880935360` and `48892387081` recorded hosted Linux's, macOS's and Windows' medians.
      Every timed sample passed its checks; the ten-file fan-out missed its bound on hosted Linux in all three runs and
      on Windows in the last two.
    - Recorded in `notes-store-cross-call-sharing.md` § The first run (2026-12-11).

## **Phase 2:** The read session

_Purpose:_ Give each bound command one snapshot of the store to read through. One command reads through it first, and
the session's end, version and refusals are settled on that path before the larger commands move to it.

_Mode:_ `slice` through Phase 3 — closes on bound commands that read one snapshot at a cost in Git starts that does not
follow the store's size.

### `[x]` **2.1 Read `arc inbox` through one session — § 2.1, § 2.2, § 2.10**

- _Goal:_ `arc inbox` answers each of its three selectors from one listing of the store's refs and one object reader,
  and prints what it printed before.

    - `[x]` **2.1.a Open a read-only view over one capture**
        - `withRefReadSession` (`lib/store/create.ts`, built in `ref/backend.ts`) runs a callback against one capture of
          the tips, history included, and one object reader, and closes the reader when the callback settles. Its view
          offers the six reads and neither batched read; the five write-side operations throw.
        - A read by UID asks for the captured commit, so a later write by another process stays out of the snapshot, and
          a lookup inside a session skips the process-wide lookup cache. Each object read carries the session's ID onto
          the decode and parse events it feeds.
        - Tests: `store-ref-read-session.test.ts` (integration, both layouts).

    - `[x]` **2.1.b Hand out a store handle**
        - `createStoreHandle` (`lib/store/create.ts`) returns a store and its `close`. Its first read opens the session
          through `openRefBackendReadSession`, the explicit open beside the callback form, and reads that arrive together
          share that opening. Writes, batches, pulls and maintenance go to the live store under the fan-out; a push
          throws.
        - One tracked-state check serves both the live store and the session, and every read over such a `HEAD`
          returns today's refusal. With `ARC_IN_REPO_STORE` set, reads go to the in-repository store and no session
          opens.
        - Tests: `store-ref-read-handle.test.ts` (integration).

    - `[x]` **2.1.c Give `arc inbox` the handle**
        - `openInboxRuntime` composes the store with the identity it resolves, after the dormant check, and gives only
          the `inbox` listing a handle, which `handleInbox` closes before printing, on failure as well. `arc route` and
          the Errand queue read the live store.
        - Tests: `store-ref-inbox-cli.test.ts` (integration) compares each selector's output with the live store's and
          counts one tip listing, one reader and one identity read for each listing.

### `[x]` **2.2 Answer every other read from the session — § 2.5**

- _Goal:_ Whatever a command asks through its session, the answer describes one moment, including the reads that today
  go to live refs whatever version they sit beside.

    - `[x]` **2.2.a Pin lookups, reads by UID and history**
        - The session keeps one lookup capture of its own (`readCapturedLookupTrees`), shared by the calls that arrive
          while it is acquired, never checked again, and dropped when it met a missing tree or object. Name resolution
          in a session reads it, so a point read by an archived name survives the loss of an unrelated directory.
        - Reads by UID and `history` already answered from the captured tips; a failed ref listing rejects every read.
        - Tests: `store-ref-session-lookup.test.ts` (integration, both layouts).

    - `[x]` **2.2.b Read other versions through the session**
        - The session keeps each saved version's manifest it reads (`readRefManifest`), dropping one that met a missing
          object, and answers its own version from the captured tips. `changes` already forwarded its input whole with
          a memo for each window.
        - Tests: `store-ref-session-versions.test.ts` (integration, both layouts).

### `[x]` **2.3 Retain the session's version once — § 2.4**

- _Goal:_ A session writes at most one version keeper, and a failure to write it costs only the call that needed it.

    - In a session, `saveCapturedManifest` retains over the captured tips and keeps the attempt once it succeeds; a call
      that arrives during an attempt shares it, and a failed attempt refuses only the call that started it, so a waiting
      call tries again. A competing checkout's keeper still returns the session's version.
    - Retention keeps today's place in a listing: after `resolveRefListInput`'s admission, which retains nothing when it
      refuses, and before the project-owner check, so a listing that check refuses still retains and a held keeper lock
      keeps its precedence.
    - Tests: `store-ref-session-versions.test.ts` (integration, both ref formats).

### `[x]` **2.4 End the session at a write or a pull — § 2.3**

- _Goal:_ A command that writes or pulls partway reads its own change afterwards, and a pull that brought only missing
  history leaves it reading the state it had.

    - `[x]` **2.4.a End it before a write**
        - `createCommandStore` (`lib/store/handle-sessions.ts`) ends the current session at a write or batch through the
          handle: later reads wait for it to settle and open a new session, and reads already running finish on the
          ended one before its reader closes.
        - Tests: `store-ref-read-handle.test.ts` (integration).

    - `[x]` **2.4.b Carry on after a pull that brought only history**
        - A pull through the handle, or through a sync port the handle wraps (`wrapSync`), ends the session the same way
          and opens the next one against the ended one's capture once the pull settles, fulfilled or rejected.
        - Tests: `store-ref-handle-pull.test.ts` (integration) drives `retryEndedItemHistory` and `readStateHistory`.

### `[x]` **2.5 Stop the command when the store moved — § 2.3, § 2.6**

- _Goal:_ No command prints a report that joins two stores or two states. It exits with a recoverable refusal that says
  what moved and to run the command again, and the rerun succeeds.
    - _Amended in:_ 6.R5 (A6)
    - _Amended in:_ 6.R6 (A9)

    - `[x]` **2.5.a Find a changed location**
        - `LocalRefusalSchema` gains `store-moved`, recoverable, naming the store, its condition saying whether the
          location or the state moved. `checkReadSessionLocation` (`ref/session-movement.ts`) selects the location
          again with no repository bound before a retention attempt, before a write or pull reaches the live store, and
          at the end; a read failure that `storeDirectoryVanished` attributes to the bound store refuses the same way.
        - Tests: `store-ref-handle-location.test.ts` (integration, from each layout).

    - `[x]` **2.5.b Find a state that a pull moved**
        - `checkPulledState` refuses when a state ref the ended session held changed, history refs included, or a new
          manifest ref appeared; new history refs alone pass. The pull adapters (`retryEndedItemHistory`,
          `readStateHistory`, `pullSelectedStore`) carry the refusal through.
        - Tests: `store-ref-handle-pull.test.ts` (integration).

    - `[x]` **2.5.c Stop the whole command**
        - The handle keeps the first move it meets, refuses every later read with it and returns it from `close`;
          `handleInbox` closes before printing and exits 1 with `store-moved` in `InboxResultSchema`'s refused state.
        - Tests: `store-ref-inbox-cli.test.ts` (integration, from each layout).

### `[x]` **2.6 Read `arc status`, `arc status --project` and `arc locus` through a session — § 2.1, § 2.2, § 2.10**

- _Goal:_ The remaining commands that do not pull each report one snapshot, and an edit that the end hook takes in
  afterwards still lands.

    - `[x]` **2.6.a Give the two status modes the handle**
        - `createSessionStatusContext` gives plain `arc status` and `--project` a handle (`handlers/status/read-session.ts`);
          `readUserInbox` and the projection view's status read through it, and `storeSync` is the handle's port over
          the live store, so a `--fetch` pull runs before the first read. The other modes keep the live store.
        - Each mode checks the handle before printing (`finishStatusRead`) and prints `store-moved` in place of its
          report; the end hook's second check still lands a late edit after the session has ended.
        - Tests: `status-read-session-cli.test.ts` (integration).

    - `[x]` **2.6.b Give `arc locus` the handle**
        - `handleLocus` composes a handle with the identity it resolved, passes its store to `runDerivedLocusStateProbe`
          and checks it before rendering, so a move the probe's catch swallowed still exits with `store-moved`.
        - Tests: `locus-read-session-cli.test.ts` (integration), with a sibling's review read pulling missing history.
        - _Amended in:_ 3.5.R (A2)

### `[x]` **2.7 Keep the session across delivery's landing fetch — § 2.3**

- _Goal:_ Reading a delivery position in the middle of session start neither changes what the session's reader resolves
  nor runs Git's maintenance under an open reader.
    - _Amended in:_ 6.R6 (A9)

    - `[x]` **2.7.a Fetch the landed commit with no ref mapping**
        - `observeGitDeliveryLandingResult` fetches with `--refmap=`, so delivery position and delivery execution, which
          both call it, write no ref a configured refspec maps.
        - Tests: `delivery-landing-fetch.test.ts` (integration, both ref formats, merge, squash and rebase).

    - `[x]` **2.7.b Run delivery's Git through the session's scope**
        - `StoreHandle.wrapExec` binds an executor through the open session's scope (`RefOperationScope.bindExec`): a
          `fetch`, `maintenance` or `gc` waits for the session's reads to drain, closes the object reader and holds
          reads until it ends. With no session open the call passes through.
        - Tests: `store-ref-handle-exec.test.ts` (integration).

### `[x]` **2.8 Read session start, the agenda and handoff through one session — § 2.1, § 2.2, § 2.7, § 2.8, § 2.9**

- _Goal:_ Each session command's probes, the agenda compiled from them and the compaction seed describe one snapshot,
  taken after the pull, and nothing in those commands writes what it read.

- _Note:_ `handlers/status.ts` is 914 lines against a limit of 1,000, so new wiring goes in `handlers/status/`.

    - `[x]` **2.8.a Open after the pull settles**
        - Session start takes the handle (`usesStatusReadSession`). Where the user identity is known, composition hands
          the pull (`getStoreUser`) to `StoreHandle.openAfter`, so the first read waits for it to settle while the
          probes that do not read the store, such as the remote read, run beside it. With no identity nothing waits.
        - In-scope fix on review: the build first awaited the pull before every probe, putting the remote read behind
          it; the handle now waits instead, as § 2.2 says.
        - Tests: `session-init-read-session-cli.test.ts` (integration).

    - `[x]` **2.8.b Read every probe and the agenda from it**
        - The store-backed probes, the inbox, the project identity reader and the projection-removal checks read
          through the context's handle, and delivery position (`handlers/status/delivery-position.ts`) runs its Git
          through the handle's executor. The agenda keeps one context through its compile and refuses a move with
          `store-moved` in its own refusal shape.
        - Tests: `session-init-read-session-cli.test.ts` (integration).

    - `[x]` **2.8.c Write the compaction seed from the same snapshot**
        - `prepareSessionCompactionSeed` (`handlers/status/session-seed.ts`) takes the version through the open handle
          before the check at the end; the seed is written after it passes, outside the writer's catch.
        - Tests: `session-init-compaction-seed-cli.test.ts` (integration).
        - _Amended in:_ 3.5.R (A2)

    - `[x]` **2.8.d Give handoff the handle**
        - `arc status --session-handoff` takes the handle and checks it before printing (`finishStatusRead`); its
          history retry pulls through the handle's sync port, so a missing baseline is pulled once and the command
          goes on at the same version, or stops with `store-moved` when the pull also moved a ref.
        - Tests: `handoff-read-session-cli.test.ts` (integration).

    - `[x]` **2.8.e Stop re-reading at session start**
        - `createStoreUserReferencePrepareContext` takes `revalidate`, on by default; session start's probe passes
          `false`. `arc user reconcile-references` keeps its checks in preview and apply, and under its lock.
        - Tests: `reconcile-revalidation-git-starts.test.ts` now asserts session start re-reads nothing;
          `user-reference-revalidation-cli.test.ts` (integration).

    - `[x]` **2.8.f Fail on a write through the handle**
        - `failOnSessionWrites` (`__tests__/helpers/store/read-only-session-handle.ts`) rejects writes, batches, pushes
          and maintenance through the handle and fails the test at teardown even when a probe caught the error; the
          session start, agenda and handoff tests compose through it.

---

## **Phase 3:** Reads sized by need

_Purpose:_ Take repeated decoding, parsing, ranking and history walks out of the session's reads, which is what makes a
command's Git starts independent of the store's size.

_Exit criterion:_ On copies of one fixture, each bound command prints what the build before Phase 2 prints, checkout
paths and times aside, and one session decodes and parses nothing twice, a kind that the bounds table names as not kept
aside. Each command that does not pull starts the same number of Git processes at both store sizes, the long-idle case
included, and its median on hosted Linux at the small size is within its bar.

### `[x]` **3.1 Decode each key and parse each blob once a session — § 3.3**

- _Goal:_ Within one session, the second read of a record, a metadata blob or an archived folder gets the first one's
  result and cannot change it, while every read still finds out when its object is gone.
    - _Amended in:_ 6.R5 (A6)

- _Note:_ `capturedGroupMetadata`, `preserveSiblingLineage` and `withdrawComposedMetadata` edit parsed metadata in
  place. They are write paths and never read through a session, so no frozen result may reach them.

    - `[x]` **3.1.a Keep decoded records and archived folders**
        - A session's memo (`ref/read-session-memo.ts`) keeps each record and archived-folder outcome by its decode key,
          after the read has acquired its content and metadata blobs; a read whose object has gone still fails.
        - Tests: `store-ref-session-decodes.test.ts` (integration).

    - `[x]` **3.1.b Keep metadata and content parses**
        - Metadata is kept by blob ID, with the namespace's slug rule applied at each use; `readRefContent`'s text and
          parse are kept by blob ID and kind (`ref/content-check.ts`), and the project identity, conflict target and
          claim ID checks each by blob ID.
        - Tests: `store-ref-session-parses.test.ts` (integration).

    - `[x]` **3.1.c Freeze what is kept**
        - `freezeValueLike` (`ref/freeze-value.ts`) freezes a whole acyclic plain-data graph or refuses it, and a refused
          result is reparsed each read with `kept: false`; the archive memo (`store/archive-folder-memo.ts`) copies
          `rawPath` on return.
        - Tests: `store-ref-session-frozen.test.ts` (integration).

    - `[x]` **3.1.d Use a listed transition record's parsed fields**
        - `validateTransitionRecordEnumeration` takes the parsed fields of store-listed records and still checks their
          shape and slug filename; the Git tree and index callers parse raw bytes as before.
        - Tests: `store-reconcile-transition-fields.test.ts` (integration), `transition-record-enumeration.test.ts`
          (unit), `git-transition-record-enumeration.test.ts` (integration).

    - `[x]` **3.1.e Show that the check sees a lost cache**
        - A `history` or `changes` call replays with its own memo and no session ID, so its decodes count as
          sessionless; with record decodes not kept, the counts comparison reports the repeated decode.
        - Tests: `store-ref-session-counts.test.ts`, `store-ref-read-session.test.ts` (integration).

### `[x]` **3.2 Decide placement before decoding — § 3.2**

- _Goal:_ A listing asked for certain placements decodes only the units there, and still reports every defect it reports
  today.

    - `decodeCapturedRef` (`ref/read.ts`) selects each owner's records by the placement its metadata gives, for the
      live listing, its archived half and the listing at a version; `filterListingLocations` is gone.
    - An excluded record goes through `validateRecord` (`ref/codec.ts`), which shares the format gate, content parse,
      owner check and whole-schema check with `decodeRecord`, keeps its own outcome in the session and publishes its own
      decode mode; the conflicts beside it are checked as a returned record's are.
    - With every record excluded, a listing at a version is complete and empty and a live one is absent.
    - Tests: `store-ref-list-placement.test.ts`, `store-ref-list-placement-diagnostics.test.ts` (integration), the
      diagnostics compared word for word with the build before.

### `[x]` **3.3 Resolve names from an index — § 3.1**

- _Goal:_ Resolving a name through a session costs the same however many units the store holds, with the answer that
  ranking every unit gives today.

    - A session's lookup capture carries a name index (`ref/lookup-index.ts`) from each current and former slug to the
      trees that hold it, in capture order, and the first unreadable ref for each kind of name query.
      `slugCandidates`, `hasConclusiveLookupMatch` and `resolveCapturedReference` rank only a name's bucket, through
      `rankNameTrees`' tiers unchanged; with no session they rank every tree as before.
    - Tests: `store-ref-lookup.test.ts`, `store-ref-lookup-ended.test.ts`, `store-ref-lookup-slugs.test.ts`
      (integration), each session answer compared with the live store's.

### `[x]` **3.4 Carry former names on listed transition records — § 4**

- _Goal:_ Whoever lists transition records holds each ended unit's former names, with no further read.

    - `[x]` **3.4.a Attach the registry's names**
        - `decodeRecord` sets a transition record's `aliases` from its owner's `lineageFormerSlugs` entry, empty for an
          owner never renamed, and `StoreRecordSchema` admits them on transition and primary records only. The
          registry's metadata blob is in the decode key, and the record's version leaves the names out.
        - The reference model (`__tests__/helpers/store/read.ts`) carries them, so the conformance suite covers both.
        - Tests: `suite-lookup.ts` (conformance), `store-ref-lineage-formats.test.ts` (integration),
          `primary-aliases.test.ts` (unit).

    - `[x]` **3.4.b Record the change in the cohort's shared contracts**
        - `cohort-state-storage.md` § Shared contracts gains the 2026-12-14 entry extending D5: a transition record read
          from the store carries its owner's former names as `aliases`, and no stored format changes.

### `[x]` **3.5 Build the former-name maps from the registry — § 4**

- _Goal:_ No command walks a unit's history to learn its former names, and every consumer decides an ambiguous name
  where it decides it today.
    - _Amended in:_ 6.R5 (A6)
    - _Amended in:_ standard review, pass 2 fix check (A13)

    - `[x]` **3.5.a Build the reconciles' maps from listed records**
        - `buildTerminalAliasMap` (`lib/store/terminal-alias-map.ts`) maps each former name in the listed records'
          `aliases` to the distinct final names that held it, leaving out a record's own name; the user-reference
          authority and the unit's reconcile (`storeLineageEnumeration`) build their maps with it, and a current name
          still wins in each.
        - Tests: `user-reference-authority.test.ts`, `store-reconcile-context-aliases.test.ts` (unit),
          `store-reconcile-transition-fields.test.ts` (integration).

    - `[x]` **3.5.b Move the two fallbacks to the map**
        - `terminalAliasRecord` and `terminalPrerequisiteRecord` read their listed records' `fields` and the same map,
          keeping their listing, conflict and per-name ambiguity refusals, which now speak of lineage rather than
          history. `readTerminalReferenceAliases` and its file are gone.
        - Tests: `terminal-alias-fallbacks.test.ts`, `user-reference-scratch-terminal-aliases.test.ts` (unit).

    - `[x]` **3.5.c Measure session start at the large size**
        - The counts file takes both session-start commands at the large size: 263 and 271 starts for the agenda and
          261 and 269 for `arc status --session-init` at the small and large sizes, the difference the pull's lock on
          each ref.

    - `[x]` **3.5.R Move the locus and seed cases off the former-name pull — § 2.3, § Testing**
        - _Goal:_ With the history walk gone, `arc locus` is shown resolving a sibling's review without its history, and
          session start's seed is shown stopping on a move without a pull it no longer makes (A2).
            - _Amended in:_ 6.R6 (A9)
        - The locus case now shows the sibling's review resolving with its history missing, no fetch and the version
          unchanged (SC14); the compaction seed's two pull-movement cases retired with the fixture's fetch hook.
        - Tests: `locus-read-session-cli.test.ts`, `session-init-compaction-seed-cli.test.ts` (integration).

### `[x]` **3.6 Compare each command with the build before Phase 2** — validate exit criterion at segment scope

- _Goal:_ The session is shown to have changed what the commands cost and nothing that they print.

    - Each measured command ran twice from `db8428b1b1` and twice from `5e15d81d8d` on copies of one small fixture.
      Nine cases print the same bytes once checkout paths, dates and ages are normalized; long-idle `arc status` differs
      only in its aside copies' random names, which differ as much between two runs of one build.
    - The counts file at both sizes: five agreeing runs a case and no key decoded or parsed twice in a session, so the
      bounds table names no kind as not kept. Each command that does not pull, the long-idle case included, starts as
      many Git processes at both sizes; session start starts 263 and 261 at the small size and eight more at the large.
    - Timing run `49429626244`: on hosted Linux each command that does not pull is within its bar, at 0.35 to 0.73 s,
      and session start is at 2.37 and 2.22 s. The leg failed on the ten-file fan-out alone (A1).
    - Recorded in `notes-store-cross-call-sharing.md` § Phase 3's measurements (2026-12-14).

## **Phase 4:** Session start's report and its pull

_Purpose:_ Remove what session start still spends outside its store reads: a project-wide report in a unit's checkout, a
worktree scan an item, and a lock a ref in the pull.

_Mode:_ `slice` — closes on session start, its pull included, inside its bar.

_Exit criterion:_ In a unit's checkout, each session-start command starts the same number of Git processes at both store
sizes with its pull included, and its median on hosted Linux at the small size is within 2 s. The primary checkout
reports the stale personal references that the unit's checkout no longer does.

### `[x]` **4.1 Report personal references in the primary checkout only — § 5**

- _Goal:_ Session start in a unit's checkout reports on that unit, and a person still learns of stale names in their
  inbox, working memory and scratch folders whenever they open the primary, whether or not it holds a unit.

    - `[x]` **4.1.a Run the probe by checkout instead of by unit**
        - `runSessionInitStatus` runs `userReferenceReconcile` where the user identity is known and the published
          worktree identity is `primary`, beside the other primary-only scans; the probe takes no input. Its store arm
          prepares with no `workUnit`, and its in-repository arm reads the inbox and working memory only.
        - Tests: `run-user-reference-reconcile.test.ts`, `run.test.ts` (unit),
          `session-init-user-reference-boundary.test.ts`, `user-reference-scratch-cli.test.ts` (integration),
          `session-init-remote-boundary.e2e.test.ts`, `wu-reconcile.e2e.test.ts` (e2e).

    - `[x]` **4.1.b Require the slot by the same rule**
        - `commands/status/schema.ts` requires the slot exactly where the identity is known and the checkout is the
          published primary, as it does `errandSweep`, `inboxState` and `pausedWork`. The three session-init wire
          fixtures follow: the slot leaves the active-resume and branch-gone envelopes and joins the orient one.
        - Tests: `user-reference-envelope.test.ts`, `session-envelope-schema.test.ts` (unit).

    - `[x]` **4.1.c Follow the slot in the agenda**
        - The agenda needed no change: the primary's offers `user-references:apply` for its seeded inbox target, and a
          unit's agenda offers none while its reconcile still reports the renamed unit in the meta.
        - Tests: `store-session-personal-reconcile.e2e.test.ts` (e2e), `resume.test.ts` (unit).

### `[x]` **4.2 Supply one checkout observation to `holders`' callers — § 7**

- _Goal:_ However many units qualify, in-flight work, paused work and materializable work learn which checkout holds
  each from one worktree listing.

    - `createStoreSessionProbes` makes one `CheckoutObservation` and gives it to `createLocusPorts`, so in-flight,
      paused and materializable work share one listing, a failed one included; the other scans keep theirs. With five
      units held, session start's added `git worktree list` starts fell from ten to one.
    - Tests: `session-init-checkout-observation.test.ts` (integration).

### `[x]` **4.3 Skip incoming refs whose tips are equal — § 6**

- _Goal:_ A pull that finds nothing new takes no lock and starts no Git process for each ref, and still restarts when
  another process moves a ref under it.

    - `[x]` **4.3.a Return before the lock**
        - `mergeCapturedSyncRef` skips a ref with no route whose captured tip equals the incoming one once both endpoints
          are read, after testing the sync deadline as its lock would. A ref ahead of the incoming one, or with a route,
          takes its lock as before. In a caught-up pull the equal ref's lock and its listing are gone: 17 Git starts
          against 18, and one lock, the fetch keeper's, against two.

    - `[x]` **4.3.b Check the skipped refs after the merge**
        - `mergeRefSets` returns the refs it skipped and the last value its own transactions gave each ref, a route's
          deleted source and each rebuilt quarter included. `skippedRefsMatch` holds each skipped ref to that value in
          the capture after each of `mergeCapturedRefState`'s two merges, and a difference restarts the pull.

    - `[x]` **4.3.c Hold the same rules in a remote re-copy**
        - `prepareRefCopy` reaches the same check through `mergeCapturedRefState`, in its capture's logical names.
        - Tests: `store-ref-pull-equal-tips.test.ts` (integration), the pull's cases and the remote re-copy's.

### `[x]` **4.4 Measure session start whole** — validate exit criterion at segment scope

- _Goal:_ Session start is shown to cost the same in Git processes at both store sizes with its pull included, and to
  meet the bar a person waits on.

    - The counts file at both sizes: each session-start case's evidence passed, and each starts as many Git processes
      at both, 109 for the agenda and 107 for `arc status --session-init`.
    - On the small fixture only the primary's envelope reports the seeded stale reference in working memory; the
      unit's carries no user-reference slot.
    - Timing run `49449805878`: on hosted Linux the two commands' medians are 1.46 and 1.41 s, within 2 s.
    - Recorded in `notes-store-cross-call-sharing.md` § Phase 4's measurements (2026-12-14).

## **Phase 5:** The ref-update session

_Purpose:_ Share one `update-ref --stdin` process across a store operation's ref transactions, apart from the latency
work.

_Mode:_ `layer` — closes on a retained process that keeps every transaction condition on Linux and Windows.

_Exit criterion:_ Consecutive transactions of one operation in one repository share a process under all seven conditions
on both platforms, and the two counted store files' Git starts each fall by at least 10%.

### `[x]` **5.1 Run consecutive transactions through one process — § 8**

- _Goal:_ A store operation's ref transactions in one repository cost one Git process between them, and each still
  commits, fails and reports on its own.

    - `[x]` **5.1.a Retain the `update-ref` process**
        - `GitRefUpdateSession` (`lib/git/ref-update-session.ts`) opens one `update-ref --no-deref --stdin` process on
          first use and runs one transaction at a time, writing its whole text, commit included, and returning once Git
          has acknowledged `start`, `prepare` and `commit`. A different directory, argument list or environment closes
          the process and opens another; `close()` drains admitted transactions and waits for Git to exit.
        - It is an option on `execInput`. `updateRefTransaction` passes it with each transaction's text, and
          `createExecaGitExecInput` runs a native `update-ref --no-deref --stdin` call through it. A failed transaction
          ends the process and carries Git's exit and diagnostics, so the caller reads a lost race or a refusal as
          before; a native refusal matches the one-shot path's error field for field.
        - Its process is declared beside the batch reader's in the command-input inventory
          (`command-input-infrastructure-policies.ts`), as an operation-scoped process fed on standard input.
        - Tests: `git-ref-update-session.test.ts` (integration), on both ref formats, on Linux and Windows.

    - `[x]` **5.1.b Give the store's transactions the scope's session**
        - `updateStoreRefTransaction` takes the scope's session for its context's repository
          (`RefOperationScope.refUpdateSession`); outside a scope, and for version retention everywhere, it keeps the
          one-shot process. A held native lock is still found by the failed command's arguments, and admission stays
          `bindDeadline`'s.
        - Tests: `store-ref-update-operation.test.ts`, `store-ref-transaction-deadline.test.ts` (integration), in both
          layouts, on Linux and Windows.

### `[x]` **5.2 Close the process with its operation scope — § 8**

- _Goal:_ No retained process outlives its store operation, the directory it opened or the configuration it started
  with, on Windows as on Linux.

    - `[x]` **5.2.a Await it when the scope ends**
        - `RefOperationScope.close` ends each session and waits for its process beside the batch reader's, on every exit
          path; `withRefOperation` and the command-lived read session both close through it.

    - `[x]` **5.2.b Close it at a directory event or a configuration change**
        - `refresh` closes each session and waits for it, so `directoryEvent` and the restarting read, write, pull and
          push close it first; a restarting copy keeps its process. `invoke` closes it after a command that changes
          configuration, and `nested` after a nested store call. Maintenance needs no closure: `repack`, `gc` and a
          fetch's maintenance remove the packs they replace and the next transaction commits through the same process.
        - Tests: `store-ref-update-operation.test.ts` (integration), in both layouts, on Linux and Windows.

### `[x]` **5.3 Count the saving and report it on Windows — § 8**

- _Goal:_ The store suites are shown to start at least a tenth fewer Git processes where the design said they would, and
  what that is worth in Windows seconds is on record.

    - On Linux, from `19560820a9` to `175dc12e61`: `store-ref-follow-copy-handoff.test.ts` starts 10.8% fewer top-level
      Git processes (11,996 to 10,702) and `store-ref-copy-journal-exits.test.ts` 11.3% fewer (10,790 to 9,566), each
      count repeating.
    - On the desktop's Windows runner the second file took 561.5 s before and 529.6 s after. The phase's new tests
      passed there and on Linux.
    - Recorded in `notes-store-cross-call-sharing.md` § Phase 5's saving (2026-12-14).

## **Phase 6:** Bounds and decision records

_Purpose:_ Turn the measurements of the finished build into rows and bounds that fail a regression, and record the two
decisions behind them.

_Mode:_ `slice` — closes on a check that fails a regression.

_Exit criterion:_ The check passes in CI's `e2e` job at its set rows. A seeded extra Git start, decode or parse fails
it, as does a removed one, with a message naming the command, the store size, the count and its row. The timing files
pass their bounds on Linux, macOS and Windows.

### `[x]` **6.1 Show that every count repeats — § 1.1**

- _Goal:_ Each row can be exact, because the same build gives the same counts on every run and on every machine that
  checks them.

    - At `175dc12e61` all 20 cases' five runs agreed on a development machine's Linux runner and in CI's `e2e` job
      (run `49475265634`, dispatched at the pushed head with Phase 5's platform files), and the two agreed case for
      case. No count varied and no key repeated in a session.
    - No run reported a kind as not kept, so the table names none.
    - Recorded in `notes-store-cross-call-sharing.md` § Phase 6's counts (2026-12-15).

### `[x]` **6.2 Set the count rows — § 1.1, § 1.5**

- _Goal:_ From here on, a change that makes a measured command do more or less than it did fails a pull request until
  its row says so.

    - `storeLatencyBounds` holds an exact row for each of the 20 commands, cases and sizes at 6.1's counts, with starts
      equal at the two sizes and `notKeptKinds` empty. Its comment says what a row is, that doing less lowers a row in
      the same change, and that no waiver exists.
    - A measured case with no row fails as `missing-count-row`, naming the command, case and size, and a row the file
      does not measure fails (`unmeasuredStoreLatencyCountRows`). The five-run arm is gone; each case runs once.
    - The file took 1,012 s on a local Linux runner against e2e shard budgets of 343 to 413 s; five runs took 1,438 s.
      `notes-store-cross-call-sharing.md` § Phase 6's counts (2026-12-15).

### `[x]` **6.3 Set the time bounds — § 1.1, § 1.6, § 1.7**

- _Goal:_ A bound command that gets slower without moving a count fails the next night's timing run on each platform.
    - _Amended in:_ 6.R3 (A4)

    - `[x]` **6.3.a Time the large store's cases**
        - The nine command cases run on the 2,000-unit fixture after the 200-unit ones, from one fixture build in the
          same file. Case names and errors carry the size, and the report adds `largeCommands` and the build times.
        - The file took 1,117 s on a Linux runner and 145 minutes on the desktop's Windows runner. Hosted Windows is
          estimated at 100 to 110 of its job's 150 minutes, which 6.3.b's dispatch measures.
          `notes-store-cross-call-sharing.md` § Phase 6's command timings (2026-12-15).

    - `[x]` **6.3.b Set each platform's bounds**
        - `storeLatencyBounds` holds a median bound for every command on Linux, macOS and Windows at both sizes, set
          from run `49538292999` at a third over each median; the two session-start commands' small Linux bounds sit at
          their 2 s bar. A case fails over its bound or with none for its platform. `notes-store-cross-call-sharing.md`
          § Phase 6's hosted timings (2026-12-15).

    - `[x]` **6.3.c Report a miss at the larger size**
        - Six commands miss their bar at 2,000 units on hosted Linux, the two session-start commands at 3.2 to 3.5 times
          it. Their bounds there are 6.3.b's measured ones, and the counts still block. A3 attributes the misses: the
          reads' part to a persisted index, the pull's own work to `state-pull-scaling`.
          `notes-store-cross-call-sharing.md` § A3.

### `[x]` **6.4 Record the latency bar and its check — § 10**

- _Goal:_ Someone whose change fails the check can learn what the bar is, why a lower count fails too and why there is
  no waiver, without this work's planning files.

- **Additional Context:** `strategy-adr-methodology.md`

    - ADR-049 (`adr-049-check-store-latency-and-work-counts.md`, Proposed) holds § 10's first entry: the bar, exact
      count rows equal in starts at both sizes, no repeat in a session, the block on pull requests with no waiver,
      bounds from hosted medians with Linux's fan-out at 1,897 ms beside 750 ms, the 2,000-unit misses, and a unit's
      session reporting on its own unit.
    - `main` took ADR-045, then ADR-046 and ADR-047, so the sharing ADR is ADR-048 and ADR-043's status names it.

### `[x]` **6.5 Record sharing within a command and a store call, superseding ADR-043 — § 10**

- _Goal:_ One current record says what a command may reuse, for how long and what always stays fresh, and nothing in
  ADR-043 still reads as the rule.

- **Additional Context:** `strategy-adr-methodology.md`

    - `[x]` **6.5.a Write the sharing ADR**
        - ADR-048 (`adr-048-share-store-reads-and-ref-updates.md`, Proposed) records the read session, reads sized by
          need, the registry as the record of former names, and the ref-update session with its hook-path and
          reflog-time limits, beside the alternatives declined.
        - It restates all six of ADR-043's rules: rule 2 now allows an open reader's removed object and unchecked
          captures, and rule 5 adds the read session to its holders.

    - `[x]` **6.5.b Supersede ADR-043**
        - ADR-043's status reads `Superseded by ADR-048`. No strategy, rule or code comment cited it; completed work's
          records keep their mentions.

### `[x]` **6.R Hold the fan-out to measured bounds — § 1.6, § 10**

- _Goal:_ The ten-file fan-out fails the timing run on a median over a bound measured on each platform the job runs,
  and the latency record states where Linux's bound sits against the bar's 750 ms (A1).

    - `storeLatencyBounds.tenFileFanOutMedianMs` holds the fan-out's bounds from run `49538292999`, a third over each
      median: 1,897 ms on Linux, 2,850 on macOS and 8,860 on Windows. The fan-out case reads them through
      `storeFanOutMedianBound` and fails on a platform with none; `tenFileFanOut` still sets the notice.
    - ADR-049 states Linux's 1,897 ms beside the bar's 750 ms.

### `[x]` **6.R2 Share each size's fixture copy across the timed commands — § 1.2, § 1.6**

- _Goal:_ The timed command cases stop copying, settling and deleting a whole fixture for each command, which takes most
  of the hosted Windows timing job, and each command still starts on the state a fresh copy gives.

    - Each size's timed commands share one prepared copy, made in that size's `beforeAll` and removed in its `afterAll`,
      and `resetPreparedCopy` (`timing-copy-reset.ts`) returns it to its prepared state before each command. The
      snapshot copies Git's state and each checkout's `.arc/system/.local/`, which their writers rewrite in place, and
      hard-links the rest. A reset deletes added entries, relinks a linked file with its prepared inode, size and time
      or refuses one written in place, and copies back and byte-checks a copied one. The evidence cases keep fresh
      copies.
    - Paired against fresh copies at 2,000 units, the reset copy's medians differ by under 1% on the m4 mini's Linux
      and 1 to 3% on the desktop's Windows. A reset there takes about 17 s against 601 s to settle a copy.
      `notes-store-cross-call-sharing.md` § 6.R2's shared copies.
    - Tests: `timing-copy-reset.test.ts` (unit).

### `[x]` **6.R3 Report macOS command medians against their bounds — § 1.6, § 10**

- _Goal:_ On macOS each command time case reports its median beside its bound without failing, while Linux and Windows
  still fail on a median over bound and the fan-out still fails on all three, and the latency record says so (A4).

    - `[x]` **6.R3.a Report instead of failing on macOS**
        - `storeLatencyBounds.reportedMedianPlatforms` names macOS alone, and `storeLatencyMedianBoundFails` answers
          whether a platform fails on a command's median over its bound. The timing file records each command's
          `boundMs` beside its median and on macOS logs a median over its bound instead of failing. The fan-out's
          bound still fails there.
        - Tests: `latency-bounds.test.ts` (unit).

    - `[x]` **6.R3.b State it in the latency ADR**
        - ADR-049's wall-clock check says macOS reports a command's median beside its bound without failing, since
          hosted macOS runs took the commands up to 1.8 times the medians their bounds were set from. Its negative
          consequences say a slower command on macOS shows only in the timing run's log.

### `[x]` **6.R4 Fail the decode rule on a session without its decode cache — § 1.1, § 3.3**

- _Goal:_ A test in the tree shows the count check failing a read session that decodes a key twice, while the same
  run's parse counts still match their row, as the spec's testing section lists (A5).

    - `store-ref-session-counts.test.ts` seeds a session whose record cache keeps nothing and reads one work item twice:
      the comparison reports the decodes' count mismatch and their repeat in one session, and no parse count. The same
      reads through the real cache still match the row exactly.
    - Tests: `store-ref-session-counts.test.ts` (integration).

### `[x]` **6.R5 Close the verification pass's gaps — § 1.3, § 2.6, § 3.3, § 4, § Testing**

- _Goal:_ A measured run fails when any part its command composes did not finish, no path reads a unit's history for a
  former name, a `store-moved` refusal keeps the pull's notices, a parse the session does not keep runs on each read,
  and every case the spec's testing section lists is a test (A6).
    - _Amended in:_ 6.R6 (A9)
    - _Amended in:_ standard review, pass 2 (A12)
    - _Amended in:_ standard review, pass 2 fix check (A13)

    - `[x]` **6.R5.a Require every composed part in the measured output**
        - `requireCurrentUnit` requires plain status's three slots `ok` and a ready view with no diagnostics. The agenda
          requires exactly the fixture's surfaces (`header`, `base-drift`, `current-wu-reconcile`, `missing-file`,
          `freshness-gap`) and the current unit's pending reconcile guidance. `requireCompleteStatePull` requires
          session start's pull to end `noop` or `pulled`. Tests: a refused view inventory, origin's unit tip missing
          locally, an unavailable reconcile, and a refusing read remote under both session starts.

    - `[x]` **6.R5.b Report what projection start did and refused**
        - The start event carries the command's projection diagnostics, which `requireProjectionStart` rejects. An
          unresolved refresh plan reports `null`, and a reprojection reports `reprojected`, paired with the refresh's
          work when both ran (`ProjectionStartApplied`). Tests: a guard refusal and its repair, an unresolved plan at
          the saved version, and reprojection both caught up and behind.

    - `[x]` **6.R5.c Take a resumed rename's former name from its record**
        - `renameOrigin` takes the last of the primary's `aliases`. Test: a resumed rename with the unit's history
          unavailable.

    - `[x]` **6.R5.d Keep the pull's notices when a move stops the command, and test the pull's moves whole**
        - `finishStatusRead` renders the fetch warnings with a `store-moved` refusal. The handle sets `appliedPull` on
          the recapture's `store-moved` error, and `pullHistory` writes that pull's notices before refusing. Tests: the
          warning in JSON and text, a retained conflict's notice on the handoff refusal, the held-history and location
          moves on the whole command, and each rerun with no fetch.

    - `[x]` **6.R5.e Parse on each read wherever a parse is not kept**
        - `readContentParse` reports a parse it did not keep through `ContentReadStatus`, and both decode memos keep an
          outcome only when no such parse ran, in place of validation's record predicate. Tests: a non-value-like parser
          failure and a Map-valued parse refused by the record schema, each parsed on every read.

    - `[x]` **6.R5.f Test the re-copy's skip cases and a failing blob in validation**
        - Re-copy cases for a routed equal-tip destination and a quarter rebuilt after its first-merge skip. The
          deadline and held-lock cases do not apply to a re-copy, which runs outside a sync deadline and takes no ref
          locks. The malformed blob is also read for validation, decoded once per mode.

### `[x]` **6.R6 Close the second verification pass's gaps — § 2.3, § 2.6, § 4, § Testing**

- _Goal:_ Every command that a move or a failure stops after a pull prints that pull's notices, a resumed rename takes
  no promoted Errand's slug for a former name, the locus case resolves the ended sibling's review with that sibling's
  history missing, and the landing fetch fetches no submodule (A9).
    - _Amended in:_ standard review, pass 1 (A10)
    - _Amended in:_ standard review, pass 2 (A12)

    - `[x]` **6.R6.a Keep every applied pull's notices when the command stops**
        - The handle keeps each pull applied through it (`unwrittenPulls`), and a consumer that writes a pull's notices
          as it goes marks it (`markPullNoticesWritten`). On a move or a failure, `finishStoreRead` renders the
          unwritten pulls as `pullStoreStatus` does, the agenda on stderr; 6.R5.d's two carriers are gone. Tests: the
          handle's retention paths, and each stopping command's notice written once.

    - `[x]` **6.R6.b Pass over a promotion's alias in a resumed rename**
        - `renameOrigin` leaves out the first alias when it is the slug of the meta's promotion receipt
          (`MetaPromotionReceiptSchema`). Tests: the errand-uid promotion-only alias, and a promoted unit's resumed
          rename with the unit's history unavailable.

    - `[x]` **6.R6.c Resolve the ended sibling's review with its own history missing**
        - `prepareEndedIntegration` completes the sibling under `with-integration` cadence, so its checkout stays
          eligible for integration, and removes its own history; the locus case resolves that sibling's integration
          review with no fetch and the version unchanged.

    - `[x]` **6.R6.d Fetch the landed commit without its submodules**
        - `observeGitDeliveryLandingResult` fetches with `--no-recurse-submodules`. Test: with a populated submodule and
          recursion configured, the landing fetch is the only fetch.

### `[x]` **6.6 Fail the check with seeded regressions** — validate exit criterion at segment scope

- _Goal:_ The finished check is shown to fail for each kind of regression it exists for, and to pass on the build that
  set it.

    - Seven seeds in a throwaway build of `33bfe34f81`, one per measured command: an extra and a removed Git start, an
      extra, a removed and a repeated decode, an extra metadata parse and a removed content parse. Each failed at both
      sizes as `count-mismatch` naming the command, case, size, count and row, the repeat also as `repeated-in-session`.
      Since then the count check's path changed only by 6.R3's lookup.
    - Run `49898105986` at `2e16e14b2d` (`run_portability_pair=true`) passed every job on its first attempt: `e2e` at
      the set rows, and the timing job on Linux (0.74 to 0.84 of each bound), Windows (0.88 to 0.96) and macOS under A4
      with no median over its bound (0.48 to 0.88), so A4's report path did not run. The fan-out held on all three.
    - Failed before it: `49581026776` (Linux 18, macOS 1 and Windows 6 time misses on its first attempt, and a Windows
      shard 6 time limit on each) and `49676086518` (macOS 9, 6 and 3 misses over three attempts, Linux 18 on the
      first). Closes A1, A3 and A4. `notes-store-cross-call-sharing.md` § 6.6's closing dispatch.

## **Phase 7:** Verification

### `[x]` **7.1 Complete verification** — load and follow `verify-design-unit.md`

- _Goal:_ Every success criterion below has evidence at the verified head, hosted Linux's run of the timing job among
  it, and the quality gates pass there.

- _Quality gates:_ The forced merge gate at `b9993e8144` passed its 24 checks, the store suites reaching 465 of 481 in
  six shards. CI run `50156853918` at `b9993e8144`, dispatched with `run_portability_pair=true`, passed on its second
  attempt. The first missed timing bounds only, Linux's large `arc locus` at 2,901 ms against 2,896 and Windows' 18
  command cases by 7 to 21%; its failed jobs were rerun once under the standing rule for timing misses. Run
  `50175981568` (`portability_files`, attesting nothing) ran the ref-update session's three files on hosted Windows and
  macOS: 56 passed on each.
- _Success criteria:_ 19 criteria: 18 met, three of them with a Deviation note (SC5 read under A7, the `store-moved`
  criterion under A8, SC15's macOS log clause from a probe), and SC6 superseded by SC15 (A4). Hosted Linux's 200-unit
  medians: 1,555 ms and 1,481 ms for the two session starts and 800 ms for handoff; 372 to 671 ms for plain status,
  project status, locus and the three inbox selectors. SC10, counted locally twice per file: 10,702 and 9,566 top-level
  Git starts against 11,996 and 10,790, 10.8% and 11.3% fewer. The independent companion ran two chunked passes over the
  whole diff, its cap, and stopped there by decision; A5 to A9 revalidate here.

---

## Success Criteria

- `[x]` At 200 units, hosted Linux's medians are within 2 s for the two session-start commands and handoff, and within
  1 s for `arc status`, `arc status --project`, `arc locus` and each `arc inbox` selector, shown by the Linux leg of
  `portability-timing` dispatched at the verified head with `run_portability_pair=true` (SC1)

- `[x]` Each measured command starts the same number of Git processes at 200 and 2,000 units, the long-idle case
  included (SC2)

- `[x]` No measured run decodes a decode key, or parses a metadata blob or a blob's content for one kind or check, twice
  in one read session, except a kind that the bounds table names as not kept (SC3)

- `[x]` CI's `e2e` job runs the check, and one Git start, decode or parse more or fewer than a row fails it with the
  command, the store size, the count and the row (SC4)

- `[x]` Every measured run shows its projection start, its pull where it has one, its replayed window in the long-idle
  case, its slots and advisories, and its seeded output, and each seeded skip or refusal fails its run (SC5)
    - **Deviation:** read under A7: a run shows each listed part's own result and the command's output; a failure that a
      part reading as complete holds inside its value is the functional suites', and the counts fail a counted case
      where it changes the work.

- `[~]` Both timing jobs run on Linux, Windows and macOS, and a median over its bound fails them, the ten-file fan-out's
  included (SC6)
    - **Superseded:** by SC15 (A4): on macOS the command time cases report their medians against their bounds without
      failing; Linux and Windows still fail on them, and the fan-out fails on all three.

- `[x]` Session start carries the user-reference slot exactly where the user identity is known and the published
  worktree identity is `primary`. Where the checkout-identity probe fails with the user identity known,
  `runSessionInitStatus`' result carries it and the command prints no envelope (SC7)

- `[~]` `readTerminalReferenceAliases` is gone, and no path reads a unit's history for former names (SC8)
    - **Superseded:** by SC17 and SC18 (A12, A13): no report or apply reads an ended unit's history for them, and a
      resumed rename reads the renamed unit's own.

- `[x]` Delivery's landing fetch writes no ref under `refs/replace/` or `refs/arc/`, whatever refspecs are configured
  (SC9)

- `[x]` `store-ref-follow-copy-handoff.test.ts` and `store-ref-copy-journal-exits.test.ts` each start at least 10% fewer
  Git processes on Linux than at the parent of the change that adds the ref-update session (SC10)

- `[x]` Any miss of 2 s at 2,000 units is attributed in a design amendment, with that size's bound set from the
  measurement and its counts still blocking (SC11)

- `[x]` Each test that the spec's § Testing lists exists and passes, the ref-update session's on Windows as well as
  Linux (SC12)

- `[x]` A store that moves, or a pull that moves the state, in the middle of a bound command stops it with `store-moved`
  before any output or compaction seed, and the rerun succeeds
    - **Deviation:** read under A8: a store directory placed or removed, or the default layout taken up or left, stops
      the command; a common Git directory moved during the command is not seen.

- `[x]` The latency ADR and the sharing ADR are accepted, ADR-043 is superseded, and the state-storage cohort's shared
  contracts name the transition record's `aliases`

- `[x]` The ten-file fan-out case fails on a median over a bound measured on each of Linux, macOS and Windows, and the
  latency ADR states Linux's bound beside the bar's 750 ms (SC13)

- `[x]` With an ended sibling's history missing here, `arc locus` resolves its review, starts no fetch and leaves the
  store's version as it was (SC14)

- `[x]` The command timing cases fail on a median over bound on Linux and Windows. On macOS they report each median
  beside its bound and pass, with the run's log naming each median over its bound (SC15)
    - **Deviation:** no hosted macOS median went over its bound at the verified head, so the log clause rests on a
      native macOS run of the timing file with one bound lowered to 1 ms (`29f1fe6ce7`): it passed and its log named the
      median over that bound. The timing file and its bounds are unchanged since.

- `[x]` All quality gates pass (tests, linting, type checking)

- `[x]` Ready for integration
