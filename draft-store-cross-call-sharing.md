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
- **Readiness:** maturing. Scope, the bar, the direction, the session's shape and membership, the check's
  enforcement and fixture, the scale target and the boundary are decided (§ Decided). What is open is detail: the
  reads sized by need, which a second prototype is measuring, and the items in § Open.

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

| Command                | Starts | Tip listings | Batch readers | `arc.identity` | Tracked-state checks | Other            |
| ---------------------- | -----: | -----------: | ------------: | -------------: | -------------------: | ---------------- |
| `arc inbox personal`   |     19 |            3 |             3 |              4 |                    6 | 3                |
| `arc status --json`    |     44 |            6 |            12 |              2 |                    8 | 16, 7 of them notes |
| `arc status --project` |     86 |           65 |             5 |              1 |                    6 | 9                |
| `arc locus`            |    112 |           26 |            55 |             19 |                    6 | 6                |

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
  (§ What the prototype showed, level 0) and 2.6 s under a profiler on a quiet machine. Most of the starts are
  `readTerminalReferenceAliases`' history walks, one per unit with a rename, abandon or decompose transition, in each
  of two probes; `git-read-reuse` counts them and leaves them.
- **Reads grow even where their starts do not.** `arc status --project` takes the same 25 starts at both sizes and
  0.2 s longer: about 1 ms a unit of decoding. At that slope it passes 1 s at roughly 500–600 units.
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
- View selection's two listings at one version each capture the same snapshot, about 130 ms apiece (inbound
  `915f593c`).
- `6721746c`'s "1.48 s median" is the advisory's recorded nine-sample median (`projectionTripwires`) from writes made
  with more checkouts registered, not a measured write.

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
  hosted Windows (CI run `47789551373`) once the import suites left, and hosted Windows runs the store files at 4–12
  times their Linux time (inbound `7086b310`).

## Alternatives

Decision 5 takes A with D for this unit, leaves C as planned later work and so declines B. Decisions 6 and 7 settle
the check's enforcement and its override. Each subsection below states what is decided and what is still a leaning.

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
    - _An object answer is not stable by its ID alone._ A configured refspec can map a fetched ref into
      `refs/replace/`, so the command's own fetch can change what an object ID reads as (inbound `ebece4b5`).
    - _Membership, by rule (decision 10)._ Session start reports and offers commands; no probe acts on what it read. So
      every probe reads the one snapshot, and what writes or must stay fresh is named in § The read session, shaped.
      A command that then acts (`arc wu reconcile --apply`) reads live under its own checks. Today's probes read at
      different moments across 22 s, so one snapshot is more consistent than what ships, not less.
- **B. Fix each caller (declined by decision 5).** Batch or hoist each repeated read where it sits, as
  `git-read-reuse` does for its two loops. No new concept, but about 90 separate operations remain, each with its own
  listing, reader and decode, and nothing stops the next probe adding another.
- **C. A cache that outlives the command (planned later work, decision 5).** This is `query-cache`'s design: a local
  index keyed by ref tips and checked on read. Its tripwire is "A read path exceeds its latency budget", and
  `git-read-reuse`'s decision record, which says an answer is never reused across commands, now scopes that to answers
  a command holds in memory. Named here as what holds the bar past the size A and D reach; not designed here.
- **D. Reads sized by need (taken with A, decision 5).** A makes a command's starts independent of the store's size
  but still decodes every unit once. D keeps that decode off units the command does not need: resolve a name or select
  by placement from the cheapest evidence (a tip listing, one batched read of metadata blobs, a parse of only the
  fields the question asks), and decode in full only what is returned. The history walks become one batched read or a
  read of the registry's lineage records instead of one walk a unit. D is what makes the bar hold at ten times
  today's store; it does not make cost independent of size, which only C does.

A's fixed floor is the CLI's own start (0.2 s) plus, at session start, the two remote round trips (0.55 s).

### The read session, shaped

