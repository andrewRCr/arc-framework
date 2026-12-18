# Spec (`detailed` · `RFC`): store-cross-call-sharing

- **Origin:** [internal]

- **Purpose:** Keep ARC's commands inside a stated latency bar as a project grows. One command reads the store through
  one session that shares what it captured and decoded across its store calls, reads are sized to what the command
  needs, and a check fails a change that makes a bound command start more Git processes, or decode or parse more, than
  its bound. One store call reuses one `update-ref --stdin` process across its ref transactions.

---

## Introduction / Context

### The bar

- **Session start and handoff:** `arc agenda session-init`, `arc status --session-init` and
  `arc status --session-handoff` within 2 s.
- **Other read commands:** `arc status`, `arc status --project`, `arc locus` and `arc inbox` (all three selectors)
  within 1 s.
- **A write's projection fan-out:** within its existing budget, `tenFileFanOut` in `projectionPerformanceBounds`
  (`lib/store/projection/timings.ts`): 750 ms on Linux, 2,800 ms on macOS and 6,000 ms on Windows. The check holds it to
  measured bounds instead, which on hosted Linux sit above 750 ms (A1, § 1.6).

The bar is stated for Linux, in a checkout holding a current work unit, at 20 registered checkouts and about 200 live
records. It includes the local work of the pull and of the code remote's read and excludes real network time, and it
applies to one command on an otherwise idle machine. Windows and macOS get their own measured bounds, as
`projectionPerformanceBounds` already gives the fan-out budget. Nothing fails today when a command gets slower.

### Where commands stand

Measured on 2026-12-09 at `1c28661657` with the built CLI in a checkout holding a current work unit: Linux, 20
registered checkouts, three runs each. Git processes are counted from Git's own trace (`GIT_TRACE2_EVENT`, top-level
processes). Load average was 2.6 to 9.2, with other sessions running. The handoff row is from 2026-12-10 at
`71bd1cb8d0`, measured the same way: three runs timed at a load average of about 3, and three counted. The checkout had
no branch checked out, so these runs left out work that a unit on a branch adds: session start compared its branch with
neither its upstream nor the base, and handoff did not read the code remote.

| Command                               | Wall time   | Git starts | Bar |
| ------------------------------------- | ----------- | ---------- | --- |
| `arc inbox personal --json`           | 0.47–0.52 s | 19         | 1 s |
| `arc status --json`                   | 1.03–1.10 s | 23         | 1 s |
| `arc status --project --json`         | 2.10–2.32 s | 83         | 1 s |
| `arc locus`                           | 3.10–3.48 s | 114        | 1 s |
| `arc status --session-init --json`    | 13.1–17.0 s | 572–815    | 2 s |
| `arc agenda session-init --json`      | 14.9–15.4 s | 582–583    | 2 s |
| `arc status --session-handoff --json` | 3.17–3.20 s | 134–135    | 2 s |

Batched point reads (ADR-043) already cut session start's two per-item reconcile loops, and session start in a unit's
checkout no longer runs the stale-worktree sweep, the orphan-branch sweep or paused work, so its starts fell from 1,995
on 2026-12-08 to about 570. Its time did not fall in proportion: what remains is mostly the CLI's own decoding.

### Where the cost is

One CPU profile of `arc status --session-init --json` at `1c28661657` (16.2 s): about 3.0 s idle waiting for Git, 1.7 s
in Node's `spawn`, and the rest the CLI's own work. The largest parts of that work are parsing record metadata
(`parseRefMetadata`, 2.5 s inclusive), decoding archived folders (`decodeArchiveFolder`, 2.6 s inclusive), matching ref
names against patterns (`matchesRefPattern`, 1.3 s self) and building record paths (`expandTemplate`, 0.7 s self).
Session start's 572 starts are 300 tip listings (`for-each-ref`), 120 object readers (`cat-file`), 76 history walks
(`rev-list`) and a few dozen others: about 120 store operations, each with its own tip listings, reader and decode.

- **Repeated whole-store reads.** `listLifecycleIndex` lists every unit's metadata for each caller that needs the
  inventory, each time with its own tip listing and a full decode, and filters by placement only after decoding
  (`filterListingLocations`).
- **History walks for former names.** `readTerminalReferenceAliases` walks each ended unit's history to find its former
  names, one walk a unit.
- **One store operation an item** in the 1 s commands. `arc status --project` resolves each dependency name with its own
  `store.lookup` (`StoreDependencyResolver.resolveName`), and `arc locus` makes one claim lookup a checkout.
- **The pull locks every incoming ref.** `mergeRefSets` calls `mergeCapturedSyncRef` for each incoming ref, and each
  call takes `withRefLocks` and re-reads the ref before finding it unchanged.
- **Two remote round trips** cost session start a fixed 0.55 s: the pull's `fetch` and the code remote's
  `ls-remote --heads` under `readRemoteHeadSnapshot`.
- **Handoff repeats the same reads.** Of 135 starts in one run of `arc status --session-handoff --json` at `71bd1cb8d0`,
  65 were object readers and 35 tip listings.

### Growth with the store

On fixtures of one checkout and no remote, measured 2026-12-08 at `a6cb1bece0`:

- Session start at 200 units took about 845 Git starts. With batched point reads it fell to 578 (ADR-043), and grew with
  every ended unit: about ten starts and 30 ms for each ended unit with a transition record. A 2,000-unit store took 22
  minutes (23,351 starts).
- Reads grow where their starts do not: `arc status --project` took the same 25 starts at 20 and 200 units and 0.2 s
  longer.
- Cost model from CPU profiles: a fixed 0.2 s to load the CLI; 1 to 3 ms a Git start in `spawn`; and 0.25 to 0.5 ms a
  unit each time a listing is decoded in full, so one full decode of 2,000 units is 0.5 to 1 s.

A bar stated at one store size hides the slope. A project that keeps its history needs a command's cost to follow what
is active, not everything ever recorded.

### Prototype evidence

Three throwaway prototypes, built at `a6cb1bece0` behind a switch and run only on fixture copies, measured
`arc status --session-init` with one checkout and no remote. The prototype rows ran with projection skipped. The
unchanged row ran with projection on, so its times include the projection's own work and not only the store reads the
prototypes change:

| Build                                                    | 200 units         | 500 units             | 2,000 units           |
| -------------------------------------------------------- | ----------------- | --------------------- | --------------------- |
| Unchanged, projection on                                 | 2.5 s, 842 starts | 11–13 s, 3,902 starts | 22 min, 23,351 starts |
| One capture, one reader, reads sized by need, no re-read | 0.71 s, 40 starts | 0.81 s, 40 starts     | 2.55 s, 40 starts     |
| With one decode a unit and one parse a blob              | 0.61–1.13 s, 40   | 0.72–0.87 s, 40       | 1.74–1.90 s, 40       |

- Output was identical to the unchanged run's on every fixture, checkout paths aside, and starts became independent of
  the store's size.
- Re-reading every acquired record at session start (`revalidateLifecycleRecords`) took a 2,000-unit session start to
  28–30 s, since a read of an archived record scans the archive.
- Decoding still grows: 0.32 ms for each ended unit with a transition record and 0.68 ms for each archived unit.
- No prototype ran the agenda, a pull, a fan-out or a write at 20 checkouts.

### Write fan-out

A one-record save's fan-out measured 254–309 ms on 2026-12-08, inside 750 ms. What remains grows with checkouts: each
current sibling costs 20 to 33 ms, 7 to 13 ms of it a tracked-state check (`findTrackedStateRoots`) on every visit.

### Store-suite cost

The store test suites call the store one public call at a time, so no holder that lives for a command reaches them. What
repeats inside one store call is the ref transaction: each `updateRefTransaction` starts its own `update-ref --stdin`
process. Counted on Linux at `6ba21605e7` (after batched point reads landed):

| File                                       | Git starts | Ref transactions | Removable     |
| ------------------------------------------ | ---------- | ---------------- | ------------- |
| `store-ref-follow-copy-handoff.test.ts`    | 12,051     | 1,586 (13.2%)    | 1,320 (11.0%) |
| `store-ref-copy-journal-exits.test.ts`     | 10,841     | 1,489 (13.7%)    | 1,249 (11.5%) |
| `store-ref-withdraw-entry-inverse.test.ts` | 33,727     | 2,854 (8.5%)     | 1,934 (5.7%)  |

A transaction is removable when it follows another in the same public store call and the same repository, with none of
these between them: a failed transaction, a store-directory event, a Git command of the call's that changes
configuration, or the end of the call (§ 8). Hosted Windows runs the store files at 4 to 12 times their Linux time (CI
runs `41168089588`, `41226101032`, `41230108485`); the cause is not measured.

## Goals

1. **G1 — The bar holds at today's store size.** Each bound command meets its bar on Linux in the fixture of § 1.2 at
   200 units, and Windows and macOS get measured bounds.
2. **G2 — Cost follows what is active.** A bound command starts the same number of Git processes at 200 and 2,000 units,
   and one read session decodes and parses nothing twice (§ 3.3).
3. **G3 — A regression fails a pull request.** A change that adds Git starts, decodes or parses to a bound command, or
   removes them without lowering its row, fails a test on every pull request that the e2e tier covers, naming the
   command, the store size, the count and its row.
4. **G4 — Session start in a unit's checkout reports on its own unit.** It reports on the entering unit and leaves
   project-wide hygiene to the primary checkout, except where the unit's branch is gone from the code remote (§ 5).
5. **G5 — Lower store-suite cost.** One store call's ref transactions share one `update-ref --stdin` process, cutting
   about a tenth of the Git starts in the follow and copy store suites.

## Non-Goals

_Editable in place until activation, then frozen; changes after that append: `Amended YYYY-MM-DD — <delta> — <prompt>`_

- **An answer kept across commands.** No persisted cache, no index kept between commands, and nothing in module state.
  A later persisted index validated against the store's tips is what holds the bar past the size this design reaches;
  this design leaves it three seams (§ 2.1) and prepays nothing for it.

  Amended 2026-12-15 — the index reaches only the commands' reads; at 2,000 units the state pull's own work misses 2 s
  by itself and goes to `state-pull-scaling` (A3) — session start's measured miss at 2,000 units.
- **Cost that grows with live units.** Both fixtures hold the same live state, so the check does not exercise a command
  whose answer is every live unit (`arc status --project`) as live units grow. Until a persisted index sets its own
  measure, the project's live-unit count is watched at each inbox drain, against a precautionary threshold of about 250
  to 300 live units rather than a measured crossing. Past it, the project's planning owner brings the persisted index,
  `query-cache`, forward.
- **The change window's own parse.** `store.changes` keeps its own parses for one window (`HistoricalReadMemo`, created
  in `collectChangeEvents`). Its namespace checks still parse a metadata blob again for each revision
  (`captureHistoricalNamespaces`); both stay as they are.
- **View selection's two listings in a projection refresh.** `readViewInventory`
  (`lib/store/projection/view-selection.ts`) lists active work units and active Errands at one version. Plain
  `arc status` reaches it through `readProjectionViewStatus`, and there both listings read through the session and share
  its capture (§ 2.4). An incremental refresh reaches it only in the cohort view or after an incomplete re-plan, which
  no measured run does (the default view is `mine`); a rebuild reaches it too, and answers both listings from the
  inventory it already holds. In those two cases each listing loads that version's snapshot view (`snapshotView`), about
  130 ms apiece on a 177-ref store as measured on 2026-12-08. Sharing that load is left to a later change.
- **A projection's long catch-up.** On a 2,000-unit store a 1,500-commit catch-up takes minutes; it is the case a
  projection rebuild answers.
