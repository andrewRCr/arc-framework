# Draft: Store Cross-Call Sharing

- **Origin:** [internal] — split out of `store-operation-git-access` at its draft-design (2026-10-29), and minted at
  the 2026-10-30 housekeep drain from the `USER-INBOX § Work Unit` capture of that split. Re-chartered 2026-12-08: this
  unit owns ARC's command speed and folds in `session-init-performance` (inbound `6721746c`).
- **Purpose:** Keep ARC's commands inside a stated latency bar. Share what one command reads from the store across
  its store calls, and add a check that fails when a command gets slower. The sharing across ref-store calls this unit
  was minted for (Git configuration answers, object readers, a ref-update session) is its second part, decided at
  `git-read-reuse`'s landing re-measure.
- **Commitment:** planned, P2, Heavy: a command-wide read session with its freshness rules, and a latency check that
  holds on shared runners, are design to author, composed from shipped parts. Depends on `store-operation-git-access`
  (landed); designed on `spec-git-read-reuse.md`.
- **Readiness:** maturing. Scope, the bar, the direction, the read session and the reads sized by need, what a unit's
  session start reports, the check and its fixture, the go/no-go and the boundary are decided (§ Decided, items 1–62),
  and three prototype levels are in. Two review loops have each ended in a return to shaping. The second return settled
  every place it reopened (decisions 46 to 62); § Design does not yet state them, so the draft needs an integrating
  rewrite before readiness.

---

## Problem / Motivation

### The bar and where commands stand

The bar (inbound `6721746c`): session start at most 2 s, other read commands at most 1 s, and a write's projection
fan-out within its 750 ms budget (`tenFileFanOut` in `projectionPerformanceBounds`, which is Linux's row: the same
function gives Windows 6,000 ms and macOS 2,800 ms). Nothing fails today when a command gets slower. § Decided, items
1 and 2, say what the bar covers and which commands it binds.

Measured 2026-12-08 at `a6cb1bece0` with the built CLI: wall time over two or three runs, and Git processes counted
from Git's own trace (`GIT_TRACE2_EVENT`, top-level processes). Linux, Git 2.55.0, 20 registered checkouts, 448 refs
under `refs/arc/` (202 outside `refs/arc/history/`). Load average was 0.6–2.4 for the first six rows of the first
column and 4.7–6.8 for the rest.

| Command                            | This unit's checkout (a current unit) | Primary checkout (no current unit) | Bar |
| ---------------------------------- | ------------------------------------- | ---------------------------------- | --- |
| `arc --version`                    | 0.20 s, 0 starts                      | —                                  | —   |
| `arc inbox personal`               | 0.47 s, 19                            | 0.49 s, 19                         | 1 s |
| `arc status --json`                | 1.16 s, 44                            | 0.83–0.92 s, 30                    | 1 s |
| `arc status --project`             | 2.1–2.2 s, 87                         | 2.0 s, 86                          | 1 s |
| `arc locus`                        | 2.9–4.1 s, 112                        | 2.7–2.8 s, 108                     | 1 s |
| `arc status --session-init --json` | 22.5–22.8 s, 1,995                    | 9.2–9.4 s, 521                     | 2 s |
| `arc agenda session-init --json`   | 26.0–27.2 s, 1,998                    | 9.3 s, 521                         | 2 s |

- Sessions start through `arc agenda session-init`, which runs the same probes. A checkout with a current work unit is
  the common case and costs more than twice the primary.
- These figures are not comparable with `spec-git-read-reuse.md`'s 2,564 starts at `00c64171` or `6721746c`'s 448 in
  the primary: head, checkout and the current unit's records differ. The work-unit column grows with this unit's own
  records, which were 22 KB when measured.
- **Session start has slowed since the morning.** Timed again at 2:57 pm CT in this checkout, two runs each in turn
  at load 2.7–4.0: `arc status --session-init` 29–34 s (2,814–2,849 starts) and `arc agenda session-init` 62–66 s
  (2,879–3,044). This unit's records grew from 22 KB to 86 KB in between. The agenda's extra 32 s is its note of
  state changes since the handoff (§ The change window), which listed 244 changes by then.

### Where session start spends its time

One CPU profile of `arc status --session-init --json` in this unit's checkout, 21.2 s:

- 6.0 s inside Node's `spawn`, which blocks while it starts a process: about 3 ms for each of 1,993 starts.
- 5.5 s idle, waiting for Git.
- 9.6 s of the CLI's own work, most of it decoding what Git returned: `decodeArchiveFolder` and `parseRefMetadata`
  2.3 s, `lookupCapturedRefTrees` matching 1.3 s, schema parsing 1.2 s.

So process starts are about half the cost and decoding the same captures again is the other half. A design that only
removes Git processes leaves the decoding.

A spawn record of the same command gives two cuts of its 1,993 starts. By the caller that made each start:

| Starts | Caller                                                                                                   |
| -----: | -------------------------------------------------------------------------------------------------------- |
|    819 | Tip listings under `artifactAliasTransitions`, one lookup per alias candidate.                           |
|    353 | `revalidateLifecycleRecords`: 177 tip listings and 176 batch readers, one read per acquired record.      |
|    222 | The store pull's own Git work (`probeStoreUserPull`): 208 ref listings, the `fetch` and 13 others.       |
|     96 | `readTerminalReferenceAliases`' history walks: 32 listings and 64 `rev-list`.                            |
|   ~125 | Tip listings from about 90 other store operations, each its own `withRefOperation`.                      |
|   ~330 | `cat-file --batch` readers (`NativeBatchReader`) those operations open, one per operation.               |
|     23 | `git worktree list` under `scanRegisteredWorktrees`, 14 of them one per unit in `deriveStoreInFlight`.   |
|     28 | `findTrackedStateRoots`: 22 from the fan-out's visits to 11 checkouts, two starts a visit.               |

By the probe at the root of each start's stack:

| Probe (root frame)                       | Starts | Store reads behind them                         |
| ---------------------------------------- | -----: | ----------------------------------------------- |
| `runCurrentWuReconcileSessionProbe`      |    872 | 821 lookups, 3 listings, 16 history listings    |
| `createStoreUserReferencePrepareContext` |    232 | 179 reads, 4 lookups, 17 history listings       |
| `probeStoreUserPull`                     |    248 | 205 sync-ref captures, the fetch, a fan-out     |
| `runStaleWorktreeSweep`                  |     26 | 22 lookups, 3 listings                          |
| `deriveStoreInFlight`                    |     19 | 2 listings, 14 `git worktree list`              |
| `runDerivedLocusStateProbe`              |     17 | 14 lookups                                      |
| `runIdentityScopedWorktreeRoster`        |     15 | 14 lookups                                      |
| `planScratchReconcile`                   |     14 | 9 lookups, 5 reads                              |
| `readPausedWork`                         |      7 | 2 listings, 5 `git worktree list`               |
| Batch readers, caller not recorded       |    504 | one `cat-file --batch` an operation             |

- **The pull's two figures are one count cut two ways.** Its own 222 starts are 205 `readSyncRefs` captures, 3 other
  ref listings, 9 `merge-base`, 2 `update-ref`, 2 `git --version` and the `fetch`. The other 26 under its root are the
  projection refresh it starts (`syncAndNotify`, `flushProjectionFanOut`): 24 of the 28 `findTrackedStateRoots`
  starts, one `git worktree list` and one `log`.
- **What `git-read-reuse` takes.** Its phase 1 batches the first two caller rows: about 1,170 of the 1,995 starts
  here, and about 9.7 of the 21 s by the spans those loops occupy. In the primary there is no alias loop, so it takes
  about 350 of 521 starts.
- **What remains, estimated from this one traced run and to be re-measured at its landing:** about 820 starts and
  10 s or more in a work-unit checkout, and about 170 starts in the primary. Session start stays several times over
  2 s after `git-read-reuse` lands, whatever its Windows re-measure says.
- **Repeated whole-store reads.** `listLifecycleIndex` runs eight times in one session start, from
  `deriveStoreInFlight`, `findMarkerlessWorkUnitCheckouts`, `readPausedWork`, `runStaleWorktreeSweep` and the current
  unit's reconcile, and each run takes its own tip listing and decodes the listing again. Fourteen
  `readClaimedWorkUnit` lookups run, each with its own tip listing.
- **The pull is not a read.** `mergeRefSets` calls `mergeCapturedSyncRef` for every incoming ref, and each call takes
  `withRefLocks` and a `readSyncRefs` capture before it finds the ref unchanged. A pull that changes nothing takes one
  lock and one capture per ref, 197 here. In the traced run the pull occupied 1.6 s of the 21 s, and no other probe
  read `refs/arc/` before it ended.
- **Two remote round trips are a fixed 0.55 s of a 2 s bar:** the pull's `fetch` (0.28 s) and the code remote's
  `ls-remote --heads` under `readRemoteHeadSnapshot` (0.27 s).

### Where the 1 s commands spend their starts

Git's trace of one settled run each in this unit's checkout at `a6cb1bece0`, grouped by what each start is:

| Command                | Starts | Tip listings | Batch readers | `arc.identity` | Tracked-state checks | Other               |
| ---------------------- | -----: | -----------: | ------------: | -------------: | -------------------: | ------------------- |
| `arc inbox personal`   |     19 |            3 |             3 |              4 |                    6 | 3                   |
| `arc status --json`    |     44 |            6 |            12 |              2 |                    8 | 16, 7 of them notes |
| `arc status --project` |     86 |           65 |             5 |              1 |                    6 | 9                   |
| `arc locus`            |    112 |           26 |            55 |             19 |                    6 | 6                   |

- **`arc status --project`:** 60 of its tip listings sit under `StoreDependencyResolver.resolveName`, one lookup
  for each dependency name.
- **`arc locus`:** its batch readers are one an operation; 14 lookups are `readClaimedWorkUnit`'s, one for every
  checkout it reads, and each operation resolves `arc.identity` again.
- **`arc status`:** no loop. Seven starts read `refs/notes/arc/user/`, one of them an `ls-remote` round trip; that
  code leaves with `cutover-notes-removal`.
- **Every command checks for tracked state three times** (`findTrackedStateRoots`, two starts each): at the start
  hook, at the store's first operation, and once more.
- **A command start that finds pending edits is slower.** The first `arc status --project` after an edit to a
  projected file wrote the edit back and ran a fan-out: 137 starts and 3.1 s against 86 and 2.2 s, with 26
  tracked-state checks, 20 of them the fan-out's visits.

Each is the same shape as session start at a smaller size: one store operation an item, each with its own listing,
reader and identity read.

### Growth with the store

`git-read-reuse`'s session-start fixtures (its § 5.5: one checkout, no remote, 20 and 200 work units, a quarter renamed
and a quarter abandoned or decomposed) timed at `a6cb1bece0`, three runs each, at load 2.1–2.5 for the first column
and 7.9–8.7 for the second:

| Command                            | 20 units          | 200 units             |
| ---------------------------------- | ----------------- | --------------------- |
| `arc status --session-init --json` | 1.1 s, 212 starts | 3.7–5.2 s, 842 starts |
| `arc status --project --json`      | 0.43 s, 25        | 0.62–0.66 s, 25       |
| `arc status --json`                | 0.50 s, 44        | 0.60–0.67 s, 44       |
| `arc locus`                        | 0.50 s, 34        | 0.57–0.61 s, 34       |

- **Session start grows with every unit the project has ever had:** about 3.5 Git starts a unit, and 9–15 ms a unit
  depending on load. The 200-unit run took 3.7–5.2 s at load 7.9, 2.7–3.2 s at load 5.9 on a copy of the fixture
  (§ Evidence from the prototypes, the first, level 0) and 2.6 s under a profiler on a quiet machine. Most of the
  starts are `readTerminalReferenceAliases`' history walks, one per unit with a rename, abandon or decompose
  transition, in each of two probes; `git-read-reuse` counts them and leaves them.
- **Reads grow even where their starts do not.** `arc status --project` takes the same 25 starts at both sizes and 0.2 s
  longer: about 1 ms a unit of decoding. At that slope it would pass 1 s at roughly 500–600 units. Both figures are
  estimates: the two runs were under different load, and the fixtures grew live and ended units together (decision 60).
- **Measured since, on 500- and 2,000-unit fixtures** (§ Evidence from the prototypes): unswitched, each ended unit
  with a transition record costs session start about ten Git starts and 30 ms, and 2,000 units took 22 minutes.