Shaped 2026-12-08 against source at `a6cb1bece0`. Decision 9 settles the session's shape and decision 10 what stays
live. The three reads sized by need are leanings until the second prototype reports (decision 12).

**When the snapshot is taken.** Three things write before or around the probes, and the session opens after them:

- The command's start (`startProjection`) can write a checkout's pending edits back to the store
  (`writeBackProjectionFiles`) and queue a fan-out round. This holds for read commands too: one traced
  `arc status --project` ran `commit-tree` and `update-ref` there.
- The pull (`probeStoreUserPull`) fetches and merges, and `withFanOut` wraps `store.pull` in `syncAndNotify`, which
  requests a fan-out round whether or not the pull changed anything.
- In `runSessionInitStatus` the pull starts beside the other eager probes. In store mode none of those reads
  `refs/arc/`: `partialPushMarker` returns a fixed result, and the rest, `retiredSubdirs` among them, read Git
  configuration, files and the code remote. Every probe that reads the store starts after that group resolves.

**What stays live (decision 10).**

- `revalidateLifecycleRecords`, which at session start runs in the user-reference preparation
  (`createStoreUserReferencePrepareContext`), not in the current unit's reconcile, whose prepare path does not call
  it. It keeps `spec-git-read-reuse.md`'s fresh batched read: one listing and one reader. The records it checks were
  acquired from the snapshot, so the window in which another writer's change shows as a version conflict widens from
  one preparation to the time since the snapshot. The conflict is reported with its retry, as today.
- `deliveryPosition`, which reads delivery state through `lib/delivery/local-stores.ts` and not the `Store` contract,
  can `fetch`, and compares observed coordinates for movement. It is a delivery path and outside this unit.
- Reads under a held lock and reads after a write, as § 1 of that spec says. No probe makes either.

**What may read the snapshot although it compares two reads (decision 10).** These checks guard one read against
another taken at a different moment, and none of them gates a write at session start. On one snapshot each passes by
construction:

- `resolveAliases` refuses when a lookup no longer matches the listing it was captured beside, and `capturedLookup`
  (`lib/store/user-reference-targets.ts`) and `terminalAliasRecord` (`lib/user-reference-scratch.ts`) do the same.
- `corroborateMarkerIdentity` and `readWorkUnitLineage` compare a read's reference with its lookup's.
- `validateStoreHuskEvidence` reads current store evidence because the checkout's stamp is untrusted. It compares the
  stamp with the store, not two store reads.

**Evidence and its limit.** In the traced run the only `update-ref` starts are the pull's two, and no probe started
`commit-tree`, `mktree` or `hash-object`. The reconcile probe prepares without applying
(`CurrentWuReconcileSessionOp` omits `apply`), and `runOrphanBranchSweep` returns its `git branch -D` as an offered
action. Per-probe source reads found no `Store` write or `batch` in any probe, and found each offered command
(`arc wu reconcile --apply`, `arc teardown`, `git branch -D`, `arc materialize`, `arc locus release`,
`arc user reconcile-references --apply`) returned as data. Those reads stopped at the `Store` contract and did not
follow every conditional branch, so the spec's own grounding re-checks this list per probe.

**The questions the probes ask.** Five drive the cost of session start and the 1 s commands:

| Question                    | Asked through                                              | Today                                 |
| --------------------------- | ---------------------------------------------------------- | ------------------------------------- |
| Resolve a name              | `store.lookup` by slug, from four callers                  | A capture a call; every tree scanned  |
| Resolve a checkout's claim  | `store.lookup` by claim (`readClaimedWorkUnit`)            | A capture and identity read a call    |
| Select units by placement   | `listLifecycleIndex` with `locations`, eight calls a start | Every unit decoded, then filtered     |
| Former names of ended units | `readTerminalReferenceAliases`, from four callers          | A `store.history` walk a unit         |
| One unit's records          | `acquireLifecycleRecords`, `readMany`                      | Batched by `spec-git-read-reuse.md`   |

