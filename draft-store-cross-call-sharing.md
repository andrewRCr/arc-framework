# Draft: Store Cross-Call Sharing

- **Origin:** [internal] — split out of `store-operation-git-access` at its draft-design (2026-10-29), and minted at the
  2026-10-30 housekeep drain from the `USER-INBOX § Work Unit` capture of that split. Re-chartered 2026-12-08: this unit
  owns ARC's command speed and folds in `session-init-performance` (inbound `6721746c`).
- **Purpose:** Keep ARC's commands inside a stated latency bar. Share what one command reads from the store across its
  store calls, and add a check that fails when a command gets slower. The sharing across ref-store calls this unit was
  minted for (Git configuration answers, object readers, a ref-update session) is its second part, decided at
  `git-read-reuse`'s landing re-measure.
- **Commitment:** planned, P2, Heavy: a command-wide read session with its freshness rules, and a latency check that
  holds on shared runners, are design to author, composed from shipped parts. Depends on `store-operation-git-access`
  (landed); designed on `spec-git-read-reuse.md`.
- **Readiness:** formalization-ready, approved 2026-12-09. Two review loops each ended in a return to shaping, and every
  place they reopened is decided. This text states the design as decided, once. `notes-store-cross-call-sharing.md`
  holds the 73 decisions in the order and words they were made (1 to 63 in one chain, 64 to 73 in the third loop's
  record), the prototype evidence, the measurement tables and both loops' records. A third loop's four passes and four
  fix-check rounds (2026-12-08 and 09) were settled by corrections and cuts in place.

---

## Problem / Motivation

### The bar and where commands stand

The bar (inbound `6721746c`): session start at most 2 s, other read commands at most 1 s, and a write's projection
fan-out within its 750 ms budget (`tenFileFanOut` in `projectionPerformanceBounds`, which is Linux's row: the same
function gives Windows 6,000 ms and macOS 2,800 ms). Nothing fails today when a command gets slower.

Measured 2026-12-08 at `a6cb1bece0` with the built CLI: wall time over two or three runs, and Git processes counted from
Git's own trace (`GIT_TRACE2_EVENT`, top-level processes). Linux, Git 2.55.0, 20 registered checkouts, 448 refs under
`refs/arc/`. Load average was 0.6–2.4 for the first six rows of the first column and 4.7–6.8 for the rest.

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
- The work-unit column grows with the current unit's own records. Timed again at 2:57 pm CT in this checkout, after this
  unit's records had grown from 22 KB to 86 KB: `arc status --session-init` 29–34 s and `arc agenda session-init` 62–66
  s. The agenda's extra 32 s is its note of state changes since the handoff (§ The change window).

### Where the cost is

One CPU profile of `arc status --session-init --json` in this unit's checkout (21.2 s, 1,993 Git starts): 6.0 s inside
Node's `spawn`, which blocks while it starts a process; 5.5 s waiting for Git; and 9.6 s of the CLI's own work, most of
it decoding what Git returned (`decodeArchiveFolder`, `parseRefMetadata`, `lookupCapturedRefTrees`' matching, schema
parsing). So process starts are about half the cost and decoding the same captures again is the other half. A design
that only removes Git processes leaves the decoding. The notes hold the tables by caller and by probe.

- **The largest callers.** 819 starts are tip listings under `artifactAliasTransitions`, one lookup an alias candidate.
  353 are `revalidateLifecycleRecords`, one read an acquired record. 222 are the pull's own. 96 are
  `readTerminalReferenceAliases`' history walks. About 455 are a tip listing and a `cat-file --batch` reader for each of
  about 90 other store operations, each its own `withRefOperation`.
- **What `git-read-reuse` takes.** Its phase 1 batches the first two: about 1,170 of the 1,995 starts. What remains,
  estimated from this one traced run, is about 820 starts and 10 s or more in a work-unit checkout, so session start
  stays several times over 2 s after that unit lands.
- **Repeated whole-store reads.** `listLifecycleIndex` runs eight times in one session start, each run with its own tip
  listing and decode. Fourteen `readClaimedWorkUnit` lookups run, each with its own tip listing.
- **The pull is not a read.** `mergeRefSets` calls `mergeCapturedSyncRef` for every incoming ref, and each call takes
  `withRefLocks` and a `readSyncRefs` capture before it finds the ref unchanged: one lock and one capture a ref, 197
  here.
- **Two remote round trips are a fixed 0.55 s:** the pull's `fetch` and the code remote's `ls-remote --heads` under
  `readRemoteHeadSnapshot`.
- **The 1 s commands are the same shape at a smaller size:** one store operation an item, each with its own listing,
  reader and identity read. 60 of `arc status --project`'s 86 starts are tip listings under
  `StoreDependencyResolver.resolveName`, one lookup a dependency name. `arc locus` makes 14 `readClaimedWorkUnit`
  lookups and resolves `arc.identity` 19 times. Every command checks for tracked state more than once
  (`findTrackedStateRoots`, two starts each).
- **A command start that finds pending edits is slower.** The first `arc status --project` after an edit to a projected
  file wrote the edit back and ran a fan-out: 137 starts and 3.1 s against 86 and 2.2 s.

### Growth with the store

`git-read-reuse`'s session-start fixtures (its § 5.5: one checkout, no remote, 20 and 200 work units, a quarter renamed
and a quarter abandoned or decomposed), timed at `a6cb1bece0`:

| Command                            | 20 units          | 200 units             |
| ---------------------------------- | ----------------- | --------------------- |
| `arc status --session-init --json` | 1.1 s, 212 starts | 3.7–5.2 s, 842 starts |
| `arc status --project --json`      | 0.43 s, 25        | 0.62–0.66 s, 25       |
| `arc status --json`                | 0.50 s, 44        | 0.60–0.67 s, 44       |
| `arc locus`                        | 0.50 s, 34        | 0.57–0.61 s, 34       |

- **Session start grows with every unit the project has ever had.** On fixtures of 500 and 2,000 units, each ended unit
  with a transition record costs today's session start about ten Git starts and 30 ms, and 2,000 units took 22 minutes
  (23,351 starts).
- **Reads grow even where their starts do not.** `arc status --project` takes the same 25 starts at both sizes and 0.2 s
  longer. That reads as about 1 ms a unit, passing 1 s at 500–600 units, but both figures are estimates: the two runs
  were under different load, and the fixtures grew live and ended units together.
- **A cost model,** from CPU profiles on a quiet machine: a fixed 0.2 s to load the CLI; 1 ms a Git start in Node's
  `spawn` on the fixture and 3 ms in this repository; and 0.25–0.5 ms a unit each time a listing is decoded in full
  (`listCapturedRecords`, `decodeCapturedRef`). One full decode of 2,000 units is therefore 0.5–1 s, most of a 1 s bar.