- So a bar stated at one store size hides the slope. A project that keeps its history needs a command's cost to
  follow what is active (the current unit, open checkouts, the person's own references), not everything recorded.
- The fixture's units are small planned stubs; real units carry larger records, so the real slope is at least this.
- **A first cost model,** from CPU profiles of those runs on a quiet machine (session start 2.6 s at 200 units,
  `arc status --project` 0.41 s at 20 units and 0.51 s at 200):
    - a fixed 0.2 s to load the CLI before any command work;
    - 1 ms a Git start in Node's `spawn` on the fixture and 3 ms in this repository, where the process is larger;
    - 0.25–0.5 ms a unit each time a listing is decoded in full (`listCapturedRecords`, `decodeCapturedRef`).

  One full decode of 2,000 units is therefore 0.5–1 s, most of a 1 s bar. Holding the bar at that size needs the reads
  sized by need (D), not only fewer starts.

### The change window

`store.changes` answers what changed between two store versions. For each ref that moved, `collectChangeEvents`
gathers every record the ref held at any revision in the window (`changeWindowReferences`), and
`recordWindowStates` then calls `historicalState` for each of those records at each revision. Each call parses that
revision's metadata again (`stateMetadata`, `parseRefMetadata`), so a window costs revisions times records parses.
Three callers reach it on the bar's paths:

- **Session start's freshness note.** `compileStateFreshness`, under `arc agenda session-init`, asks for every
  change since the meta's `State at Handoff`. `arc status --session-init` does not run it: its profile has no time
  in `historicalState`. A profile of the agenda in this checkout, 244 changes after the handoff and taken at load
  18–20, has 38% of its samples in `recordWindowStates`, 95% of those parsing metadata; the timed difference is the
  32 s above. The cost rises with every store write, by any session, until this unit's next handoff.
- **Command start's catch-up.** `refreshProjectionRoot` asks for the changes since the checkout's projection was
  last laid. On the 2,000-unit fixture (§ Evidence from the prototypes), whose checkout was 1,500 store commits
  behind its store, the unswitched `arc status --session-init` took 22 minutes, and 1,020 s of its 1,334 s of CPU
  were this walk. The projection's lease then expired, since the work left no turn for its renewal, and the command
  ran with projection disabled, so the next command pays the same again.
- **The fan-out.** `changesUnreachable` asks for the window from each sibling's projected state to the round's
  version. Its cost is inside the fan-out figures below and is not separated.

The catch-up case was captured on 2026-12-04 (personal inbox `7f8cad9b`), from a checkout left at the 2026-11-30
migration state whose first command held a core for 436 s and lost its lease; six more checkouts sit at that state.
Its three parts are a linear replay, an automatic rebuild past a threshold, and a rebuild on request. `primary.ARC`
takes the first as the Errand `store-replay-linear` (3:11 pm CT 2026-12-08, relayed by `project-manager.ARC`).

The same repeat shows in a point read: `readPointMetadata` parses the registry's whole metadata for each read of a
lineage record, and that blob grows with every ended unit (12 KB at 50 ended units, 62 KB at 350).

### Write fan-out

From the `write-fan-out-attribution` Errand, whose fix (`5e1de017f7`) landed in #1475 (`248d82c6d2`), after the
baseline above was taken at `a6cb1bece0`:

- A one-record save's fan-out measured 649–696 ms, about 450 ms of it the claiming checkout re-planning from a
  whole-inventory read. With the fix it measured 254–309 ms, inside the 750 ms bar.
- A meta write in an 18-checkout replica measured 1,033–1,095 ms before and 661–717 ms with the fix.
- What is left grows with checkouts: each current sibling costs 20–33 ms, 7–13 ms of it a tracked-state check
  (`findTrackedStateRoots`) that runs on every visit. The write side of the bar is therefore keeping fan-out under
  750 ms as current checkouts increase, which the latency check measures. The personal inbox capture `66d98e09`
  proposes skipping that check while a sibling's `HEAD` has not moved.
- View selection's two listings at one version (`work-item/meta` and `work-item/record`) each capture the same
  177-ref snapshot, about 130 ms apiece and serialized on the batch reader, before 115–190 ms of listing each.
- `6721746c`'s "1.48 s median" is the advisory's recorded nine-sample median (`projectionTripwires`) from writes made
  with more checkouts registered, not a measured write.
- **Under concurrent sessions the fan-out is far over its budget.** With sixteen sessions live on 2026-12-08, the
  same advisory reported medians of 959 ms and 1,006 ms in two unit checkouts at about 3:16 pm CT and 2,714 ms in
  the primary at 3:28 pm, where one record's fan-out had measured 254–309 ms at noon. The cause is not separated:
  processor contention, other sessions' rounds visiting the same checkouts, or both. Session start showed the same
  sensitivity, about 2.5 times slower at load 18–20 than at load 3.

### Store-suite cost (this unit's first charter)

- _Observation:_ `store-operation-git-access` gives every public store call one operation scope: a shared object
  reader per bound repository, and the parsed answers of its configuration and remote-transport lookup functions
  remembered within the call (one operation is one public call). Its first prototype (2026-10-29, at `f0606e2db`),
  which shared within a call with no refresh rules, cut the four sync-heavy store files' processes by 22–27%; the
  second (at `10d222dd6`), which implements the spec's refresh rules, by 14–25%. What repeats across calls remains:
  in those four files under the first prototype, `config`, `remote` and `ls-remote --get-url` still made 14,652 of
  89,905 processes (16%) and `cat-file` 4,104 (5%), against roughly 15% of store file time. The store suites now run
  on six shards (`9c3616655`), so that is about 1–1.3 min per store job, where four shards made it 1.5–2 min.
  Evidence: `spec-store-operation-git-access.md` § Prototype evidence and § Alternatives & Rationale (operation
  boundary); raw logs (`proto-origins/`) kept outside the repository.
- _Measured 2026-12-07 by `git-read-reuse`:_ in the store suites, identical configuration and remote reads that the
  shipped per-call scope does not already share are 1.8% of `store-ref-follow-copy-handoff`'s starts, 1.5% of
  `store-ref-copy-journal-exits`', and 8.2% of `store-ref-withdraw-entry-inverse`'s without `arc.identity`. The trace
  recorded no public-call or lock boundary, so the figure includes reads a held lock requires fresh.
- _The goal there_ is a green `main` without raised time limits: about 129 store-suite timeouts a night remained on
  hosted Windows (CI run `47789551373`) once the import suites left.
- _Hosted Windows runs the store files at 4–12 times their Linux time._ Against the Linux duration input of CI run
  `41226101032`, three hosted Windows runs (`41168089588`, `41226101032`, `41230108485`) took 1,280–1,898 s against
  155 s for the separate-layout sync conformance file (8–12 times), 1,238–1,492 s against 155 s for records (8–10
  times) and 985–1,688 s against 266 s for reads (4–6 times). macOS took 175–339 s (1–2 times). The cause is not
  measured. One conformance file bounds the hosted Windows pair's wall time, about 31–33 min on six shards.

## Alternatives

Decision 5 takes A with D for this unit, leaves C as planned later work and so declines B. § Design states what was
decided on that choice, and § Evidence from the prototypes what was measured.

### Reads within one command

- **A. One command-held read session (taken, decision 5).** The command composes its store once with a session that
  outlives a single call: one tip capture, one object reader, and decoded captures reused while the tips they were
  decoded from are unchanged. Probes that may see command-start state read through it; reads that exist to detect
  movement do not.
    - _It composes shipped parts._ `withRefOperation` already runs inside a supplied `operationScope` instead of
      opening its own. `storeAtVersion` pins `read` and `list` to one state version for the derived-locus probe, and
      forwards `lookup`, `history` and `changes` unpinned. `readCapturedLookupTrees` reuses its decoded capture when
      the tip signature matches.
    - _It inherits `spec-git-read-reuse.md` § 1._ The holder is an explicit object whose lifetime is one command,
      never module state or an ambient context. Revalidation, movement checks, reads under a held lock and reads
      after the command's own writes stay fresh. The session is captured after the pull.
    - _It answers that spec's rejected alternative._ A command store that silently remembers its tip capture was
      declined there because every read would see command-start state. Here each probe opts in by name, and the
      design lists which probes take the session and which stay live.
    - _It must carry the batched reads._ Pinned views do not offer `readMany` or `lookupSlugs`, and that unit's
      counting tests fail a wrapper that falls back to per-item reads. The session view offers both, or the two loops
      route around it.
    - _It keeps typed degradation._ A failed shared capture surfaces in each probe that needed it, never as an empty
      or clean result (`draft-session-init-performance.md`'s direction).
    - _An object answer is not stable by its ID alone._ A configured refspec can map a fetched ref into `refs/replace/`,
      so the command's own fetch can change what an object ID reads as (inbound `ebece4b5`). The session opens after the
      pull's fetch, and a later store fetch or store write by the command ends it (decision 32), so no answer is served
      across one. A probe that takes a review lock reads outside the session, by that spec's § 1. The session shares
      store reads only; no memo of Git reads keyed by argument list is built.
    - _Membership, by rule (decision 10)._ Session start reports and offers commands; no probe acts on what it read. So
      every probe reads the one snapshot, and what writes or must stay fresh is named in § The read session.
      A command that then acts (`arc wu reconcile --apply`) reads live under its own checks. Today's probes read at
      different moments across 22 s, so one snapshot is more consistent than what ships, not less.
- **B. Fix each caller (declined by decision 5).** Batch or hoist each repeated read where it sits, as
  `git-read-reuse` does for its two loops. No new concept, but about 90 separate operations remain, each with its own
  listing, reader and decode, and nothing stops the next probe adding another.
- **C. A cache that outlives the command (planned later work, decision 5).** This is `query-cache`'s design: a local
  index keyed by ref tips and checked on read. Its tripwire is "A read path exceeds its latency budget", and
  `git-read-reuse`'s decision record, which says an answer is never reused across commands, is approved to scope that to
  answers a command holds in memory (decision 62 says where that stands). Named here as what holds the bar past the size
  A and D reach; not designed here.
- **D. Reads sized by need (taken with A, decision 5).** A makes a command's starts independent of the store's size
  but still decodes every unit once. D keeps that decode off units the command does not need: resolve a name or select
  by placement from the cheapest evidence (a tip listing, one batched read of metadata blobs, a parse of only the
  fields the question asks), and decode in full only what is returned. The history walks become one batched read or a
  read of the registry's lineage records instead of one walk a unit. D is what makes the bar hold at ten times
  today's store; it does not make cost independent of size, which only C does. As measured (§ Evidence from the
  prototypes), D removes the Git work and the repeated decodes an ended unit costs. It does not keep an archived
  unit off the one decode a command makes, so cost still grows by about 0.3 ms for each.

A's fixed floor is the CLI's own start (0.2 s) plus, at session start, the two remote round trips (0.55 s).

## Design

### The read session

Shaped against source at `a6cb1bece0`. Decision 9 settles the session's shape, and decisions 10 and 20 what stays
live.

**When the snapshot is taken.** Three things write before or around the probes, and the session opens after them:

- The command's start (`startProjection`) can write a checkout's pending edits back to the store
  (`writeBackProjectionFiles`) and queue a fan-out round. This holds for read commands too: one traced
  `arc status --project` ran `commit-tree` and `update-ref` there.
- The pull (`probeStoreUserPull`) fetches and merges, and `withFanOut` wraps `store.pull` in `syncAndNotify`, which
  requests a fan-out round whether or not the pull changed anything.
- In `runSessionInitStatus` the pull starts beside the other eager probes. One of them reads the store:
  `baseDistance` asks for the locus frame (`getOptionalDerivedFrame`), and that read already waits for the pull
  (`getDerivedLocusStateSnapshot` awaits `getStoreUser`). So the session opens when the pull resolves, behind that
  same wait, and not when the eager group ends (decision 32).

**What ends it, and what it guarantees (decisions 32 and 33).**

- Only an event that can move `refs/arc/` or `refs/replace/` ends the session: the command's own store write, or a
  fetch from the store's remote. Session start makes neither after the pull, so the session lasts to the command's
  end and is never reopened.
- `deliveryPosition`'s fetch (`observeGitDeliveryLandingResult`: `git fetch --no-write-fetch-head` of one commit ID) is
  not such an event. Probed on Git 2.55 against a remote with tags and a replacement ref, with refspecs configured to
  map branches and replacement refs into `refs/replace/` and tags into `refs/arc/`: it wrote no ref. That probe missed a
  case the second review loop found: a refspec whose source is that exact commit ID makes the fetch write
  `refs/replace/<id>`, and `--refmap=` on the fetch prevents it. So this bullet's claim does not hold as written, and
  decision 32 is open again (§ Open, Shaping).
- Opening the session saves its version once (`saveCapturedManifest` updates `refs/arc/tmp/version`, as every
  listing does today), so `store.changes` can resolve it. That write is part of opening, and its failure surfaces
  as it does today.
- The guarantee is one ref listing, which is what one store operation has today, and not one committed state: on
  the files backend a listing can show a multi-ref write half-applied (`spec-git-read-reuse.md` § 2.1), and that
  evidence is reported as it is now. Every read through the session resolves from that listing, `lookup`, a read
  by UID and `history` included, where `storeAtVersion` forwards `lookup` and `history` unpinned.
- Session reads keep their own lookup capture. `readCapturedLookupTrees`' module-level map is keyed by tips and not
  by replacement refs, so an entry from before the fetch is not served through the session.
- A Candidate or review-fix read made inside session start's locus probe (`lib/locus/subject-meta.ts`) is a record
  read like any other and reads the snapshot. The review commands' own reads are unchanged (§ Scope boundary).

**What stays live (decisions 10 and 20).**

- `revalidateLifecycleRecords`, wherever a write follows it. Session start is not such a place (decision 20). Its
  user-reference preparation (`createStoreUserReferencePrepareContext`) re-reads every acquired record, each work
  unit's meta and each lineage record (`acquireStoreUserReferenceAuthority`), although session start takes only that
  preparation's transitions and surfaces and writes nothing from it. The preparation re-reads only for a caller that
  will apply. `arc user reconcile-references --apply` keeps that check and its second, under its lock
  (`runPreparedUserReferenceReconcile`). The current unit's reconcile does not call it on its prepare path.
- `deliveryPosition`, which reads delivery state through `lib/delivery/local-stores.ts` and not the `Store` contract,
  can `fetch`, and compares observed coordinates for movement. It is a delivery path and outside this unit.
- Reads under a held lock and reads after a write, as `spec-git-read-reuse.md` § 1 says. No probe makes either.

**What may read the snapshot although it compares two reads (decision 10).** These checks guard one read against
another taken at a different moment, and none of them gates a write at session start. On one snapshot each passes by
construction:

- `resolveAliases` refuses when a lookup no longer matches the listing it was captured beside, and `capturedLookup`
  (`lib/store/user-reference-targets.ts`) and `terminalAliasRecord` (`lib/user-reference-scratch.ts`) do the same.
- `corroborateMarkerIdentity` and `readWorkUnitLineage` compare a read's reference with its lookup's.
- `validateStoreHuskEvidence` reads current store evidence because the checkout's stamp is untrusted. It compares the
  stamp with the store, not two store reads.

**Evidence and its limit.** In the traced run the only `update-ref` starts are the pull's two, and no probe started
`commit-tree`, `mktree` or `hash-object`. The reconcile probe prepares without applying (`CurrentWuReconcileSessionOp`
omits `apply`), and `runOrphanBranchSweep` returns its `git branch -D` as an offered action. Per-probe source reads
found no `Store` write or `batch` in any probe, and found offered commands returned as data. Examples, not an inventory:
`arc wu reconcile --apply`, `arc resume`, `arc teardown`, `git branch -D`, `arc materialize`, `arc locus release`, `arc
user reconcile-references --apply`, `arc pause --open` and `arc abandon --yes` (`lib/session-init/paused-work.ts`), and
`arc rename … --settle-move` (`lifecycle-residue-sweep.ts`). Those reads stopped at the `Store` contract and did not
follow every conditional branch, so the spec's own grounding builds the complete list per probe.

**The questions the probes ask.** Five drive the cost of session start and the 1 s commands:

| Question                    | Asked through                                              | Today                                 |
| --------------------------- | ---------------------------------------------------------- | ------------------------------------- |
| Resolve a name              | `store.lookup` by slug, from several callers               | A capture a call; every tree scanned  |
| Resolve a checkout's claim  | `store.lookup` by claim (`readClaimedWorkUnit`)            | A capture and identity read a call    |
| Select units by placement   | `listLifecycleIndex` with `locations`, eight calls a start | Every unit decoded, then filtered     |
| Former names of ended units | `readTerminalReferenceAliases`, from four callers          | A `store.history` walk a unit         |
| One unit's records          | `acquireLifecycleRecords`, `readMany`                      | Batched by `spec-git-read-reuse.md`   |

The name lookups come from `artifactAliasLookup`, `resolveAliases`, `resolveTerminalAliases` and
`StoreDependencyResolver.resolveName`, among others (`acquireSessionContext` and paused work's `waitingWorkDisposition`
are two more); the spec lists every caller. A placement listing filters after decoding (`filterListingLocations`). Each
history walk is two `rev-list` starts, and its callers are `storeLineageEnumeration`, `resolveTerminalAliases`,
`terminalPrerequisiteRecord` (paused work) and the scratch plan's `terminalAliasRecord`. The probes' other store reads
are one or two calls each and read the same capture: the Errand and claim listings (`acquireStoreErrands`), the lineage
and project-identity listings, and the personal records. `arc status`'s and `arc inbox`'s reads are not yet listed
against this table.

- **The session is a store view, not a new interface (decision 9).** `lookup` and `list` with a placement filter
  are already questions and not scans, so the session is a read-only `Store` view over one capture that the handler
  passes to its probes where it passes the store today, as `storeAtVersion` already is for one probe. It offers
  `readMany` and `lookupSlugs`. Former names need no new read either (§ Reads sized by need), so the `Store`
  contract gains no method; a listed lineage record's shape gains `aliases` (decision 34).
- **The command holds the session (decision 9).** Session start already composes one operational store
  (`createSessionStatusContext`) and passes it to every store-backed probe, so the handler opens the session on it
  after the pull and closes it at the end. `arc locus`'s probe composes its own store
  (`runDerivedLocusStateProbe`), and the projection hooks compose theirs (`lib/store/projection/command-hooks.ts`);
  those hooks stay outside the session, since they write.
- **Identity needs no new rule.** `createDefaultStorePorts` already takes a resolved identity. Session start
  supplies it (`createSessionStatusContext`) and read `arc.identity` once in the traced run. `arc locus`'s probe
  composes its store without the identity it holds, so the ref backend resolved it again in each operation
  (`withOperationIdentity`): 19 `config` reads in one run. Each bound command composes its store with its resolved
  identity. No configuration answer is shared beyond one operation, so inbound `83957ea2`'s `arc.identity` share is
  answered for commands by composition and stays a measurement for the store suites.
- **Decoded results are shared frozen.** The first prototype cloned each result it handed out; the session returns
  results its callers cannot change, so nothing is copied.

### Reads sized by need

The first three were built at the second prototype's level 4, the fourth at its level 5 and the next two at the
third's level 6 (§ Evidence from the prototypes). Decisions 20 to 22, 24, 26 and 29 settle the rest.

- **Names.** The lookup capture builds one index from each current and former slug to the trees that can answer it,
  and a slug lookup consults it instead of scanning every tree (`preferredNameTrees`). The capture still parses
  every `metadata-*.json` (`captureLookupTrees`), archives included: choosing an owner's latest valid archived
  folder, diagnosing a malformed later one and refusing on an unreadable one each need every folder's parsed
  metadata (`captureArchivedFolders`, `latestArchivedFolders`, `lookupSkippedRefusal`). Names read from folder
  paths would also lack former names.
- **Placement.** A listing filtered by placement decides from each unit's metadata before it decodes content, and
  returns only the units it selects, where `filterListingLocations` filters after decoding today. To keep every
  listing diagnostic, an excluded record's content is still validated.
- **Former names.** The registry's metadata records former names by UID (`lineageFormerSlugs`, written by
  `renameLineageOwner` at every rename of a unit with a UID, and merged at sync), and `lineageCandidates` already
  resolves lineage lookups from it. `decodeRecord` reads the same entry for a lineage record, so a listed lineage record
  carries its owner's former names as `aliases`, as a work unit's primary record does, and
  `readTerminalReferenceAliases` reads them there with no history walk. The two agree on the 500-unit fixture for all
  350 lineage records, 70 of which have a former name from a rename before an abandon; in this repository's store all 17
  ended units have none by either. The registry's entry serves only reads that report (decision 34): session start and
  the 1 s commands. A path that writes on the answer (`arc user reconcile-references --apply`, `arc wu reconcile
  --apply`) keeps the history walk under its lock, since a lineage record's version (`refRecordVersion`) does not cover
  its owner's former names. Both reach the walk through builders their report paths share
  (`lib/store/user-reference-authority.ts`, `lib/work-unit/store-reconcile-context.ts`), so each builder takes its
  source from its caller. An absent entry reads as no former names, so the spec shows that no store this build admits
  holds a rename without an entry: `renameLineageOwner`, the sync merge and the withdraw paths write one. That argument
  does not hold, as the second review loop found: the 2026-11-30 import (`import/groups.ts`, since removed) also wrote
  entries, for units whose history is empty, and a rename before `8c4d6c7cf4` wrote none. The two sources can disagree
  both ways, and decision 34 is open again (§ Open, Shaping). `StoreRecordSchema` refuses `aliases` on a lineage record
  today and is changed to admit them.