The name lookups come from `artifactAliasLookup`, `resolveAliases`, `resolveTerminalAliases` and
`StoreDependencyResolver.resolveName`. A placement listing filters after decoding (`filterListingLocations`). Each
history walk is two `rev-list` starts, and its callers are `storeLineageEnumeration`, `resolveTerminalAliases`,
`terminalPrerequisiteRecord` (paused work) and the scratch plan's `terminalAliasRecord`. The probes' other store
reads are one or two calls each and read the same capture: the Errand and claim listings (`acquireStoreErrands`),
the lineage and project-identity listings, and the personal records. `arc status`'s and `arc inbox`'s reads are not
yet listed against this table.

- **The session is a store view, not a new interface (decision 9).** `lookup` and `list` with a placement filter
  are already questions and not scans, so the session is a read-only `Store` view over one capture that the handler
  passes to its probes where it passes the store today, as `storeAtVersion` already is for one probe. It offers
  `readMany` and `lookupSlugs`. Former names need no new read either (below), so the `Store` contract gains nothing
  here.
- **Sized by need, in three places (leanings).**
    - _Names._ A live unit's current name is in its tree (`meta-<slug>.md` under `refs/arc/work/<uid>`), and an
      archived unit's is its folder name in the quarter's tree. The capture builds one index from those paths and
      from the registry's former names, and parses a unit's metadata only when a lookup matches it. Today
      `captureLookupTrees` reads and parses every `metadata-*.json` in every captured tree, archives included, and a
      slug lookup scans every tree (`preferredNameTrees`).
    - _Placement._ A listing filtered by placement decides from each live unit's metadata and decodes record content
      only for the units it returns. An archived unit's placement is its quarter ref, so no archived metadata is
      parsed for it.
    - _Former names._ The registry's metadata records former names by UID (`lineageFormerSlugs`, written by
      `renameLineageOwner` at every rename of a unit with a UID, and merged at sync), and `lineageCandidates` already
      resolves lineage lookups from it. `decodeRecord` reads the same entry for a lineage record, so a listed
      lineage record can carry its owner's former names as `aliases`, as a work unit's primary record does, and
      `readTerminalReferenceAliases` reads them there with no history walk: 96 starts here, and 200 of the
      prototype's 251 at 200 units. Measured in this repository's store with plain Git: for all 17 ended units the
      history holds no other name and the registry has no entry, so the two agree and the walks return nothing.
      Still to show: a unit renamed and then ended, on a fixture and through each writer of the entry.
- **What this does not yet prove.** One metadata parse costs 0.1–0.5 ms (`parseRefMetadata` took 97 ms at 200 units
  in the level-3 profile, over an unknown number of parses a unit), so parsing every unit's metadata once is 0.2–1 s
  at 2,000 units and cannot be assumed inside a 1 s bar. The three reads above parse live and matched units only and
  read ended units' names from tree paths, which is cheaper but unmeasured at 2,000 units. Decision 5's claim that A
  with D holds the bar at ten times the store is therefore unproven until D is run on a store that size.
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
- **Decoded results are shared frozen.** The prototype cloned each result it handed out; the session returns
  results its callers cannot change, so nothing is copied.

### What the prototype showed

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

### Where session start would land (estimates)

In a checkout holding a current unit, at 20 checkouts and about 200 live records. Every row after the first is an
estimate from one traced run. § What the prototype showed confirms the third row's mechanism on fixtures; the rows
for this repository stay estimates until the check's fixture can measure them.

| Step                                                                        | Starts left | Time      |
| --------------------------------------------------------------------------- | ----------: | --------- |
| Today, at `a6cb1bece0`                                                      |       1,995 | 22.5 s    |
| After `git-read-reuse`'s phase 1                                            |        ~820 | 10–12 s   |
| One tip capture and one reader for the other store operations (A)           |        ~370 |           |
| History walks read as one batch (D)                                         |        ~275 |           |
| The pull skips refs whose tips match                                        |         ~75 |           |
| One `git worktree list` a command; no tracked-state check on unmoved `HEAD` |         ~30 | 0.8–1.0 s |