- So a bar stated at one store size hides the slope. A project that keeps its history needs a command's cost to follow
  what is active (the current unit, open checkouts, the person's own references), not everything recorded.

### The change window

`store.changes` answers what changed between two store versions. For each ref that moved, `collectChangeEvents` gathers
every record the ref held at any revision in the window (`changeWindowReferences`), and `recordWindowStates` then calls
`historicalState` for each of those records at each revision. Each call parses that revision's metadata again
(`stateMetadata`, `parseRefMetadata`), so a window costs revisions times records parses. Three callers reach it on the
bar's paths:

- **Session start's freshness note.** `compileStateFreshness`, under `arc agenda session-init`, asks for every change in
  the project since the meta's `State at Handoff`. With 244 changes after the handoff it cost the 32 s above, and it
  rises with every store write by any session until the unit's next handoff.
- **Command start's catch-up.** `refreshProjectionRoot` asks for the changes since the checkout's projection was last
  laid. On the 2,000-unit fixture, whose checkout was 1,500 store commits behind, 1,020 s of the 22-minute run were this
  walk, and the projection's lease expired under it.
- **The fan-out.** `changesUnreachable` asks for the window from each sibling's projected state to the round's version.

The catch-up case is personal inbox capture `7f8cad9b`. Its first part, a linear replay, is the Errand
`store-replay-linear` on `primary.ARC`'s queue.

### Write fan-out

- After the `write-fan-out-attribution` Errand's fix (`5e1de017f7`, #1475), a one-record save's fan-out measured 254–309
  ms, inside the 750 ms bar.
- What is left grows with checkouts: each current sibling costs 20–33 ms, 7–13 ms of it a tracked-state check
  (`findTrackedStateRoots`) on every visit. So the write side of the bar is keeping fan-out under 750 ms as current
  checkouts increase, which the latency check measures.
- View selection's two listings at one version (`work-item/meta` and `work-item/record`) each capture the same 177-ref
  snapshot, about 130 ms apiece, as inbound `915f593c` measured them.
- Under sixteen concurrent sessions on 2026-12-08 the projection advisory reported fan-out medians of 959 ms to 2,714
  ms. The cause is not separated, and the bar is stated for one command on an otherwise idle machine.

### Store-suite cost (this unit's first charter)

- `store-operation-git-access` gives every public store call one operation scope. What repeats across calls remains: in
  the four sync-heavy store files, `config`, `remote` and `ls-remote --get-url` made 16% of processes and `cat-file` 5%
  under that unit's first prototype (`spec-store-operation-git-access.md` § Prototype evidence).
- Measured 2026-12-07 by `git-read-reuse`: identical configuration and remote reads the shipped per-call scope does not
  already share are 1.5–8.2% of three store files' starts.
- The goal there is a green `main` without raised time limits: about 129 store-suite timeouts a night remained on hosted
  Windows (CI run `47789551373`). Hosted Windows runs the store files at 4–12 times their Linux time (CI runs
  `41168089588`, `41226101032`, `41230108485`); the cause is not measured.

## Alternatives

- **A. One command-held read session (taken).** The command composes its store once with a session that outlives a
  single call: one tip capture, one object reader, and decoded results reused for the command. It answers
  `spec-git-read-reuse.md`'s rejected alternative, a command store that silently remembers its tip capture, by making
  the holder an explicit object and naming what stays live.
- **B. Fix each caller (declined).** Batch or hoist each repeated read where it sits, as `git-read-reuse` does for its
  two loops. No new concept, but about 90 separate operations remain, each with its own listing, reader and decode, and
  nothing stops the next probe adding another.
- **C. A cache that outlives the command (planned later work).** This is `query-cache`'s design: a local index keyed by
  ref tips and checked on read. It is what holds the bar past the size A and D reach, and is not designed here.
- **D. Reads sized by need (taken with A).** A makes a command's starts independent of the store's size but still
  decodes every unit once. D keeps repeated work off units the command does not need: resolve a name from one index,
  select by placement before decoding content, read former names from the registry, and decode or parse each thing once.
  D is what the bar at ten times today's store depends on; whether it holds there is the check's to show. It does not
  make cost independent of size, which only C does (§ What the prototypes showed has the measured growth).

A's fixed floor is the CLI's own start (0.2 s) plus, at session start, the two remote round trips (0.55 s).

## Design

Shaped against source at `a6cb1bece0`. Each part names the decision it rests on (§ Decided).

### The read session

**What it is (D8).** A read-only `Store` view over one capture. The command's context opens it and hands it out wherever
it hands out the store today: session start composes one operational store (`createSessionStatusContext`), passes it to
every store-backed probe, and `commands/agenda/index.ts` compiles the agenda through the same context after
`composeSessionInitStatus`. So one session serves the status probes and the agenda's compile.

- It composes shipped parts. `withRefOperation` already runs inside a supplied `operationScope` instead of opening its
  own. `storeAtVersion` already pins `read` and `list` to one version for the derived-locus probe.
  `readCapturedLookupTrees` already reuses its decoded capture when the tip signature matches.
- The view offers neither `readMany` nor `lookupSlugs` (decision 72): the shared contract says a view that pins reads
  does not, so its callers read item by item through its own `read` and `lookup` (`spec-git-read-reuse.md` § 2.1,
  `cohort-state-storage.md` § Shared contracts). Each such read comes from the session's one capture and its open reader
  and starts no Git process. The `Store` contract gains no method.
- The holder is an explicit object whose lifetime is one command, never module state or an ambient context
  (`spec-git-read-reuse.md` § 1).
- Each bound command holds one. `arc locus`'s probe composes its own store (`runDerivedLocusStateProbe`), and its
  command opens the session on that store. The projection hooks compose theirs (`lib/store/projection/command-hooks.ts`)
  and stay outside it, since they write.
- It is the ref store's. The in-repository backend, which only the `ARC_IN_REPO_STORE` override selects and nothing
  outside the tests sets, offers no batch reads (`spec-git-read-reuse.md` § 2.1), and a command on it reads as today.
- Every probe reads the one snapshot, by rule: session start reports and offers commands, and no probe acts on what it
  read. Today's probes read at different moments across 22 s, so one snapshot is more consistent than what ships, not
  less.
- The session shares store reads only. No memo of Git reads keyed by argument list is built, and a probe that takes a
  review lock reads outside the session (inbound `ebece4b5`).

**When it opens (D9).** Three things write before or around the probes, and the session opens after them:

- The command's start (`startProjection`) can write a checkout's pending edits back to the store
  (`writeBackProjectionFiles`) and queue a fan-out round. This holds for read commands too.
- The pull (`probeStoreUserPull`) fetches and merges, and `withFanOut` wraps `store.pull` in `syncAndNotify`.
- In `runSessionInitStatus` the pull starts beside the other eager probes. One of them reads the store: `baseDistance`
  asks for the locus frame (`getOptionalDerivedFrame`), and that read already waits for the pull
  (`getDerivedLocusStateSnapshot` awaits `getStoreUser`). So the session opens when the pull settles, fulfilled or
  rejected, behind that same wait: that read waits on the pull with its rejection caught (`getStoreUser().catch(() =>
  null)`), since the user slot reports a failed pull and the other probes still read local state.
- A command with no pull opens its session after its start hook.

**What ends it (D9).** Only an event that can move `refs/arc/` or `refs/replace/`: the command's own store write, or a
fetch from the store's remote. The session's own keeper update is neither: the keeper (`refs/arc/tmp/version`) is no
part of the state a version names (`isManifestRef`). Session start makes neither after the pull, so the session lasts to
the command's end.

- `deliveryPosition` fetches one landed commit (`observeGitDeliveryLandingResult`: `git fetch --no-write-fetch-head
  origin <commit>`). With a configured refspec whose source is that exact commit ID, the fetch writes
  `refs/replace/<id>`, and the store's reader honors replacement refs (`batch-read.ts` starts `cat-file` without
  `--no-replace-objects`, which other readers such as `lib/git/copy-key.ts` pass). The fetch therefore takes
  `--refmap=`, which drops the configured mappings. Probed on Git 2.55: with it the fetch wrote no ref under `refs/arc/`
  or `refs/replace/` and still fetched the commit. A remote configured with `tagOpt = --tags` can still have its tags
  updated, which no store read consults.
- That one argument, in `lib/delivery/git-landing-result.ts`, is this unit's. Delivery execution calls the same function
  and gets the same argument.
- That fetch can also start Git's automatic maintenance, and `spec-store-operation-git-access.md` § 4.2 closes a scope's
  readers before any `fetch`, `maintenance` or `gc`. The scope's reset (`RefOperationScope.invoke`) sees only calls
  through its own executors, and `handlers/status.ts` passes delivery its own. So the command binds delivery's executor
  through the session's scope: the session's object reader closes before that fetch and the next read reopens one. The
  capture and what was decoded from it stay.

**Its version (D10).** A listing carries the version it was read at (`asOf`), so today every live listing retains the
version before it returns, as `version()` does: `saveCapturedManifest` writes the manifest's trees, tries the keeper ref
(`refs/arc/tmp/version`) and returns the version, including when a competing checkout's token is the one kept. A held
lock on the keeper refuses that one call (`listBoundRecords` turns `RefGitLockError` into the refusal of the listing
`listCapturedRecords` makes). The session keeps that behaviour call by call, over its captured tips: the first listing
that names no version and reaches retention, or the first `version()` call, retains the version, and the session
remembers the success (a listing refused at its own admission, as by `resolveRefListInput`, retains nothing, as today);
a failed attempt refuses that call as today, and the next such call tries again. A listing that names a version reads
that version's manifest and writes no keeper, as today (`listSnapshotRecords`). So a keeper failure refuses one call, as
today, and what that costs is its caller's policy, as today: `arc inbox` exits with it. The session adds no wider
failure. It is expected only when another command holds the keeper's lock or the reftable's repository-wide lock at that
instant, or a stale lock file is left (`git-lock.ts`). Opening the session makes no attempt. A read that names the
session's own version comes from the capture. Today a refused version makes the locus frame read the live store unpinned
(`readDerivedLocusStateSnapshot`); under the session it no longer does.

**What it guarantees (D11).**

- One ref listing, which is what one store operation has today, and not one committed state: on the files backend a
  listing can show a multi-ref write half-applied (`spec-git-read-reuse.md` § 2.1), and that evidence is reported as it
  is now.
- Every read that names no version resolves from that listing, `lookup`, a read by UID and `history` included, where
  `storeAtVersion` forwards `lookup` and `history` unpinned today.
- A read that names another version, such as a list at the handoff version or `store.changes` between two versions,
  resolves from that version's manifest as it does today, through the session's object reader.
- Session reads keep their own lookup capture. `readCapturedLookupTrees`' module-level map is keyed by tips and not by
  replacement refs, so an entry from before the pull's fetch is not served through the session.
- A Candidate or review-fix read made inside session start's locus probe (`lib/locus/subject-meta.ts`) is a record read
  like any other and reads the snapshot.
- A failed capture surfaces in each probe that needed it, never as an empty or clean result.

**A store directory replaced under it (D12).** Today each store operation restarts itself when the directory it bound is
gone (`restartOnVanishedStore`), which happens when another process migrates the store's layout. A session holding one
capture cannot restart one operation without mixing two locations, and restarting the whole report would need a rule for
what the first attempt's pull had already done. So the command stops: a typed, recoverable refusal that names the moved
store and says to run the command again, which then opens its session on the new location. The stop's trigger is that
the store's selected location is no longer the one the session opened on, in either direction. A session on the default
layout has no store directory to miss (`storeDirectoryVanished` returns false for a binding with no `gitDir`), so a
missing directory cannot be the only test. The change is detected at the latest before the session retains a version,
the one thing a session writes: `saveCapturedManifest` writes into the repository it is bound to, and a version retained
in the location the store left is a token the new location may not resolve. How the session detects the change is for
the spec. The location changes when another process migrates the store's layout or places a store at its first write
(`writeRefRepository`), each a rare, one-time operation, so the stop is expected rarely, and it costs one rerun of the
command. What it leaves is today's, and the session adds no case of it, since it retains as `version()` does (D10): an
exported version that the refs a layout move captures at its start (`buildLayoutMove`) do not hold may not resolve after
the move, and a later read at it is refused. A read outside a session keeps today's restart.

**What stays live (D13).**

- The pull, and the command start's write-back before it.
- `deliveryPosition`, which reads delivery state through `lib/delivery/local-stores.ts` and not the `Store` contract,
  and compares observed coordinates for movement. Apart from the fetch's argument it is outside this unit.
- Reads under a held lock and reads after a write, as `spec-git-read-reuse.md` § 1 says. No session-start probe makes
  either.
- `revalidateLifecycleRecords`, wherever a write follows it. Session start is not such a place: its user-reference
  preparation (`createStoreUserReferencePrepareContext`) re-reads every acquired record today although session start
  writes nothing from it, and stops doing so. `arc user reconcile-references --apply` keeps that check and its second,
  under its lock (`runPreparedUserReferenceReconcile`).