- **No re-read at session start (decision 20).** § The read session, what stays live.
- **One decode a unit a command (decision 21).** A decoded record, a validated excluded record and a decoded
  archived folder are each kept for the command and served to every listing that asks for the same one. The second
  prototype decoded each archived unit six times at session start, once a listing. The third parsed each unit's
  content once and still built two record answers a unit, a full one and a validation of the same content.
- **One parse a metadata blob a command, by object ID (decisions 22 and 37).** It serves the listings and the point
  read's registry parse. What is shared by blob is the parsed value: `parseRefMetadata`'s namespace slug rule is
  applied at each use, parsed content is kept by blob and kind (`readRefContent` picks the parser and the
  byte-order-mark rule by kind), and each use raises its own diagnostics.
- **The freshness note asks about one unit (decisions 24 and 35; built by Errand `39a1bb42`, decision 31).**
  `compileStateFreshness` asks `store.changes` about the entering unit's records as listed at both ends of the
  interval, keyed companions and review records included, plus the unit's own cohort record; no sibling's records
  and no personal records. A record created and removed between the two ends is not listed, an accepted limit.
  Measured by `primary.ARC` on this repository's store at 3:48 pm, 363 changes after the handoff: 46.0 s for the
  whole project, and 147 ms for the unit's references, with the same 22 entries. At 2:57 pm the note held 244
  lines: 11 on this unit, 48 on personal records and 185 on 19 other units and cohorts. Its use is to show an
  interrupted session (`session-init.md` § 5).
- **What is kept lives in the read session (decision 29, amending decisions 21 and 22).** The session holds parsed
  content and parsed metadata for the reads made through it, so "once a command" is once a session. Nothing is kept
  in module state or served across the command's fetch, as A requires. The third prototype kept them for the life
  of the process, which a build may not: it then needed a copy at three write paths that edit parsed metadata
  (`capturedGroupMetadata`, `preserveSiblingLineage`, `withdrawComposedMetadata`), and no write ran in its
  measurements. A write path does not read through the session, so a kept parse does not reach it. A change
  window's own parse is the Errand `store-replay-linear`'s (decision 26).

What this leaves growing with the store: one decode and one metadata parse for every unit a command's listings
cover, and a tip listing that holds one `refs/arc/history/work/` ref for each ended unit. Measured at the third
prototype's level 6: 0.2–0.25 ms an archived unit for a command that asks once, and 0.68 ms for session start,
whose listings ask again for results already kept. Reading an archived unit without parsing it needs
validation facts kept across commands, tied to its blobs, which is `query-cache`'s index (C).

### What a unit's session start reports (decision 25)

A unit's session reports on its own unit, and reporting across the project is the primary checkout's.
`runSessionInitStatus`' gates (`commands/status/run.ts`) already hold most project-wide probes to the primary
checkout, a checkout with no unit, or a branch that is gone. What a linked checkout holding a unit still runs, with
the morning trace's starts, and where each goes:

| Probe                                                              | Reports on                             | Today in a unit's checkout    | Decided                  |
| ------------------------------------------------------------------ | -------------------------------------- | ----------------------------- | ------------------------ |
| `derivedLocusState`, `worktree`, `dirty`, the base and husk probes | This checkout and its branch           | Runs                          | Stays: entering needs it |
| `user` (the pull)                                                  | The store's currency                   | Runs, 248                     | Stays                    |
| `currentWuReconcile`, `deliveryPosition`, `inboundBackPressure`    | The entering unit                      | Runs, 872 for the first       | Stays                    |
| The freshness note (`compileStateFreshness`)                       | Every change in the project            | Runs under the agenda         | Its unit (decision 24)   |
| `cleanupRoster` and `sweep` (`runStaleWorktreeSweep`)              | Stale checkouts of any unit            | Runs on a private roster, 41  | Primary only             |
| `orphanBranchSweep`                                                | Local branches of any unit             | Runs                          | Primary only             |
| `pausedWork` (`readPausedWork`)                                    | The identity's paused units            | Runs, 7                       | Primary only             |
| `deriveStoreInFlight`, `findMarkerlessWorkUnitCheckouts`           | The identity's units and checkouts     | Runs, 19, for `pausedWork`    | Leaves with it           |
| `userReferenceReconcile` and the scratch plan                      | Personal files' references to any unit | Runs when a unit is held, 246 | Primary only             |
| `roster`, `recovery`, `workUnitState`, `materializableWorkUnits`   | The project                            | Gated off already             | No change                |
| `inboxState`, `errandSweep`                                        | The identity's inbox                   | Primary only already          | No change                |

- The rows that move are about 310 of the morning's 1,995 starts, and four of the eight whole-store listings
  (`deriveStoreInFlight`, `findMarkerlessWorkUnitCheckouts`, `readPausedWork`, `runStaleWorktreeSweep`). They are
  also what makes a unit's session start grow with the units a project has ended.
- In a unit's checkout `deriveStoreInFlight` and `findMarkerlessWorkUnitCheckouts` have one consumer, `pausedWork`
  (`createStoreSessionProbes`); `materializableWorkUnits` and Errand discovery, which also use them, are gated to a
  checkout with no unit.
- Entering still reads across units: `derivedLocusState` reads every checkout's claim, and the unit's own
  reconcile resolves names its records mention. The frame keeps its checkout rows (`roster`), which are how
  entering resolves and are no report line (decision 36).
- The user-reference report has two parts. Its personal files (inbox, working memory, scratch folders) are scanned
  in the primary, beside the inbox. The entering unit's session context, which `acquireSessionContext` adds when a
  unit is named, is that unit's own: it stays, resolving only the names it mentions. All 7 findings in today's run
  were scratch folders of other, ended units. The `userReferenceReconcile` slot is therefore present in the
  primary, with or without a unit, and in a unit's checkout for the session-context part only (decision 36);
  `commands/status/schema.ts` requires it today wherever a unit is held.
- Unseen for longer: a stale checkout, an orphan branch, paused work and a stale personal reference, until a
  session opens in the primary.
- Built ahead of this unit (decision 31): the three rows whose gates stand alone in `commands/status/run.ts`, the
  sweep with its private roster, the orphan-branch sweep and paused work. The user-reference row is this unit's:
  the primary needs a form of the probe with no unit, and the session-context scan left in a unit's checkout costs
  a listing of every unit until the reads sized by need land. The envelope's required slots for those three
  (`commands/status/schema.ts`) change with them, in that Errand.

### The pull at session start

- **Skip the lock and capture for an incoming ref whose tip equals the captured local tip** (decision 28), keeping the
  locked re-check for every ref that differs, with inbound `6fc9f9d9`'s rule that each reuse site is confirmed in
  source.
    - _What the locked re-check does today._ Under `withRefLocks`, `mergeCapturedSyncRef` re-reads the live tip and
      returns `restart` when it no longer equals the captured one, then returns unchanged when it equals the incoming
      tip or descends from it (`syncRefIsAncestor`).
    - _What the skip must show._ When the captured local tip already equals the incoming tip, a ref that another
      writer has since advanced still descends from the incoming tip, so the restarted merge would also end
      unchanged. The case to rule out in source is a local rewrite that is not a descendant, and whether anything
      after the merge reads that ref's lock or capture as evidence.
    - _Read at source._ The skip applies only where the incoming ref has no route (`options.routes` holds none
      for it; a lifecycle route can name the same ref as its own source, so comparing the two is not the test) and
      `local.get(ref) === next` (decision 40). It keeps the endpoint check, which reads both objects through
      the batch reader and starts no process. In that case the unchanged return comes before the quarter checks and
      before `onApplied`, so nothing downstream reads the lock or the capture. If another writer replaces the ref
      with a tip that does not descend from it, the skipped pull reports what a pull finishing just before that
      write would have reported, and the next pull merges it. A ref whose local tip is ahead of the incoming one
      (nine here, each one `merge-base`) keeps the locked path.
    - _The one result that differs._ Where another writer holds the ref's lock past the wait, today's pull is
      refused `lock-held` (`pull.ts`); a pull that skips that ref completes.
    - `spec-storage-ref-hardening.md` left dropping a `readSyncRefs` capture inside a sync call out of its own
      scope; it set no rule against it.