- The last row's time is the 0.2 s floor, about 30 starts, one decode of about 200 units, and the probes' own work.
  The two remote round trips add 0.55 s here, outside the bar as decided.
- One cost this table does not remove: matching each alias candidate against the lookup capture
  (`lookupCapturedRefTrees`) took 1.3 s in process for about 820 candidates, and batching the listing does not change
  it. Whether `lookupSlugs` matches through a name index built once is `git-read-reuse`'s build, measured at its
  landing; if it does not, the name index is the first read sized by need here.

### Where the 1 s commands would land (estimates)

From the settled traces above. `git-read-reuse` takes nothing off these commands. Time is not estimated: the first
prototype's fixtures have one checkout and no dependency edges, so these loops do not run there (its counts fell
from 28 to 22, 47 to 34 and 37 to 24 starts for `arc status --project`, `arc status` and `arc locus`).

| Command                | Today | One tip listing, one reader (A) | Identity by composition | Notes code gone | Left |
| ---------------------- | ----: | ------------------------------: | ----------------------: | --------------: | ---: |
| `arc inbox personal`   |    19 |                              −4 |                      −3 |               — |   12 |
| `arc status --json`    |    44 |                             −16 |                      −1 |              −7 |   20 |
| `arc status --project` |    86 |                             −68 |                       — |               — |   18 |
| `arc locus`            |   112 |                             −79 |                     −18 |               — |   15 |

One tracked-state check a command, not three, would take four more off each row. It is a candidate, not yet a
leaning: the check is the guard that refuses tracked state, and what may reuse its answer within one command is
not yet read at source.

### The pull at session start

- **Skip the lock and capture for an incoming ref whose tip equals the captured local tip** (leaning), keeping the
  locked re-check for every ref that differs, with inbound `6fc9f9d9`'s rule that each reuse site is confirmed in
  source.
    - _What the locked re-check does today._ Under `withRefLocks`, `mergeCapturedSyncRef` re-reads the live tip and
      returns `restart` when it no longer equals the captured one, then returns unchanged when it equals the incoming
      tip or descends from it (`syncRefIsAncestor`).
    - _What the skip must show._ When the captured local tip already equals the incoming tip, a ref that another
      writer has since advanced still descends from the incoming tip, so the restarted merge would also end
      unchanged. The case to rule out in source is a local rewrite that is not a descendant, and whether anything
      after the merge reads that ref's lock or capture as evidence.
    - _Read at source._ The skip applies only where the incoming ref is its own source (`source === ref`, no
      lifecycle route) and `local.get(ref) === next`. It keeps the endpoint check, which reads both objects through
      the batch reader and starts no process. In that case the unchanged return comes before the quarter checks and
      before `onApplied`, so nothing downstream reads the lock or the capture. If another writer replaces the ref
      with a tip that does not descend from it, the skipped pull reports what a pull finishing just before that
      write would have reported, and the next pull merges it. A ref whose local tip is ahead of the incoming one
      (nine here, each one `merge-base`) keeps the locked path.
    - `spec-storage-ref-hardening.md` left dropping a `readSyncRefs` capture inside a sync call out of its own
      scope; it set no rule against it.
- **Leave the pull as it is and state the bar without it.** Decision 1 counts the pull's local work inside the bar,
  so this stands only if the skip cannot be shown safe.

### Command start and fan-out (leanings)

- **One checkout scan a command.** `scanRegisteredWorktrees` ran `git worktree list` 23 times in the traced session
  start, 14 under `deriveStoreInFlight`'s `holders` and 5 under `readPausedWork`'s. `holders` already serves a
  supplied `CheckoutObservation` without another scan (`lib/locus/lifecycle-ports.ts`), so the command supplies one.