- A command that acts on what it read (`arc wu reconcile --apply`) reads live under its own checks.

**Checks that compare two reads read the snapshot (D13).** They guard one read against another taken at a different
moment, and none gates a write at session start, so on one snapshot none can fail on a race: `resolveAliases`,
`capturedLookup` (`lib/store/user-reference-targets.ts`) and `terminalAliasRecord` (`lib/user-reference-scratch.ts`)
refuse when a lookup no longer matches the listing it was captured beside; `corroborateMarkerIdentity` and
`readWorkUnitLineage` compare a read's reference with its lookup's. Each keeps its other refusals: `capturedLookup`
still refuses a name that a record outside its listing now holds. `validateStoreHuskEvidence` compares a checkout's
stamp with the store, not two store reads.

**Evidence that no probe writes, and its limit.** In the traced run the only `update-ref` starts are the pull's two, and
no probe started `commit-tree`, `mktree` or `hash-object`. The reconcile probe prepares without applying
(`CurrentWuReconcileSessionOp` omits `apply`). Per-probe source reads found no `Store` write or `batch` in any probe,
and found offered commands returned as data. Examples, not an inventory: `arc wu reconcile --apply`, `arc resume`, `arc
teardown`, `git branch -D`, `arc materialize`, `arc locus release`, `arc user reconcile-references --apply`, `arc pause
--open` and `arc abandon --yes` (`lib/session-init/paused-work.ts`), and `arc rename … --settle-move`
(`lifecycle-residue-sweep.ts`). Those reads stopped at the `Store` contract and did not follow every conditional branch.

**Identity by composition.** `createDefaultStorePorts` already takes a resolved identity, and session start supplies it.
`arc locus`'s probe composes its store without the identity it holds, so the ref backend resolved it again in each
operation (`withOperationIdentity`): 19 `config` reads in one run. Each bound command composes its store with its
resolved identity. No configuration answer is shared beyond one operation.