- **Leave the pull as it is and state the bar without it.** Decision 1 counts the pull's local work inside the bar,
  so this stands only if the skip cannot be shown safe.

### Command start and fan-out

- **One supplied checkout observation for `holders`' callers.** `scanRegisteredWorktrees` ran `git worktree list` 23
  times in the traced session start, 14 under `deriveStoreInFlight`'s `holders` and 5 under `readPausedWork`'s.
  `holders` already serves a supplied `CheckoutObservation` without another scan (`lib/locus/lifecycle-ports.ts`), so
  the command supplies one to those callers. The other scans call `scanRegisteredWorktrees` directly
  (`resolveBaseCheckoutLocus` in `lib/git/base-branch-sync.ts`, `lib/locus/derived-evidence.ts`, and the fan-out's own
  observation in `lib/store/projection/fan-out.ts`) and keep theirs; the spec counts what remains.
- **View selection captures once (inbound `915f593c`).** `readViewInventory` lists active work units and active
  Errands at one version (`readActiveWorkUnits`, `readActiveErrands`), and each listing captures the same snapshot
  (`listSnapshotRecords`). The two read through one session view, opened for those reads and closed before the
  start's writes. This is the command's session mechanism at a smaller scope, not a second one.
- **Tracked-state checks stay as they are.** The start hook checks once (`registerProjectionHooks`, through
  `findTrackedStateRefusal`), and `selectStore` checks again at the first use of each store a command composes;
  the six or eight starts a command are read as three or four such checks. The answer decides whether the store may
  be used at all: it is the guard against writing store state from a checkout whose `HEAD` still tracks it. Passing
  one answer down would save four starts a command, which the bar does not need.
- **The fan-out's per-sibling check (personal capture `66d98e09`).** `visitTarget` runs `findTrackedStateRoots` in
  every current sibling on every visit, 7–13 ms of each sibling's 20–33 ms, so a write passes 750 ms at about 25
  current checkouts. The capture records the `HEAD` each sibling's last check passed at and repeats the check when
  it has moved. Whether that fact can go stale is the Errand's to show: a replacement ref can change the tree an
  unchanged `HEAD` reads as. It stays an Errand, and this unit's check then holds its saving.
- **A change window parses each metadata blob once: the Errand `store-replay-linear`'s, not this unit's.**
  Decision 22 put it here before that Errand had an owner, and decision 26 amends it. The third
  prototype's level 6 is its evidence, sent to `primary.ARC`: the walk over 1,500 revisions fell from 1,020 s to
  5 s, the lease held, and the next command took 0.74 s. This unit keeps two things beside it: the freshness note's
  narrowed window (decision 24), and a case in the check that holds the Errand's result by count.
- **What a long catch-up still costs.** At level 6 the 1,500-commit catch-up took 113 s, about 70 ms for each
  changed archived unit: the refresh reads each one separately, and a read of an archived record scans the archive
  (`readArchivedRecord`, `archiveOwnerTrees`), beside 2,201 `log` and 1,508 `config` starts whose callers were not
  traced. That is the case `7f8cad9b`'s rebuild parts answer, and the figures went to `primary.ARC` with the rest.
  A checkout that far behind is outside the bar as decided.

### The latency check

- **Time cases compose the timing suites (decision 14).** The `integration-timing` project (`store-ref-timing.test.ts`,
  `store-ref-projection-timing.test.ts`) already measures medians over repeated samples on a calibrated runner, beside
  per-platform bounds from `projectionPerformanceBounds`. It asserts little: the projection file checks only that
  each median is a finite number, and the other file asserts its budgets on Windows alone. Add per-command cases on
  a fixture with several checkouts and a realistic store, one of them holding a current work unit. They fail on a
  median over its bound on every platform that has one, and the ten-file fan-out case gains the same assertion
  (decision 39).
- **The fixture exists in outline.** `createProjectionTimingTemplates` builds a store through `fast-import` from
  `ProjectionTimingCounts` (140 backlog, 20 active and 480 archived units over 4 quarters by default), so a store ten
  times the size is the same builder with larger counts, built in seconds, not one command a unit. The projection
  timing test already links twenty real checkouts to it. What it lacks for this check is the history a long-lived
  project has: renamed, abandoned and decomposed units, which drive the history walks.
- **Exact measures block; time is bounded by median (decisions 6 and 21).** Two measures are exact on any runner:
  Git starts and records decoded. The check fails a change that raises either past its bound at either store size,
  or that makes starts differ between the two sizes. Wall time needs repeated samples and a per-platform bound, and
  is enforced where the timing suites run.
- **The override is a reviewed change to the bounds (decision 7).** The bounds live in one checked-in table beside
  `projectionPerformanceBounds`. Raising one is a diff a code owner approves by merging it, with no separate waiver
  mechanism.
- **The counter (decision 13).** Git's own trace (`GIT_TRACE2_EVENT`) gives an exact count of starts with no shipped
  code, which is all a blocking bound needs. `spec-git-read-reuse.md` § 5.1's counter stays that unit's measurement
  tooling: attribution by caller is for diagnosing a failure, not for failing.
- **The count repeats exactly on a settled checkout.** Measured at `a6cb1bece0` on two fresh copies of each fixture,
  four runs each: the first run took 215 and 845 starts, and every later run 212 and 842. The three extra are the
  projection's first-run set-up (one `config` read and two `check-ignore`). The check counts after one warm-up run.
  The prototype's table counted first runs, so each of its figures includes those three.
- **What "records decoded" counts (decisions 11, 13, 21 and 38).** A record is decoded when its content is parsed,
  counted where the parse happens (`readRefContent`, which `decodeRecord`, `historicalRecordState` and the claim and
  cohort reads call, and where the excluded-record validation would count too) and keyed by blob. Metadata blobs parsed
  (`parseRefMetadata`) are counted apart, the same way. Each count has a bound at each store size, and a blob parsed
  twice through the session fails the check whatever the total. The third prototype's counter counted record answers
  built, two a unit at session start from one parse of the content, so its figures are not the check's.
- **What the larger store grows (decision 11).** The two fixtures hold the same live state: the same checkouts, current
  unit, active and backlog units and personal records. The larger adds ten times the ended units: archived, abandoned,
  decomposed and renamed. That is how a long-running project grows, and it is the case in which a command's cost should
  follow what is active. A command whose answer is every live unit (`arc status --project`) is bounded at the live count
  both fixtures share. Its cost: the live-unit slope (estimated above at about 1 ms a unit; no live-only measurement
  exists) is not exercised, so a project whose live backlog grows that far meets `query-cache`'s tripwire unreported.
  Time at the larger size still reports the ended-unit slope.
- **What the fixture needs beyond the timing builder:**
    - a local remote, so the pull's local work is inside the measure (decision 1), with no network;
    - a current unit whose records are this unit's size (22 KB) or larger, since alias candidates grow with record
      text;
    - renamed, abandoned and decomposed units with their history, a quarter of the store each way as
      `spec-git-read-reuse.md` § 5.5 has them;
    - twenty linked checkouts, as the projection timing test already builds, each caught up with the store, or the
      measure is the catch-up;
    - one more checkout left a stated number of store commits behind, measured apart, which holds the linear
      replay by count (decision 26, and `project-manager.ARC`'s request of this check). Its measured run is the
      first command on a fresh copy of that checkout, with no warm-up, since a warm-up performs the catch-up
      (`refreshProjectionRoot` advances the index), and the case asserts the projection's state before and after
      (decision 38);
    - a current unit whose handoff baseline is a stated number of store writes behind, with
      `arc agenda session-init` as the session-start command measured, or the freshness note's change window is
      empty (decision 30: 250 writes, other units' among them, near this checkout's 244).
- **How the check drives a command (decision 13).** It runs the built CLI as a person does, in a
  checkout of the fixture, once to warm up and once measured. Starts come from Git's trace of that run, so they
  include the start hook and the projection's work. Records decoded and units scanned come from the same run:
  the content parse and the metadata parse publish to a Node diagnostics channel, which does nothing without a
  subscriber, and the test subscribes by preloading a module into the CLI's process. That channel is decision 11's
  test-only port. No handler is called in-process, since a handler alone leaves out the command's start, and no
  environment switch is added to shipped code.
- **What a measured run must show (decision 38).** A faster result that skipped the work does not pass. The
  session-start case asserts that the intended unit resumed, that the pull ran, that a known change to the unit
  appears in the freshness note and that a known change to another unit does not. `compileWorkUnitResume` returns
  before the note when the sync prefix ends in a command, `probeStoreUserPull` can omit the pull, and the note can
  report itself unavailable.
- **Commands measured (decisions 2 and 61).** The six bound commands, with `arc inbox` run by all three selectors:
  `personal`; one work unit's, which resolves the unit's primary first (`resolveWorkItemList`); and `project`, which
  lists the project inbox (`projectList`).
- **Where the counts block (decision 13).** One test file in the e2e tier, the tier for a full CLI invocation in a
  temporary repository. CI's `e2e` job (`test:e2e`, at the merge gate and `ci_only`) is decision 6's "every pull
  request" with no new declared check; `ci.yml` sets which changes skip it. Locally it runs by file at an increment
  boundary. It fails as a test does, naming the command, the fixture size, the count and its bound.
- **Where time is enforced, traced.** Both timing files skip unless `ARC_STORE_BURSTS` is `1`. Two jobs run them,
  each on Windows and macOS only: `ci.yml`'s `portability-timing` (on a dispatch with a portability input, and on
  schedule) and `full-portability.yml`'s `full-portability-timing` (nightly, at `main`'s head). No CI job runs them
  on Linux: the `store` job does not set the variable, so the store check leaves both files out, and the Linux
  `portability` job sets it on dispatch but its filename filters (`PORTABILITY_SUITES`) do not name them. The Linux
  row of `projectionPerformanceBounds` is therefore checked only by a local run.
- **Linux time (decision 14).** Decision 1 states the bar for Linux, and decision 6 enforces time
  "where the timing suites are calibrated". Add Linux to both jobs' matrices, so the per-command time cases and the
  existing timing cases run on a Linux runner of their own, with its load logged as the other two are. A time
  regression that moves neither count then shows the next night at `main`'s head, on free runners. The per-command
  cases join `store-ref-projection-timing.test.ts`, whose fixture they extend. `ci-cross-platform-hardening` plans
  the portability jobs from 2026-12-09 and is told of the added leg.
- **Bounds.** Each bound is set from the fixture once the build lands: the measured count, with no margin, for
  starts and for records decoded, and a median bound for time, set as the timing suites set theirs. The draft fixes
  the rule, not the numbers.

### The latency build's go/no-go, as a number (decision 15)

Decision 3 sends the build ahead on session start's measured distance from the bar. As a number: at
`git-read-reuse`'s landing re-measure, in this repository, in a checkout holding a current unit with 20 checkouts
registered, the build goes ahead unless every bound command is already inside the bar, session start at most 2 s
and each of the four reads at most 1 s. Expected then: session start 10–12 s, `arc status --project` 2.1 s and
`arc locus` 2.9 s, so it goes ahead.

The go/no-go gates the read session and the reads sized by need only (decision 42). The latency check is built
whatever the re-measure says, since it is what fails a later slowdown. This unit takes the six-command measure in
this repository at that landing: `spec-git-read-reuse.md` § 5.5 counts one command on fixtures and has no pass
mark.

### The conditional tail (decisions 4, 16 and 17)

- _What changed:_ `spec-git-read-reuse.md` § 1 holds a reused answer in an object that lives one command or less. A
  backend-instance-owned scope can outlive a command, so under that rule the caller-held shape is the one left, and it
  is the command-held read session above. It reaches commands. It does not reach the store suites, whose tests call
  the store one public call at a time. The suites' remaining levers sit inside one operation: the ref-update session
  (inbound `56c3c8fa`) and sync-ref capture reuse (inbound `6fc9f9d9`).
- _Windows:_ A probe on Git 2.56.0.windows.2 (2026-10-30) found that an open `cat-file --batch` reader stopped neither a
  repack's removal of its pack nor a rename of its store directory, and that maintenance a fetch triggers runs in the
  foreground (spec § 4.2). Git's Windows behavior at ARC's floor (2.53.0, up from 2.47 by a 2026-10-31 decision) is
  untested. Maintenance outside the backend instance, in another process or another instance in the same one, gets no
  wait against a scope's reader (spec § Cross-cutting Considerations), and a reader kept across calls widens that
  window.

The tail is what is written into the spec or dropped at `git-read-reuse`'s landing re-measure (decided 2026-12-07,
12:11 pm CT; the ref-update session moved here from that unit at 12:33 pm CT). Both parts sit inside one store
operation, so `spec-git-read-reuse.md` § 1's lifetime rule holds with no new holder.

- **A ref-update session a store operation** (inbound `56c3c8fa`). Each `updateRefTransaction` starts its own
  `update-ref --stdin` process: 13.8%, 14.0% and 8.8% of the starts of `store-ref-follow-copy-handoff`,
  `store-ref-copy-journal-exits` and `store-ref-withdraw-entry-inverse` at `00c64171`, counted by that caller with
  arguments cut at 160 characters. One session an operation removes all but one process an operation. Git 2.53,
  ARC's floor, documents repeated transactions in one process: `start` "may create a new empty transaction when the
  current one has been committed or aborted already". Its conditions:
    1. Transaction boundaries do not change: each step's transaction commits before its effect, and no lock is held
       between transactions.
    2. Nothing else runs while a transaction is prepared: after `prepare`, only `commit` or `abort`, so lock hold
       time stays as it is.
    3. A failed transaction ends its session: Git exits 128 and keeps the transactions already committed; the
       caller maps the failure to today's refusal, and the next transaction opens a new process.
    4. The operation scope ends the session and waits for its process on success, refusal, a thrown error and an
       interrupt, before anything removes the repository's directories; on Windows a live process keeps its handles
       open.
    5. At the scope's directory events (`directoryEvent`, such as the migration's layout switch), the session is
       closed and its process awaited.
    6. Each transaction is admitted on the same deadline condition `updateRefTransaction` meets today.