- **View selection captures once (inbound `915f593c`).** `readViewInventory` lists active work units and active
  Errands at one version (`readActiveWorkUnits`, `readActiveErrands`), and each listing captures the same snapshot
  (`listSnapshotRecords`). The two read through one session view, opened for those reads and closed before the
  start's writes. This is the command's session mechanism at a smaller scope, not a second one.
- **Tracked-state checks.** A command checks three times, and the fan-out checks every sibling on every visit
  (7–13 ms each). Whether one answer may serve a command, and whether a sibling whose `HEAD` has not moved may be
  skipped (personal capture `66d98e09`), are not yet read at source.

### The latency check

- **Compose the timing suites (leaning).** The `integration-timing` project (`store-ref-timing.test.ts`,
  `store-ref-projection-timing.test.ts`) already measures medians over repeated samples against per-platform bounds
  from `projectionPerformanceBounds`, on a calibrated runner. Add per-command cases on a fixture with several checkouts
  and a realistic store, one of them holding a current work unit.
- **The fixture exists in outline.** `createProjectionTimingTemplates` builds a store through `fast-import` from
  `ProjectionTimingCounts` (140 backlog, 20 active and 480 archived units over 4 quarters by default), so a store ten
  times the size is the same builder with larger counts, built in seconds, not one command a unit. The projection
  timing test already links twenty real checkouts to it. What it lacks for this check is the history a long-lived
  project has: renamed, abandoned and decomposed units, which drive the history walks.
- **Exact measures block; time is bounded by median (decision 6).** Two measures are exact on any runner: Git starts,
  and records decoded, which the read session can count because every read passes through it. The check fails a
  change that raises either past its bound, or that makes either differ between the two store sizes. Wall time needs
  repeated samples and a per-platform bound, and is enforced where the timing suites are already calibrated.
- **The override is a reviewed change to the bounds (decision 7).** The bounds live in one checked-in table beside
  `projectionPerformanceBounds`. Raising one is a diff a code owner approves by merging it, with no separate waiver
  mechanism.
- **The counter (leaning).** Git's own trace (`GIT_TRACE2_EVENT`) gives an exact count of starts with no shipped
  code, which is all a blocking bound needs. `spec-git-read-reuse.md` § 5.1's counter stays that unit's measurement
  tooling: attribution by caller is for diagnosing a failure, not for failing.
- **The count repeats exactly on a settled checkout.** Measured at `a6cb1bece0` on two fresh copies of each fixture,
  four runs each: the first run took 215 and 845 starts, and every later run 212 and 842. The three extra are the
  projection's first-run set-up (one `config` read and two `check-ignore`). The check counts after one warm-up run.
  The prototype's table counted first runs, so each of its figures includes those three.
- **What "records decoded" counts (decision 11).** A record is decoded when its content is parsed
  (`decodeRecord`), counted there through a test-only port, since `revalidateLifecycleRecords` reads outside the
  session. Metadata blobs parsed are counted apart, as units scanned. Decision 6's equality at two sizes binds starts
  and records decoded. Units scanned is reported at both sizes and held by the time bound.
- **What the larger store grows (decision 11).** The two fixtures hold the same live state: the same checkouts,
  current unit, active and backlog units and personal records. The larger adds ten times the ended units: archived,
  abandoned, decomposed and renamed. That is how a long-running project grows, and it is the case in which a
  command's cost should follow what is active. A command whose answer is every live unit (`arc status --project`)
  is bounded at the live count both fixtures share. Its cost: the live-unit slope measured above (about 1 ms a unit,
  passing 1 s at 500–600 live units) is not exercised, so a project whose live backlog grows that far meets
  `query-cache`'s tripwire unreported. Time at the larger size still reports the ended-unit slope.