- **The review commands' reads** (`arc review local prepare`, `attest` and their movement checks).
- **Delivery.** `deliveryPosition` keeps its own stores and movement checks. The one change in delivery code is the
  landing fetch's empty refmap (§ 2.3).

  Amended 2026-12-18 — the landing fetch also takes `--no-recurse-submodules` (§ 2.3), a second change in delivery code
  (A11) — the Candidate's standard review.
- **The tracked-state guard's repeats.** The start hook's check (`findTrackedStateRefusal`), the check at each store a
  command composes (`selectStore`), and the fan-out's check in every current sibling (`visitTarget`) are unchanged.
- **Test time limits.** This change raises no existing test time limit; store-suite limits are derived elsewhere from
  measured durations. The cases it adds carry their own named limits, as the projection timing file's do
  (`TIMING_TIMEOUT_MS`).
- **Configuration answers shared across store calls, and a write epoch per repository.** Each needs a holder that
  outlives a command, which ADR-043 rules out. Configuration and remote reads that repeat an earlier store call's were
  3.9%, 5.4% and 9.4% of the starts of the three files in § Store-suite cost, in its order, at `6ba21605e7`.
- **Reusing sync-ref captures within one store call.** Measured at a further 2.6 to 3.6% of starts in the files the
  ref-update session serves (5.9% in one file only if held locks are ignored), below the 5% this design required.
- **Paid CI capacity.** The check runs on runners CI already has, or locally.

## Proposed Design

The parts are built in the order of § 9: the check and its fixture first, then the read session and reads sized by need
against it. Every part names the shipped code it composes; behavior not named as changing stays as it is.

### 1. The latency check

#### 1.1 What blocks and what is bounded

- **Git starts:** its row's exact count at each store size, and **equal at the two sizes.** Counted from Git's own trace
  (`GIT_TRACE2_EVENT`) of the measured run: top-level processes only, those whose trace session ID has no parent
  component. No shipped code counts them.
- **Records decoded and blobs parsed:** its row's exact count at each store size, not equal at both, since each unit is
  still decoded and parsed. The check counts decodes by decode key, content parses by blob and record kind or check, and
  metadata parses by blob, each from its own event (§ 1.3). Each one in the measured run counts toward its row.
- **Exact, not at most.** A count below its row fails as one above it does, so a run that skips counted work does not
  pass as a faster one. A change that makes a command do less lowers its row in the same diff. The evidence of § 1.3 is
  still needed: an exact count cannot show that the run its row was set from did all its work.
- **Steady first.** Exact rows need repeatable counts. Before the rows block, five measured runs of each case give the
  same counts, on a development machine and in CI's `e2e` job (§ 9). A count that varies is traced and made steady; one
  that cannot be comes back as a design amendment, not as a margin. In the runs of § Where commands stand,
  `arc status --session-init` started 572, 572 and 815 processes with other sessions running, and the cause of the third
  is not established.
- **Nothing twice in one read session.** The same key decoded or parsed twice through one session fails the check
  whatever the total (§ 3.3), except a key of a kind the bounds table names as not kept. Work outside a session counts
  only toward the rows: the start hook's; the pull's, which before the session opens parses every archived folder's
  metadata (`readPendingArchiveHistories`) and the transition record of each ended unit that has history and no archived
  folder (`observeTerminalEndedTwice`); and the replay inside a `history` or `changes` call. A parse through a session
  whose result was not kept, of a kind the table does not name, also fails, so naming a kind is a reviewed change.
- **Wall time:** a median over repeated samples against a per-platform bound, where the timing suites run (§ 1.6).
- **The bounds table.** Every bound lives in one checked-in table beside `projectionPerformanceBounds`, keyed by
  command, case (caught up or long-idle), store size, and platform where it applies. Each count row is the count the
  fixture measures once the build lands, with no margin; each time bound is a median bound set as the timing suites set
  theirs. Changing a row is an ordinary reviewed diff that a code owner approves by merging it; there is no waiver
  mechanism.

#### 1.2 The fixtures

Two stores with the same live state: the same primary checkout and twenty linked ones (21 registered, one more than the
bar names), current unit, active and backlog units, dependency edges and personal records.

| Fixture | Live | Abandoned or decomposed | Completed, archived   | Total |
| ------- | ---- | ----------------------- | --------------------- | ----- |
| Small   | 150  | 50                      | 0                     | 200   |
| Large   | 150  | 350                     | 1,500 over 8 quarters | 2,000 |

- All growth is in ended units, as a long-running project grows. Completed, archived units are exercised only at the
  large size.
- **Built on the projection timing fixture.** `createProjectionTimingTemplates`
  (`__tests__/helpers/store/ref-projection-timing.ts`) already builds a store through `fast-import` from
  `ProjectionTimingCounts`, and `store-ref-projection-timing.test.ts` links twenty real checkouts to it. The fixture
  adds what that builder lacks: renamed units (some live units renamed; 60 of the large fixture's abandoned units
  renamed before they ended), abandoned and decomposed units with their transition records, former names in the registry
  (`lineageFormerSlugs`), and dependency edges.
- **A local state remote** holding the same refs as the checkout, designated as the state remote with role `push`, so
  the pull fetches and merges with no network: `pullRemote` merges only from that remote (`mergePulledRefState`).
- **A local code remote, `origin`,** the same at both sizes, holding the base branch and the current unit's branch. The
  unit's checkout has that branch checked out, with commits of its own and level with its upstream, and the base has
  moved since it branched, so the comparison with the base runs in full (`analyzeBaseDistanceSnapshot`). The primary
  checkout's base branch is level with the remote's, so the agenda's sync prefix has nothing to run. One local
  repository can be both remotes.
- **The workload.** The live units carry at least 60 distinct dependency names, each a former name of a live unit or the
  name of an ended unit, never a live unit's current name (which `resolveStoreProjectDependencies` skips through
  `liveNames`). The current unit's records hold at least 800 distinct slug-shaped words, some of them former names of
  live units and some names of ended units. Each seeded former name of a live unit sits on an edge whose resolution
  changes that unit's depth or readiness in `arc status --project`, since its output carries the written name.
- **Caught up.** Each linked checkout is caught up with the store before the measured run.
- **One long-idle checkout** at each store size, measured apart in its own copy of that fixture, where one linked
  checkout is 250 store commits behind. That is below any window limit a projection refresh sets for falling back to a
  rebuild, so the case measures a catch-up. Its measured run, `arc status --json`, is the first command on a fresh copy
  with no warm-up, since a warm-up performs the catch-up (`refreshProjectionRoot` advances the index). The case asserts
  the projection's state before and after the run, requires the projection-start event to report a replayed change
  window, and counts starts, decodes and parses against its own rows, with starts equal at the two sizes. Whether a
  catch-up starts as many processes at both is not yet measured: the check's first run shows it (§ 9), and a difference
  comes back as a design amendment. The state alone cannot show a catch-up: `refreshProjectionRoot` falls back to
  `planProjectionRebuild` when the window does not resolve, and a rebuild ends `ready` at the same version.
- **A handoff baseline 250 store writes behind,** other units' writes among them, so neither the freshness note's window
  nor the handoff probe's is empty. Inside it the current unit closes a task and changes its notes, and the handoff's
  commit is in the fixture's Git history.
- **A current unit in a cohort** whose document changes inside that window, since the freshness note reads the cohort
  only for a unit that names one (`unitOwners`) and that case costs more.

#### 1.3 How it drives a command

The check runs the built CLI as a person does, in a checkout of the fixture: once to warm up and once measured. Starts
come from Git's trace of the measured run, so they include the start hook and the projection's work.

The decode and parse counts and the parts' completion come from the same run through Node diagnostics channels, which do
nothing without a subscriber. Shipped code publishes five events:

| Event            | Published by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Carries                                                                                                           |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Decode           | `decodeRecord`, the excluded-record validation (§ 3.2), `decodeArchiveFolder`, and a replay's content read (`HistoricalReadMemo.content`)                                                                                                                                                                                                                                                                                                                                                                                              | the decode key (§ 3.3), or for a replay the blob ID and record kind, and the session                              |
| Metadata parse   | `parseRefMetadata`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | the blob ID and the session                                                                                       |
| Content parse    | `readRefContent` when it parses, once a run: it puts a never-projected kind's JSON in canonical form, runs the kind's parser, or both, except in a replay's content read, which publishes its decode alone; and each check that parses content apart from it: the project identity's (`checkProjectIdentity`, `projectOwnerFromEntries`), a conflict's target (`conflictTarget`), a claim's ID where its kind has no parser (`storedClaimId`), and the pull's lineage checks (`publishedTerminalLineage`, `observeTerminalEndedTwice`) | the blob ID, the record kind or the check, the session and whether the result is kept                             |
| Projection start | the command start hook (`registerProjectionHooks`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | the `ProjectionStart` outcome, and whether the checkout replayed a change window, rebuilt or had nothing to apply |
| Pull             | `pullRemote`, where it calls `onMerged`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | the remote, the name of each incoming ref handed to the merge, and every notice the fetch and the merge raised    |

The session an event carries is the read session the work ran through, or none.

**The rule behind the table:** whatever in the ref store decodes or parses a stored blob during a measured run publishes
its event. The functions named are the known ones, not a complete list.

The test subscribes by preloading a module into the CLI's process. No handler is called in-process, and no environment
switch is added to shipped code. Each event has a channel of its own, so the timing runs (§ 1.6) subscribe to the
projection start and the pull alone, and decoding and parsing do no work for them.

**What a measured run must show.** A run passes only when it shows that each part below ran to completion, as that
part's own result reports it: the projection start, the pull, each envelope slot and agenda surface, and the command's
output (A7). That a part did its work correctly is for the functional suites to show, and so is a failure that a part
reading as complete holds inside its value, such as an unavailable comparison under a slot that is `ok`. The counts
(§ 1.1) still fail a counted case when such a failure changes the Git starts, decodes or parses its command makes; one
that leaves them as they were is not seen, nor is one in a timed sample, which has no counts.

- the start hook's projection start ended `ready` (the hook ignores the result today), with nothing to apply in every
  case but the long-idle one;
- in the two session-start commands, the pull's event names exactly the state refs that `fetchRefRemote` fetches from
  the fixture's remote for its identity, a list taken from the fixture, history refs aside, and carries no notice. A ref
  the merge then held back (`captureLifecycleHolds`) is still named, and raises a notice. The names show that the merge
  ran, not that this fetch brought each ref, since the warm-up's pull leaves its tracking refs behind;
  `store-ref-fetch.test.ts` covers what a fetch brings. The pull's own result cannot show a merge: the fixture's tips
  are equal, and `pullRemote` reports `noop` both for a merge that changed nothing and for a fetch that never merged;
- in `arc status --session-init --json` and `arc status --session-handoff --json`, every slot of the envelope is `ok`,
  every slot whose value has a `remoteEvidence` field reads `exact` there, and the slots that compare the unit's branch
  read as seeded: `worktree` is `clean`, and `baseDistance`, which only session start has, is `diverged`. The states are
  needed beside the evidence, which also reads `exact` for an upstream or a base the remote does not hold.
  `arc agenda session-init` composes the same status (`composeSessionInitStatus`) and prints no envelope, so its agenda
  carries the `base-drift` advisory that the moved base produces, and no `degraded-slot` or `no-upstream` advisory;
- the command's own work, shown in its output from records the fixture seeds for it:
    - `arc status --session-init --json`: the envelope's reconcile slot carries the seeded renames;
    - `arc agenda session-init --json`: the agenda resumes the intended unit, and its freshness note lists the seeded
      changes to the unit and its cohort and not the seeded change to another unit;
    - `arc status --session-handoff --json`: `restateCandidates` lists the task closed and the notes changed since the
      handoff, with no `baselineSignal`;
    - `arc status --json`: the current unit and its state;
    - `arc status --project --json`: every live unit, with the depths and readiness the seeded former names produce;
      `dependency-retired` on each seeded edge to an abandoned or decomposed unit; and no `dangling-dependency` or
      `store-read-failed` warning, since a failed store read leaves such an edge at the same depth and readiness;
    - `arc locus`: all 21 checkouts, the primary and the twenty linked ones, and their roles;
    - `arc inbox personal`, `arc inbox <current unit>` and `arc inbox project`: the entries seeded in each, each list
      saved before the run.

**A limit of the freshness note, unchanged.** It compares the records of the unit and its cohort as listed at the two
ends of its window (`unitReferences`), so a record created and removed inside the window is not listed. That needs
another session to create and remove one of those records between two of the unit's sessions, and what the note omits
left nothing in the current records. The fixture seeds no such record.

A part above that reports a skip, a refusal or an unavailable note fails the run (A7). Known ways a part ends early
today: the start hook ignores a skipped or refused projection start; `probeStoreUserPull` can return without pulling;
with no `origin` or no branch, the slots that compare the unit's branch with the code remote are `ok` without comparing
it; `compileWorkUnitResume` returns before the freshness note when the sync prefix ends in a command, and the note can
report itself unavailable; a dependency edge to a missing target carries a `dangling-dependency` warning; a list never
saved lists as empty and as listed (`rowsInList`); and a failed probe still returns an envelope (`safeProbe`).

#### 1.4 Commands measured

`arc agenda session-init --json`, `arc status --session-init --json`, `arc status --session-handoff --json`,
`arc status --json`, `arc status --project --json`, `arc locus`, and `arc inbox` by all three selectors: `personal`, the
current unit's (which resolves the unit's primary first, `resolveWorkItemList`), and `project` (`projectList`).