- **Unresolved, to answer before the session is built:**
    - A retained process keeps the configuration it started with. On Git 2.55, after a `core.hooksPath` change
      between transactions, the retained process committed through the old hook where a fresh process refused, on
      files and reftable. A transaction hook is write admission, so read-staleness rules do not cover it.
    - The sync deadline has two boundaries: `refSyncDeadlineExpired` checks the signal or the clock end, while
      `bindDeadline` admits an uninterruptible transaction while the signal is live, which
      `store-ref-transaction-deadline.test.ts` ("admits a transaction after the clock end while the deadline signal
      remains live") requires.
- **Probes,** kept with `git-read-reuse`'s run evidence. On Git 2.55 a later transaction in one session saw another
  process's ref write and a `pack-refs` and checked its expected value against them, on files and reftable;
  `ref-writer-hook-config.py` shows the hook binding. Both still need a run on Git for Windows, including
  line-by-line replies over its pipes.
- **Sync-ref capture reuse within one call** (inbound `6fc9f9d9`). A 2026-10-31 measurement over the four sync-heavy
  store files counted 29,713 `readSyncRefs` captures (`analysis-test-suite-cost-baseline.md` § Repeated sync-ref
  captures).
    - 3,718 (13%) repeat an earlier capture in the same public call: the same patterns and rows, no ref-moving Git
      command between, and no ARC lock taken since that is still held. Another 4,150 return the same rows after a
      lock that is still held, and stay as the locked read.
    - A push takes 16.2 captures, 5.2 of them reusable; a pull 11.5, 0.8 reusable. The reusable ones sit at the pull
      lifecycle's `captureMergeRefs` (1,562), push re-listing right after the lifecycle (632) and after the fetch's
      tracking capture (544), and push's listing and layout observation re-reading each other (834).
    - Across calls only 163 repeat. 13,709 (46%) run outside any public call (migration, follow, cleanup), 2,696 of
      them repeating with no ref-moving command between; no operation scope covers those flows.
    - Within-call reuse would save about 19 s of those files' 655 s of case time (about 3%), estimated from counts
      at the measured cost a process, not timed.
    - The approach holds the call's capture in the operation scope under the same lock rule, and confirms in source
      at each reuse site that the later decision needs no freshness the earlier capture lacks. A single test process
      cannot show a concurrent writer; the compare-and-swap on later writes is what makes a stale capture restart
      instead of writing wrongly.
- **Cross-call sharing for the suites: closed (decision 17).** The 2026-12-07 decision
  schedules or closes it on the re-measure's numbers, and `spec-git-read-reuse.md` § 5.2 takes that measure for
  withdraw. Under § 1 of that spec, a configuration or remote answer shared across public calls (the store-suite
  half of inbound `83957ea2`; 1.5–8.2% of starts measured 2026-12-07) and a per-repository write epoch (inbound
  `65f7ae1d`) each need a holder that outlives a command, so no shape is left to build whatever the figure. Within
  a command the read session does the epoch's job: the command's own write closes it. The re-measure's figure is
  still reported. In `review-status-base-movement`, `arc.identity` repeats were 5.7% of starts and store listings
  6.4%; that suite's code is `review-orchestration-right-sizing`'s.
- **The rule, as numbers (decision 16).** At the re-measure, with public-call and lock boundaries
  recorded:
    - The ref-update session is built if the ref transactions it would remove, those after the first in each operation,
      are at least 10% of starts in two of the three files above (decision 43, counted as decision 58 says), both probes
      pass on Git for Windows at ARC's floor, and each unresolved behavior has an answer that keeps the six conditions.
      Otherwise it is dropped. 10% is the share `git-read-reuse` set for its own memo trigger.
    - Capture reuse is built only with the session, and only if the reusable captures are at least a further 5% of
      those files' starts. At about 3% of case time, the expected result is that it is dropped.
    - Each saving is reported with a hosted Windows figure beside the Linux one (inbound `7086b310`): one sync-heavy
      file on a named-files dispatch or on the Windows desktop runner, and a Windows cost a process beside Linux's 3.2
      ms spawn plus about 2 ms of Git at `f663af671`. Hosted Windows runs these files at 4–12 times their Linux time.
      The Windows figure sizes the saving and decides nothing (decision 59).
    - If both are dropped, the unit is the latency work alone.

## Evidence from the prototypes

Throwaway builds in a scratch clone at `a6cb1bece0`, behind a switch, run only on copies of fixtures and never in a
real checkout (decisions 8, 12 and 23). The fixtures are `git-read-reuse`'s two session-start fixtures (20 and 200
units, one checkout, no remote) and two grown from the larger: 500 units, and 2,000 units.

### The first: one tip listing and one reader

A throwaway prototype of A (decision 8), built in a scratch clone at `a6cb1bece0` behind a switch and run only on
copies of `git-read-reuse`'s two session-start fixtures (one checkout, no remote). Level 1 shares one operation scope
and batch reader across a backend's read operations; level 2 also takes the tip listing once; level 3 also reuses
decoded listings and the lookup capture. Mutating and sync operations close the shared reader and drop what was
remembered, and `revalidateLifecycleRecords` takes one fresh listing of its own. Session start's output equals the
unswitched run's at every level on both fixtures. Three runs each, at load 5.5–5.9:

| Fixture   | Level 0            | Level 1     | Level 2     | Level 3     |
| --------- | ------------------ | ----------- | ----------- | ----------- |
| 20 units  | 215 starts, 0.93 s | 139, 0.79 s | 71, 0.72 s  | 71, 0.66 s  |
| 200 units | 845 starts, 2.76 s | 454, 2.04 s | 251, 1.62 s | 251, 1.56 s |

- **A does what § Where session start would land expected.** One tip listing and one reader take session start from
  845 starts to 251 at 200 units, and from 2.8 s to 1.6 s.
- **What remains is the history walks and a fixed 51.** Of the 251 starts, 200 are `rev-list` under
  `readTerminalReferenceAliases` (`readHistoricalGraph`), two for each unit with a transition; at 20 units they are 20
  of 71. With those read as one batch, session start's starts would not depend on the store's size on this fixture.