- **What the fixture needs beyond the timing builder:**
    - a local remote, so the pull's local work is inside the measure (decision 1), with no network;
    - a current unit whose records are this unit's size (22 KB) or larger, since alias candidates grow with record
      text;
    - renamed, abandoned and decomposed units with their history, a quarter of the store each way as
      `spec-git-read-reuse.md` § 5.5 has them;
    - twenty linked checkouts, as the projection timing test already builds.
- **Where the counts block (leaning).** One declared check at the merge gate, not `ci_only`, so the local merge
  gate and hosted CI both run it; its counts do not depend on the machine. It is requested by id at increment
  boundaries for earlier feedback. Its inputs are the CLI's source, the fixture builder and the bounds table. Where
  Linux wall time is enforced is not yet traced: the timing files are `store-ref-*`, which the `test:store` check
  selects by reach, and CI's `portability-timing` job runs them on Windows and macOS on dispatch and schedule.
- **Bounds.** Each bound is set from the fixture once the build lands: the measured count, with no margin, for
  starts and for records decoded, and a median bound for time, set as the timing suites set theirs. The draft fixes
  the rule, not the numbers.

### Sharing across store calls (the first charter)

- _Approach:_ Two shapes to weigh. A backend-instance-owned scope needs no caller change and so reaches the store
  suites; a caller-held scope through a contract handle reaches only callers that adopt it. Either supplies the scope
  through the spec's composition rule (§ 3.3: the coordinator opens a scope only when the context carries none) and
  inherits its maintenance rule (§ 5: a scope yields to maintenance on its instance and never blocks it). Objects and
  listed trees are addressed by object ID and need only the spec's lifetime rules: readers close before a `fetch`,
  `maintenance` or `gc`, at a rename or removal of a store directory, before a nested public call, and at a restart;
  objects keep each site's lock rule, a reader crossing a lock only where the locked work re-checks the tips it builds
  on; and a missing answer through a separate store checks the store directory without a process, repeating the read
  without the reader when the directory is gone (§ 4.8). Tips are already shareable across calls through `version()`
  and `asOf`. Configuration is the real design: notice another process's configuration write between calls (Git
  writes configuration by lockfile rename; includes, conditional includes and environment-supplied configuration
  complicate any check), and keep the spec's lock rule (under a lock, only answers read since the newest held lock
  was taken are served) and its invariant that push admission re-reads designation and transport under the
  comparison lock (§ 7.4). A long-lived reader must also never keep a finished command alive.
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
- _Decision point:_ at `git-read-reuse`'s landing re-measure, withdraw's cross-call configuration repeats are measured
  with public-call and lock boundaries, and this part is scheduled or closed on the numbers (decided 2026-12-07,
  12:11 pm CT). The same decision covers one `update-ref --stdin` process per store operation, moved here from
  `git-read-reuse` (2026-12-07, 12:33 pm CT); its conditions, unresolved behaviors and probes are inbound `56c3c8fa`.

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

### ADR dispositions

- **The latency bar and its check** (decisions 1, 2, 6, 7 and 11): a new ADR this unit delivers. It records the bar
  and what it covers, that exact counts at two store sizes block and time is bounded where it is calibrated, that
  the bounds are a reviewed table with no waiver, and what the larger store grows with its accepted cost.
- **The command-held read session** (decisions 5, 9 and 10): a new ADR this unit delivers. It records one snapshot a
  command taken after its writes, what stays live, reads sized by need, and the three seams left for a later index.
  Its rejected alternatives are B and a backend-held scope; C is recorded as later work.
- **Former names carried on the lineage record:** covered by the read-session ADR, as one of its reads sized by
  need. The added `aliases` on a listed lineage record is also recorded in the cohort record's § Shared contracts.
- **The pull's skip for a ref whose tips match:** `none`, a tactical choice inside a pull whose results do not
  change.
- **Identity by composition, one checkout scan a command, and view selection's one capture:** `none`, tactical
  choices obvious from the code.