#### 1.5 Where the counts block

One test file in the e2e tier, the tier for a full CLI invocation in a temporary repository. CI's `e2e` job (`test:e2e`,
a merge-gate check run only in CI) runs it on every pull request the tier covers, with no new declared check. Locally it
runs by file. A failure names the command, the fixture size, the count and its row.

#### 1.6 Where time is enforced

- The per-command time cases join `store-ref-projection-timing.test.ts`, whose fixture they extend. The existing
  ten-file fan-out case fails on a median over its bound on every platform that has one, and the command cases do on
  Linux and Windows. On macOS a command case reports its median beside its bound and does not fail on it (A4): hosted
  macOS runs took the commands up to 1.8 times the medians their bounds were set from, a third over each, and the slow
  runs followed the runner rather than the build. The bound stays in the table, the run's report records it beside the
  median, and the run's log names each median over its bound. The fan-out's bounds there are measured on
  each hosted platform, as the commands' are, rather than read from `tenFileFanOut` (A1): hosted Linux's median was
  1,431 to 1,571 ms in three runs on 2026-12-11, about twice the bar's 750 ms, and this design leaves the fan-out's work
  in each sibling as it is (§ Non-Goals, the tracked-state guard's repeats). `tenFileFanOut` keeps the bar's figures as
  the threshold of the fan-out notice a checkout reports (`projectionTripwires`), and the latency record states the gap
  (§ 10). Today that file checks only that each median is a finite number, and `store-ref-timing.test.ts` asserts its
  budgets on Windows alone. Each timed sample runs with a subscriber to the projection-start and pull channels only
  (§ 1.3), shows that evidence as § 1.3 requires, and passes the checks of its output once its clock stops, so a sample
  that skipped a part fails rather than setting a bound.
- Both timing files skip unless `ARC_STORE_BURSTS` is `1`. Two jobs run them, each on Windows and macOS only: `ci.yml`'s
  `portability-timing` and `full-portability.yml`'s `full-portability-timing`. No CI job runs them on Linux: the `store`
  job does not set the variable, and the Linux portability check's suite filters (`PORTABILITY_SUITES` in
  `lib/local-vitest-runner.ts`) do not name them. **A Linux leg is added to both jobs' matrices**, so a time regression
  that moves no count shows the next night at `main`'s head. The `portability_timing_only` input's description names
  Linux too.

#### 1.7 The larger size

If the build misses 2 s at 2,000 units, that size's time bound is set at what the fixture measures and the miss is
reported by a design amendment, while the counts still block. The amendment attributes the miss first. The part in the
command's reads is the signal for a persisted index. The part in the pull's own work is not, since no index of records
reaches it (`observeSyncEndedTwice` compares every current folder with every incoming one before the session opens), and
the amendment names where that part goes.

### 2. The read session

#### 2.1 Shape

A **read session** is a read-only `Store` view over one capture of the store's tips, held by one command.

- **Held by the command's context, handed out where the store is today.** Session start composes one operational store
  (`createSessionStatusContext`) and passes it to every store-backed probe, and `commands/agenda/index.ts` compiles the
  agenda through the same context after `composeSessionInitStatus`. One session serves the status probes and the
  agenda's compile. The handoff probe reads through a context of the same kind (`createHandoffProbes`) and opens its
  session on it. `arc locus`'s probe composes its own store (`runDerivedLocusStateProbe`), and its command opens the
  session on that store. Each other bound command opens one on the store it composes.
- **An explicit object whose lifetime is one command.** Never module state, never keyed by an executor, never reached
  through an ambient context.
- **No change to the `Store` contract.** The view offers neither batched read (`readMany`, `lookupSlugs`), as ADR-043
  rule 6 says of a view that pins reads, so callers read item by item through its `read` and `lookup`. Each such read
  comes from the session's one capture and its open object reader and starts no Git process.
- **The view never writes.** Its `write`, `batch`, `push`, `pull` and `maintain` throw a programming error. A write or a
  pull the command makes goes through the store handle (§ 2.2), which ends the session first (§ 2.3). The handle offers
  no push either: no bound command pushes, and a command that does uses the store it composes. The only write the
  session makes is its own version retention (§ 2.4).
- **Composes shipped parts.** `withRefOperation` already runs inside a supplied `operationScope`; `storeAtVersion`
  already pins `read` and `list` for the derived-locus probe; `readCapturedLookupTrees` already reuses a decoded lookup
  capture by tip signature.
- **The ref store's alone.** The in-repository backend, which only the `ARC_IN_REPO_STORE` override selects, offers no
  session, and a command on it reads as today.
- **Seams for a later persisted index.** Probes ask question-shaped reads (resolve a name, resolve a claim, select by
  placement, former names) and never scan the store themselves; what the session decodes is keyed by the tips and blobs
  it was decoded from; and the check's two store sizes report when cost outgrows the bar.

**Store reads only.** The session shares store reads. No memo of Git reads keyed by argument list is built, and a probe
that takes a review lock reads outside the session.

#### 2.2 When it opens

Two things write before session start's probes read, and the session opens after both:

- the command's start hook (`startProjection`), which can write a checkout's pending edits back to the store
  (`writeBackProjectionFiles`) and queue a fan-out round, for read commands too;
- the pull (`probeStoreUserPull`), which fetches and merges, wrapped by `withFanOut` in `syncAndNotify`.

No probe writes store state beyond the version retention a listing makes (§ 2.4, § 2.9), and one can pull (§ 2.3).

The context hands out a **store handle** that opens the session at its first read. In a command that pulls, that first
read waits until the pull settles, fulfilled or rejected, as the locus frame's read already does
(`getDerivedLocusStateSnapshot` awaits `getStoreUser()` with its rejection caught). Session start pulls only where the
user identity is known (`userSlot` runs no probe without one), so its first read waits only there; with no identity it
starts no pull, as today. The pull itself runs on the live store, never through the session. In a command with no
pull, the session opens at the first read after the start hook.

The handle passes a write or a pull to the live store, ending the session first (§ 2.3). Every reader the context
creates before the session opens reads through the handle, not the store it was given: `readUserInbox` in
`createSessionStatusContext` among them, and the status command's projection view status (`readProjectionViewStatus`)
reads through it too. The default sync port that context creates (`storeSync`, whose `pull` and `maintain` close over
the store) keeps the live store, since it is the pull. A pull through that port after a session has opened ends the
session first, as one through the handle does.

**The compaction seed shares the run's session.** The pre-compaction hook's `arc status --session-init
--write-compaction-seed` run writes the seed (`emitCompactionSeed`, called from `writeSessionCompactionSeed` in
`handlers/status.ts`) from that run's own result, its store and its captured state version, so it passes the run's
session and the seed describes the same snapshot as the result. The version is taken before the check at the end
(§ 2.6), so a move found while retaining it stops the command before the seed is written.

#### 2.3 What ends it

The session ends when the command's handler returns. Only an event that can move `refs/arc/` or `refs/replace/` ends it
sooner: the command's own store write, or a fetch from the store's remote.

- **A write or a pull through the handle,** or a pull through the context's sync port, ends the session before it
  reaches the live store. The next read waits for it to settle, fulfilled or rejected, and reads a new session, so reads
  after the command's own write see it (ADR-043 rule 3). Reads already running on the ended session finish on it.
- **One bound path is known to do this** (A2), a retry for a saved state whose history objects are missing here: the
  handoff probe's history reads (`deriveStoreRestateCandidates`), which `readStateHistory` retries through the context's
  sync port. A read refused for missing history (`state-unresolvable` naming history refs) pulls those refs and runs
  once more.
    - The locus probe's review read keeps the same retry: the probe passes its store to `inspectRepositoryDeliveryEntry`
      (`siblingAccess`), and `resolveReviewInvocation` wraps that store in `retryEndedItemHistory`. Once former names
      come from the registry (§ 4), it meets no missing history: its reads use the session's capture or the archive
      folders, and the version its disposition read names is the session's own.
- **A pull must leave the command where it was.** The pull is a whole one, so it can bring in other changes beside the
  history. When it settles, fulfilled or rejected, the handle selects the store's location again and takes the next
  session's capture. The command goes on only if the location and every state ref (`isStateRef`) are as the ended
  session had them, new history refs aside. A version names no history ref (`isManifestRef`), so a pull that brought
  only new history leaves the version as it was, and the whole command reads one state. Otherwise, a changed history ref
  included, since a read may already have walked it, the command stops with `store-moved` (§ 2.6), whose condition says
  whether the location or the state moved. It stops before the compaction seed is written, since recovery reads what the
  seed keeps under that version.
- **What it costs.** The retry is expected rarely, only where a read reaches a state whose history this repository has
  not fetched. It costs the fetch, as today, and a second capture and its decodes. It stops the command when the same
  pull brings another change, or another process writes the store before it settles: in a command that pulled at its
  start, only a change made in those seconds; in one that did not (the handoff probe), whenever the remote is ahead
  (A2). The cost is one rerun.
- **No other bound path is known to.** Session start's and the handoff's probes report and offer (§ 2.9), session
  start's own pull runs before the session opens, the compaction seed only takes the version (`emitCompactionSeed`
  accepts `Pick<Store, "version">`), and delivery's fetch moves neither namespace (below). The session's own keeper
  update is no such event: the version keeper (`refs/arc/tmp/version`) is no part of the state a version names
  (`isManifestRef`).
- **The end hook runs after it.** The command's `postAction` hook runs `endProjection`, whose second check
  (`runSecondCheck`) can take a late edit to an aside copy into the store, through the hook's own store. The session has
  ended by then, so the report keeps its snapshot and the edit lands as today.