- **Time still grows with the store after the starts stop growing.** At level 3 the profile's decoding
  (`decodeCapturedRef`, `parseRefMetadata`, `lookupCapturedRefTrees`' matching, schema parsing) takes about
  0.2–0.3 s more at 200 units than at 20: 1–1.5 ms a unit, or 2–3 s at 2,000 units. A alone does not hold the bar at
  ten times the store; D is required for it, as the cost model predicted.
- **Level 3's effect on time is unresolved.** It removed no starts. Its three runs (1.52–1.70 s) overlap level 2's
  (1.58–1.72 s), and the builder's own medians put it slower than level 2 (2.03 s against 1.56 s). Results are
  returned by reference, so the prototype cloned each one it handed out, but the level-3 profile holds about 1 ms in
  `structuredClone`, so the clone is not what the time went to.
- **Limits.** The fixtures have one checkout, no remote, small records, and exercise neither archived lookups nor a
  read after the command's own write. The prototype resolved the configured identity inside each operation as today,
  so it says nothing about sharing `arc.identity`. It was not run against a real repository, so the figures for this
  repository in § Where session start would land remain estimates. A measurement at this repository's shape needs the
  check's own fixture, with twenty checkouts.

What a real design has to answer, from building it:

- A reader shared across operations must not keep the finished command alive; the prototype dereferenced the
  reader's process and pipes while idle.
- The session sat in the read coordinator of one backend instance (`createRefReadCoordinator`). A command that
  composes several stores gets several sessions unless the command itself holds one.
- `readUidRefRecord` reads a unit's ref by name without a tip listing, so pinning revalidation to one fresh listing
  meant passing that listing into the UID path.
- Decoded results need to be immutable, or cheap to copy, before they can be shared.
- `readCapturedLookupTrees`' module cache holds one capture a checkout, so two identities or a saved-state read evict
  each other.
- The nested store path (`RefOperationScope.wrapStore`) was left on independent operations.

### The second: reads sized by need

Level 4 (decision 12) adds the three reads sized by need to level 3 in the same scratch clone, with two counters:
calls to `decodeRecord`, and metadata blobs parsed (`parseRefMetadata`). A third fixture, 500 units, is the 200-unit
fixture plus 300 abandoned units, 60 of them renamed first: the same live state, and seven times the ended units
that carry a transition record (350 against 50). Each figure is from fresh copies after one warm-up run, three runs
each. The counts were identical in every run, and each command's output equals the unswitched run's at every level
on both fixtures once checkout paths are set aside. Session start:

| Fixture   | Measure         | Unswitched         | Level 3                 | Level 4 |
| --------- | --------------- | ------------------ | ----------------------- | ------- |
| 200 units | Git starts      | 842                | 248                     | 47      |
|           | Time            | 2.5 s              | 1.45 s                  | 0.85 s  |
|           | Records decoded | 1,818              | 1,818                   | 1,221   |
|           | Metadata parsed | 3,190              | 3,190                   | 2,350   |
| 500 units | Git starts      | 3,902              | 1,448                   | 47      |
|           | Time            | 11–13 s (load 2–4) | 7.8–9.4 s (load 11–12)  | 1.51 s  |
|           | Records decoded | 2,718              | 2,718                   | 2,121   |
|           | Metadata parsed | 6,730              | 6,730                   | 2,650   |

Times without a load figure were taken at load 1–4 and repeated within 0.04 s. The three 1 s commands took 19, 31
and 21 starts (`arc status --project`, `arc status`, `arc locus`) at levels 3 and 4 on both fixtures, against 25,
44 and 34 unswitched, in 0.42–0.50 s; their decoded records did not change with the fixture.

- **Unswitched, each ended unit costs session start about ten Git starts and 30 ms.** 300 more ended units added
  3,060 starts and 8.6 s. The history walks are most of it.
- **Level 4 makes starts independent of ended units:** 47 at both sizes.
- **Former names agree.** On the 500-unit fixture, `readTerminalReferenceAliases`' history walks and the registry's
  `lineageFormerSlugs` give the same former names for all 350 lineage records, 70 of which have one. This covers a
  unit renamed by `arc rename` and then abandoned. It does not cover an entry written by a sync merge or by a
  decompose.
- **Time still grows with ended units: 0.66 s for 300, or 2.2 ms each.** The level-4 profiles put 360 ms of it in
  `readPointMetadata`: a point read of a lineage record parses the registry's whole metadata (`parseRefMetadata`),
  and that blob grew from 12 KB to 62 KB. The reads are `revalidateLifecycleRecords`'. For the user-reference
  report, `acquireStoreUserReferenceAuthority` lists every work unit's meta and every lineage record, and
  `createStoreUserReferencePrepareContext` then reads each of them again. Session start uses that preparation's
  transitions and surfaces only; the write it would guard belongs to `arc user reconcile-references --apply`, which
  revalidates again under its own lock (`runPreparedUserReferenceReconcile`).
- **Records decoded still grows: 900 more for 300 ended units, three each.** Decision 6's equality at two store
  sizes therefore does not hold for records decoded under this design. It holds for starts.
- **Placement before content saved less than expected.** To keep every listing diagnostic, the prototype still
  validates an excluded record's content and skips only its version digest and the returned record. Skipping the
  parse needs validation facts kept with the blob.
- **Archive metadata on demand was not built.** `captureArchivedFolders` needs every folder's parsed metadata:
  `latestArchivedFolders` picks the latest valid folder for an owner, a malformed later folder must be diagnosed,
  and any unreadable folder can refuse a lookup (`lookupSkippedRefusal`). Names from folder paths would also lack
  former names.

**At 2,000 units.** The third fixture is the 500-unit one plus 1,500 completed units written through the store library
into eight archive quarters, so its refs have this repository's shape: 8 archive refs of about 188 folders and one
`refs/arc/history/work/` ref for each ended unit. Its checkout's projection was 1,500 store commits behind, so these
runs skip projection (`--skip-projection`). Level 5 is level 4 without the user-reference preparation's
`revalidateLifecycleRecords`. Session start, three runs each at load 1–2, output identical at levels 4 and 5 and to the
unswitched run on every fixture (at 2,000 units the unswitched run is the one completed 22-minute run, which differs
only in checkout paths):

| Level                             | 200 units             | 500 units             | 2,000 units             |
| --------------------------------- | --------------------- | --------------------- | ----------------------- |
| Unswitched, projection on         | 2.5 s, 842 starts     | 11–13 s, 3,902 starts | 22 min, 23,351 starts   |
| Level 4                           | 0.83 s, 41 starts     | 1.45 s, 41 starts     | 28–30 s, 41 starts      |
| Level 4, records decoded          | 1,221                 | 2,121                 | 12,621                  |
| Level 5                           | 0.71 s, 40 starts     | 0.81 s, 40 starts     | 2.55 s, 40 starts       |
| Level 5, records decoded          | 1,019                 | 1,619                 | 10,619                  |

At level 4 the three 1 s commands took 0.74–0.83 s at 2,000 units against 0.40–0.44 s at 200, with 14, 27 and 16
starts at every size. `arc status --project` decoded 1,700 records against 200, and `arc locus` 1,653 against 153:
each decodes every archived unit once.

- **Starts are independent of the store's size** at levels 4 and 5, on all three fixtures.
- **Revalidation is what breaks the bar.** At level 4 it re-reads all 2,000 acquired records one at a time, and a
  read of an archived record locates it by scanning the archive (`readArchivedRecord`, `archiveOwnerTrees`,
  `enumerateRefTrees`), so the cost grows with the square of archived units: 18 ms a unit here. Without it, 300
  more ended units cost 0.09 s instead of 0.66 s.
- **Level 5 still misses the bar at 2,000 units, by 0.55 s.** Its profile is decoding: each archived unit is
  decoded six times, once a listing (`decodeArchivedListing` 0.74 s, `decodeRecord` 0.46 s,
  `captureArchivedFolders` 0.34 s, the prototype's `validateExcludedRecord` 0.23 s). Its decoded-listing reuse does not
  reach these listings. Decoded once a command, at the 0.25 ms a unit the 1 s commands show, session start would
  be about 1.2–1.4 s at 2,000 units. That is a projection, not a measurement.
- **The unswitched build does not survive this size,** and most of its 22 minutes is command start, not session
  start (§ The change window).

What a real design has to answer, from building it:

- When the registry's former-name evidence is complete, across legacy, imported, synchronized and retired
  generations, and how a known empty set differs from missing evidence. The history walk can refuse where history
  is unavailable, malformed or disputed; the registry read has no such refusal yet.
- A lineage record's version covers its own blob, not its owner's entry in `lineageFormerSlugs`, so a change to the
  former names alone moves no version a guard compares.
- Skipping the parse of excluded content needs validation facts tied to immutable blobs, the decoder, the owner,
  the placement and the conflict evidence.
- The name index belongs to the exact set of captured trees, and has to be dropped across ref moves, a fetch,
  prepared overlays and saved states.

### The third: one decode a unit, one parse a blob

Level 6 (decision 23) adds decisions 21 and 22 to level 5, kept for the life of the process: a parsed metadata blob
by object ID; a record's parsed content by blob; and a built record answer, a validated excluded record, a decoded
archived folder and a historical record state, each by every input it is computed from. Runs skip projection as
above. Two sets of three runs each, the builder's at load 2.2 and a second at load 3.3: the counts were identical
in both, and every command's output is identical to level 5's on all three fixtures. Session start, 40 starts in
every cell:

| Measure                        | 200 units   | 500 units   | 2,000 units |
| ------------------------------ | ----------- | ----------- | ----------- |
| Level 5, time                  | 0.69–0.72 s | 0.80–0.82 s | 2.53–2.67 s |
| Level 5, record answers built  | 1,019       | 1,619       | 10,619      |
| Level 5, metadata blobs parsed | 2,148       | 2,148       | 24,648      |
| Level 6, time                  | 0.61–0.63 s | 0.72–0.73 s | 1.74–1.90 s |
| Level 6, record answers built  | 406         | 1,006       | 4,006       |
| Level 6, metadata blobs parsed | 177         | 177         | 1,677       |

Level 6's times at 200 and 500 units are the first set's; the second ranged 0.65–1.13 s and 0.78–0.87 s.

- **The reads fit inside 2 s at 2,000 units on this fixture, by 0.1–0.26 s,** which is within the spread these
  runs show.
- **That is not the bar.** The command run is `arc status --session-init` with projection skipped, in one checkout
  with no remote. Decisions 1 and 2 bind `arc agenda session-init` with the pull's local work, at 20 checkouts. No
  prototype ran the agenda, a pull, a fan-out or a write, and no fixture's current unit has a handoff baseline. So
  whether session start holds 2 s at 2,000 units is not shown. What is shown is that its reads take 40 starts at
  every size and 1.7–1.9 s at that one.
- **What still grows.** Session start gains 0.32 ms for each ended unit with a transition record and 0.68 ms for each
  archived unit. It builds two record answers a unit and then serves kept results again 29,560 times at 2,000 units
  against 1,060 at 500 (records, excluded validations, folders and historical states counted together), building each
  result's whole key each time. The 1 s commands, which ask once, gain 0.2–0.25 ms a unit: 0.71–0.85 s at 2,000 units
  against 0.39–0.42 s at 200, where level 5 took 0.73–0.84 s. A listing decoded once a snapshot and handed to each
  asker, in place of answers rebuilt record by record, is where a build finds the difference. The 1.2–1.4 s projected
  for that stays a projection.
- **The change window's walk is cheap.** With projection on, a first `arc status` in the 2,000-unit checkout took
  113 s against the unswitched build's 22 minutes, kept its lease, and left the next command at 0.74 s and 31
  starts. Under a profiler `recordWindowStates` took 5 s where it had taken 1,020 s: 1,676 metadata blobs parsed
  and 544,140 parses served again. It still asks for every record at every revision; each ask now costs little.
- **A long catch-up is still long.** What remains of the 113 s is the refresh laying 1,500 changed archived units.
  The profiled run (161 s, at load 5–18) made 3,753 Git starts (2,201 `log`, 1,508 `config`), waited 53 s on Git,
  and scanned the archive for each read (`enumerateRefTrees` 16 s, `archiveOwnerTrees` 7 s, `readArchivedRecord`
  5 s). The process peaked at 574 MB.

What a real design has to answer, from building it:

- The holder. The prototype's maps live as long as the process and are never dropped, which A rules out, and a
  long window keeps a great deal (the 574 MB above).
- A kept record answer is right only while its key names everything `checkRecord` reads: the blob, the full
  reference, the kind's parser and projection, the metadata, the stored path, the conflict references, the
  placement and the decode options. Parsed content keyed by its blob alone, with a listing reused whole, has no
  such list to keep complete.
- Shared results have to be immutable. The prototype froze them, and three write paths that edit parsed metadata
  then needed their own copy.
- A custom record parser whose result is not plain data cannot have it shared.
- A long CPU section holds up the projection lease's renewal whatever is kept.

## Where commands would land

### Where session start would land (estimates)

In a checkout holding a current unit, at 20 checkouts and about 200 live records. Every row after the first is an
estimate from one traced run. The prototypes confirm the mechanisms on fixtures; the rows for this repository stay
estimates until the check's fixture can measure them. The table is `arc status --session-init`:
`arc agenda session-init` adds the freshness note's change window (§ The change window), which no row counts.

| Step                                                                         | Starts left | Time      |
| ---------------------------------------------------------------------------- | ----------: | --------- |
| Today, at `a6cb1bece0`                                                       |       1,995 | 22.5 s    |
| After `git-read-reuse`'s phase 1                                             |        ~820 | 10–12 s   |
| One tip capture and one reader for the other store operations (A)            |        ~370 |           |
| History walks read as one batch (D)                                          |        ~275 |           |
| The pull skips refs whose tips match                                         |         ~75 |           |
| One checkout observation for `holders`' callers (19 of the 23 scans)         |         ~56 |           |
| Errand `66d98e09`, outside this unit: no check on a sibling's unmoved `HEAD` |         ~33 | 0.8–1.0 s |

- The last row's time is the 0.2 s floor, about 33 starts, one decode of about 200 units, and the probes' own work.
  The two remote round trips add 0.55 s here, outside the bar as decided.
- One cost this table does not remove: matching each alias candidate against the lookup capture
  (`lookupCapturedRefTrees`) took 1.3 s in process for about 820 candidates, and batching the listing does not change
  it. Whether `lookupSlugs` matches through a name index built once is `git-read-reuse`'s build, measured at its
  landing; if it does not, the name index is the first read sized by need here.

### Where the 1 s commands would land (estimates)

Starts are from the settled traces above; `git-read-reuse` takes nothing off these commands. The time column is an
estimate, not a measurement: each command's time today past the CLI's 0.2 s start, divided by its starts (14 ms a
start for `arc inbox`, 22–25 ms for the others), applied to the starts left. It assumes in-process work falls with
the starts. The first prototype could not test that: its fixtures have one checkout and no dependency edges, so
these loops do not run there (its counts fell from 28 to 22, 47 to 34 and 37 to 24 starts for
`arc status --project`, `arc status` and `arc locus`). The check's fixture measures these.

| Command                | Today          | A   | Identity by composition | Notes code gone | Left | Estimated | Bar |
| ---------------------- | -------------- | --: | ----------------------: | --------------: | ---: | --------- | --- |
| `arc inbox personal`   | 19, 0.47 s     |  −4 |                      −3 |               — |   12 | 0.4 s     | 1 s |
| `arc status --json`    | 44, 1.16 s     | −16 |                      −1 |              −7 |   20 | 0.6 s     | 1 s |
| `arc status --project` | 86, 2.1–2.2 s  | −68 |                       — |               — |   18 | 0.6 s     | 1 s |
| `arc locus`            | 112, 2.9–4.1 s | −79 |                     −18 |               — |   15 | 0.6 s     | 1 s |

Column A is one tip listing and one reader for the command. The tracked-state checks, six or eight starts of each
row's remainder, stay as they are (§ Command start and fan-out).

## Unknowns and Assumptions

### Decided

Decided 2026-12-08, 12:08 pm CT ("agreed as recommended"), on this draft's first-pass recommendations:

1. **What the 2 s bar covers.** It is stated for Linux, in a checkout holding a current work unit, at 20 checkouts
   and about 200 live records, with the pull's local work included and real network time excluded. Windows and macOS
   get their own measured bounds, as `projectionPerformanceBounds` already gives the fan-out budget.
2. **Which commands the bar binds.** 2 s for `arc agenda session-init` and `arc status --session-init`; 1 s for
   `arc status`, `arc status --project`, `arc locus` and `arc inbox`.
3. **The go/no-go.** The latency build goes ahead once `git-read-reuse` lands, on session start's measured distance
   from the bar. The store-suite part stays tied to that unit's landing re-measure (decided 2026-12-07).
4. **The boundary: stays one work unit.** The Owner leans to stay whole where viable, and it is viable. The latency
   part is this unit's design and build. The store-suite part is a conditional tail: the ref-update session and
   sync-ref capture reuse, written into the spec or dropped at the re-measure, which arrives before this unit's build
   starts. One review can hold it because the tail shares no file with the latency work (`updateRefTransaction` and
   the sync captures against the read session and the session-start probes) and is reviewed as its own chunk; if the
   re-measure says no, it is dropped and the unit is the latency work alone. A cut returns only if the re-measure
   says build and `56c3c8fa`'s Windows probes show the session needs design beyond its six conditions.

The 12:08 pm message adds a requirement: the bar must hold as a project grows. "A 2s target at 200 records is
reasonable … but a real team with a long running project - we need scalability here."

5. **Scale** (12:14 pm CT: "1 with forward compat seams for 2 later, planned"). This unit takes A and D and proves
   them with the check at two store sizes, today's and ten times it (about 2,000 units), holding the same bar at both
   and failing a change whose starts differ between the sizes. The index (C) is planned later work, and this design
   leaves three seams for it, none of them a mechanism of its own:
    - _Question-shaped reads._ Probes ask the read session to resolve a name, select units by placement or return a
      unit's former names, and never scan the store themselves, so the session may answer from a scan now and from an
      index later.
    - _Validity by tips._ What the session decodes is keyed by the tips it was decoded from, as
      `readCapturedLookupTrees`' capture is, which is the validity rule `query-cache` settled.
    - _The trigger._ The check's two sizes report when cost outgrows the bar, which is `query-cache`'s tripwire.

   Not prepaid: no interface without an implementer, no persisted format, no configuration for the index. Two
   proposals left this unit for their owners and were approved (12:16 pm CT, relayed by `project-manager.ARC`):
   `query-cache` moves from deferred to planned with this unit as its dependency, its inbound `ecd9c8ce` recording
   the tripwire and scale figures; and `git-read-reuse`'s decision record scopes "never across commands" to answers
   a command holds in memory.

6. **The check's enforcement** (12:30 pm CT, "agreed"). Two exact counts block every pull request: Git starts and
   records decoded, each within its bound and equal at the two store sizes. Wall time is enforced where the timing
   suites are calibrated and reported elsewhere; a slowdown that changes neither count is caught there, later.
7. **The override** (same message). The bounds live in one checked-in table, and raising one is an ordinary reviewed
   diff. There is no separate waiver mechanism.
8. **A prototype before the spec** (same message). A throwaway prototype of the read session on session start,
   built in a scratch copy with nothing committed to this unit's branch, replaces § Where session start would land's
   estimates.

Decided 2026-12-08, 1:10 pm CT ("yes, agreed - and yes"), on this draft's shaped leanings:

9. **The session's shape.** A read-only `Store` view over one capture, held by the command and passed to its probes,
   with no change to the `Store` contract. Former names ride on the listed lineage record.
10. **What stays live.** The pull, `revalidateLifecycleRecords` and `deliveryPosition`. The checks that compare two
    reads read the snapshot, since none gates a write at session start.
11. **The check's counted unit and fixture.** "Records decoded" counts record contents parsed. The larger fixture
    keeps live state equal and adds ten times the ended units. Accepted with its stated cost: the live-unit slope
    (about 1 ms a unit) is not guarded.
12. **A second prototype before the spec.** The reads sized by need are prototyped on a 2,000-unit store: a
    throwaway in a scratch copy, run on fixture copies only, as the first was.

Decided 2026-12-08, 2:04 pm CT ("agreed as recommended overall, but yes let's see"), on the choices put at 1:33 pm:

13. **How the check counts.** It runs the built CLI as a person does. Starts come from Git's trace, and records
    decoded and units scanned from a diagnostics channel in the same run, in one e2e test file. Held until the
    2,000-unit figures are in: whether records decoded must be equal at the two store sizes.
14. **Linux time.** A Linux leg in both timing jobs.
15. **The latency build's go/no-go as a number.** It goes ahead unless every bound command is inside the bar at
    `git-read-reuse`'s landing re-measure.
16. **The conditional tail's rule as numbers.** The ref-update session at 10% of starts in two of three files, with
    its probes and unresolved behaviors answered; capture reuse only with it, at a further 5%.
17. **Cross-call sharing for the suites is closed now.** This amends the 2026-12-07 rule, which scheduled or closed
    it on the re-measure's numbers. The figure is still reported.
18. **The ADR dispositions** below.
19. **The inbound dispositions** below, and `session-init-performance`'s stub abandoned, citing this unit.

Decided 2026-12-08, 2:33 pm CT ("yes - agreed, go ahead"), on the second prototype's results:

20. **Session start's user-reference preparation does not re-read its acquired records.** This amends decision 10,
    which kept `revalidateLifecycleRecords` live. It guards no write there; `arc user reconcile-references --apply`
    keeps both of its checks.
21. **Records decoded are bounded at each store size, not equal at both.** This amends decision 6. Starts stay
    equal at both sizes, and each unit is decoded at most once a command. The stated limit: cost still grows with
    ended units, about 0.3 ms each, and `query-cache` is what holds the bar past the size that reaches.
22. **A metadata blob is parsed once a command, by object ID.** It bounds command start's catch-up and the registry
    parse a point read repeats.
23. **A third prototype level before the spec** measures decode-once at 2,000 units, in the scratch clone, on
    fixture copies only.

Decided 2026-12-08, 3:08 pm CT ("I'd agree"), on the freshness note:

24. **Session start's freshness note asks only about the entering unit's records.** The resuming identity's
    personal records leave it too. Before the cutover the note listed the unit's own branch commits
    (`compileHandoffFreshness`); the store port (`08cc7cc793`) made it every change in the project.

Decided 2026-12-08, 3:16 pm CT ("yes, agreed; go ahead"), on the choices put at 3:14 pm:

25. **A unit's session start reports on its own unit.** The stale-worktree sweep with its private roster, the
    orphan-branch sweep, paused work and the user-reference report run only in the primary checkout, and the
    in-flight derivation leaves a unit's checkout with them. Raised at 3:08 pm: "a unit session shouldn't be
    reporting on any other session/unit to begin with IMO; it's noise for the agent and the user both. leave that
    stuff to the primary checkout instead".
26. **Decision 22 amended.** The change window's one parse a blob is the Errand `store-replay-linear`'s. This unit
    keeps the session's own parse, the narrowed note, and a long-idle checkout case in the check.
27. **No fourth prototype.** The check's fixture first measures the whole command at 2,000 units. If the build
    misses 2 s there, the larger size's time bound is set at what the fixture measures and reported as
    `query-cache`'s tripwire, by a design amendment, while both counts still block. This amends decision 5's same
    bar at both sizes.
28. **The pull's skip for a ref whose tips match is part of the design.**
29. **What is kept lives in the read session, not the process.** This amends decisions 21 and 22.
30. **The check measures `arc agenda session-init`** with a handoff baseline 250 store writes behind, other units'
    writes among them.

Decided 2026-12-08, 3:23 pm CT ("yes", to `project-manager.ARC`, which relayed it):

31. **Decision 24 is built now, as Errand `39a1bb42`,** first on `primary.ARC`'s queue, and no longer waits for
    this unit's build. The same "yes" covered decision 25's parts if they proved small and separable: the
    stale-worktree sweep, the orphan-branch sweep and paused work are captured as `1d0fb77d` and open folded into
    that Errand. The user-reference report stays in this unit's build, as do the rule and its ADR line. This
    unit's check counts both results.

Decided 2026-12-08, 3:51 pm CT ("ok, agreed"), on the design review's first pass and its return to shaping:

32. **The session's lifetime** (amending decision 9). It opens when the pull resolves, where the locus frame's read
    already waits. Only an event that can move `refs/arc/` or `refs/replace/` ends it: the command's own store
    write or a fetch from the store's remote. Delivery's fetch by commit ID is not one, as probed. Opening saves
    the session's version once, which is not an ending event.
33. **What the session guarantees and who reads it** (amending decisions 9 and 10). One ref listing, as one store
    operation has today, with every session read resolved from it. Session reads keep their own lookup capture.
    Candidate reads inside session start's locus probe read the snapshot; the review commands' own reads are
    unchanged.
34. **Former names** (amending decision 9). The registry's entry serves only reads that report. Paths that write
    on the answer keep the history walk under their lock. A listed lineage record's shape gains `aliases`. The
    spec shows that no admitted store holds a rename without an entry.
35. **The freshness note's membership** (amending decision 24). The entering unit's records as listed at both ends
    of the interval, and its own cohort record; no sibling's. A record created and removed in between is not
    listed, an accepted limit.
36. **The user-reference slot** (amending decision 25). Present in the primary, and in a unit's checkout for its
    session-context part only. The frame keeps its checkout rows.
37. **What is shared by blob** (amending decision 22). Parsed metadata by blob, with the namespace rule applied at
    each use; parsed content by blob and kind; diagnostics at each use.
38. **What the check counts and asserts** (amending decisions 11, 13, 26 and 30). Counts are taken at the two parse
    functions by blob, and a blob parsed twice through the session fails. The long-idle case measures a first
    command with no warm-up. The session-start case asserts the unit resumed, the pull ran, a known in-unit change
    is in the note and a known other-unit change is not.
39. **Where time fails** (amending decisions 6 and 14). The per-command time cases fail on a median over its bound
    on every platform that has one, and the ten-file fan-out case gains the same assertion.
40. **The pull's skip** (amending decision 28). It applies where the ref has no route. Results differ only where a
    held lock would have refused the pull.
41. **`arc inbox`** (clarifying decision 2). The bar binds all three selectors; the check runs `personal` and one
    work unit's.
42. **The go/no-go** (amending decision 15). It gates the read-session build only. The check is built regardless,
    and this unit takes the six-command measure at `git-read-reuse`'s landing.
43. **The tail's trigger** (amending decision 16). The 10% counts ref transactions after the first in each
    operation.

Confirmed in the same message: decision 31's second half, which rested on a relay; that the bar is stated for one
command on an otherwise idle machine; and that § Scope boundary names the receiver of each item it routes out (the
3:47 pm rule relayed by `project-manager.ARC`).

Decided 2026-12-08, 3:57 pm CT ("yes"), on two items this draft left with no receiving unit:

44. **The tracked-state guard's repeated checks at command start are not this unit's.** Accepted as landing with
    no receiving unit; `project-manager.ARC` has since captured them as the Errand `407e5efd`, to run after
    `git-read-reuse` lands.
45. **The live-unit slope decision 11 leaves unguarded is `query-cache`'s to measure,** and its inbound list holds
    the entry (`f0f5c973`). Until that design lands, `project-manager.ARC` reads the live-unit count at each inbox
    drain and brings `query-cache` forward once it passes half the measured crossing, about 250–300 live units.

Decided 2026-12-08, 4:56 pm CT ("A, agreed"), in the second return to shaping, on former names:

46. **The registry is the record of an ended unit's former names** (amending decisions 9 and 34).
    `lineageFormerSlugs` serves reports and applies alike, and no path walks history for them, so the two cannot
    disagree. A transition record's version (`refRecordVersion`) is extended to cover its owner's entry, so the
    guard an apply already runs catches a change to it. A rename made before the registry kept former names
    (2026-10-19) is not seen; no real project's store predates the 2026-11-30 import.

Decided 2026-12-08, 4:58 pm CT ("bind it, agreed"):

47. **`arc wu reconcile --apply` observes the transition records its plan relied on.** They join the record
    versions its write already carries (`observations`), so a transition record or former name that changes
    between its read and its write refuses the write. The command has had no such guard.

Decided 2026-12-08, 4:59 pm CT ("A - agreed"), on delivery's fetch:

48. **Delivery's fetch of a landed commit takes `--refmap=`** (amending decision 32, and § Scope boundary: this one
    argument in `lib/delivery/git-landing-result.ts` is this unit's). The fetch then writes no ref, so it can
    change no answer the session holds and the session lasts the whole command. Probed on Git 2.55 with a refspec
    whose source is the exact commit ID and with tags on the commit; the spec repeats it on Git for Windows at
    ARC's floor. Options weighed: ending the session at that fetch, and accepting the residue.

Decided 2026-12-08, 5:01 pm CT ("A, agreed"), on publishing the session's version:

49. **Opening the session never depends on publishing its version** (amending decision 32). The version is
    computed from the capture (`buildRefManifest`), and the session tries once to retain it
    (`saveCapturedManifest`). If that fails on a held lock, every read still comes from the capture, and only the
    two consumers that need the version resolvable degrade, as they do today: the freshness note reports itself
    unavailable and the compaction seed records no state version. For the spec: whether the note can still
    resolve the version in the same command when only the ref update failed.

Decided 2026-12-08, 5:02 pm CT ("B, agreed"), on a store directory replaced under a session:

50. **The command restarts its whole report once on a fresh session.** Today each store operation restarts itself
    when the directory it bound is gone (`restartOnVanishedStore`), which a session holding one capture cannot do
    without mixing two locations. So the command opens a fresh session on the new location and runs its probes
    again, the pull included. A second disappearance ends in a typed, recoverable refusal to run the command
    again. Options weighed: that refusal at once, and continuing on what was captured.

Decided 2026-12-08, 5:06 pm CT ("confirmed; no change"), on two statements put with their traces:

51. **One session for the whole command, and reads at another version** (amending decision 33). The command's
    context holds the session; after the pull resolves, the store it hands out is the session's view, for the
    status probes and the agenda's compile alike (`commands/agenda/index.ts` compiles through the same context).
    A read that names another version, such as a list at the handoff version or `store.changes` between two
    versions, resolves from that version's manifest as today, through the session's object reader. So every read
    that names no version resolves from the opening listing.
52. **One key for what is kept and what is counted** (amending decisions 37 and 38). Metadata: the schema-parsed
    value is kept and counted by blob, and `parseRefMetadata`'s namespace rule runs at each use, neither kept nor
    counted. Content: the parser's result is kept and counted by blob and kind, and a read with no parser is a
    decode, not a parse. The check fails when the same key is parsed twice through the session. Failure handling
    and diagnostics stay per use.

Decided 2026-12-08, 5:09 pm CT ("A - agreed"), on the user-reference report in a unit's checkout:

53. **In a unit's checkout the report is derived from the unit's own reconcile** (amending decision 36). It covers
    the unit's session context alone, using what the reconcile already acquired for that unit's records: the
    renames `artifactAliasTransitions` resolved, and the removed and decomposed units in the transition-record
    enumeration (`validateTransitionRecordEnumeration`'s groups by origin). It lists no other unit, another unit's
    conflict cannot fail it, and its `authority` carries only transitions for names the unit's own text mentions
    (the result schema requires the array, of any length). The personal files are reported in the primary.
    Options weighed: no slot at all in a unit's checkout, which leaves a stale name in a session context flagged
    by no report; and the slot as it is.

Decided 2026-12-08, 5:11 pm CT ("A, agreed"), on the check with no build:

54. **The check is the go/no-go** (amending decisions 3, 15 and 42). The check and its fixture are built first.
    The read session and the reads sized by need are built unless the check already passes on the code as it
    stands, at both store sizes. This replaces the six-command measure in this repository. On today's code
    session start takes 842 Git starts at 200 units and 23,351 at 2,000, so the build goes ahead. Options weighed:
    keeping the local measure with a waiver of start equality, and requiring both tests.

Decided 2026-12-08, 5:13 pm CT ("A, agreed; confirmed"), on the check's fixtures:

55. **The larger fixture holds 2,000 units, composed as prototyped** (amending decision 11, whose "ten times the
    ended units" reads as 650). Small: 150 live and 50 abandoned or decomposed. Large: the same 150 live, 350
    abandoned or decomposed, and 1,500 completed units archived over 8 quarters. All growth is in ended units.
    The small fixture holds no completed, archived unit, so those are exercised only at the large size.
56. **The workload both fixtures carry.** The same dependency edges among live units, at least the 60 distinct
    dependency names this repository's `arc status --project` resolved. The current unit's records hold at least
    800 distinct slug-shaped words, some of them former names of live units and some of ended units. The check
    asserts results that appear only if the loops ran: the resolved dependency edges in `arc status --project`'s
    output, and the seeded renames in session start's reconcile result.

Decided 2026-12-08, 5:16 pm CT ("A - agreed"), on the pull's skip:

57. **The skip goes in the shared merge, for every caller** (amending decision 40). `mergeCapturedSyncRef` serves
    the pull, push's pull and the layout copy (`migrate-copy.ts`), and all three take the skip. A skipped ref
    differs from today in three cases, each tested in the spec:
    - a lock held past the wait: today the pull is refused `lock-held`; with the skip it completes;
    - the sync deadline expiring at that ref's lock: today the pull times out there; with the skip it carries on
      to its next Git call or lock, which enforces the same deadline;
    - another process changing the ref between the pull's capture and its lock: today the pull restarts and takes
      the change in; with the skip it ends as if it had finished just before that write, and the next pull takes
      it in. The read session captures after the pull, so it sees that state either way. Push captures its own
      listing after its pull (`capturePushListing`) and retries on a lost race; the spec tests a push whose pull
      skipped a ref that then changed.

    The layout copy passes a no-op lock, so the skip removes only its re-read. Option weighed: an option only
    session start's pull passes.

Decided 2026-12-08, 6:09 pm CT ("agree with your leans"), on the tail's trigger:

58. **What the 10% counts** (amending decision 43). A ref transaction is removable when it follows another in the
    same operation, in the same repository, with no required closure between them (a failed transaction, a
    directory event, the scope's end). One `update-ref --stdin` process serves one repository, and the layout
    migration transacts in two. A transaction outside any operation scope is not removable. The share is removable
    transactions over all Git starts of the file. Capture reuse's further 5% is counted in the same three files by
    the same two-of-three rule.
59. **Counts decide; Windows gates and sizes** (amending decision 16's rule as written in § The conditional tail).
    The trigger is counted on Linux. Both probes must pass on Git for Windows at ARC's floor, or the session is
    dropped. One file's Windows timing is reported beside the count as the expected saving in seconds, and
    changes no decision. Option weighed: an estimated share of Windows time in all three files.

Corrections from the second review loop, approved with its dispositions (2026-12-08, 4:51 pm CT) and folded once
shaping settled:

60. **The live-unit threshold is chosen, not measured** (amending decision 45). The slope of about 1 ms a live
    unit and the crossing at 500–600 come from two `arc status --project` runs under different machine load, on
    fixtures that grew live and ended units together. So 250–300 live units is a precautionary threshold for
    `project-manager.ARC`'s watch, not half a measured crossing. `query-cache`'s measure (its inbound `f0f5c973`)
    replaces it with a live-only measurement.
61. **The check runs all three `arc inbox` selectors** (amending decision 41): `personal`, one work unit's, and
    `project`.
62. **Where decision 5's two approvals stand.** `draft-query-cache.md` now reads planned, depending on
    `cutover-flip` and this unit. `spec-git-read-reuse.md` § 7 still reads "never across commands";
    `notes-git-read-reuse.md` holds the narrowing (12:16 pm CT), and `git-read-reuse` carries it into its ADR when
    it writes it. Until then a reader of that spec sees the earlier limit.

### ADR dispositions (decision 18)

- **The latency bar and its check** (decisions 1, 2, 6, 7, 11, 13, 14 and 21): a new ADR this unit delivers. It
  records the bar and what it covers; that starts must be equal at two store sizes and records decoded bounded at
  each, and that these block; that time is bounded where the timing suites run; that the bounds are a reviewed table
  with no waiver; and what the larger store grows, with its accepted cost.
- **The command-held read session** (decisions 5, 9, 10 and 20 to 22): a new ADR this unit delivers. It records one
  snapshot a command, taken after its writes; what stays live; the reads sized by need, one decode a unit and one
  parse a metadata blob among them; and the three seams left for a later index. Its rejected alternatives are B and
  a backend-held scope; C is recorded as later work.
- **Former names carried on the lineage record:** covered by the read-session ADR, as one of its reads sized by
  need. The added `aliases` on a listed lineage record is also recorded in the cohort record's § Shared contracts.
- **The pull's skip for a ref whose tips match** (decision 28): `none`, a tactical choice inside a pull; decision 57
  states where its results differ.
- **Identity by composition, one supplied checkout observation, and view selection's one capture:** `none`, tactical
  choices obvious from the code.
- **The go/no-go, the boundary, the prototypes, the tail's rule and the closing of cross-call sharing** (decisions
  3, 4, 8, 12, 15 to 17 and 23): `none`, temporary planning choices.
- **What a unit's session start reports, and the freshness note's scope** (decisions 24 and 25): covered by the
  latency-bar ADR, which records the rule that a unit's session reports on its own unit and names the probes it
  moved to the primary.
- **What the check measures at session start** (decision 30): covered by the latency-bar ADR.
- **Where what is kept lives** (decision 29): covered by the read-session ADR.
- **The seam with `store-replay-linear`, no fourth prototype with its fallback, and the note's Errand** (decisions
  26, 27 and 31): `none`, temporary planning choices.
- **The session's lifetime, guarantee and membership, the former-name rule and what is shared by blob** (decisions
  32 to 34 and 37): covered by the read-session ADR.
- **The note's membership, the user-reference slot, what the check counts and asserts, where time fails and the
  inbox selectors** (decisions 35, 36, 38, 39 and 41): covered by the latency-bar ADR.
- **The go/no-go's reach and the tail's trigger** (decisions 42 and 43): `none`, temporary planning choices.
- **The tracked-state checks routed to an Errand, and the watch on live units** (decisions 44, 45 and 60): `none`,
  temporary choices. The first ends when Errand `407e5efd` runs, the second when `query-cache`'s design sets its
  own measure.
- **The registry as the record of former names, and the unit reconcile's guard** (decisions 46 and 47): covered by
  the read-session ADR. The transition record's version covering its owner's registry entry is also recorded in
  the cohort record's § Shared contracts.
- **Delivery's fetch, the session's version, a replaced store directory, one session a command, and the keys**
  (decisions 48 to 52): covered by the read-session ADR.
- **The user-reference report in a unit's checkout, the fixtures and their workload, and the three inbox
  selectors** (decisions 53, 55, 56 and 61): covered by the latency-bar ADR.
- **The check as the go/no-go, and the tail's count and Windows rule** (decisions 54, 58 and 59): `none`, temporary
  planning choices.
- **The pull's skip in the shared merge** (decision 57): `none`, a tactical choice inside the merge. The pull's
  result and refusals keep their shape, and the three cases that differ are ones of timing.
- **Where decision 5's approvals stand** (decision 62): `none`; it records a status and decides nothing.
- **The store-suite tail:** set when the re-measure decides it. If the ref-update session is built, its rule for a
  retained process's configuration is a decision of the kind an ADR records.

### Open

Nothing waits on a decision. Parts of § Design recommended in this draft and not put as their own choice; the
review of this draft is where they are accepted or changed:

- One supplied checkout observation for `holders`' callers, and view selection's one capture (§ Command start and
  fan-out).
- Identity by composition, and decoded results shared frozen (§ The read session).
- The long-idle checkout in the check is left 250 store commits behind, the freshness note's figure.
- The entering unit's session context stays in the user-reference report in a unit's checkout (§ What a unit's
  session start reports).
- The ADR dispositions of decisions 24 to 62.

Shaping, reopened 2026-12-08, 4:51 pm CT ("cutting doesn't solve anything … return to shaping, and let's sort
this out"; the boundary stays one unit, decision 4). The second review loop's findings, by place:

- **Former names:** settled by decision 46, traced first. A unit's former names are kept in three places: its own
  metadata (`formerSlugs`, in the primary's record version, gone once the unit ends: all 19 ended units' history
  refs here end in an empty tree); the registry's `lineageFormerSlugs` (written at every rename since 2026-10-19,
  by the import and at sync; outlives the unit; in no record version); and the unit's history, which
  `readTerminalReferenceAliases` walks and which holds nothing for an imported unit. `lineageCandidates` and
  `decodeRecord`'s owner check already read the registry's entry.
    - `arc user reconcile-references --apply` re-reads its acquired records under its lock
      (`revalidateLifecycleRecords`), transition records among them, so the extended version binds it.
    - `arc wu reconcile --apply` guards only the unit's own records (`acquired.result`); it reads transition
      records and former names outside that set, so nothing binds them today. Decision 47 adds them to the record
      versions its write carries (`observations`).
    - For the spec: a sync between two sides whose transition record is the same blob with different former names
      must still merge without a conflict (`sync-records.ts` compares versions), ending with the union
      `mergeLineageAliases` gives.
- **The read session:** delivery's fetch, settled by decision 48; a refused version read, settled by decision 49; a
  store directory replaced mid-command, settled by decision 50; who holds the view through the agenda, and the parse
  count's key, settled by decisions 51 and 52; the user-reference slot, settled by decision 53.
- **The check:** settled by decisions 54 to 56.
- **The pull's skip:** settled by decision 57.
- **The tail's trigger:** settled by decisions 58 and 59.
- **Corrections:** folded. The live-unit threshold, the inbox selectors and the upstream texts are decisions 60 to 62;
  the two inventories read as examples; the checkout observation is stated for the callers it reaches; the
  projection-skip figure is cut.

For the spec's grounding:

- Former names agree with the history walks where a rename wrote them (`renameLineageOwner`). A sync merges the
  entry (`mergeLineageAliases`, under `mergeSyncMetadata` and the two withdraw paths), and no decompose path
  writes one, since a decompose renames nothing. Not compared: a unit renamed before the registry kept former
  names, which the history walk would still find. Decision 34 makes showing there is none the spec's.
- The delivery fetch's probe (decision 32) repeated on Git for Windows at ARC's floor.

### Unmeasured

- Every figure above is Linux. Hosted Windows and macOS are unmeasured for commands.
- What remains after `git-read-reuse` lands is an estimate from one traced run.
- Any command while other sessions run. Every figure here is one command on a machine otherwise near idle, at the
  load stated beside it, and the check's fixture is one command at a time. The bar is stated for that case. The
  two counts do not move with load, which is why they block; time under concurrent sessions is reported only by
  the projection advisory (`projectionTripwires`).
- `arc agenda session-init` under any prototype level, and the pull, the fan-out and command start at 2,000 units:
  the fixtures have one checkout, no remote and no handoff baseline.
- How the costs grow with checkouts and with the store: `spec-git-read-reuse.md` § 5.5's fixture varies work units
  (20 and 200) and has no checkout-count dimension.

### Inbound dispositions (decision 19)

| Entry      | Outcome | Fold location, or reason                                                                     |
| ---------- | ------- | -------------------------------------------------------------------------------------------- |
| `6721746c` | fold    | Purpose, § The bar and where commands stand, decisions 1 and 2: this draft's charter.        |
| `6f21615c` | fold    | Decision 3 and § The conditional tail: when the build goes ahead.                            |
| `915f593c` | fold    | § Command start and fan-out: view selection captures once.                                   |
| `ebece4b5` | fold    | § Reads within one command, A: the replace-ref and review-lock constraints; no Git memo.     |
| `6fc9f9d9` | fold    | § The pull at session start (its per-ref captures) and § The conditional tail (the rest).    |
| `83957ea2` | fold    | § The read session (identity by composition) and § The conditional tail.                     |
| `7086b310` | fold    | § The conditional tail's rule and § Unmeasured: a Windows figure beside each Linux saving.   |
| `56c3c8fa` | fold    | § The conditional tail: the session, its six conditions, the unresolved behaviors, probes.   |
| `65f7ae1d` | reject  | The epoch outlives a command (§ The conditional tail). Its residual is held, below.          |
| `fcd78bcf` | dismiss | `spec-git-read-reuse.md` § 3.2 commits that unit, now building, to this fix; not yet landed. |
| `83ab318b` | fold    | § Scope boundary: the compaction seed is emitted from session start's own result.            |
| `48147bdd` | dismiss | The stub's pointer to this fold, moved here so the stub could retire; the fold resolves it.  |
| `66d98e09` | errand  | Stays a personal Errand capture (§ Command start and fan-out).                               |

- **`65f7ae1d`'s residual.** The review response port's repeated listings (5.6% of
  `review-status-base-movement`'s starts) are a review-path repeat. No review listing is this unit's: whichever
  the head-bound model keeps is read by that design's commands. Held in `review-orchestration-right-sizing`'s
  inbound list, shaping its § The head-bound model, where `30b7936f` reads each fact once a command.
- **`session-init-performance`'s stub.** Folded whole (§ Scope boundary), so nothing is left for it to plan. Its
  two inbound entries, `83ab318b` and `48147bdd`, moved to this unit's list and are disposed above. The stub is
  abandoned, citing this unit.

## Scope boundary (Won't Do)

Folded in whole: `session-init-performance`. Its one snapshot an invocation is the read session. Its consumers keep
their own authority and failure policy, since each probe reads the session through the `Store` results it reads
today, and a failed capture surfaces in each probe that needed it. Its benchmarks across several worktrees are the
latency check's fixture. Its inbound `83ab318b` is met by the same session: the compaction seed is written by the
pre-compaction hook's own `arc status --session-init --write-compaction-seed` run, from that run's result
(`emitCompactionSeed`, called from `writeSessionCompactionSeed`) and that run's captured state version, so the
seed and the result it is written from share one session.

- Nothing `git-read-reuse` builds: the batched point reads and the two reconcile loops, the Markdown fix's directory
  resolution, the push-URL read, the follow and copy fixtures.
- The freshness note's narrowed window (decision 24) and the three probes decision 25 moves to the primary whose
  gates stand alone (the stale-worktree sweep, the orphan-branch sweep and paused work): Errand `39a1bb42`, with
  `1d0fb77d` folded in, builds them, and this unit's check holds them.
- Nothing personal inbox `7f8cad9b` holds. Its linear replay is the Errand `store-replay-linear`, and its
  projection rebuild (past a threshold or on request) and the lease's renewal through a long replay queue on
  `primary.ARC` right behind it (3:47 pm CT, relayed by `project-manager.ARC`).
- No change to the review commands' own reads: `arc review local prepare`, `attest` and their movement checks.
  `review-orchestration-right-sizing` deletes the Candidate record and holds those measured repeats in scope. A
  Candidate read inside session start's locus probe reads the snapshot (decision 33).
- No answer kept across commands and no persisted cache. That is `query-cache`.
- No raised test time limit. `test-suite-contention-hardening` holds the residue in scope and plans once
  `git-read-reuse` lands, from the timeouts that unit's re-measure shows.
- `session-init-performance`'s notes items stay with `seam-locus`.
- The tracked-state guard's repeated checks at command start: the Errand `407e5efd` (decision 44).
- A guard on cost that grows with live units: `query-cache`, measured as decision 45 says.
- No paid runner: the check runs on what CI already has, or locally.
- The latency bar is a default with an explicit override, not an invariant.

Dependencies: designed on `spec-git-read-reuse.md`; built after `git-read-reuse` lands.

## Continuity

- **Resolved:** the measured baseline and its attribution; the bar, its coverage and the commands it binds; the
  direction (a command-held read session with reads sized by need, an index later); what stays live; the check, its
  counts, fixture, placement and override; the go/no-go and the tail's rule as numbers; the boundary; every inbound
  entry; and, by prototype, that starts become independent of the store's size while decoding still grows with it,
  and that the change window's repeated parse is what the freshness note and a long catch-up pay; and what a
  unit's session start reports.
- **Open:** § Open.
- **Dropped in this consolidation, deliberately:** the sketch of a scope shared across public store calls (two
  shapes, reader lifetime rules, the configuration-write problem), closed by decision 17 and recorded in
  `spec-store-operation-git-access.md`; the estimate of what the reads sized by need would cost at 2,000 units,
  replaced by the second prototype's measurement; names read from tree paths without parsing metadata, which that
  prototype found the archive's rules do not allow; and the widened conflict window of a revalidation that read live
  after a snapshot, which decision 20 removes at session start.
- **Next:** an integrating rewrite so § Design states decisions 46 to 62, then readiness again and the offer of a fresh
  review loop. Both loops' records are in the unit's notes.

---