- **The go/no-go, the boundary and the two prototypes** (decisions 3, 4, 8 and 12): `none`, temporary planning
  choices.
- **The store-suite tail:** set when the re-measure decides it. If the ref-update session is built, its rule for a
  retained process's configuration is a decision of the kind an ADR records.

### Open

Waiting on the second prototype (decision 12):

- Whether A with the three reads sized by need holds the bar at 2,000 units, and what else grows with ended units.
- Whether `lineageFormerSlugs` gives the history walks' answer for a unit renamed and then ended.

Not yet shaped:

- Where Linux wall time is enforced for the per-command cases.
- Whether a command may check for tracked state once, and the fan-out's per-sibling check (personal capture
  `66d98e09`).
- The store-suite tail's text.

### Unmeasured

- Every figure above is Linux. Hosted Windows and macOS are unmeasured for commands.
- What remains after `git-read-reuse` lands is an estimate from one traced run.
- How the costs grow with checkouts and with the store: `spec-git-read-reuse.md` § 5.5's fixture varies work units
  (20 and 200) and has no checkout-count dimension.
- Which review listings outlive `review-orchestration-right-sizing`'s cut (inbound `65f7ae1d`).

### Inbound entries, leaning dispositions

Decided at the planning pass over the inbound list, not here.

| Entry      | Leaning                                                                                           |
| ---------- | ------------------------------------------------------------------------------------------------- |
| `6721746c` | Fold: it is this draft's charter.                                                                 |
| `6f21615c` | Fold: timing and the go/no-go, restated per part under decision 3.                                |
| `915f593c` | Fold into the read session: one capture for listings at one version.                              |
| `ebece4b5` | Fold: the read session is the command-scoped memo, under its replace-ref and review-lock rules.   |
| `6fc9f9d9` | Fold: the pull's per-ref captures are a command-latency item; the rest stays with the first part. |
| `83957ea2` | Fold as a measurement: per-command `arc.identity` and listing repeats at the re-measure.          |
| `7086b310` | Fold as a measurement duty: a Windows figure beside each Linux saving.                            |
| `56c3c8fa` | Stays with the first charter's decision; follows decision 4.                                      |
| `65f7ae1d` | Open until right-sizing's design says what outlives its cut.                                      |
| `fcd78bcf` | Check against `spec-git-read-reuse.md` § 3.2, which takes the push URL; close if met.             |
| `83ab318b` | In `session-init-performance`'s list: the compaction seed reads through the same session.         |

## Scope boundary (Won't Do)

- Nothing `git-read-reuse` builds: the batched point reads and the two reconcile loops, the Markdown fix's directory
  resolution, the push-URL read, the follow and copy fixtures.
- No sharing on the review and Candidate paths: `arc review local prepare`, `attest`, the Candidate readers and
  movement checks. `review-orchestration-right-sizing` deletes the Candidate record and holds those measured repeats.
- No answer kept across commands and no persisted cache. That is `query-cache`.
- No raised test time limit. `test-suite-contention-hardening` holds the residue.
- `session-init-performance`'s notes items stay with `seam-locus`.
- No paid runner: the check runs on what CI already has, or locally.
- The latency bar is a default with an explicit override, not an invariant.

Dependencies: designed on `spec-git-read-reuse.md`; built after `git-read-reuse` lands.

## Continuity

- **Resolved:** the measured baseline and its attribution; that session start stays over the bar after
  `git-read-reuse`; that half its cost is in-process decoding; that the pull takes a lock and a capture per ref; that
  cost grows with every unit recorded; the bar's coverage, the go/no-go, that the unit stays whole, the scale target
  with its seams for a later index, the check's enforcement and override; and, by prototype, that one tip listing and
  one reader remove the starts they were expected to while decoding still grows with the store.
- **Open:** § Open.
- **Next:** read the second prototype's report into § What the prototype showed; then the items under "Not yet
  shaped"; then the planning pass over the inbound list.

---