**Delivery's landing fetch.** `deliveryPosition` fetches one landed commit (`observeGitDeliveryLandingResult` in
`lib/delivery/git-landing-result.ts`: `git fetch --no-write-fetch-head <remote> <commit>`). With a configured refspec
whose source is that exact commit ID, the fetch writes `refs/replace/<id>`, and the store's object reader honors
replacement refs (`batch-read.ts` starts `cat-file` without `--no-replace-objects`). **The fetch takes `--refmap=`**,
which drops the configured mappings. Probed on 2026-12-09 on both ref formats with Git 2.55.0 on Linux and Git for
Windows 2.53.0: with an empty refmap the fetch wrote no ref under `refs/replace/` or `refs/arc/` and still fetched the
commit. A remote with `tagOpt = --tags` still has its tags updated, which no store read consults. Delivery execution
calls the same function and takes the same argument. The fetch also takes `--no-recurse-submodules`: with
`fetch.recurseSubmodules` set it would fetch each populated submodule too, and one sharing the superproject's refs could
write under `refs/arc/` or `refs/replace/` (A11).

That fetch can also start Git's automatic maintenance, and the operation scope closes its object readers before any
`fetch`, `maintenance` or `gc` (`RefOperationScope.invoke`). The scope sees only calls through its own executors, and
`handlers/status.ts` passes delivery its own, so the command binds delivery's executor through the session's scope: the
session's object reader closes before that fetch, and the next read reopens one. The capture and what was decoded from
it stay.

#### 2.4 Its version

A listing carries the version it was read at (`asOf`), so today every live listing retains the version before it
returns: `saveCapturedManifest` writes the manifest's trees, tries the keeper ref and returns the version, including
when a competing checkout's token is the one kept. A held lock on the keeper refuses that one call (`listBoundRecords`
turns `RefGitLockError` into the listing's refusal).

The session keeps that behavior call by call, over its captured tips:

- Opening the session makes no retention attempt.
- The first listing that names no version and reaches retention, or the first `version()` call, retains the version, and
  the session remembers the success. A call that arrives while an attempt runs shares it, and tries again if that
  attempt failed, so two callers at once write one keeper: session start's Errand and claim reads call `version()`
  together (`readStoreIdentityEvidence`). A listing refused at its own admission (as by `resolveRefListInput`) retains
  nothing, as today.
- A failed attempt refuses that one call as today, and the next such call tries again. What the refusal costs is its
  caller's policy, as today: `arc inbox` exits with it.
- A listing that names a version reads that version's manifest and writes no keeper (`listSnapshotRecords`), as today.
- A read that names the session's own version comes from the capture.

The keeper failure is expected only when another command holds the keeper's lock or the reftable's repository-wide lock
at that instant, or a stale lock file is left. Today a refused version makes the locus frame read the live store
unpinned (`readDerivedLocusStateSnapshot`); under the session it reads the session.

#### 2.5 What it guarantees

- **One ref listing,** which is what one store operation has today, and not one committed state: on the files backend a
  listing can show a multi-ref write half-applied (ADR-043, Negative consequences), and that evidence is reported as it
  is now.
- **Every read that names no version resolves from that listing,** `lookup`, a read by UID and `history` included, where
  `storeAtVersion` forwards `lookup` and `history` unpinned today.
- **A read that names another version,** such as a listing at the handoff version or `store.changes` between two
  versions, resolves from that version's manifest as it does today, through the session's object reader. The session
  keeps each version's manifest capture it reads, so a second listing at the same version reuses it. `changes` forwards
  its input whole, and a change window keeps its own per-window memo.
- **Its own lookup capture.** `readCapturedLookupTrees`' module-level capture is keyed by tips and not by replacement
  refs, so an entry captured before the pull's fetch is never served through the session.
- **What it captures is not checked again.** The ref listing, the lookup capture with its index (§ 3.1) and each
  version's manifest are each read once a session; a lookup capture or a manifest that met a missing object is not kept.
  What a call selects is still acquired at each call (§ 3.3), except that a point read by name takes an archived
  folder's entries from the lookup capture, as `readArchivedRecord` does today. A live read checks again: a point read
  by name re-reads every directory and metadata blob behind its lookup (`revalidateLookupAcquisition`), and a read at a
  version re-reads its whole manifest (`readRefManifest`), so each can refuse because one of those objects has gone,
  although the record it selects is intact. **Stated limit:** a session answers there from its capture. The answer is
  right for its snapshot, and the next command refuses. It needs another process to remove an object that the store's
  refs or a saved version name while the command runs, so it is expected very rarely, and what is lost is a refusal that
  comes one command later. Closing it would take re-reading every directory behind the lookup at each read by name, and
  the whole manifest at each read at a version, costs that grow with the store.
- **A Candidate or review-fix read** inside session start's locus probe (`lib/locus/subject-meta.ts`) is a record read
  like any other and reads the snapshot; its history retry is in § 2.3.
- **A failed capture** surfaces in each probe that needed it, never as an empty or clean result.

#### 2.6 A store whose selected location changed

Today each store operation restarts itself when the directory it bound is gone (`restartOnVanishedStore`), which happens
when another process moves the store's layout. A session holding one capture cannot restart one operation without mixing
two locations, so the command stops instead: a typed, recoverable refusal, `store-moved`, that names the moved store and
says to run the command again. The rerun opens its session on the new location.

- **Trigger:** the store's selected location is no longer the one the session opened on, or a pull in the middle of the
  command moved its state (§ 2.3). The location can change in either direction: a store directory placed or removed, or
  the default layout taken up or left. A session on the default layout has no store directory to miss
  (`storeDirectoryVanished` returns false for a binding with no `gitDir`), so a missing directory cannot be the only
  test.
- **Detection:** the session records its selected location at opening: the common Git directory and the bound store
  directory, or none (`readRefRepository`). Twice it selects the location again and refuses on any difference: before it
  retains a version, the one write it makes, and at its end. It selects from the context with no repository bound, since
  `readRefRepository` returns a bound one unchanged. The common Git directory is the one the store's location read first
  and keeps for the command (`createStoreCheckoutLocation`), so the comparison finds a store directory placed or
  removed, and not a common Git directory moved during the command (A8). A read failure that `storeDirectoryVanished`
  attributes to the bound store is refused the same way, instead of restarting.
- **The check at the end** runs once the command's results are composed, before it writes its compaction seed or its
  output; for a session that a write or a pull ends early, it runs before that write or pull reaches the live store, and
  after a pull the location is checked again (§ 2.3). It is needed because an open object reader can keep reading a
  store directory that is gone, which is why `restartOnVanishedStore` also checks after an operation that succeeds. A
  move after this check is not seen, as one after an operation's last check is not today.
- **A stated limit.** The checks compare locations, so a store moved out and back to the same path between two of them
  is not seen, as today's check sees only whether the directory is there (`storeDirectoryVanished`). The report then
  describes the departed copy, and a version retained in it may not resolve. It needs two layout moves inside one
  command, so it is expected very rarely, and running the command again reads the current store. Closing it would take a
  mark that every layout move changes.
- **The whole command stops.** A probe turns a thrown error into its own failure (`safeProbe`), and the locus frame
  reads a refused version as none (`readDerivedLocusStateSnapshot`), so a probe's result cannot carry the refusal out.
  The handle keeps a move that any of its sessions finds, every later read through it refuses, and the command exits
  with `store-moved` in place of its results.
- **Frequency and cost:** the location changes when another process migrates the store's layout or places a store at its
  first write (`writeRefRepository`), each a rare, one-time operation. The cost is one rerun.
- **What it leaves:** today's. An exported version that the refs a layout move captures at its start (`buildLayoutMove`)
  do not hold may not resolve after the move, and a later read at it is refused; the session retains as `version()` does
  and adds no case of it. A read outside a session keeps today's restart.

#### 2.7 What stays live

- The pull, and the command start's write-back before it.
- `deliveryPosition`, which reads delivery state through `lib/delivery/local-stores.ts` and not the `Store` contract,
  and compares observed coordinates for movement.
- Reads under a held lock and reads after a write (ADR-043 rule 3).
- `revalidateLifecycleRecords`, wherever a write follows it. Session start's user-reference preparation
  (`createStoreUserReferencePrepareContext`) re-reads every acquired record today although session start writes nothing
  from it; it stops doing so, in session start's call only. `arc user reconcile-references` keeps that check, in its
  preview as in its apply, and `--apply` keeps its second, under its lock (`runPreparedUserReferenceReconcile`).
- A command that acts on what it read, such as `arc wu reconcile --apply`, reads live under its own checks.

#### 2.8 Checks that compare two reads

They guard one read against another taken at a different moment, and none gates a write at session start, so they read
the snapshot, where none can fail on a race: `resolveAliases` (`lib/store/user-reference-authority.ts`),
`capturedLookup` (`lib/store/user-reference-targets.ts`) and `terminalAliasRecord` (`lib/user-reference-scratch.ts`)
refuse when a lookup no longer matches the listing it was captured beside; `corroborateMarkerIdentity` and
`readWorkUnitLineage` compare a read's reference with its lookup's. Each keeps its other refusals: `capturedLookup`
still refuses a name that a record outside its listing holds. `validateStoreHuskEvidence` compares a checkout's stamp
with the store, not two store reads, and is unchanged.

#### 2.9 Session start writes nothing it read

Every probe reports, and offers commands as data; none acts on what it read through the store. The handoff probe's slots
only report too (`createHandoffProbes`).

- **Store writes:** the ones session start is known to make today are the pull's fetch and merges, before the session
  opens; version retention, which the session keeps (§ 2.4); and the end hook's late edit (§ 2.3). With former names
  from the registry (§ 4), no read it makes meets missing history, so none pulls (A2). The reconcile probe prepares
  without applying (`CurrentWuReconcileSessionOp` omits `apply`).
- **Offered commands** are returned for the person or agent to run, among them `arc wu reconcile <slug> --apply`,
  `arc resume`, `arc materialize`, `arc teardown`, `arc locus release`, `arc pause --open`, `arc abandon --yes`,
  `arc rename … --settle-move`, `git branch -D`, `git worktree remove` and `git reset --hard <target>`.
- **The rule, not a list, settles the rest.** No complete inventory of probes is kept here: any write or pull through
  the handle ends the session, whichever probe makes it, and lands (§ 2.3). Session start's tests fail on any write
  through the handle, so a probe that starts writing is caught by its own tests.

#### 2.10 Identity by composition

`createDefaultStorePorts` already takes a resolved identity, and session start supplies it. `arc locus`'s probe composes
its store without the identity it holds, so the ref backend resolves it again in each operation
(`withOperationIdentity`): 20 `config` reads in one run at `1c28661657`. Each bound command composes its store with its
resolved identity. No configuration answer is shared beyond one store operation.

### 3. Reads sized by need

Five questions drive the cost of session start and the 1 s commands:

| Question                    | Asked through                                   | Today                                                         |
| --------------------------- | ----------------------------------------------- | ------------------------------------------------------------- |
| Resolve a name              | `store.lookup` by slug                          | A tip listing a call; every captured tree ranked              |
| Resolve a checkout's claim  | `store.lookup` by claim (`readClaimedWorkUnit`) | A tip listing and an identity read a call                     |
| Select units by placement   | `listLifecycleIndex` with `locations`           | Every unit decoded, then filtered                             |
| Former names of ended units | `readTerminalReferenceAliases`, four callers    | A history walk a unit                                         |
| One unit's records          | `acquireLifecycleRecords`                       | A listing by owner, then a point read for each further record |

#### 3.1 Names