**Decoded results are shared frozen.** A kept record, its parsed metadata and an archived folder's data are frozen
recursively at first decode, as the third prototype measured them, so no caller can change what the next one reads
(`StoreRecord`'s own types are not read-only). Nothing is copied but the raw path bytes a folder keeps for an entry with
an invalid name (`rawPath`): a byte array cannot be frozen, so those stay private to the session and are copied when
returned, as the prototype did. A kind whose parser result is not value-like is not kept: `RecordParser` returns
`unknown`, so a map, a set, an accessor or a cycle is possible. Its content is parsed for each read, and the check's
table names it as exempt from the same-key rule. A write path does not read through the session, so a kept result does
not reach the three paths that edit parsed metadata (`capturedGroupMetadata`, `preserveSiblingLineage`,
`withdrawComposedMetadata`).

### Reads sized by need

Five questions drive the cost of session start and the 1 s commands:

| Question                    | Asked through                                              | Today                                |
| --------------------------- | ---------------------------------------------------------- | ------------------------------------ |
| Resolve a name              | `store.lookup` by slug, from several callers               | A capture a call; every tree scanned |
| Resolve a checkout's claim  | `store.lookup` by claim (`readClaimedWorkUnit`)            | A capture and identity read a call   |
| Select units by placement   | `listLifecycleIndex` with `locations`, eight calls a start | Every unit decoded, then filtered    |
| Former names of ended units | `readTerminalReferenceAliases`, from four callers          | A `store.history` walk a unit        |
| One unit's records          | `acquireLifecycleRecords`, `readMany`                      | Batched by `spec-git-read-reuse.md`  |

- **Names (D14).** The session's lookup capture builds one index from each current and former slug to the trees that can
  answer it, and a slug lookup consults it instead of scanning every tree (`preferredNameTrees`). The capture still
  parses every `metadata-*.json` (`captureLookupTrees`), archives included: choosing an owner's latest valid archived
  folder, diagnosing a malformed later one and refusing on an unreadable one each need every folder's parsed metadata
  (`captureArchivedFolders`, `latestArchivedFolders`, `lookupSkippedRefusal`).
- **Placement (D14).** A listing filtered by placement decides from each unit's metadata before it decodes content and
  returns only the units it selects, where `filterListingLocations` filters after decoding today. To keep every listing
  diagnostic, an excluded record's content is still validated.
- **Former names:** § Former names.
- **One decode a unit a command (D15).** A decoded record, a validated excluded record and a decoded archived folder are
  each kept for the session and served to every listing that asks for the same one. What is kept is the decode, as the
  third prototype built it: each call still acquires its trees and blobs through the reader, so a read whose object has
  gone missing fails as it does today, also after the reader reopens (`spec-git-read-reuse.md` § 1: a later read of the
  object's content still fails). The second prototype decoded each archived unit six times at session start, once a
  listing.
- **One parse a blob a command (D15).** Metadata: the schema-parsed value is kept by blob, and `parseRefMetadata`'s
  namespace slug rule runs at each use. Content: the parser's result is kept by blob and record kind, since
  `readRefContent` picks the parser and the byte-order-mark rule by kind; a read with no parser
  (`historicalRecordState`) is a decode, not a parse. Failure handling and diagnostics stay with each use. The kept
  metadata parse also serves the point read's registry parse (`readPointMetadata` parses the registry's whole metadata
  for each read of a transition record today).
- **Kept in the session (D15).** Nothing is kept in module state or served across the command's own store write. A
  change window's own parse is the Errand `store-replay-linear`'s, not this unit's.

What this leaves growing with the store: one decode and one metadata parse for every unit a command's listings cover,
and a tip listing that holds one `refs/arc/history/work/` ref for each ended unit. Measured at the third prototype's
level 6: 0.2–0.25 ms an archived unit for a command that asks once, and 0.68 ms for session start. Reading an archived
unit without parsing it needs validation facts kept across commands, tied to its blobs, which is `query-cache`'s index.

### Former names

A unit's former names are kept in three places today:

| Where                                                       | Written                                                                          | Survives the unit ending  | In a record version |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------- | ------------------- |
| The unit's own metadata (`formerSlugs`)                     | every rename                                                                     | No                        | Yes, the primary's  |
| The registry's `lineageFormerSlugs`, by UID                 | every rename since `8c4d6c7cf4` (2026-10-19), the 2026-11-30 import, sync merges | Yes                       | No                  |
| The unit's history, walked (`readTerminalReferenceAliases`) | derived                                                                          | Yes, where history exists | No                  |

The registry and the walk miss different things: the registry lacks a rename made before 2026-10-19, and history holds
nothing for an imported unit. In this repository's store all 19 ended units' history refs end in an empty tree and none
has a former name by the registry. On the 500-unit fixture the two agree for all 350 transition records, 70 of which
have a former name.

- **The registry is the record (D16),** for reports and applies alike, so the two cannot disagree. No path walks history
  for former names. A rename made before the registry kept them is not seen; no real project's store predates the
  import.
- **How a reader gets them.** A listed transition record carries its owner's registry entry as `aliases`, as a work
  unit's primary record carries its own. `decodeRecord` already reads that entry to admit a record whose parsed owner
  name is a former one, and `lineageCandidates` already resolves a lineage lookup from it. `StoreRecordSchema` refuses
  `aliases` on a non-primary record today and is changed to admit them on a transition record.
- **What binds an apply.** A transition record's version (`refRecordVersion`) covers only its own blob, and stays so
  (decision 70): a checkout awaiting cleanup holds that version in its retirement stamp (`readRetiredOrigin`;
  `huskEvidenceMatches` compares it exactly), and sync compares two sides' versions (`sync-records.ts`). So a change to
  a unit's former names or current name alone moves no version a guard compares. That is a stated limit. An apply then
  lands the plan it made, and the next reconcile reads the new names. It needs another session's write or a pull to
  change that registry entry in the seconds an apply runs, so it is expected rarely. Closing it would take a guard that
  compares the registry entry beside the record's version, as an observation already compares a record's conflicts
  beside its version (`checkRecordObservations`), with no change to the version. Capture `85ae5d05` holds that route
  too.
    - `arc user reconcile-references --apply` already re-reads every acquired record under its lock, transition records
      among them (`acquireStoreUserReferenceAuthority` keeps them as its guard set, and
      `runPreparedUserReferenceReconcile` runs `revalidateLifecycleRecords` over it), so their versions are compared
      there, as today. That check runs before the write and not at it: the write carries only the edited inbox records
      (`applyPreparedLifecycleWrite`) and no observation, as today.
    - `arc wu reconcile --apply` guards only the unit's own records (`acquireLifecycleRecords`), and reads transition
      records apart from them (`storeLineageEnumeration`). It guards none of them, as today (D17; decision 71 withdrew
      47's observations). So a transition record its plan read that changes or goes missing in the seconds an apply runs
      is not detected, and the apply lands the edit its plan made from the record as read, or, with nothing to write,
      reports `clean` or `pending` from it (`applyStoreCurrentWuReconcile` then re-reads only the plan's own records);
      the next reconcile plans from the record as it is. That is a stated limit: it needs another session's lifecycle
      change or a pull to land on such a record in that span, so it is expected rarely. Closing it takes a check of
      those records' versions whether or not the apply writes: decision 47's observations on the write
      (`PreparedLifecycleWrite.observations`, checked inside the batch's admission by `checkRecordObservations`) do not
      reach an apply with nothing to write, since a batch needs at least one write (`BatchInputSchema`). Personal Errand
      capture `85ae5d05` holds it, and the project gets the guard when that capture is built.
    - Neither apply is bound against a record that arrives after planning. The personal apply's re-read compares only
      the records its plan read, and the unit apply compares none, so a transition record added afterwards for another
      unit that held the same former name is not detected, and the plan's edit lands where a fresh plan would refuse on
      the ambiguity, as today. It needs another session to end a unit that held the same former name in the seconds
      between an apply's plan and its write, so it is expected rarely. Closing it would take a guard over the transition
      records as a set, which the store's guards, each naming one record (`RecordObservation`), do not give; nothing
      plans one.
    - The personal apply refuses when a transition record its plan read changed or went missing before its re-read
      (`version-conflict`, or the read's own refusal such as `not-found`), as today. That needs a pull or another
      session's lifecycle change to land in the seconds an apply runs, so it is expected rarely. It costs running the
      apply again.
- **The four callers of the walk.** `resolveTerminalAliases` (`lib/store/user-reference-authority.ts`) and
  `storeLineageEnumeration` (`lib/work-unit/store-reconcile-context.ts`) build a map from former name to ended unit, and
  build it from the listed records' `aliases` instead. It is the map `appendHistoryAliases` builds today, from another
  source: keyed by former name, each target the ended unit's own name (the record's owner name), a former name equal to
  that name left out, and targets distinct by name. So a unit renamed away and back and then ended maps only its other
  names, and two ended units that share both names are one target. The scratch plan's `terminalAliasRecord` and paused
  work's `terminalPrerequisiteRecord` reach the walk only after `store.lookup` by lineage origin returns `not-found`;
  that lookup already reads the registry, so their fallback is removed. One case it does not cover: for an origin shaped
  like a stored UID, `lineageCandidates` matches the UID alone and skips former names, so the walk was the only path for
  such a former name. It needs a unit whose slug was a full UUID, which the slug pattern admits (`SLUG_PATTERN`).

### What a unit's session start reports

A unit's session reports on its own unit, and reporting across the project is the primary checkout's (D18).
`runSessionInitStatus`' gates (`commands/status/run.ts`) already hold most project-wide probes to the primary checkout,
a checkout with no unit, or a branch that is gone. What a linked checkout holding a unit still runs, with the morning
trace's starts, and where each goes:

| Probe                                                              | Reports on                             | Today in a unit's checkout    | Decided                         |
| ------------------------------------------------------------------ | -------------------------------------- | ----------------------------- | ------------------------------- |
| `derivedLocusState`, `worktree`, `dirty`, the base and husk probes | This checkout and its branch           | Runs                          | Stays: entering needs it        |
| `user` (the pull)                                                  | The store's currency                   | Runs, 248                     | Stays                           |
| `currentWuReconcile`, `deliveryPosition`, `inboundBackPressure`    | The entering unit                      | Runs, 872 for the first       | Stays                           |
| The freshness note (`compileStateFreshness`)                       | Every change in the project            | Runs under the agenda         | Its unit (D19)                  |
| `cleanupRoster` and `sweep` (`runStaleWorktreeSweep`)              | Stale checkouts of any unit            | Runs on a private roster, 41  | Primary only                    |
| `orphanBranchSweep`                                                | Local branches of any unit             | Runs                          | Primary only                    |
| `pausedWork` (`readPausedWork`)                                    | The identity's paused units            | Runs, 7                       | Primary only                    |
| `deriveStoreInFlight`, `findMarkerlessWorkUnitCheckouts`           | The identity's units and checkouts     | Runs, 19, for `pausedWork`    | Leaves with it                  |
| `errandState`'s Errand listing (`acquireStoreErrands`)             | The project's active Errands           | Runs                          | Stays: the frame lists them too |
| `userReferenceReconcile` and the scratch plan                      | Personal files' references to any unit | Runs when a unit is held, 246 | Primary only (D20)              |
| `roster`, `recovery`, `workUnitState`, `materializableWorkUnits`   | The project                            | Gated off already             | No change                       |
| `inboxState`, `errandSweep`                                        | The identity's inbox                   | Primary only already          | No change                       |

- The rows that move are about 310 of the morning's 1,995 starts, and four of the eight whole-store listings. They are
  also what makes a unit's session start grow with the units a project has ended.
- In a unit's checkout `deriveStoreInFlight` and `findMarkerlessWorkUnitCheckouts` have one consumer, `pausedWork`
  (`createStoreSessionProbes`); `materializableWorkUnits` and Errand discovery, which also use them, are gated to a
  checkout with no unit.
- Entering still reads across units: `derivedLocusState` reads every checkout's claim and the project's Errands, and the
  unit's own reconcile reads the lifecycle inventory (`readLifecycleView`) and every transition record
  (`storeLineageEnumeration`) to resolve the names its records mention. The frame keeps its checkout rows (`roster`),
  which are how entering resolves and are no report line.
- **The freshness note asks about one unit (D19).** `compileStateFreshness` asks `store.changes` about the entering
  unit's records as listed at both ends of the interval, keyed companions and review records included, plus the records
  of the unit's cohort, its document and its conflict records; no sibling's records and no personal records. A record
  created and removed between the two ends is not listed, an accepted limit: it needs another session to create and
  remove one of the unit's records between two of the unit's sessions, and what the note then omits left nothing in the
  unit's current records. Measured by `primary.ARC` on this repository's store, 363 changes after the handoff: 46.0 s
  for the whole project and 147 ms for the unit's references, with the same 22 entries. As landed, with 412 changes
  after the handoff: 50.2 s became 0.24 s, and 0.44 to 0.71 s for a unit in a cohort, about 240 ms of it the read of the
  cohort's name at the end version (`unitOwners`). Personal captures hold two follow-ups: `d1559072`, making that read
  cheaper, and `9245d96a`, the record created and removed inside the window.
- **No user-reference slot in a unit's checkout (D20).** The probe scans the inbox, working memory and scratch folders,
  and adds the entering unit's session context when a unit is named (`acquireSessionContext`). The unit's own reconcile
  already scans that text: `planReferenceReconcile` reads every record of the unit, the whole meta included, and reports
  each renamed or removed unit named in prose. The user-reference scan (`scanProse`) repeats those and adds one case, a
  decomposed unit named in prose, which the reconcile has skipped on purpose since `fd34f0c5be` ("silence terminal
  decomposition prose"). Neither path edits session-context prose. Three more differences are known, and each goes
  unreported in a unit's checkout: some names written between underscores, as italics are, since the reconcile's
  candidate pattern matches on word boundaries and an underscore is a word character (`artifactAliasCandidates`), until
  Errand `2ded3220` fixes the pattern; the rest of any bullet line that begins with a bold `Cohort:` label, which the
  reconcile skips as that field's value (`cohortFieldValueRanges`); and, under the in-repository override, the session
  notes, which that backend keeps in a file the reconcile does not list (`listCurrentWuArtifactPaths` lists the files
  beside the meta). These are the differences known, not a complete list, and decision 63 stands with them. So the
  personal files are reported in the primary, by a form of the probe that takes no unit, whether or not the primary
  holds one, and a linked checkout holding a unit has no slot. Where the probe that identifies the checkout fails, the
  slot follows the published identity, as the three scans moved in #1483 do (decision 69): `runSessionInitStatus`
  publishes `primary` there and runs them (`primaryCheckout`), and the scan runs in that checkout as it does in every
  checkout holding a unit today. It does not take `primaryIdentity`'s stricter gate, which leaves `inboxState` and
  `errandSweep` out on that failure and which the schema cannot derive from what the envelope publishes; that mismatch
  is Errand `ea5e814b`'s. `commands/status/schema.ts` requires the slot today wherever a single unit is held and the
  identity is known.
- **The Errand listing stays in a unit's checkout.** The frame entering needs lists the project's active Errands and the
  identity's claims itself (`readStoreIdentityEvidence` calls `acquireStoreErrands` and `acquireStoreClaims`) and
  carries their diagnostics in its identity discovery. `errandState` makes the same listing
  (`handlers/status/store-session.ts`), so its row does not move.
- Unseen for longer: a stale checkout, an orphan branch, paused work and a stale personal reference, until a session
  opens in the primary.
- Landed ahead of this unit (D7), as #1483 (`9b622b2c03`): the freshness note's narrowed window and the three rows whose
  gates stand alone (the sweep with its private roster, the orphan-branch sweep and paused work), with the envelope's
  required slots for those three. The user-reference row is this unit's.

### The pull's skip

**Skip the lock for an incoming ref whose tip equals the captured local tip, and check the skipped refs in the pull's
next capture (D21).** Under `withRefLocks`, `mergeCapturedSyncRef` re-reads the live tip, returns `restart` when it no
longer equals the captured one, and returns unchanged when it equals the incoming tip or descends from it
(`syncRefIsAncestor`). The skip returns unchanged before the lock when the incoming ref has no route (`options.routes`
holds none for it) and `local.get(ref) === next`. The pull already captures the refs after each merge
(`mergeCapturedRefState` calls `captureMergeRefs` after each of its two `mergeRefSets` calls), and the skipped refs are
checked in that capture: the pull restarts unless each is as its merge left it, as the locked path does for one ref. A
skipped ref has one expected final value: its captured tip, or, where this merge itself changed it, the last value the
merge gave it, absence included. The merge's own writes reach other refs than the one it is merging: its transaction
(`mergeCapturedSyncRef`) commits a routed destination, deletes a route's source and commits each rebuilt archive
quarter.

- It keeps the endpoint check, which reads both objects through the batch reader and starts no process. The unchanged
  return comes before the quarter checks and before `onApplied`, so nothing downstream reads the lock or its re-read as
  evidence.
- A ref whose local tip is ahead of the incoming one keeps the locked path, as does every ref with a route.
  `spec-storage-ref-hardening.md` left dropping a `readSyncRefs` capture inside a sync call out of its own scope and set
  no rule against it.
- It sits in the shared merge, so every caller takes it: the pull (`arc sync` and session start), push's pull before it
  publishes, and each isolated copy `prepareRefCopy` (`migrate-copy.ts`) prepares: the layout move's
  (`buildLayoutMove`), and the remote re-copy (`prepareRemoteReCopy`) that a remote move, a follow and a leave each
  make.
- A skipped ref takes neither the lock's wait nor its re-read, so what today's pull does at that lock it no longer does
  there, and the check moves to the capture after the merge. The consequences known: a held lock neither refuses the
  pull (`lock-held`, `pull.ts`) nor times it out where the deadline cuts the wait short (`bindDeadline`); a restart
  comes after the merge has published the refs after the skipped one, each checked under its own lock as today, and a
  retry that then times out leaves them applied, as a timeout leaves earlier merges today (`pull.ts`); and a ref changed
  and restored within one merge is not seen, below.
- The sync deadline's test at a ref's turn is kept at a skipped ref, as today. The lock is where a ref's turn tests it
  (`bindDeadline`'s lock throws `RefSyncDeadlineError` on entry), so the skip makes the same test in process
  (`refSyncDeadlineExpired`) and refuses the same way.
- A ref that another process changes between the pull's capture and the capture after its merge restarts the pull, as
  today. That capture comes after the merge's last ref, so it covers a longer span than each ref's own lock did; a ref
  that changes after it is the case today's pull has after its lock. The check compares endpoints, so a ref that another
  process changes and then restores to the same tip within one merge is not seen, where a locked turn that fell between
  the two writes would have restarted. The ref then ends where it began. No read the pull makes can witness that, so it
  is a stated limit: the loss is one restart that does not happen, it needs two writes by another process to the same
  ref inside one merge, and closing it would take the lock the skip removes. The restart fires when another process's
  store write or pull lands on a skipped ref while the merge runs. That needs another ARC command, in a checkout of the
  same repository, to write that ref inside the length of one merge, so it is expected rarely. The check adds no Git
  start, since the capture is one the pull takes today, and costs the pull's restart when it fires.
- Each caller reads after the merge as it does today. The read session captures after the pull. Push captures its own
  listing after its pull (`capturePushListing`), and no lock spans its pull and its listing today (`publishRefAttempt`).
  Each copy owns its isolated target, and `prepareRefCopy` passes a no-op lock and returns a capture taken after the
  merge. It supplies its own capture in logical ref names (its `capture`), and the copy's skipped refs are checked in
  that one.

### Command start and fan-out

- **One supplied checkout observation for `holders`' callers.** `scanRegisteredWorktrees` ran `git worktree list` 23
  times in the traced session start, 14 under `deriveStoreInFlight`'s `holders` and 5 under `readPausedWork`'s.
  `holders` already serves a supplied `CheckoutObservation` without another scan (`lib/locus/lifecycle-ports.ts`), so
  the command supplies one to those callers. The other scans call `scanRegisteredWorktrees` directly
  (`resolveBaseCheckoutLocus` in `lib/git/base-branch-sync.ts`, `lib/locus/derived-evidence.ts`, and the fan-out's own
  observation in `lib/store/projection/fan-out.ts`) and keep theirs.
- **View selection's two listings share one capture (inbound `915f593c`).** `readViewInventory` lists active work units
  and active Errands at one version, the anchor it takes from its source (`readActiveWorkUnits`, `readActiveErrands`). A
  full rebuild answers both from the projection's held inventory (`readProjectionInventory`'s source answers `list` from
  its own listings at its own version). An incremental refresh does not: `planOwnerRefresh` passes its raw source as the
  inventory's source, so each listing reaches the store and captures the same snapshot. The requirement is one capture
  for the two, at the anchor they already share. Two things about that anchor do not change: at the start hook it is
  taken after the write-back, which `startUnderLease` runs before the refresh, and in a fan-out it is the round's one
  version, which `runProjectionFanOut` takes once and `refreshTarget` passes to the writer and each sibling. Where the
  shared capture is held is for the spec. The status command's own call (`view-status.ts`) reads through the command's
  session (D8).
- **Tracked-state checks are not this unit's (D7).** The start hook checks once (`registerProjectionHooks`, through
  `findTrackedStateRefusal`), and `selectStore` checks again at the first use of each store a command composes. The
  answer guards against writing store state from a checkout whose `HEAD` still tracks it. Errand `407e5efd` takes the
  repeats.
- **The fan-out's per-sibling check is an Errand (personal capture `66d98e09`).** `visitTarget` runs
  `findTrackedStateRoots` in every current sibling on every visit, so a write passes 750 ms at about 25 current
  checkouts. The capture records the `HEAD` each sibling's last check passed at and repeats the check when it has moved;
  whether that fact can go stale is the Errand's to show, since a replacement ref can change the tree an unchanged
  `HEAD` reads as. This unit's check then holds that Errand's saving.
- **A long catch-up is outside the bar.** At the third prototype's level 6 a 1,500-commit catch-up took 113 s, about 70
  ms for each changed archived unit. That is the case `7f8cad9b`'s rebuild parts answer.

### The latency check

**It is built first (D6).** The check and its fixture come first, and the read session and the reads sized by need are
built against them. The build is not conditional on the check (decision 64): its count bounds are set from the build.

**What blocks, and what is bounded (D22).**

- Git starts: within a bound at each store size, and equal at the two sizes. Counted from Git's own trace
  (`GIT_TRACE2_EVENT`) of the measured run, with no shipped code; `spec-git-read-reuse.md` § 5.1's counter stays that
  unit's tooling for attributing a failure by caller. Measured at `a6cb1bece0` on fresh copies of the 20- and 200-unit
  fixtures, the count repeats exactly after one warm-up run (212 and 842; the first run adds three for the projection's
  first-run set-up).
- Records decoded and metadata blobs parsed: within a bound at each store size, not equal at both, since each unit is
  still decoded once. Counted at the two parse functions (`readRefContent` and `parseRefMetadata`) by the keys the
  session keeps by: metadata by blob, content by blob and kind (D15). The same key parsed twice through the session
  fails the check whatever the total, except for a kind the table names as not kept (§ The read session). The third
  prototype counted record answers built, two a unit from one parse, so its figures are not the check's.
- Wall time: a median over repeated samples against a per-platform bound, where the timing suites run (D24).
- The bounds live in one checked-in table beside `projectionPerformanceBounds`. Raising one is a diff a code owner
  approves by merging it; there is no separate waiver mechanism (D4). Each is set from the fixture once the build lands:
  the measured count with no margin, and a median bound for time set as the timing suites set theirs.

**The two fixtures (D23).** Both hold the same live state: the same twenty linked checkouts, current unit, active and
backlog units, dependency edges and personal records.

| Fixture | Live | Abandoned or decomposed | Completed, archived   | Total |
| ------- | ---- | ----------------------- | --------------------- | ----- |
| Small   | 150  | 50                      | 0                     | 200   |
| Large   | 150  | 350                     | 1,500 over 8 quarters | 2,000 |

- All growth is in ended units, which is how a long-running project grows. The small fixture holds no completed,
  archived unit, so those are exercised only at the large size. The prototypes' starts were identical at 200, 500 and
  2,000 units.
- `createProjectionTimingTemplates` already builds a store through `fast-import` from `ProjectionTimingCounts`, and the
  projection timing test already links twenty real checkouts to it. It writes no renamed, abandoned or decomposed unit
  and no dependency edge, which this fixture adds: renamed live units as `spec-git-read-reuse.md` § 5.5 builds them, and
  60 of the large fixture's abandoned units renamed first.
- A local remote, so the pull's local work is inside the measure, with no network. It is the designated state remote
  (role `push`) and holds the same refs as the checkout: `pullRemote` merges only from that remote
  (`mergePulledRefState`), and a read-role remote would be fetched and merge nothing.
- **The workload both carry.** The same dependency edges among live units, at least the 60 distinct dependency names
  this repository's `arc status --project` resolved. Each is a name that needs a lookup, a former name of a live unit or
  the name of an ended unit, since `resolveStoreProjectDependencies` skips an edge whose name is a live unit's current
  name (`liveNames`). The current unit's records hold at least 800 distinct slug-shaped words, some of them former names
  of live units and some of ended units. Without these a fixture skips both loops the check measures: `arc status
  --project` looks a name up only while walking `dependsOn`, and the reconcile removes duplicate candidates before
  looking them up.
- Each linked checkout is caught up with the store, or the measure is the catch-up. One more checkout is left 250 store
  commits behind and measured apart: its measured run is the first command on a fresh copy, with no warm-up, since a
  warm-up performs the catch-up (`refreshProjectionRoot` advances the index), and the case asserts the projection's
  state before and after. It counts starts and parses; that the replay visits each record once a revision is
  `store-replay-linear`'s own test.
- The current unit's handoff baseline is 250 store writes behind, other units' writes among them, or the freshness
  note's change window is empty.
- The current unit belongs to a cohort, and the cohort's document changes inside the freshness note's window (decision
  73). The note reads the cohort only for a unit that names one (`unitOwners`), and as landed it costs 0.44 to 0.71 s
  for a unit in a cohort against 0.24 s without, so the bound is set on the heavier case.

**How it drives a command (D22).** It runs the built CLI as a person does, in a checkout of the fixture, once to warm up
and once measured. Starts come from Git's trace of that run, so they include the start hook and the projection's work.
The two parse counts come from the same run: the content parse and the metadata parse publish to a Node diagnostics
channel, which does nothing without a subscriber, and the test subscribes by preloading a module into the CLI's process.
No handler is called in-process, and no environment switch is added to shipped code.

**What a measured run must show (D22).** A faster result that skipped the work does not pass. A measured run passes only
when it shows that each part it measures ran to completion: the start hook's projection start, which must end `ready`
(`ProjectionStart`; the hook ignores the result today); the pull and its merge over the remote's refs, in the two
commands that pull; and the command's own work, shown in its output from the records the fixture seeds for it. A part
that reports a skip, a refusal or an unavailable note fails the run. Which observable shows each part is for the spec.

**Commands measured (D2).** `arc agenda session-init` and `arc status --session-init`; `arc status`; `arc status
--project`; `arc locus`; and `arc inbox` by all three selectors: `personal`, one work unit's, which resolves the unit's
primary first (`resolveWorkItemList`), and `project`, which lists the project inbox (`projectList`).

**Where the counts block.** One test file in the e2e tier, the tier for a full CLI invocation in a temporary repository.
CI's `e2e` job (`test:e2e`, at the merge gate and `ci_only`) runs it on every pull request that tier covers, with no new
declared check; `ci.yml` sets which changes skip it. Locally it runs by file at an increment boundary. It fails as a
test does, naming the command, the fixture size, the count and its bound.

**Where time is enforced (D24).**

- The `integration-timing` project (`store-ref-timing.test.ts`, `store-ref-projection-timing.test.ts`) already measures
  medians over repeated samples on a calibrated runner, beside per-platform bounds from `projectionPerformanceBounds`.
  It asserts little: the projection file checks only that each median is a finite number, and the other asserts its
  budgets on Windows alone.
- The per-command time cases join `store-ref-projection-timing.test.ts`, whose fixture they extend. They fail on a
  median over its bound on every platform that has one, and the ten-file fan-out case gains the same assertion.
- Both timing files skip unless `ARC_STORE_BURSTS` is `1`. Two jobs run them, each on Windows and macOS only: `ci.yml`'s
  `portability-timing` and `full-portability.yml`'s `full-portability-timing`. No CI job runs them on Linux: the `store`
  job does not set the variable, and the Linux `portability` job's filename filters (`PORTABILITY_SUITES`) do not name
  them. So the Linux row of `projectionPerformanceBounds` is checked only by a local run. Linux is added to both jobs'
  matrices. A time regression that moves neither count then shows the next night at `main`'s head, on free runners.
  `ci-cross-platform-hardening` plans the portability jobs from 2026-12-09 and is told of the added leg.

**What the check does not guard (D25).** A command whose answer is every live unit (`arc status --project`) is bounded
at the live count both fixtures share, so cost that grows with live units is not exercised. `query-cache` holds that
measure (its inbound `f0f5c973`).

**If the build misses 2 s at 2,000 units (D3).** The larger size's time bound is set at what the fixture measures and
reported by a design amendment, while both counts still block. The amendment attributes the miss first. The part in the
command's reads is `query-cache`'s tripwire. The part in the pull's own work is not, since no index of records reaches
it (`observeSyncEndedTwice`, for one, compares every current folder with every incoming one before the session opens),
and the amendment names where that part goes.

### The conditional tail

`spec-git-read-reuse.md` § 1 holds a reused answer in an object that lives one command or less. The read session reaches
commands. It does not reach the store suites, whose tests call the store one public call at a time. The suites'
remaining levers sit inside one store operation, so that rule holds with no new holder: the ref-update session (inbound
`56c3c8fa`) and sync-ref capture reuse (inbound `6fc9f9d9`). Each is written into the spec or dropped at
`git-read-reuse`'s landing re-measure (D26).

- **A ref-update session a store operation.** Each `updateRefTransaction` starts its own `update-ref --stdin` process:
  13.8%, 14.0% and 8.8% of the starts of `store-ref-follow-copy-handoff`, `store-ref-copy-journal-exits` and
  `store-ref-withdraw-entry-inverse` at `00c64171`. Git 2.53, ARC's floor, documents repeated transactions in one
  process: `start` "may create a new empty transaction when the current one has been committed or aborted already". Its
  conditions:
    1. Transaction boundaries do not change: each step's transaction commits before its effect, and no lock is held
       between transactions.
    2. Nothing else runs while a transaction is prepared: after `prepare`, only `commit` or `abort`, so lock hold time
       stays as it is.
    3. A failed transaction ends its session: Git exits 128 and keeps the transactions already committed; the caller
       maps the failure to today's refusal, and the next transaction opens a new process.
    4. The operation scope ends the session and waits for its process on success, refusal, a thrown error and an
       interrupt, before anything removes the repository's directories; on Windows a live process keeps its handles
       open.
    5. At the scope's directory events (`directoryEvent`, such as the migration's layout switch), the session is closed
       and its process awaited.
    6. Each transaction is admitted on the same deadline condition `updateRefTransaction` meets today.
- **Unresolved, to answer before the session is built:**
    - A retained process keeps the configuration it started with. On Git 2.55, after a `core.hooksPath` change between
      transactions, the retained process committed through the old hook where a fresh process refused, on files and
      reftable. A transaction hook is write admission, so read-staleness rules do not cover it.
    - The sync deadline has two boundaries: `refSyncDeadlineExpired` checks the signal or the clock end, while
      `bindDeadline` admits an uninterruptible transaction while the signal is live, which
      `store-ref-transaction-deadline.test.ts` ("admits a transaction after the clock end while the deadline signal
      remains live") requires.
- **Probes,** kept with `git-read-reuse`'s run evidence. On Git 2.55 a later transaction in one session saw another
  process's ref write and a `pack-refs` and checked its expected value against them, on files and reftable;
  `ref-writer-hook-config.py` shows the hook binding. Both still need a run on Git for Windows, including line-by-line
  replies over its pipes.
- **Sync-ref capture reuse within one call.** A 2026-10-31 measurement over the four sync-heavy store files counted
  29,713 `readSyncRefs` captures (`analysis-test-suite-cost-baseline.md` § Repeated sync-ref captures). 3,718 (13%)
  repeat an earlier capture in the same public call with no ref-moving Git command between and no ARC lock taken since
  that is still held. Within-call reuse would save about 3% of those files' case time, estimated from counts. The
  approach holds the call's capture in the operation scope under the same lock rule, and confirms in source at each
  reuse site that the later decision needs no freshness the earlier capture lacks.
- **The rule, as numbers (D26).** At the re-measure, with public-call and lock boundaries recorded:
    - A ref transaction is removable when it follows another in the same operation, in the same repository, with no
      required closure between them (a failed transaction, a directory event, the scope's end). One `update-ref --stdin`
      process serves one repository, and the layout migration transacts in two (`migrate-layout-build.ts`). A
      transaction outside any operation scope is not removable.
    - The ref-update session is built if removable transactions are at least 10% of all Git starts in two of the three
      files above, both probes pass on Git for Windows at ARC's floor, and each unresolved behavior has an answer that
      keeps the six conditions. Otherwise it is dropped. 10% is the share `git-read-reuse` set for its own memo trigger.
    - Capture reuse is built only with the session, and only if the reusable captures are at least a further 5% of
      starts in two of the same three files. The expected result is that it is dropped.
    - The trigger is counted on Linux. One file's Windows timing is reported beside the count as the expected saving in
      seconds (inbound `7086b310`) and changes no decision.
    - If both are dropped, the unit is the latency work alone.
- **Cross-call sharing for the suites is closed (D27).** A configuration or remote answer shared across public calls
  (the store-suite half of inbound `83957ea2`) and a per-repository write epoch (inbound `65f7ae1d`) each need a holder
  that outlives a command, so under that spec's § 1 no shape is left to build whatever the re-measure's figure, which is
  still reported. Within a command the read session does the epoch's job: the command's own write closes it.

### What the prototypes showed

Three throwaway levels in a scratch clone at `a6cb1bece0`, behind a switch, run only on copies of fixtures and never in
a real checkout. The notes hold the tables. Session start, `arc status --session-init` with projection skipped, one
checkout and no remote:

| Build                                                              | 200 units         | 500 units             | 2,000 units           |
| ------------------------------------------------------------------ | ----------------- | --------------------- | --------------------- |
| Unswitched, projection on                                          | 2.5 s, 842 starts | 11–13 s, 3,902 starts | 22 min, 23,351 starts |
| One capture, one reader, reads sized by need, no re-read (level 5) | 0.71 s, 40 starts | 0.81 s, 40 starts     | 2.55 s, 40 starts     |
| With one decode a unit and one parse a blob (level 6)              | 0.61–1.13 s, 40   | 0.72–0.87 s, 40       | 1.74–1.90 s, 40       |

- **Starts become independent of the store's size.** Output was identical to the unswitched run's on every fixture,
  checkout paths aside.
- **The re-read is what breaks the bar.** With `revalidateLifecycleRecords` kept in session start's user-reference
  preparation, 2,000 units took 28–30 s: it re-reads every acquired record one at a time, and a read of an archived
  record scans the archive.
- **Decoding still grows.** At level 6, session start gains 0.32 ms for each ended unit with a transition record and
  0.68 ms for each archived unit.
- **That is not the bar.** No prototype ran the agenda, a pull, a fan-out or a write, at 20 checkouts. So whether
  session start holds 2 s at 2,000 units is not shown; the check's fixture is what measures it.
- **What a build has to answer,** from building them: the holder (the prototype's maps lived as long as the process,
  which A rules out); that a kept record answer is right only while its key names everything `checkRecord` reads; that
  shared results are immutable; and that a custom record parser whose result is not plain data cannot have it shared.

## Unknowns and Assumptions

### Decided

Each entry is the decision as it stands, with the numbers it came from in the decisions the notes keep in full: 1 to 63
in one chain, 64 to 73 in the third review loop's record. All were decided by the Owner on 2026-12-08 and 2026-12-09.

The bar:

- **D1. What the bar covers** (from 1). Linux, in a checkout holding a current work unit, at 20 checkouts and about 200
  live records, with the pull's local work included and real network time excluded, for one command on an otherwise idle
  machine. Windows and macOS get their own measured bounds, as `projectionPerformanceBounds` already gives the fan-out
  budget.
- **D2. Which commands it binds** (from 2, 41 and 61). 2 s for `arc agenda session-init` and `arc status
  --session-init`; 1 s for `arc status`, `arc status --project`, `arc locus` and `arc inbox` by any of its three
  selectors.
- **D3. Scale** (from 5 and 27). The bar must hold as a project grows: "a real team with a long running project - we
  need scalability here". This unit takes A and D and proves them with the check at two store sizes, today's and ten
  times it. The index (C) is planned later work, `query-cache`, and three seams are left for it, none a mechanism of its
  own: probes ask question-shaped reads and never scan the store themselves; what the session decodes is keyed by the
  tips it was decoded from; and the check's two sizes report when cost outgrows the bar, which is that unit's tripwire.
  Nothing is prepaid: no interface without an implementer, no persisted format, no configuration. If the build misses 2
  s at the larger size, that size's time bound is set at what the fixture measures, by a design amendment, while both
  counts still block. The amendment attributes the miss, and only the part in the command's reads is `query-cache`'s.
- **D4. The bar is a default with an explicit override** (from 7). The bounds live in one checked-in table, and raising
  one is an ordinary reviewed diff.

The unit:

- **D5. One work unit** (from 4). The latency part is this unit's design and build. The store-suite part is a
  conditional tail. One review can hold both because the tail shares no file with the latency work and is reviewed as
  its own chunk. A cut returns only if the re-measure says build and `56c3c8fa`'s Windows probes show the ref-update
  session needs design beyond its six conditions.
- **D6. The check and its fixture are built first** (from 3, 15, 42, 54 and 64). Built after `git-read-reuse` lands. The
  read session and the reads sized by need are then built against the check. Decision 64 removed 54's condition, that
  the build is skipped if the check already passes: the check's count bounds are set from the build.
- **D7. What is built ahead of this unit, or beside it** (from 26, 31 and 44). The change window's one parse a blob is
  the Errand `store-replay-linear`'s. The freshness note's narrowed window and three of the probes D18 moves (the
  stale-worktree sweep, the orphan-branch sweep and paused work) are Errand `39a1bb42` with `1d0fb77d` folded in, landed
  as #1483 (`9b622b2c03`). The tracked-state guard's repeated checks at command start are Errand `407e5efd`. This unit's
  check counts their results.

The read session:

- **D8. Its shape** (from 9, 51 and 72). A read-only `Store` view over one capture, held by the command's context and
  handed to its probes and to the agenda's compile, with no change to the `Store` contract. One session for the whole
  command. It offers neither batch read, as the shared contract says of a view that pins reads (decision 72).
- **D9. Its lifetime** (from 32 and 48). It opens when the pull settles, fulfilled or rejected. Only an event that can
  move `refs/arc/` or `refs/replace/` ends it. Delivery's fetch of a landed commit takes `--refmap=`, so it writes no
  ref the store reads and the session lasts the whole command; the session's reader closes before that fetch and reopens
  after it.
- **D10. Its version** (from 32 and 49). Opening never depends on publishing the version. Each listing that names no
  version, and each `version()` call, retains it as today, over the session's tips; a failure refuses that one call, and
  a success is remembered.
- **D11. What it guarantees** (from 33 and 51). One ref listing, as one store operation has today. Every read that names
  no version resolves from it; a read that names another version resolves from that version's manifest. Session reads
  keep their own lookup capture. Candidate reads inside session start's locus probe read the snapshot.
- **D12. A store directory replaced under it** (from 50 and 65). The command ends in a typed, recoverable refusal to run
  it again. Decision 65 replaced 50's single restart: across a race the design stops and re-reads, and carries no state
  through it. Its trigger is a change of the store's selected location in either direction, detected before the session
  retains a version.
- **D13. What stays live** (from 10 and 20). The pull, `deliveryPosition`, reads under a held lock or after a write, and
  `revalidateLifecycleRecords` wherever a write follows it. Session start's user-reference preparation does not re-read
  its acquired records. The checks that compare two reads read the snapshot.

The reads:

- **D14. Reads sized by need** (from 5, proved by the prototypes of 12 and 23). One name index a capture; placement
  decided before content is decoded.
- **D15. One decode a unit and one parse a blob, kept in the session** (from 21, 22, 29, 37, 52 and 67). Metadata is
  kept and counted by blob, with the namespace rule run at each use. Content is kept and counted by blob and kind.
  Nothing is kept in the process beyond the session, and each call still acquires its trees and blobs. Kept results are
  frozen recursively, and a kind whose parser result is not value-like is not kept (decision 67).

- **D16. The registry is the record of an ended unit's former names** (from 9, 34, 46 and 70). It serves reports and
  applies alike, and no path walks history for them. A listed transition record carries them as `aliases`, and its
  version stays today's, its own blob (decision 70). The map built from them keeps the rules of today's walk. A rename
  made before 2026-10-19 is not seen.
- **D17. `arc wu reconcile --apply` guards no transition record, as today** (from 47, 70 and 71). Decision 71 withdrew
  47's observations. A transition record its plan read that changes in the seconds an apply runs is not detected, a
  stated limit. Its route to closing, a check of those records whether or not the apply writes, is personal Errand
  capture `85ae5d05`.

What session start reports:

- **D18. A unit's session start reports on its own unit** (from 25). "a unit session shouldn't be reporting on any other
  session/unit to begin with IMO; it's noise for the agent and the user both. leave that stuff to the primary checkout
  instead". The stale-worktree sweep with its private roster, the orphan-branch sweep, paused work and the
  user-reference report run only in the primary checkout, and the in-flight derivation leaves a unit's checkout with
  them.
- **D19. The freshness note asks only about the entering unit** (from 24 and 35). Its records as listed at both ends of
  the interval, and its cohort's records. A record created and removed in between is not listed.
- **D20. No user-reference slot in a unit's checkout** (from 36, 63, which replaced 53, and 69). The unit's own
  reconcile covers the session context apart from the differences § What a unit's session start reports names, which are
  the known ones and not a complete list. The frame keeps its checkout rows. On a failed checkout-identity probe the
  primary's slot follows the published identity.

The pull:

- **D21. The equal-tip skip, in the shared merge** (from 28, 40, 57, 66 and 68). It applies where the incoming ref has
  no route and its tip equals the captured local tip, for the pull, push's pull and every copy `prepareRefCopy`
  prepares. The skipped refs are checked in the capture the pull already takes after each merge, and the pull restarts
  unless each is as its merge left it (decision 68, which replaced the read decision 66 added); the skip makes the
  lock's deadline test at entry in process. Otherwise a skipped ref takes neither the lock's wait nor its re-read: a
  held lock no longer refuses or times out the pull, and its check moves to the capture after the merge, so a restart
  comes after later refs are published and a ref changed and restored within one merge is not seen.

The check:

- **D22. What it counts and asserts** (from 6, 13, 21, 38 and 52). Git starts and the two parse counts block every pull
  request the e2e tier covers. Starts are equal at the two store sizes; the parse counts are bounded at each. The same
  key parsed twice fails, except for a kind named as not kept. It runs the built CLI, and a measured run passes only
  when it shows that each part it measures ran to completion: the projection start, the pull and its merge, and the
  command's own work.
- **D23. The fixtures** (from 11, 30, 38, 55, 56 and 73). 200 and 2,000 units with the same live state and all growth in
  ended units; the stated workload; a local state remote holding the same refs; a handoff baseline 250 store writes
  behind; a current unit in a cohort whose document changes in that window; a long-idle checkout measured with no
  warm-up.
- **D24. Time** (from 6, 14 and 39). Bounded by median on every platform that has a bound, with a Linux leg added to
  both timing jobs, and the ten-file fan-out case asserting too.
- **D25. Cost that grows with live units is not guarded here** (from 11, 45 and 60). `query-cache` holds the measure.
  Until its design lands, `project-manager.ARC` reads the live-unit count at each inbox drain and brings that unit
  forward past about 250–300 live units, a precautionary threshold and not a measured crossing.

The tail:

- **D26. Its rule as numbers** (from 16, 43, 58 and 59). § The conditional tail states it. Counts decide; Windows gates
  and sizes.
- **D27. Cross-call sharing for the suites is closed** (from 17).

Records:

- **D28. The ADR and inbound dispositions below** (from 18 and 19), and `session-init-performance`'s stub abandoned,
  citing this unit.
- **D29. Where two approvals stand upstream** (from 5 and 62). `draft-query-cache.md` reads planned, depending on
  `cutover-flip` and this unit. `spec-git-read-reuse.md` § 7 still reads "never across commands";
  `notes-git-read-reuse.md` holds the narrowing to answers a command holds in memory, and that unit's ADR-043 carries it
  on its branch (`d0f7a97d37`), not yet on `main`.

### ADR dispositions

- **The latency bar and its check** (D1 to D4, D18 to D20, D22 to D24): a new ADR this unit delivers. It records the bar
  and what it covers; that starts must be equal at two store sizes and the parse counts bounded at each, and that these
  block; that time is bounded where the timing suites run; that the bounds are a reviewed table with no waiver; what the
  larger store grows; and the rule that a unit's session reports on its own unit, with the probes it moved to the
  primary.
- **The command-held read session** (D8 to D16): a new ADR this unit delivers. It records one snapshot a command, taken
  after its writes; its lifetime, version and guarantee; what stays live; the reads sized by need; the registry as the
  record of former names; and the three seams left for a later index. Its rejected alternatives are B and a backend-held
  scope; C is recorded as later work. The transition record's `aliases` are also recorded in `cohort-state-storage.md` §
  Shared contracts.
- **The pull's skip** (D21): `none`, a tactical choice inside the merge. The pull's result and refusals keep their
  shape; for a skipped ref, what today's lock did, its wait and its re-read, is replaced by the check after the merge.
- **Identity by composition, one supplied checkout observation, and view selection's one capture:** `none`, tactical
  choices obvious from the code.
- **The unit reconcile's apply** (D17): `none`; it keeps today's guards.
- **The boundary, the build order, what is built ahead, the tail's rule and the closing of cross-call sharing** (D5 to
  D7, D26 and D27): `none`, temporary planning choices.
- **The watch on live units** (D25): `none`, temporary; it ends when `query-cache`'s design sets its own measure.
- **The dispositions and the upstream status** (D28 and D29): `none`; they record and decide nothing.
- **The store-suite tail:** set when the re-measure decides it. If the ref-update session is built, its rule for a
  retained process's configuration is a decision of the kind an ADR records.

### For the spec

Detail this draft leaves to the spec, in one place:

- The complete per-probe list of offered commands and of `Store` writes, since the reads behind § The read session's
  evidence stopped at the `Store` contract.
- Every caller of `store.lookup` by slug, and `arc status`'s and `arc inbox`'s reads set against the five questions.
- The `--refmap=` probe repeated on Git for Windows at ARC's floor (2.53.0).

- The refusal on a store whose selected location changed: how the session detects it from either layout before it
  retains a version, with a test for the refusal from each and for the rerun that follows.

- A former name that two ended units with different final names both held: today's builders refuse on the ambiguity, and
  keep doing so. Two ended units that share both names, and a unit renamed back to an earlier name and then ended, are
  each tested against the map today's walk gives.
- The skip's differences from today (D21), its deadline test and its check's restart, each tested, with a ref moved
  during the merge, in the pull and in a remote re-copy. The check's bookkeeping: each skipped ref's expected final
  value, with a route's source, a routed destination and a rebuilt quarter among the tested cases.
- The checkout scans that remain after the supplied observation, counted.
- For each measured command, the observable that shows each part of its run ran to completion (D22). Ways a part ends
  early today, known and not a complete list: the start hook ignores a skipped or refused projection start;
  `probeStoreUserPull` can omit the pull; `compileWorkUnitResume` returns before the freshness note when the sync prefix
  ends in a command, and the note can report itself unavailable; an edge to a missing target reads as unsatisfied, as
  one to an ended unit does, and only the retired-dependency warning tells them apart (`classifyDependencyEdge`); a list
  never saved lists as empty and as listed (`rowsInList`); and a failed probe still returns an envelope (`safeProbe`).
  The two session-start commands print different results, and each shows only the parts its own output carries: `arc
  status --session-init` prints the status envelope, whose reconcile slot carries the seeded renames
  (`handleSessionInitStatus`), and `arc agenda session-init` prints the agenda, which carries the intended unit resumed
  and the freshness note, with the seeded changes to the unit and its cohort in it and a seeded change to another unit
  absent.
- The user-reference slot's requirement in `commands/status/schema.ts`, restated for the primary, a failed
  checkout-identity probe included.
- Every reader created before the session opens and closed over the store it was given (`readUserInbox` in
  `createSessionStatusContext`), rebound to the session.
- Which registered kinds' parser results are not value-like, and so are not kept.

- Where view selection's shared capture is held at an incremental refresh, at the start hook and in a fan-out round.
- The observable `arc status --project` shows for each seeded former name of a live unit: its output carries the written
  name and not the resolved one, so each is seeded so that its lookup changes a depth or a readiness.
- The tail's two probes on Git for Windows, and an answer for each unresolved behavior.

### Open

Nothing waits on a decision. These parts of § Design were recommended in this draft and not put as their own choice;
they were accepted as recommended at the draft's approval (2026-12-09):

- One supplied checkout observation for `holders`' callers.
- Identity by composition.
- The long-idle checkout in the check is left 250 store commits behind, the freshness note's figure.
- The scratch plan's and paused work's fallback to the history walk is removed, as a consequence of D16, leaving a
  former name shaped like a UID unresolved there.
- Each 1 s command opens a session on the store it composes, after its start hook.
- The ADR dispositions above.

### Unmeasured

- Every figure here is Linux. Hosted Windows and macOS are unmeasured for commands.
- What remains after `git-read-reuse` lands is an estimate from one traced run.
- Any command while other sessions run. The two counts do not move with load, which is why they block; time under
  concurrent sessions is reported only by the projection advisory (`projectionTripwires`).
- `arc agenda session-init` under any prototype level, and the pull, the fan-out and command start at 2,000 units: the
  prototypes' fixtures have one checkout, no remote and no handoff baseline.
- How the costs grow with checkouts: `spec-git-read-reuse.md` § 5.5's fixture has no checkout-count dimension.
- Cost against live units alone (D25).

### Inbound dispositions

| Entry      | Outcome | Fold location, or reason                                                                     |
| ---------- | ------- | -------------------------------------------------------------------------------------------- |
| `6721746c` | fold    | Purpose, § The bar and where commands stand, D1 and D2: this draft's charter.                |
| `6f21615c` | fold    | D6 and § The conditional tail: when the build goes ahead.                                    |
| `915f593c` | fold    | § Command start and fan-out: view selection captures once.                                   |
| `ebece4b5` | fold    | § The read session: replacement refs end or bound the session; no Git memo by argument list. |
| `6fc9f9d9` | fold    | § The pull's skip (its per-ref captures) and § The conditional tail (the rest).              |
| `83957ea2` | fold    | § The read session (identity by composition) and § The conditional tail.                     |
| `7086b310` | fold    | § The conditional tail's rule and § Unmeasured: a Windows figure beside each Linux saving.   |
| `56c3c8fa` | fold    | § The conditional tail: the session, its six conditions, the unresolved behaviors, probes.   |
| `65f7ae1d` | reject  | The epoch outlives a command (§ The conditional tail). Its residual is held, below.          |
| `fcd78bcf` | dismiss | `spec-git-read-reuse.md` § 3.2 commits that unit, now building, to this fix; not yet landed. |
| `83ab318b` | fold    | § Scope boundary: the compaction seed is emitted from session start's own result.            |
| `48147bdd` | dismiss | The stub's pointer to this fold, moved here so the stub could retire; the fold resolves it.  |
| `66d98e09` | errand  | Stays a personal Errand capture (§ Command start and fan-out).                               |

- **`65f7ae1d`'s residual.** The review response port's repeated listings (5.6% of `review-status-base-movement`'s
  starts) are a review-path repeat. No review listing is this unit's. Held in `review-orchestration-right-sizing`'s
  inbound list, shaping its § The head-bound model, where `30b7936f` reads each fact once a command.
- **`session-init-performance`'s stub.** Folded whole (§ Scope boundary), so nothing is left for it to plan. Its two
  inbound entries, `83ab318b` and `48147bdd`, moved to this unit's list and are disposed above.

## Scope boundary (Won't Do)

Folded in whole: `session-init-performance`. Its one snapshot an invocation is the read session. Its consumers keep
their own authority and failure policy, since each probe reads the session through the `Store` results it reads today.
Its benchmarks across several worktrees are the latency check's fixture. Its inbound `83ab318b` is met by the same
session: the compaction seed is written by the pre-compaction hook's own `arc status --session-init
--write-compaction-seed` run, from that run's result (`emitCompactionSeed`, called from `writeSessionCompactionSeed`)
and that run's captured state version, so the seed and the result it is written from share one session.

In scope outside the store and session-start code: one argument on delivery's fetch of a landed commit
(`lib/delivery/git-landing-result.ts`, D9).

Not this unit's, each with its receiver:

- What `git-read-reuse` builds: the batched point reads and the two reconcile loops, the Markdown fix's directory
  resolution, the push-URL read, the follow and copy fixtures.
- The freshness note's narrowed window and the three probes whose gates stand alone: Errand `39a1bb42`, with `1d0fb77d`
  folded in, landed as #1483. This unit's check holds them.
- The change window's parse, and the rest of personal inbox `7f8cad9b` (a projection rebuild past a threshold or on
  request, and the lease's renewal through a long replay): the Errand `store-replay-linear` and the queue behind it on
  `primary.ARC`.
- The review commands' own reads (`arc review local prepare`, `attest` and their movement checks):
  `review-orchestration-right-sizing`, which deletes the Candidate record and holds those measured repeats in scope.
- Any other change to delivery: `deliveryPosition` keeps its own stores and its movement checks.
- An answer kept across commands, a persisted cache, and a guard on cost that grows with live units: `query-cache`.
- A raised test time limit: `test-suite-contention-hardening` holds the residue in scope and plans once `git-read-reuse`
  lands.
- `session-init-performance`'s notes items: `seam-locus`.
- The tracked-state guard's repeated checks at command start: Errand `407e5efd`.
- The fan-out's per-sibling tracked-state check: personal Errand capture `66d98e09`.
- No paid runner: the check runs on what CI already has, or locally.

Dependencies: designed on `spec-git-read-reuse.md`; built after `git-read-reuse` lands.

## Continuity

- **Resolved:** the measured baseline and its attribution; the bar, its coverage and the commands it binds; the
  direction; the read session's shape, lifetime, version, guarantee and membership; former names; what a unit's session
  start reports; the pull's skip; the check, its counts, fixtures, placement and override; the build order; the tail's
  rule; the boundary; and every inbound entry.
- **Open:** nothing; § Open's recommendations were accepted at the draft's approval.
- **Moved to the notes in this consolidation, word for word:** the chain of 63 decisions with each one's date and the
  Owner's words; § Problem / Motivation as first written, with its tables of starts by caller and by probe; § Evidence
  from the prototypes; § Where commands would land (both estimate tables); the list of places the second review loop
  reopened; and the earlier consolidation's own record of what it dropped.
- **Dropped from the design text, deliberately:** what a later decision replaced (15 and 42 by 54; 34 by 46; 40 by 57;
  43 by 58; 53 by 63), and the three approvals of prototypes that have since run (8, 12 and 23), all of which the notes
  keep in the chain; the alternative of leaving the pull as it is, closed by the skip; the Windows probe of a reader
  kept across store calls, which belonged to the sharing D27 closes; and the capture-reuse measurement's breakdown by
  call site, which `analysis-test-suite-cost-baseline.md` holds.
- **Next:** create-spec. The draft was approved on 2026-12-09 after a fix check on the fourth pass found nothing
  material; all three loops' records are in the notes.

---