The session's lookup capture builds one index from each current and former slug to the trees that can answer it, and a
slug lookup through the session consults it instead of ranking every captured tree (`preferredNameTrees`). Every slug
lookup made through the session uses the index, whichever caller makes it. The capture still parses every
`metadata-*.json` (`captureLookupTrees`), archives included: choosing an owner's latest valid archived folder,
diagnosing a malformed later one and refusing on an unreadable one each need every folder's parsed metadata
(`captureArchivedFolders`, `latestArchivedFolders`, `lookupSkippedRefusal`).

#### 3.2 Placement before decoding

A listing filtered by placement decides from each unit's metadata before it decodes content, and returns only the
units it selects; today `filterListingLocations` filters after decoding. To keep every listing's diagnostics, an
excluded record's content is still validated. That validation applies every rule `decodeRecord` applies before content
validation, such as its refusal of a format newer than the build supports, so a record that decoding would refuse is
refused there with the same diagnostic. A rule added to `decodeRecord` ahead of content parsing runs on this path too.
After the content it keeps the owner check (`parsedOwnerProblem`) and checks the record against the whole of
`StoreRecordSchema`, built as `decodeRecord` builds it, so the diagnostic is today's in full. The conflicts beside an
excluded record are checked as well: `attachOpenConflicts` runs before the placement filter today, and a conflict that
it cannot read is reported as a diagnostic of the record beside it.

An excluded record still counts as present, so each listing answers as it does today: `readableRefListing` decides that
a kind is absent before it filters, and a listing at a version whose records all sit in other placements is complete and
empty, not absent.

#### 3.3 One decode a key, one parse a blob

**Through one session, nothing is decoded or parsed twice,** save a kind whose results are not kept (below): a decode by
its decode key, metadata by blob ID, and content by blob ID and record kind or check. The check observes all three
(§ 1.1). Nothing is shared with work outside the session, such as the start hook's, the pull's and the end hook's. A
`history` or `changes` call made through the session keeps its own per-call memo (`HistoricalReadMemo`), and what it
replays counts as outside the session. The rule covers the store's own decoding and parsing, not a caller that parses
the content of one record it read.

- **Decodes kept for the session.** A decoded record, a validated excluded record and a decoded archived folder are each
  kept for the session and served to every read whose decode key is the same. What is kept is whatever the decode
  returned, unchanged, including nothing. Only an outcome decoded from blobs the read acquired is kept: where an object
  is missing or is not a blob, the read answers as it does today, and that answer is neither kept nor counted as a
  decode. Each call still acquires the trees and blobs of what it reads through the reader, so a read whose object has
  gone missing fails as it does today, also after the reader reopens. The captures that § 2.5 names are one stated limit
  to that, and this is the other: a reader already open can still answer from a pack that another process has removed.
  The content is the object's own, so the answer is right, but a later reader reports the object missing, so a later
  read at the version this one returned can refuse. It needs another process to remove an object the capture names while
  the command runs, so it is expected very rarely. ADR-043 accepts an answer that misses an object's removal but has the
  content read then fail (rule 2), so the sharing ADR records this limit (§ 10). Closing it would take a new reader for
  each read.
- **The decode key** is everything the outcome depends on: the reference, the content blob, the metadata blob, the
  stored path, the conflicts passed in, the placement override, the mode (point read, listing or validation only) and
  the source (live or at a version). Blob and kind are not enough: `readRefContent` tolerates a failed parse on a point
  read and reports it on a listing, and a diagnostic's remedy differs between live and saved state (`recordDiagnostic`).
  An archived folder's key is its family, archive ref, folder root, entries and source.
- **Metadata parsed once a blob.** The schema-parsed metadata is kept by blob ID, and `parseRefMetadata`'s namespace
  slug rule runs at each use. The kept parse also serves the point read's registry parse (`readPointMetadata` parses the
  registry's whole metadata for each read of a transition record today).
- **Content parsed once a blob and kind.** What `readRefContent` makes of a blob is kept by blob ID and record kind,
  since it picks the parser and the byte-order-mark rule by kind: the content's text, which for a never-projected kind
  is its JSON in canonical form, together with the parser's result. So a record's content and its fields come from the
  same bytes, also where another process replaces the blob (`refs/replace/`) before the reader reopens. A replay's
  content read (`historicalRecordState`) is a decode, not a parse, its canonical form included. Failure handling and
  diagnostics stay with each use.
- **The checks that parse content apart are kept too,** by blob ID and check. A claim's ID is one of them
  (`storedClaimId`). The project identity's check and a conflict's target (§ 1.3) are parsed outside `readRefContent` so
  that neither a replaced parser nor a newer conflict format changes their answer, and they stay apart from it. One
  listing that returns the project identity runs the identity's check on the same blob twice today, and a conflict's
  target is parsed again for each record listed or read beside it.
- **Listed transition records are not parsed again.** `validateTransitionRecordEnumeration` parses each listed record's
  content a second time (`parseLineageRecord`), outside `readRefContent`. For records read from the store
  (`storeLineageEnumeration`, `queryUidDisposition`) it uses the record's parsed `fields` instead and answers
  `namespace-corrupt` for a record without them, as it does today for one that does not parse. The answer is the same:
  the kind's registered parser is `decodeLineageContent` (`LINEAGE_REGISTRATION`), which `parseLineageRecord` wraps, and
  no shipped command registers another. Its other checks stay. The two fallbacks of § 4 read their listed records'
  `fields` the same way. The callers that enumerate a Git tree or index (`git-transition-record-enumeration.ts`) hold
  raw bytes and still parse them.
- **Kept results are frozen.** A kept record, its parsed metadata and an archived folder's data are frozen recursively
  at first decode, so no caller can change what the next one reads (`StoreRecord`'s types are not read-only). The raw
  path bytes a folder keeps for an entry with an invalid name (`rawPath`) cannot be frozen; they stay private to the
  session and are copied when returned.
- **A result that is not value-like is not kept.** `RecordParser` returns `unknown`. The freezing walk accepts plain
  objects, arrays and primitives, `undefined` included; a result holding a map, a set, a date, a typed array, an
  accessor, a function or a cycle is not kept, its content is parsed for each read, and its parse event reports it as
  not kept. The check's bounds table names each kind whose results are not kept (§ 1.1). It starts with none named: a
  kind found not value-like when the check first runs is named then, by a reviewed diff.
- **Nothing beyond the session.** Nothing is kept in module state or served across the command's own store write.

What still grows with the store: one metadata parse, and one decode a decode key, for each unit a command's listings
cover, and a tip listing that holds one `refs/arc/history/work/` ref for each ended unit. In the prototype with one
decode a unit and one parse a blob: 0.2–0.25 ms an archived unit for a command that asks once, and 0.68 ms for session
start. Reading an archived unit without parsing it needs validation facts kept across commands, which only a persisted
index gives.

### 4. Former names from the registry

A unit's former names are kept in three places today:

| Where                                                       | Written                                                                     | Survives the unit ending  |
| ----------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------- |
| The unit's own metadata (`formerSlugs`)                     | every rename                                                                | No                        |
| The registry's `lineageFormerSlugs`, by UID                 | every rename since 2026-10-19, the 2026-11-30 store import, and sync merges | Yes                       |
| The unit's history, walked (`readTerminalReferenceAliases`) | derived                                                                     | Yes, where history exists |

The registry and the walk miss different things: the registry lacks a rename made before 2026-10-19, and history holds
nothing for an imported unit. In this repository's store, all 19 ended units' history refs end in an empty tree and none
has a former name in the registry; on the 500-unit fixture the two agree for all 350 transition records, 70 of which
have a former name.

- **The registry is the record** of an ended unit's former names, for reports and applies alike, so the two cannot
  disagree. No report or apply walks an ended unit's history for former names (A12, A13). A rename made before the
  registry kept them is not seen; no real project's store predates the import.
- **How a reader gets them.** A listed transition record carries its owner's registry entry as `aliases`, as a work
  unit's primary record carries its own. `decodeRecord` already reads that entry to admit a record whose parsed owner
  name is a former one, and `lineageCandidates` already resolves a lineage lookup from it. `StoreRecordSchema` refuses
  `aliases` on a non-primary record today and is changed to admit them on a transition record. The stored record and its
  format do not change.
- **The map keeps today's rules.** `resolveTerminalAliases` (`lib/store/user-reference-authority.ts`) and
  `storeLineageEnumeration` (`lib/work-unit/store-reconcile-context.ts`) build their map from former name to ended unit
  from the listed records' `aliases` instead of the walk. It is the map `appendHistoryAliases` builds today: keyed by
  former name, each target the ended unit's own name (the record's owner name), a former name equal to that name left
  out, and targets distinct by name. So a unit renamed away and back and then ended maps only its other names, and two
  ended units that share both names are one target.
- **Each consumer decides an ambiguous name, as today.** A former name two ended units with different final names both
  held keeps both targets, and building the map refuses nothing. `resolveTerminalAliases` skips a name that a current
  slug lookup finds, whatever the map holds, and refuses an ambiguous one only otherwise. The unit reconcile answers
  `ambiguous` only for the origin it is asked about, and a query that names a UID never consults the map
  (`queryRetiredOriginDisposition`). Its scan of the unit's prose returns one transition for each target
  (`artifactAliasLookupTransitions`). The two fallbacks below refuse only for their own name.
- **The two fallbacks stay, without the walk.** The scratch plan (`terminalAliasRecord`) and paused work
  (`terminalPrerequisiteRecord`) reach theirs after `store.lookup` by lineage origin returns `not-found`. Each first
  lists the transition records and refuses an incomplete listing, a conflicted record or an unreadable one
  (`terminalAliasRecords` in each file), and only then walks history. Both keep the listing and every refusal, so a
  damaged lineage record still stops them instead of reading as a missing unit, and look the name up in the same map,
  built from the listed records' `aliases`.
- **A resumed rename reads its old name from the unit's own history** (`renameOrigin`, `lib/store/lifecycle-rename.ts`):
  the newest earlier name the unit's `work-item/meta` record carried. With none, the rename refuses. This is one read of
  that unit's history, archived or not, made only on a retry, and not one of the walks this section removes. The unit's
  `aliases` can't stand in for it: a promotion that changes the Errand's name records the Errand's slug among them, and
  no stored record tells that name from one a rename left. The promotion receipt keeps its format. (A12, A13)

**What binds an apply.** A transition record's version (`refRecordVersion`) covers only its own blob and format, and
stays so: a checkout awaiting cleanup holds that version in its retirement stamp (`readRetiredOrigin`;
`huskEvidenceMatches` compares it exactly), and sync compares two sides' versions (`sync-records.ts`). So a change to a
unit's former names alone moves no version a guard compares. Each of the following is a stated limit. In each, the next
reconcile reads the current records but does not take back an edit already applied: a dependency that
`arc wu reconcile --apply` dropped is put back by hand, since a reconcile plans only from the edges still listed
(`planStoreDependencyReconcile`).

- **A registry entry changes between an apply's plan and its write.** The apply lands the plan it made, and the next
  reconcile reads the new names. It needs another session's write or a pull to change that entry in the seconds an apply
  runs, so it is expected rarely. Closing it would take a guard comparing the registry entry beside the record's
  version, as an observation already compares a record's conflicts beside its version (`checkRecordObservations`).
- **`arc wu reconcile --apply` guards no transition record,** as today: it guards only `acquireLifecycleRecords`'
  records and reads transition records apart from them (`storeLineageEnumeration`). A transition record its plan read
  that changes or goes missing in the seconds an apply runs is not detected; the apply lands the edit its plan made from
  the record as read, or, with nothing to write, reports `clean` or `pending` from it. It needs another session's
  lifecycle change or a pull on such a record in that span, so it is expected rarely. Closing it takes a check of those
  records' versions whether or not the apply writes: a write's observations (`PreparedLifecycleWrite.observations`,
  checked by `checkRecordObservations`) cannot reach an apply with nothing to write, since a batch needs one write
  (`BatchInputSchema`).
- **`arc user reconcile-references --apply` checks before its write, not at it,** as today. Under its lock it re-reads
  every acquired record, transition records among them (`acquireStoreUserReferenceAuthority`,
  `runPreparedUserReferenceReconcile`). One its plan read whose version has changed, or that has gone missing, by then
  refuses the apply (`version-conflict`, or the read's own refusal such as `not-found`), at the cost of running it
  again. A conflict recorded beside it changes no version, so this version check does not detect one that arrives after
  planning, where a fresh plan would refuse on it (`completeRecords`). Its write then carries only the edited inbox
  records and no observation (`applyPreparedLifecycleWrite`), so a transition record that changes after the re-read is
  not detected, and the apply lands its plan. Each needs another session's lifecycle change or a pull in the seconds the
  apply runs, so each is expected rarely. Closing both would take an observation of those records on the write, which
  compares their conflicts beside their versions.
- **Neither apply is bound against a transition record that arrives after planning.** A transition record added for
  another unit that held the same former name is not detected, and the plan's edit lands where a fresh plan would refuse
  on the ambiguity, as today. It needs another session to end such a unit between an apply's plan and its write, so it
  is expected rarely. Closing it would take a guard over the transition records as a set, which no store guard gives
  (`RecordObservation` names one record).

### 5. What a unit's session start reports

A unit's session start reports on its own unit; reporting across the project is the primary checkout's.
`runSessionInitStatus` (`commands/status/run.ts`) already holds the stale-worktree sweep, the orphan-branch sweep and
paused work to the primary checkout, following the published worktree identity (`primaryCheckout`), and the freshness
note already asks only about the entering unit and its cohort. What a linked checkout holding a unit still runs that
reports beyond its unit is the **user-reference slot**, `userReferenceReconcile`, and, only where the unit's upstream
branch is gone, the checkout roster, the recovery built from it and the person's integrating units (`roster`,
`recovery`, `workUnitState`). Those three stay as they are.

- **No user-reference slot in a unit's checkout.** The probe scans the inbox, working memory and scratch folders, and
  adds the entering unit's session context when a unit is named (`acquireSessionContext`). The unit's own reconcile
  already scans that text: `planReferenceReconcile` reads every record of the unit, the whole meta included, and reports
  each renamed or removed unit named in prose.
- **The personal files are reported in the primary** by a form of the probe that takes no unit, whether or not the
  primary holds one. Where the probe that identifies the checkout fails, the slot follows the published identity
  (`runSessionInitStatus` publishes `primary` there), as the three moved scans do. It does not take `primaryIdentity`'s
  stricter gate, which leaves `inboxState` and `errandSweep` out on that failure. The schema requires both there, so
  with a known identity the command already fails its own check (`assertSessionInitProbeResult`) and prints no envelope.
  This design does not change that, and the slot's presence there is tested on `runSessionInitStatus`' result.
- **The schema.** `commands/status/schema.ts` requires the slot today wherever a single unit is held and the identity is
  known. It requires it instead wherever the identity is known and the published worktree identity is `primary`, a
  failed checkout-identity probe included, and forbids it elsewhere.
- **Known differences the unit's reconcile does not report,** each left unreported in a unit's checkout: a decomposed
  unit named in prose, which the reconcile skips on purpose; some names written between underscores, since the
  reconcile's candidate pattern matches on word boundaries and an underscore is a word character
  (`artifactAliasCandidates`); the rest of any bullet line that begins with a bold `Cohort:` label, which the reconcile
  skips as that field's value (`cohortFieldValueRanges`); and, under the in-repository override, the session notes,
  which that backend keeps in a file the reconcile does not list (`listCurrentWuArtifactPaths`). These are the
  differences known, not a complete list.
- **Entering still reads across units.** `derivedLocusState` reads every checkout's claim and the project's Errands, and
  the unit's own reconcile reads the lifecycle inventory (`readLifecycleView`) and every transition record
  (`storeLineageEnumeration`) to resolve the names its records mention. `errandState`'s Errand listing stays, since the
  frame entering needs lists the same Errands (`readStoreIdentityEvidence` calls `acquireStoreErrands`).
- **Unseen for longer:** a stale personal reference, until a session opens in the primary.

### 6. The pull's equal-tip skip

**An incoming ref with no route whose tip equals the captured local tip is skipped before the lock, and the skipped refs
are checked in the capture the pull already takes after each merge.**

Under `withRefLocks`, `mergeCapturedSyncRef` re-reads the live tip, returns `restart` when it no longer equals the
captured one, and returns unchanged when it equals the incoming tip or descends from it (`syncRefIsAncestor`). The skip
returns unchanged before the lock when `options.routes` holds no route for the ref and `local.get(ref) === next`.

- **The check after the merge.** `mergeCapturedRefState` already calls `captureMergeRefs` after each of its two
  `mergeRefSets` calls. The pull restarts unless each skipped ref is, in that capture, as its merge left it. A skipped
  ref has one expected final value: its captured tip, or, where this merge itself changed it, the last value the merge
  gave it, absence included. The merge's own writes reach other refs than the one it merges: its transaction
  (`mergeCapturedSyncRef`) commits a routed destination, deletes a route's source and commits each rebuilt archive
  quarter. Archive quarters are merged in the first merge and rebuilt only in the second, for a history ref
  (`readSyncHistoryQuarters`), so a rebuilt quarter is never a skipped ref of the merge that rebuilds it, and the first
  merge's check has passed it before.
- **The endpoint check is kept.** It reads both objects through the operation's shared object reader, adding no process
  of its own. The unchanged return comes before the quarter checks and before `onApplied`, so nothing downstream reads
  the lock or its re-read as evidence.
- **The locked path is kept** for a ref whose local tip is ahead of the incoming one, and for every ref with a route.
- **Every caller takes it,** since it sits in the shared merge: the pull (`arc sync` and session start), push's pull
  before it publishes, and each isolated copy `prepareRefCopy` (`migrate-copy.ts`) prepares: the layout move's
  (`buildLayoutMove`), and the remote re-copy (`prepareRemoteReCopy`) that a remote move, a follow and a leave each
  make. `prepareRefCopy` passes a no-op lock and supplies its own capture in logical ref names, and a copy's skipped
  refs are checked in that capture.
- **The deadline test at a ref's turn is kept.** The lock is where a ref's turn tests the sync deadline today
  (`bindDeadline`'s lock throws `RefSyncDeadlineError` on entry), so the skip makes the same test in process
  (`refSyncDeadlineExpired`) and refuses the same way.
- **Each caller reads after the merge as today.** The read session opens after the pull. Push captures its own listing
  after its pull (`capturePushListing`), and no lock spans its pull and its listing today (`publishRefAttempt`).

What the skip changes, each a consequence of not taking a skipped ref's lock:

- A held lock on a skipped ref neither refuses the pull (`lock-held`, `pull.ts`) nor times it out.
- A restart comes after the merge has published the refs after the skipped one, each checked under its own lock as
  today; a retry that then times out leaves them applied, as a timeout leaves earlier merges today.
- **Stated limit:** the check compares endpoints, so a ref that another process changes and then restores to the same
  tip within one merge is not seen, where a locked turn falling between the two writes would have restarted. The ref
  ends where it began, and no read the pull makes can witness the change. The loss is one restart that does not happen;
  it needs two writes by another ARC command in a checkout of the same repository to the same ref inside one merge;
  closing it would take the lock the skip removes.

A ref that another process changes between the pull's capture and the capture after its merge restarts the pull, as
today. That needs another ARC command in a checkout of the same repository to write the ref inside one merge, so it is
expected rarely, and it costs the pull's restart. The check adds no Git start, since the capture is one the pull takes
today.

### 7. One checkout observation for `holders`' callers

`holders` already serves a supplied `CheckoutObservation` without another scan (`lib/locus/lifecycle-ports.ts`), and the
session binding constructs its locus ports without one (`handlers/status/store-session.ts`), so each qualifying item can
start `git worktree list`. The command supplies one observation to those callers: the store-backed in-flight derivation,
paused work and materializable work, which run in the primary checkout and in a checkout holding no unit. The other
scans keep theirs: `resolveBaseCheckoutLocus` (`lib/git/base-branch-sync.ts`), `acquireDerivedLocusEvidence`
(`lib/locus/derived-evidence.ts`), the roster (`runWorktreeRoster`), the stale-worktree sweep and
`resolvePrimaryWorktreePath`, and the fan-out's own observation (`lib/store/projection/fan-out.ts`). Session start in a
unit's checkout ran four `git worktree list` starts at `1c28661657`, none of them `holders`'.

### 8. The ref-update session

**Within one store operation, consecutive ref transactions in the same repository share one `update-ref --stdin`
process.** Git 2.53, ARC's floor, documents repeated transactions in one process: `start` "may create a new empty
transaction when the current one has been committed or aborted already".

The conditions it keeps:

1. **Transaction boundaries do not change.** Each step's transaction commits before its effect, and Git holds no ref
   lock between transactions.
2. **Nothing else runs while a transaction is prepared.** After `prepare`, only `commit` or `abort`, so lock hold time
   stays as it is.
3. **A failed transaction ends its session.** Git exits 128 and keeps the transactions already committed; the caller
   maps the failure to today's refusal, read back as `updateRefTransaction` reads it today, and the next transaction
   opens a new process.
4. **The operation scope ends the session and waits for its process** on success, refusal, a thrown error and an
   interrupt, before anything removes the repository's directories; on Windows a live process keeps its handles open.
5. **At the scope's directory events** (`directoryEvent`, such as the migration's layout switch), the session is closed
   and its process awaited. The scope's `refresh` closes it, which those events call, as do a read, a write, a pull and
   a push that restart. A copy that restarts (`prepareRefCopy`) calls no `refresh`, and keeps its process for the same
   repository.
6. **Each transaction is admitted by `bindDeadline`'s rule,** as `updateRefTransaction` is today: allowed while the
   deadline's signal is live, past the clock end included, as `store-ref-transaction-deadline.test.ts` requires ("admits
   a transaction after the clock end while the deadline signal remains live").
7. **Configuration.** A retained process keeps the configuration it started with, the hook path (`core.hooksPath`) among
   it. The session closes when the call's own Git command changes configuration (`changesConfiguration`, which already
   drops the scope's remembered answers), so a call never transacts through configuration older than its own change.
   Another process's hook-path change during one store call is not seen by the call's later transactions: they are
   admitted through the old reference-transaction hook. A transaction hook is write admission, which ADR-043's staleness
   rules for read answers do not cover, so this is a stated limit of its own. It needs another process to change the
   hook path inside one store call's few seconds; ARC itself sets it only during setup (`configureGitIntegration`), so
   it is expected very rarely. Closing it would take a configuration read before each transaction, a Git start that
   removes most of the saving.

- **One process serves one repository.** The layout migration transacts in two (`migrate-layout-build.ts`), each with
  its own session. A transaction outside any operation scope keeps today's process.
- **Each transaction still crosses the store's port.** `updateRefTransaction` sends every transaction through
  `execInput` with its whole command text. The session goes with it as an option, as the object reader's scope
  (`batchReader`) goes to `rawExec`, and the shipped adapter (`createExecaGitExecInput`) runs the transaction through
  the session it is given. So an executor that wraps the port still sees each transaction, as the store's recovery tests
  need to interrupt one, those of the two files SC10 counts among them.
- **Version retention keeps its own process.** Only a live listing and `version()` retain a version
  (`saveCapturedManifest`), with one transaction each, so sharing would save nothing there, and a read session's scope
  (§ 2.1) would hold the process for a whole command.
- **Reflog times.** Git takes the date once a process, so a reflog entry that a retained process writes can carry a time
  from earlier in the same store call, off by at most the call's run time. It applies to any store ref that has a
  reflog, whatever `core.logAllRefUpdates` says; ARC creates and reads none under `refs/arc/`. Probed on 2026-12-10 with
  Git 2.55.0 on both ref formats. A person who has given a store ref a reflog and looks it up at a time inside one store
  call can get a later state. This is a stated limit, expected only where someone has given a store ref a reflog.
  Closing it would take one process per transaction.
- **Probed** on 2026-12-09 on both ref formats, with Git 2.55.0 on Linux and Git for Windows 2.53.0: a later transaction
  in one session saw another process's ref write and a `pack-refs --all` and committed against them; a transaction with
  a stale expected value ended the session with exit 128; replies (`start: ok`, `prepare: ok`, `commit: ok`) arrived
  line by line over the pipes; and after a `core.hooksPath` change the retained process committed through the old hook
  while a fresh process was refused by the new one.
- **Reported with it:** the time of one of the two files SC10 counts, on Windows, before and after the session lands, as
  its saving in seconds. The report gates nothing.
- **Reviewed as its own chunk.** It stands apart from the latency work: `updateRefTransaction` and its callers in the
  ref store against the read session and the session-start probes.

### 9. Delivery and review

One work unit, one pull request, reviewed in contract-cohesive chunks. The planning evidence crossed this project's size
marks for the boundary decision twice: first with a 1,073-line design and a forecast of about 6,000 to 10,000 changed
lines with tests, before the ref-update session, and then with a task list of seven phases. The boundary stays one unit
on both. Review can hold it because each chunk named below is one contract that a pass can read on its own. The latency
parts share one check whose bounds are set from the build, which is why they land together. The ref-update session is
the one part that could land alone; it stays, because a unit of its own would add a design, a review and a merge, and
would divide the decision record that covers both kinds of sharing (§ 10). The boundary is re-evaluated if the change
set's size calls for it.

Build order:

1. The fixture and the check, with its diagnostics channels and the Linux timing leg, run first against today's code to
   show it measures each part (§ 1.3). That first Linux-leg run records where hosted Linux stands against the bar before
   anything is built, whether each count is steady, and whether the long-idle case's starts are equal at the two sizes.
2. The read session (§ 2), reads sized by need (§ 3), former names (§ 4) and identity by composition (§ 2.10).
3. The unit-scoped user-reference slot (§ 5), the pull's skip (§ 6) and the supplied checkout observation (§ 7).
4. The ref-update session and its Windows report (§ 8).
5. The rows and time bounds set from the fixture's measurements, once the counts are steady (§ 1.1), and the two
   decision records below.

Review chunks: the check and fixture; the read session with reads sized by need and identity; former names; session
start's report scope with the supplied checkout observation; the pull's skip; the ref-update session.

### 10. Decision records

- **New ADR: the latency bar and its check.** It records the bar and what it covers; that Git starts must be equal at
  two store sizes, every count must match its row, below as well as above, and nothing is decoded or parsed twice in one
  session save a kind the bounds table names as not kept, and that these block pull requests; that time is bounded where
  the timing suites run, the fan-out by measured bounds that on Linux sit above the bar's 750 ms (A1), and that macOS
  reports a command's median over its bound without failing (A4); that the bounds are a reviewed table with no waiver;
  what the larger store grows; and that a unit's session reports on its own unit, except where its branch is gone from
  the code remote (§ 5).
- **New ADR: sharing within a command's and a store call's lifetime.** It records the read session (one snapshot for a
  command's reads, taken after its pull, replaced after its own write, and kept across a later pull only where that pull
  moved nothing it reads; its lifetime, version and guarantee; what stays live; reads sized by need; the registry as the
  record of former names; the seams for a later index) and the ref-update session (one process a store call, its
  conditions, the accepted configuration staleness and reflog times). Both are decisions ADR-043 left to later. The read
  session is a new holder whose lifetime is one command, beside the two rule 5 names (the reader's own call and one
  store operation scope); the ref-update session is held by the existing operation scope, and its hook-path and
  reflog-time limits are recorded on their own, since ADR-043's staleness rules cover read answers. It changes rule 2 in
  one case: a reader already open can still return the content of an object that has been removed (§ 3.3). It also
  records that the session's captures are not checked again (§ 2.5), as rule 2 allows. Its rejected alternatives are
  those in § Alternatives & Rationale.
- **ADR-043 is superseded** by the sharing ADR, which restates the rules that still stand and adds the read session to
  rule 5's holders, since a change to a Decision section is a supersession, not an amendment.
- **The state-storage cohort's shared contracts** (`cohort-state-storage.md` § Shared contracts) gain the transition
  record's `aliases`.
- **No ADR:** the pull's skip (a tactical choice inside the merge, whose results and refusals keep their shape); how the
  ref-update session reaches the store's port (it follows `batchReader`); identity by composition and the supplied
  checkout observation (obvious from the code); the unit reconcile's apply (it keeps today's guards); the boundary, the
  build order and the dropped capture reuse (temporary planning choices).

## Alternatives & Rationale

- **A. One command-held read session (taken).** The command composes its store once with a session that outlives a
  single store call: one tip capture, one object reader, and decoded results reused for the command. ADR-043 declined a
  store that silently remembers its tip capture for the whole command, because every read would see its starting state
  and revalidation would need a bypass; the session answers that by being an explicit object, handed out only where
  reads need no freshness, with what stays live named (§ 2.7).
- **B. Fix each caller (declined).** Batch or hoist each repeated read where it sits, as batched point reads did for two
  loops. No new concept, but about 120 separate operations remain in session start, each with its own listing, reader
  and decode, and nothing stops the next probe adding another.
- **C. A persisted index kept across commands (later work).** A local index keyed by ref tips and checked on read is
  what holds the commands' reads within the bar past the size A and D reach. It does not reach the state pull's own
  work, which misses 2 s by itself at 2,000 units (A3). It is not designed here; this design leaves it seams and
  prepays nothing.
- **D. Reads sized by need (taken with A).** A makes a command's starts independent of the store's size but still
  decodes every unit once; D keeps repeated work off units the command does not need. It does not make cost independent
  of size, which only C does.
- **A backend-held scope (declined).** Holding the capture in the ref backend for a command would reach every store
  user, writers among them, and needs the bypass A avoids.
- **Restarting the whole report when the store moves (declined).** It would need a rule for what the first attempt's
  pull had already done; a recoverable refusal and one rerun carry no state through the race.
- **A report that joins two moments after a history retry (declined).** It saves one rerun in a rare case. Reads at the
  earlier version beside lookups at the new one can give an answer neither state gives, and the compaction seed would
  keep it.
- **Walking history for former names, kept beside the registry (declined).** Two sources can disagree, and the walk is
  the per-unit cost § 4 removes.
- **Leaving the pull to lock every ref (declined).** One lock and one capture a ref is the pull's own cost at session
  start, and the check after the merge keeps today's detection of a moved ref.
- **Reading configuration before each retained transaction (declined).** It is a Git start per transaction, which
  removes most of the ref-update session's saving, for a change another process makes inside one store call's seconds.
- **Reusing sync-ref captures within one store call (dropped).** It required a further 5% of starts in two of the three
  measured files and measured 2.6 to 3.6% (§ Non-Goals).
- **Counting starts with a shipped counter (declined).** Git's own trace counts every process the run starts, the start
  hook and the projection included, with no shipped code.
- **A maximum for each count (declined).** A run that skips work then passes as a faster one, and every part needs its
  own evidence that it ran. An exact count costs a change to a row when a command does less.

## Cross-cutting Considerations

### Compatibility

ARC is before its first public release, so contracts change in place. The status envelope's user-reference slot changes
its presence rule (§ 5), and `StoreRecordSchema` admits `aliases` on a transition record (§ 4). No stored format changes:
the registry already holds former names, and the version keeper, the manifest and record versions are unchanged (A12).
The in-repository backend reads as today.

### Platforms

Every count is Linux. Windows and macOS get time bounds measured by the timing jobs (§ 1.6), against which macOS reports
its command medians without failing (A4), and the counts, which do not move with platform, block on the e2e job. The
landing fetch's empty refmap and the ref-update session were probed on Git for Windows 2.53.0, ARC's floor. On Windows a
retained `update-ref` process keeps its handles open, so the operation scope awaits it before removing directories (§ 8,
condition 4).

### Concurrency and stated limits

| Case                                                                           | Behavior                                                                                                                              | Expected                                       | Cost                                                             |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- | ---------------------------------------------------------------- |
| Another process writes the store during a session                              | Reads keep the session's snapshot (§ 2.5)                                                                                             | Often; session start reports and offers only   | None: no probe acts on it                                        |
| The keeper's lock is held when the session retains a version                   | That one call is refused, as today (§ 2.4)                                                                                            | Rarely                                         | The caller's policy                                              |
| A read finds its history missing here                                          | The handle pulls it and goes on over the same state; if the location or the state moved, the command stops with `store-moved` (§ 2.3) | Rarely                                         | One fetch, as today, and a second capture; one rerun if it stops |
| The store's location changes under a session                                   | The whole command stops with `store-moved`, recoverable (§ 2.6)                                                                       | Rarely: a one-time layout move                 | One rerun                                                        |
| The store moves out and back to the same path in one command                   | Not seen: a stated limit (§ 2.6)                                                                                                      | Very rarely: two layout moves                  | One rerun                                                        |
| An object behind the name index or a kept manifest is removed during a session | The session answers from its capture, where a live read refuses: a stated limit (§ 2.5)                                               | Very rarely                                    | The refusal comes one command later                              |
| A pack is removed while the session's reader holds it open                     | The reader can still return the object's content: a stated limit (§ 3.3)                                                              | Very rarely                                    | A later read at that version can refuse                          |
| A skipped ref changes during the pull's merge                                  | The pull restarts (§ 6)                                                                                                               | Rarely                                         | One restart                                                      |
| A skipped ref changes and is restored within one merge                         | Not seen: a stated limit (§ 6)                                                                                                        | Very rarely                                    | One missed restart                                               |
| A transition record or a former name changes during an apply                   | Stated limits (§ 4)                                                                                                                   | Rarely                                         | A rerun; an edit already applied is corrected by hand            |
| Another process changes `core.hooksPath` during one store call                 | The old hook admits the call's later transactions (§ 8)                                                                               | Very rarely                                    | A stated limit                                                   |
| A store call's retained `update-ref` process writes reflog entries             | They can carry an earlier time from the same call, for any store ref with a reflog: a stated limit (§ 8)                              | Only where a store ref has been given a reflog | A time off by the call's run time                                |

### Testing

- **The check** (§ 1), its fixture builder's own test, and the timing cases' assertions; a count below its row fails as
  one above it does; a ref the merge holds back fails the run; a fixture with no `origin`, and one whose unit has no
  branch checked out, each fail the two session-start runs and the handoff run; a replay's content reads are counted; a
  session built without its decode cache fails the decode rule while the parse counts hold; a long-idle checkout whose
  window does not resolve rebuilds and fails its case, and so does a caught-up one whose index is unusable; a seeded
  state ref the pull's event leaves out fails the run; a timed sample whose projection start is skipped, or whose output
  shows a skipped part, fails its case.
- **The read session:** reads from one capture start no Git process; writes through the view throw; a write through the
  handle ends the session, and the next read opens a new one that sees the write; a push through the handle throws; with
  no user identity, session start's first read starts no pull; a handoff read whose history is missing pulls through the
  sync port and succeeds on a new session, and `arc locus` resolves a sibling's review with that sibling's history
  missing and starts no fetch (A2); a pull that brings only the history goes on at the same version; a pull that also
  moves a ref, one that changes a history ref the session held, and a store that moves while the pull runs, each stop
  the whole command with `store-moved`, and the rerun succeeds without that pull; a move found while session start
  retains its version stops it before its compaction seed is written (A2); a late edit the end hook takes in lands after
  the session has ended; the version is retained by the first listing or `version()`, two callers at once retain it
  once, and a failure refuses only that call; a read naming another version reads that version's manifest once; `lookup`
  and `history` read the snapshot; an entry in the module-level lookup capture from before a fetch is not served; with
  an object behind the name index or a kept manifest removed, the open session answers and a new one refuses; delivery's
  fetch closes and reopens the reader and keeps the capture; the landing fetch writes no ref under `refs/replace/` or
  `refs/arc/` and fetches no submodule (A11); session start re-reads no acquired record, and
  `arc user reconcile-references` still does, in its preview too.
- **`store-moved`:** from each layout, a store directory placed and one removed under an open session each refuse before
  the version is retained, and each refuse at the check at the end when the move comes after retention, and before a
  write or a pull that ends the session reaches the live store; a move found inside a probe stops the whole command, and
  so does one found while retaining the compaction seed's version, with no seed written; and the rerun succeeds on the
  new location.
- **Reads sized by need:** a placement-filtered listing decodes only selected units and still reports an excluded
  record's diagnostics in full, a damaged conflict beside it and a cohort that carries links among them; with every
  record excluded, a listing at a version is complete and empty and a live one absent, as today; nothing is decoded or
  parsed twice through one session, the project identity, a conflict's target, a claim's ID and a never-projected kind's
  canonical form included, save a kind the bounds table names as not kept; a record's text and fields come from the same
  bytes when its blob is replaced and the reader reopens; an archived folder read while its metadata blob is missing is
  decoded once the blob is there; one blob whose content does not parse gives each caller its own answer when read as a
  point read, in a listing, for validation only and at a version; a listed transition record is not parsed again, and
  one without parsed fields is `namespace-corrupt`; kept results are frozen; a parser returning a map is not kept and is
  parsed per read.
- **Former names:** a transition record carries its owner's registry entry as `aliases`; the map matches today's walk
  for a unit renamed away and back and then ended, for two ended units sharing both names, and for a former name two
  ended units with different final names both held, which each consumer decides at its own point: a name a live unit
  holds now resolves to that unit, a query that names a UID is unaffected, and the rest are refused or reported
  ambiguous as today; `terminalAliasRecord` and `terminalPrerequisiteRecord` resolve through the registry, and each
  still refuses an incomplete listing and a conflicted transition record. A rename stopped after its records moved
  resumes from its origin after a promotion that kept the Errand's name and after one that changed it, and a unit
  promoted under a new name refuses a rename to its own name (A12).
- **Session start's report scope:** no user-reference slot in a linked checkout holding a unit; a slot in the primary
  with and without a unit; none where the identity is unknown; the slot in `runSessionInitStatus`' result on a failed
  checkout-identity probe; none on a failed worktree probe, which publishes no identity; the schema's presence rule.
- **The pull's skip,** in the pull and in a remote re-copy: an equal tip is skipped with no lock taken; a ref moved
  during the merge restarts the pull; the expected final value of a route's source and a routed destination; a quarter
  skipped in the first merge and rebuilt in the second; the deadline test at a skipped ref; a held lock on a skipped ref
  neither refuses nor times out the pull.
- **The ref-update session:** consecutive transactions share one process; a failed transaction ends it with today's
  refusal and the next opens a new process; a directory event closes it; the scope awaits the process on success,
  refusal, error and interrupt; a configuration-changing command in the call closes it; admission past the clock end
  while the signal is live; an executor that wraps the port sees each transaction; version retention leaves no process
  open. Run on Windows as well as Linux.

### Rollout

No configuration and no migration. The check runs on CI's existing e2e job and the timing jobs gain a Linux leg; the
bounds are set from the fixture once the build lands.

## Success Criteria

1. **SC1.** At 200 units, on Linux, each bound command's median wall time is within its bar: 2 s for the two
   session-start commands and `arc status --session-handoff`, and 1 s for `arc status`, `arc status --project`,
   `arc locus` and each `arc inbox` selector. The run that shows it is the Linux leg of `ci.yml`'s `portability-timing`
   job, dispatched at the verified head with `run_portability_pair=true`.
2. **SC2.** Each bound command starts the same number of Git processes at 200 and 2,000 units, counted from Git's trace,
   in the long-idle case too.
3. **SC3.** In any measured run, one read session decodes no decode key twice, parses no metadata blob twice, and parses
   no record content twice for one blob and kind or check, except for a kind the bounds table names as not kept.
4. **SC4.** The check runs in the e2e tier on every pull request that tier covers, and a change that adds a Git start, a
   decode or a parse to a measured command, or removes one without lowering its row, fails it with a message naming the
   command, the store size, the count and its row.
5. **SC5.** Every measured run shows the projection start `ready`, the pull's merge event with every seeded ref and no
   notice where the command pulls, a replayed change window in the long-idle case, the slots and advisories that § 1.3
   requires of the two status envelopes and the agenda, and the command's seeded output (§ 1.3); a skipped or refused
   part fails the run.
6. **SC6.** The timing cases fail on a median over bound on Linux, macOS and Windows, and both timing jobs run a Linux
   leg.
7. **SC7.** `arc status --session-init --json` carries no user-reference slot in a linked checkout holding a unit. Where
   the published worktree identity is `primary`, it carries one wherever the user identity is known, with or without a
   unit. With an unknown identity it carries none. Where the identity is known and the checkout-identity probe fails,
   the command prints no envelope (§ 5), and `runSessionInitStatus`' result carries the slot.
8. **SC8.** No path reads a unit's history for former names: `readTerminalReferenceAliases` has no caller.
9. **SC9.** The landing fetch writes no ref under `refs/replace/` or `refs/arc/`.
10. **SC10.** In `store-ref-follow-copy-handoff.test.ts` and `store-ref-copy-journal-exits.test.ts`, Git starts counted
    on Linux fall by at least 10% of each file's starts, measured against the parent of the change that adds the
    ref-update session.
11. **SC11.** If 2,000 units miss 2 s, a design amendment attributes the miss and sets that size's time bound, while the
    counts still block.
12. **SC12.** Every test listed under § Testing passes.
13. **SC13.** The ten-file fan-out case fails on a median over a bound measured on each of Linux, macOS and Windows, and
    the latency ADR states Linux's bound beside the bar's 750 ms. (A1)
14. **SC14.** With an ended sibling's history missing here, `arc locus` resolves its review, starts no fetch and leaves
    the store's version as it was. (A2)
15. **SC15.** The command timing cases fail on a median over bound on Linux and Windows. On macOS they report each
    median beside its bound and pass, and the run's log names each median over its bound. The ten-file fan-out case
    fails on a median over bound on all three, and both timing jobs run a Linux leg. (A4)
16. **SC16.** A rename stopped after its records moved resumes from the name it renamed from, whether the unit's
    promotion kept the Errand's name or changed it. A unit promoted under a new name and never renamed refuses a rename
    to its own name, and a receipt that names no unit resumes as before. (A10)
17. **SC17.** No path reads an ended unit's history for former names: `readTerminalReferenceAliases` has no caller. A
    rename stopped after its records moved resumes from the name it renamed from, read from the unit's own history,
    whichever build promoted the unit and whether or not the promotion kept the Errand's name. A unit promoted under a
    new name and never renamed refuses a rename to its own name. (A12)
18. **SC18.** SC17's first sentence covers the reports and applies that look up an ended unit's former names. A resumed
    rename still reads the history of the unit it renames, archived or not. (A13)

## Open Questions

None that block building. Implementation detail left to the task that builds it: the diagnostics channels' names, where
the bounds table's rows are keyed in code, and the fixture builder's internal shape.

## Amendments

- **A1** — 2026-12-11 — design: the timing check holds the ten-file fan-out to bounds set from hosted runs, and records
  its miss of Linux's 750 ms. _Supersedes:_ § 1.6 ¶1. _Trigger:_ door. _Work:_ 6.R. _Revalidated:_ 6.6.
- **A2** — 2026-12-14 — design: once former names come from the registry, only handoff's history read pulls inside a
  session. _Supersedes:_ § 2.3, its bound paths. _Trigger:_ 3.5 must-stop. _Work:_ 3.5.R. _Revalidated:_ 3.6.
- **A3** — 2026-12-15 — design: the state pull's own work misses 2 s at 2,000 units and goes to `state-pull-scaling`.
  _Supersedes:_ § Non-Goals ¶1. _Trigger:_ 6.3.c must-stop. _Work:_ none. _Revalidated:_ 6.6.
- **A4** — 2026-12-16 — design: on macOS the command time cases report their medians against their bounds without
  failing. _Supersedes:_ § 1.6 ¶1. _Trigger:_ 6.6 segment. _Work:_ 6.R3. _Revalidated:_ 6.6.
- **A5** — 2026-12-17 — task: a test fails the decode rule on a read session without its decode cache, its parse
  counts holding. _Supersedes:_ none. _Trigger:_ 7.1 terminal. _Work:_ 6.R4. _Revalidated:_ 7.1.
- **A6** — 2026-12-17 — task: measured checks, a resumed rename, refusals' pull notices, parse retention and the listed
  tests meet their statements. _Supersedes:_ none. _Trigger:_ 7.1 terminal. _Work:_ 6.R5. _Revalidated:_ 7.1.
- **A7** — 2026-12-17 — design: a measured run shows each listed part's own result and its output, not what a part holds
  inside. _Supersedes:_ § 1.3, its rule. _Trigger:_ 7.1 terminal. _Work:_ none. _Revalidated:_ 7.1.
- **A8** — 2026-12-17 — design: a command keeps the common Git directory it opened with and compares only its store
  directory. _Supersedes:_ § 2.6, Detection. _Trigger:_ 7.1 terminal. _Work:_ none. _Revalidated:_ 7.1.
- **A9** — 2026-12-17 — task: pull notices on each stop, a promoted unit's rename retry, the locus case and the landing
  fetch meet the spec. _Supersedes:_ none. _Trigger:_ 7.1 terminal. _Work:_ 6.R6. _Revalidated:_ 7.1.
- **A10** — 2026-12-18 — design: a promotion receipt names the unit it promoted to, so a rename resumes after either
  promotion. _Supersedes:_ § Compatibility ¶1. _Trigger:_ agg-F11 review. _Work:_ review-fix. _Revalidated:_ review-fix.
- **A11** — 2026-12-18 — design: SC15 supersedes SC6 under A4, and the landing fetch also skips submodules.
  _Supersedes:_ SC6; § Non-Goals ¶7. _Trigger:_ agg-F13, agg-F14 review. _Work:_ review-fix. _Revalidated:_ review-fix.
- **A12** — 2026-12-18 — design: a resumed rename gets its old name from history; A10's receipt part goes. _Supersedes:_
  SC8, SC16; § 4 ¶3, ¶8; § Compatibility ¶1. _Trigger:_ agg-F4 review. _Work:_ review-fix. _Revalidated:_ review-fix.
- **A13** — 2026-12-18 — design: a resumed rename reads its own unit's history, archived or not. _Supersedes:_ SC17;
  § 4 ¶3, ¶8. _Trigger:_ fc3-F2 review. _Work:_ review-fix. _Revalidated:_ review-fix.
