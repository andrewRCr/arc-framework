# Draft: Git Read Reuse

- **Origin:** [internal] — minted at the 2026-10-30 housekeep drain from a `USER-INBOX § Work Unit` capture (the
  review-fix continue speed Errand, 2026-10-29) and a retained `§ Errand` capture of the same concern (the
  review-status timeout repair, 2026-10-19). Widened at planning on 2026-12-07 from a memo of repeated Git reads to
  the Git process cost of ARC's commands as a whole, on that day's re-profile.
- **Purpose:** Cut the Git processes ARC starts per command where the starts actually are: the ref store's per-item
  reads, repeated immutable reads in a handful of hot readers, repeated mutable reads with a once-per-command answer,
  one process per ref transaction in the store's multi-step commands, and test fixtures rebuilt for every case.
  Hosted Windows pays far more per process start than Linux, so the same work that slows every session start times out
  the suite there.
- **Class:** `Heavy` (derivation: what may be reused within a command, each reader's freshness, the store's batched
  reads, and the write sessions' failure behavior must be designed; composed from existing store and process-seam
  patterns, not invented).
- **Readiness:** formalization-ready by the author's readiness check, pending the second design review loop.
  Direction approved 2026-12-07 (Owner, 10:33 am CT, with `project-manager.ARC`'s eight changes) and revised at
  10:50 am CT. The first design review (pass 1, 11:35 am CT) returned the draft to shaping; its sixteen findings fold
  here, with the scope change and the decisions it left approved at 11:35 and 11:46 am CT.

---

## Problem / Motivation

### Where the starts are (re-profile, 2026-12-07)

Traced with `GIT_TRACE2_EVENT` at `main` `00c64171` on Linux, each start attributed to its caller by the JavaScript
stack at spawn. Counts are top-level `git` starts. "Memo-removable" counts repeats of an identical immutable read or
repository constant in the same test case with no Git write between them, an upper bound for one command.

| Workload                                          | Starts | Store reads | Memo-removable | Mutable repeats |
| ------------------------------------------------- | -----: | ----------: | -------------: | --------------: |
| `arc status --session-init`, this repository      |  1,625 |       1,474 |             2% |              1% |
| `review-status-base-movement.test.ts`, 22 cases   | 31,364 |       7,006 |            38% |             12% |
| `pre-publication-delta.test.ts`, 24 cases         | 12,167 |       1,401 |            36% |             17% |
| `delivery-position` review-fix case, 1 case       |  5,329 |         400 |            32% |             13% |
| `store-ref-follow-copy-handoff.test.ts`, 24 cases | 17,523 |       9,322 |             0% |              0% |

- _Session start:_ 748 of `--session-init`'s starts are full `refs/arc/` tip listings and 487 are `cat-file --batch`
  readers. Two loops in the user-reference reconcile call the store once per item and cost 838 starts:
  `artifactAliasTransitions` calls `store.lookup` once per alias candidate (491 listings), and
  `revalidateLifecycleRecords` calls `store.read` once per acquired record (174 listings and 173 batch readers). Each
  `lookupRefRecord` runs `readRefTips` before it consults the process-level lookup cache in `readCapturedLookupTrees`, so
  a cached lookup still costs one full listing.
- _Review commands:_ in `review-status-base-movement`, 1,838 full listings. About 660 come from the review response
  port (`createReviewResponsePort`), whose every read and list takes a fresh outcomes listing through
  `createReviewFactAccess`'s kind-wide `snapshot`: a median of 6 per command and up to 63. `readReviewReadinessBinding`
  takes three kind listings per call (a median of 8 per command), the reconcile alias loop adds 207, and project
  identity reads about 100.
- _Handler readers:_ in `pre-publication-delta`, 14 readers hold all the repeated immutable reads, five hold 77% and
  eight hold 93%: `verifyCoordinate` and `readContributionCoordinate` (the contribution proofs, which run the same
  `rev-parse <oid>^{tree}` and `rev-parse --verify <oid>^{commit}` reads), `readGit` in the local review repository
  target, `resolveSoleMergeBase` through the candidate subject (`merge-base --all`), `collectGitCandidateSubject`,
  `readMergeBases`, `readCommit`, and the local review materialization. Half the repeats (52%) repeat the same reader's
  own earlier read. Repository constants add 848 starts, 376 of them `resolveCommonDir`: each
  `RepositoryGitCommonStatePublisher` resolves its common directory once, but about ten call sites build a new publisher
  per call (the delivery repository entry, the local disposition record store, the local attest and prepare
  compositions, the pre-publication composition, and others). `rev-parse --verify <full-oid>` without a peel (392 in
  `review-status-base-movement`) checks only the object ID's form, not that the object exists.
- _Mutable repeats:_ the store resolves `arc.identity` on every snapshot read (1,370 in `review-status-base-movement`)
  and every lookup (416) through `resolveIdentity`; `withOperationIdentity` keeps it for one public operation only.
  `resolveGitCandidateBaseRevision` reads `refs/remotes/origin/main` and `readCommit` reads `HEAD^{commit}` from each of
  `observeEndpoints`, `projectGitCandidateEffectiveTarget`, and `currentBase` within one command.
- _Store suites:_ about 95% of their starts are product code, the production `store migrate` and `store remote` commands
  under test, driven through Commander; test code calling Git directly is 2–3%. Keyed by repository and command, with
  fetch, push, ref, and object writes ending a stretch:

| Suite                                      | Starts | Listings | Repeated listings | Ref transactions | Config read repeats |
| ------------------------------------------ | -----: | -------: | ----------------: | ---------------: | ------------------: |
| `store-ref-follow-copy-handoff.test.ts`    | 17,504 |    43.8% |              3.7% |            12.6% |                1.8% |
| `store-ref-copy-journal-exits.test.ts`     | 12,798 |    42.9% |              3.8% |            12.8% |                1.5% |
| `store-ref-withdraw-entry-inverse.test.ts` | 32,348 |    33.6% |              7.7% |             8.8% |                8.6% |

- Each ref transaction (`updateRefTransaction`, through `update-ref --stdin`) starts its own process. Blob writes,
  `mktree`, and `commit-tree` add 2–5% each. "Config read repeats" are identical configuration and remote reads that
  the shipped per-call scope (`withRefOperation`) does not already share.

### Per command (2026-12-07)

Grouping each test's product starts by the test statement that invoked them gives a per-command share:

| File (commands)                             | Immutable, same reader | Immutable, across readers | Mutable, no write between | Store reads |
| ------------------------------------------- | ---------------------: | ------------------------: | ------------------------: | ----------: |
| `pre-publication-delta.test.ts` (236)       |                  10.2% |                      7.6% |                     14.8% |       10.3% |
| `review-status-base-movement.test.ts` (591) |                  15.3% |                     18.3% |                     16.6% |       11.0% |
| `delivery-position` review-fix case (31)    |                  18.9% |                     13.6% |                     15.6% |        8.0% |
| `candidate-lineage.test.ts` (361)           |                   7.6% |                      6.6% |                     25.0% |       15.2% |

Percentages are of all starts in the file. These are upper bounds: the counter keyed reads by arguments without the
repository and counted failed reads, so repeats across repositories count as repeats. Phase 2's trigger is measured
with the corrected counter it defines.

### Store-suite composition (2026-12-07)

- _Import and cutover-window suites:_ 42 of the 177 store-suite timeouts are in the `store-ref-import-*` files and 6 in
  the cutover-window suites. `cutover-tracked-state-removal` deletes the import (`lib/store/ref/import/`) with its 39
  suites and the window's tooling with its suites, so those 48 timeouts leave with it.
- _Withdraw suites:_ in `store-ref-withdraw-entry-inverse`, `readSyncRefs` captures are 25%, configuration reads about
  10%, ref transactions 9%, `syncRefIsAncestor` checks 4%, and `arc.identity` reads 3.5%. Their fixture setup is inline
  in the test bodies.
- _Follow and copy suites:_ named fixtures are 16–35% of starts (`lateFollowFixture` 16–30%, `followAccountFixture`
  35%). `preparedRefSync` already builds the shared prefix of `followFixture` once per file and copies it per test; the
  measured share is the per-case suffix (the migrate and follow steps). The rest is the cases' own migrate, remote, and
  resume steps.
- `markdown-fix.test.ts`, among the other timed-out files, starts about 80 Git processes per case, so Git is not its
  cost.

### Who pays

- Every person pays at each session start and in the review and candidate commands: the per-item store reads, the
  repeated immutable reads, and the repeated mutable reads.
- `store migrate` and `store remote` run rarely in a project's life, so their per-step work costs people little; it
  dominates the suite's Windows time.
- The nightly whole-suite run on hosted Windows (run `47789551373`, 2026-12-07) timed out 283 cases: 177 in 43
  store-suite files, 52 in 14 review, candidate, and lifecycle files, and 54 in 13 other files (`markdown-fix`,
  `verify-integrity`, `local-vitest-related`, and similar) where Git cost is not the evident cause.
  `test-suite-contention-hardening` raises no case limit before this unit lands and the suite is re-measured
  (`13ac8a2e`). The Owner's direction (2026-12-07, 7:31 am CT): "ideally not by raising timeouts but fixing root causes
  / improving perf/efficiency".

### Earlier evidence

- _Review-fix continue (2026-10-29):_ each `arc delivery review-fix continue` call started about 300 processes, 70%
  repeating an identical earlier call; resolving the common directory once per state publisher (`b04dc82ed`) removed a
  quarter of them. The `delivery-position` case above is that case after the cutover.
- _Hosted review applicability (2026-10-19):_ 3,506 exact commit and tree reads covering 47 unique commands; historical
  applicability carry replays contribution proofs. Source loci: `git-review-contribution-applicability.ts`,
  `git-contribution-proof.ts`, `hosted-applicability-context.ts`, `mechanical-review-applicability-carry.ts`.
- _Post-cutover profile (inbound `190c857a`, 2026-12-04):_ about 500 starts per `pre-publication-delta` case, 42%
  repeated immutable reads or repository constants; the 2026-12-07 trace confirms it under a stricter classifier.
- _Windows join (inbound `49384a59`):_ 65–80 ms per start on the desktop, `git.exe` alone about 40 ms; the join step's
  71 starts include 17 `refs/arc/` listings and 5 `git --version`.
- _Session-start growth (inbound `7e639611`):_ store reads per `--session-init` were counted at one record count only.

The traces, stack logs, and classifiers are kept outside the repository with this work unit's run evidence.

## Direction

One unit for ARC's Git process cost, phased by payoff and risk. Phases 1–3 cut what people pay on every command; phase
4 cuts the per-step process cost of the store's multi-step commands; phase 5 cuts what the suite rebuilds for every
case. Phase 5 touches only tests and builds alongside the product phases with no file overlap.

### When an answer may be reused within a command

Every phase applies one rule. Nothing is remembered beyond one command, and no cache exists only in tests.

- **Reuse:** an answer read once may serve later reads in the same command only when no write the command makes can
  change it. The command's own fetch, ref, configuration, or replace-ref writes drop the answers they can change.
- **Accepted staleness:** the command accepts one command's staleness to other processes' changes that do not detect
  movement: configuration, replace refs, shallow-history changes, and records another process writes. It is the
  staleness the shipped per-call store scope already accepts outside locks
  (`spec-store-operation-git-access.md` § 7.5), held for one command.
- **Always fresh:** a read whose purpose is to detect movement is never served from an earlier answer. That covers
  revalidation of acquired records, the final endpoint observation after a contribution proof, re-reads under a held
  lock or after the command's own write (push admission's re-read of designation and transport under the comparison
  lock, § 7.4), and a capture a following decision acts on beyond what its compare-and-swap covers.
- **Exact forms:** an immutable answer is keyed by repository, arguments, and every execution option that changes it.
  A diff qualifies only with rename detection pinned (`--no-renames`), since `diff.renames` changes its output.

### Phase 1 — store reads at one capture

- **Batched point reads.** The `Store` contract gains a batched read of exact references and a batched lookup, each
  evaluated against one capture of the store's tips:
    - Each item gets its own result: a reference's read or refusal, a lookup's match, `not-found`, or ambiguity. The
      claim admission check (`claimIdentityRefusal`) runs per item. Only a refusal that affects the whole capture fails
      the call.
    - The batched lookup takes the input kinds the measured callers use: slug and lineage.
    - The ref backend reads the tips once and serves every item from one view (`readRefTips`, `captureRefViewState`,
      `capturedRefView`, `lookupCapturedRefTrees`). The in-repository backend answers with its existing per-item reads.
    - The addition is recorded in `cohort-state-storage.md` § Shared contracts.
- **The reconcile loops.** `artifactAliasTransitions` resolves every alias candidate through one batched lookup.
  `revalidateLifecycleRecords` reads every acquired record through one batched read and compares each version as it
  does today. It stays fresh and keeps its per-record refusals; its ten callers (session init's reconcile, the
  decompose paths, rename, the lifecycle executor, and others) keep calling it unchanged. One capture answers "did any
  acquired record change" at a single instant, which binds the acquired record versions as the storage-evolution
  strategy's freshness rule asks ("Freshness binds records, never the store").
- **The review response port.** `createReviewResponsePort` keeps the outcomes listing it took for the life of its review
  port binding (`bindReviewFamilyPorts`) and passes its state to the evidence and selector reads, as `responses.ts`
  already does within one read. A review write through the same binding drops it, and a read under a held review lock
  takes a fresh listing. `readReviewReadinessBinding` reads through the same held listings, and a command binds its
  review ports once. Each request's diagnostics stay scoped to the kinds it reads.
- **Repeated captures in the store suites.** A tip capture is reused only where every ref the following decision reads
  is covered by the next transaction's compare-and-swap. `retainCopiedTips` keeps its fresh prefix capture, since a
  sibling created concurrently has no expected value in its transaction. Repeated listings are 3.7–7.7% of the store
  suites' starts.
- Snapshot reads (`readSnapshotRecord`, through `snapshotView`) read a saved manifest and the objects it names without
  listing tips on the ordinary path; when saved objects are missing, `unavailableSnapshot` lists the history refs to
  name the remedy, and that stays.

### Phase 2 — repeated immutable reads

Eight readers hold 93% of the removable repeats in `pre-publication-delta`, so the design-proportionality check
returned `revise` on a seam memo first: the least elaborate design that meets the goal fixes those readers, and the
seam memo follows only past a trigger registered now, before any re-measure (approved 2026-12-07, 10:50 am CT).

- _Reader fixes:_
    - Each hot reader stops repeating its own reads (52% of the repeats), and readers that repeat each other's reads
      share one answer. The contribution proofs (`verifyCoordinate`, `readContributionCoordinate`) run the same
      coordinate reads and share one proof.
    - The review and delivery compositions share one `RepositoryGitCommonStatePublisher` per command, passed down from
      where the command starts, instead of building one per call.
    - A bare `rev-parse --verify <full-oid>` is replaced by a local check only for an input already known to be a full
      object ID in the repository's own object format, read once per command. The check keeps today's behavior: Git
      checks a bare full ID's form, not the object's existence, and accepts it only in the repository's format
      (`GIT_OBJECT_ID_PATTERN` accepts both lengths). Any other input still goes to Git. A reader that meant an
      existence check is a defect to surface.
    - The peeled forms (`<oid>^{commit}`, `<oid>^{tree}`) check existence and type, so they stay, or a reader's several
      checks go through one `cat-file --batch-check`.
- _Trigger for the seam memo:_ after the reader fixes, measure repeats of another reader's identical successful read
  within one command, once each reader's repeats of its own reads are gone. A command is one CLI action or one
  handler call; reads are keyed as the memo would key them (working directory, arguments, options that change the
  answer). If those repeats exceed 10% of all starts in any of `pre-publication-delta.test.ts`,
  `review-status-base-movement.test.ts`, or the `delivery-position` review-fix case, the memo goes in as designed
  below; otherwise it does not. The trace records each start's working directory and exit status.
- _The seam memo, if the trigger fires:_
    - _Scope:_ one invocation scope per command, held in `AsyncLocalStorage` as `runWithMachineOutput` holds the
      machine-output scope. The CLI opens it at each action's entry (`withInteractionContext` for the wrapped actions).
      Commands spawned by tests (`runCli` runs the built CLI as a child process) and commands driven in-process through
      Commander (`invokeStoreMigrate`, `invokeStoreRemote`) get it unchanged. The in-process harness entries that call
      handlers directly (`runHandlerAt`, and `invoke` in the in-process review helper) open the same scope once per
      call, so tests measure what people get. Outside a scope nothing is remembered.
    - _Where:_ the production adapters (`createExecaGitExec`, `createExecaRawGitExec`) consult the scope, so every
      executor built on them shares it: handlers' `createGitExec`, the store's default ports, and the test helper
      `makeGitExec`.
    - _What:_ successful answers under the reuse rule: object queries whose every revision operand is a full object ID,
      optionally peeled to a commit or tree (`rev-parse [--verify] <oid>^{commit|tree}`, `cat-file -t|-e|-s <oid>`,
      `merge-base [--all] <oid> <oid>`, `ls-tree <oid>`, `diff --name-only --no-renames` between two full object IDs),
      and repository constants (`rev-parse --git-common-dir`, `--absolute-git-dir`, `--show-toplevel`,
      `git --version`).
    - _Hits:_ only buffered reads are served; a call with `outputFile` bypasses the memo. The memo keeps the raw output
      and applies each adapter's own handling on a hit: the text adapter trims unless `preserveOutput` is set. An
      aborted signal is checked before a hit is served, as `assertGitNotCanceled` does before a launch.
    - _Key and exclusions:_ the resolved working directory, the arguments, and every execution option that changes the
      answer (`objectAccess`, the bound environment). A call carrying `input`, `indexFile`, or a push gate is never
      served from memory.
    - _Invalidation within the scope:_ a worktree add, move, or remove, an `init`, or a `clone` run through the scope
      drops the repository constants; a `gc`, `prune`, `repack`, or `maintenance` run drops the object answers; a
      configuration or replace-ref write drops every answer for that repository.
    - _Override:_ a per-call option that bypasses the memory for a freshness-sensitive caller. No global switch: no
      caller has shown a need for one.

### Phase 3 — repeated mutable reads, decided per reader

Each decision applies the reuse rule and carries a test that changes the value between the two reads and shows the
decided behavior.

- **Endpoints and base:** the final `observeEndpoints` in `projectGitCandidateApplicability`, taken after the proof to
  catch movement during it, stays fresh. The reads that fix where the command starts (the first `observeEndpoints`, the
  live HEAD and base `projectGitCandidateEffectiveTarget` reads when no fixed target is given, `currentBase`, and
  `resolveGitCandidateBaseRevision`'s `refs/remotes/origin/main`) are read once and passed down.
- **Store identity:** the ref backend resolves `arc.identity` once per store instance instead of once per public
  operation (`withOperationIdentity`). A command that writes `arc.identity` drops it.
- **Push URL:** `readRemoteTransports` and `readNamedTransport` both run `remote get-url --push --all <name>` under
  different remembered keys. They derive from one remembered read, and each keeps its own validation (inbound
  `fcd78bcf`).
- **Merge-tree capability:** `supportsMergeTreeWriteTree` already remembers the answer per executor; its repeats
  (`resolveCanary`) come from separate executors in one command, which share the answer per repository.
- The review readers feed base-movement handling, which `review-orchestration-right-sizing`'s draft (from 2026-12-08)
  may change; these decisions are re-checked against that draft before the task list.

### Phase 4 — one ref-update session per store operation

- Durability needs one transaction per step, not one process per step. `update-ref --stdin` runs `start`, `prepare`,
  and `commit` repeatedly in one process, each transaction committed on its own; `updateRefTransaction` already drives
  it one transaction per process.
- The ref operation scope (`RefOperationScope`, opened by `withRefOperation`) already owns one batch reader per public
  operation and resets it at the spec's refresh events. It also owns one ref-update session per repository, opened at
  the first transaction and closed when the operation ends. `store migrate` and `store remote` run each command
  as one operation (`runRefBackendMigrate`, `runRefBackendRemote`).
- Transaction boundaries do not change: each step's transaction commits before its effect, as journal-before-effect
  requires, and no lock is held between transactions.
- Nothing else runs while a transaction is prepared. After `prepare` the session holds the transaction's ref locks, so
  its only next step is `commit` or `abort`, with no read, fetch, or other wait in between. Lock hold time stays what it
  is today, which matters while other sessions write the same store.
- A failed transaction ends its session: Git reports the failure on standard error and exits 128, and the
  transactions already committed stay. The caller maps that failure to the same refusal as today, and the next
  transaction opens a new process. An interrupted operation leaves what an interrupted single-transaction process
  leaves today.
- The scope ends the session and waits for its process to exit on every way the operation ends: success, refusal, a
  thrown error, and an interrupt (the interrupt path today exits without cleanup, capture `65c3e82d`). It does so before
  anything removes the repository's directories, since on Windows a live `git` process keeps its file handles open and
  the nightly already shows `EPERM` and `EBUSY` on cleanup. A Windows test ends a command mid-session and then removes
  its temporary root.
- A session holds no ref state between transactions: on Git 2.55, a later transaction in one session saw another
  process's ref write and a `pack-refs` in between and checked its expected value against them, on both the files and
  reftable backends. So a fetch between steps needs no new session, unlike the batch reader the scope resets.
- Measured reach: the session would absorb 10.7% of starts in `store-ref-follow-copy-handoff`, 9.5% in
  `store-ref-copy-journal-exits`, and 6.1% in `store-ref-withdraw-entry-inverse`. These are upper bounds, since rows
  without `-C` or `--git-dir` cannot be told apart by repository. Tree and blob writes stay one process each: sessions
  for them would add 1.1–3.3% each, each with its own line protocol, and blob writes would need a temporary file per
  blob.
- Git 2.53, ARC's floor, documents repeated transactions: `start` "may create a new empty transaction when the
  current one has been committed or aborted already". Before building, confirm the session on Git for Windows,
  including line-by-line replies over its pipes.

### Phase 5 — build each slow fixture once per file

- Most store-suite and slow handler-suite cases rebuild an expensive fixture before the step they assert. In
  `store-ref-follow-copy-handoff`, `lateFollowFixture`'s per-case migrate and follow steps are about 28% of the file's
  starts. In `pre-publication-delta`, the attest, prepare, review, push, pre-publication, and publish fixture is about
  half of each case (inbound `3bf958d7`).
- Each fixture variant is built once per file in a setup hook with its own time limit, snapshotted at the repeated
  suffix, and restored at the same path for each case whose subject it is not. In the follow and copy suites, the
  snapshot follows `preparedRefSync`'s existing per-file template rather than rebuilding it.
- Restoring files does not restore runtime state. What a fixture returns besides files is rebound per case: the actor
  and virtual clock `preparedRefSync` reattaches, closures over tip maps such as `lateFollowFixture`'s `landLate`, and
  their equivalents in the handler fixtures. Same-path restore is used only where a fixture embeds its paths.
- First confirm each fixture writes nothing outside its temporary directory; a fixture that does is restored in full or
  left per case. A few cases keep the whole migration or review flow end to end, so the setup path stays tested.
- `3bf958d7` names the handler files (`pre-publication-delta`, `pre-publication-correction-proof`,
  `review-fan-out-lifecycle`, `session-init.e2e`). Among the store files, the follow and copy suites carry named
  fixtures; the withdraw suites' setup is inline and measured line by line; the import suites leave with
  `cutover-tracked-state-removal`.
- Test-only, so it overlaps no product phase's files; it waits for `cutover-tracked-state-removal` and
  `cutover-notes-removal`, which edit `pre-publication-delta.test.ts`, `e2e/session-init.e2e.test.ts`, and
  `helpers/session-init-fixtures.ts`.

### Not built, with the measurements that decided it

- _Blob staging within a step:_ in the follow and copy suites, 37 and 6 of about 4,300 ref updates follow two blob
  writes, and 178 of 2,854 in withdraw; almost every step writes one blob or none, so staging saves no process.
- _One store operation scope per command:_ `store migrate` and `store remote` already share configuration answers
  within each call (`withRefOperation`). The repeats beyond that are 1.8% and 1.5% in the follow and copy suites and 8.6%
  in withdraw, including `arc.identity`, which phase 3 takes. Widening the scope's staleness from one call to one
  command buys too little. `store-cross-call-sharing` closes on this measurement (2026-12-07), to be reopened if ARC
  gains a long-lived process (a server or watch mode) or a later profile puts cross-call configuration repeats above
  5% of a command's starts.
- _Fewer steps per migration:_ declined (2026-12-07, 10:50 am CT). The per-step transactions are the migration's
  durability points, `store migrate` and `store remote` run rarely for people, and redesigning recovery to save test
  time is not proportionate. Native-Windows scale for large stores is `storage-native-windows-bulk-transport`'s.

### ADR dispositions

- **New ADR** (delivered by this unit): ARC reuses Git answers within one command and never across commands. It
  records the reuse rule above, the store's batched reads against one capture (phase 1), hot readers first with the
  seam memo behind a registered trigger (phase 2), and one ref-update session per store operation with unchanged
  transaction boundaries (phase 4). Each was weighed against alternatives and is likely to be revisited as costs
  change.
- **Phase 3's per-reader decisions and phase 1's capture reuse:** covered by the new ADR, whose rule each applies.
- **The measured declines** (blob staging, a command-wide store scope, fewer migration steps): `none`: nothing is
  delivered, and the measurements are recorded here and at `store-cross-call-sharing`'s close.
- **Phase 5's fixture reuse:** `none`: a tactical test-organization choice.
- **The five-phase scope and order:** `none`: a temporary planning choice.

## Alternatives

- **The per-item store loops (batched point reads against one capture, chosen):**
    - _One `list` per loop:_ a listing covers exactly one family (`ListInputSchema`), while revalidation guards
      personal, work-item, and lineage records together.
    - _The command's store remembering its tip capture:_ no caller changes, but every read in a command would silently
      see the command-start state, and revalidation would need a bypass.
    - _`lookup` accepting `asOf`, as `read` and `list` do:_ each snapshot lookup still reads the saved manifest and its
      objects, so a loop of lookups still starts processes per item.
    - _Callers building their own index from listings:_ each caller re-implements the lookup rules
      `lookupCapturedRefTrees` already owns.
    - _Revalidation through `changes` restricted to the acquired records:_ needs a starting state version the callers
      do not hold.
- **Repeated immutable reads:**
    - _Reader fixes at the hot readers (chosen, with the registered trigger):_ no new mechanism; eight readers hold
      93% of the measured repeats; repeats recur when new readers are added.
    - _A seam memo per command:_ catches every reader, current and future, with one mechanism, at the cost of an
      ambient scope, a remembered-command grammar, invalidation rules, and an override.
    - _A memo per executor instance:_ no ambient state, but executor lifetimes vary (module-level executors live for
      the process, `makeGitExec` for a test case, the store's ports for their store), so the scope would be accidental
      rather than one command.
    - _Callers marking reads as immutable:_ explicit, but every reader must opt in.
- **The store suites' remaining cost:**
    - _A ref-update session per store operation (chosen):_ removes the per-step process start, the cost
      Windows pays, without changing a durability point.
    - _Sessions for tree and blob writes too:_ 1.1–3.3% more each, at the cost of two more line protocols and a
      temporary file per blob.
    - _Per-file time limits set from measured hosted durations:_ `test-suite-contention-hardening`'s, for what still
      exceeds its limit after this unit's re-measure.
    - _Fewer steps per migration:_ declined above.

## Unknowns and Assumptions

- _Session-start baseline:_ inbound `190c857a` recorded 3,358 starts for `--session-init` on 2026-12-04; this checkout
  measured 1,625 on 2026-12-07. The difference (checkout, records held, changes landed between) is unreconciled; the
  measure is fixed on a fixture.
- _Object pruning:_ a remembered answer assumes an object answered present stays present for the command. ARC's
  readers ask about reachable commits and trees, and `gc` keeps recent unreachable objects; spec grounding confirms no
  reader depends on a fresh unreachable object outliving a prune.
- _Windows cost:_ case time divided by Linux starts does not isolate the cost of a start on hosted Windows; the
  re-measure reads hosted case times directly.
- _Write sessions on Windows:_ phase 4's session behavior on Git for Windows is checked before building.

## Scope boundary (Won't Do)

- No change to stored formats, record encoding, or ref topology. The `Store` contract gains phase 1's batched read and
  batched lookup only, recorded in `cohort-state-storage.md` § Shared contracts.
- No push transport or command-line capacity work (`storage-native-windows-bulk-transport`).
- No change to the migration's step boundaries, transaction boundaries, or recovery design; no raised test time limit.
- No process-wide or persisted cache, and no store scope wider than one public operation.
- The 54 nightly timeouts in files where Git cost is not the evident cause go to `ci-cross-platform-hardening`'s
  cause triage, not to this unit or to `test-suite-contention-hardening`'s limits.

## Success measures

Baselines from 2026-12-07 at `main` `00c64171` on Linux; hosted Windows durations from the nightly run `47789551373`.
Start counts are the commitments; each is measured with the corrected counter (phase 2), per command or per case as
named, without fixture construction. Effects on the nightly's timeouts are hypotheses that `13ac8a2e`'s re-measure
checks. Targets accepted 2026-12-07 (Owner, 11:46 am CT):

| Measure                                                | Baseline                           | Target                                  |
| ------------------------------------------------------ | ---------------------------------- | --------------------------------------- |
| `arc status --session-init`, this repository           | 1,625 starts                       | at most 850 (phase 1 predicts ~790)     |
| `--session-init` on a fixture at 20 and 200 work units | to take before building            | see below                               |
| `pre-publication-delta.test.ts`, per command           | phase 2's counter, before building | at least 25% fewer starts               |
| `pre-publication-delta.test.ts`, per case              | about 500 starts                   | at least 50% fewer starts, with phase 5 |
| `review-status-base-movement.test.ts`, per command     | phase 2's counter, before building | at least 25% fewer starts               |
| `delivery-position` review-fix case                    | 5,329 starts                       | at least 25% fewer starts               |
| `store-ref-follow-copy-handoff.test.ts`, per case      | median 716 starts                  | at least 25% fewer starts               |
| `store-ref-copy-journal-exits.test.ts`, per case       | 609 starts                         | at least 25% fewer starts               |
| `store-ref-withdraw-entry-inverse.test.ts`, per case   | 352 starts                         | at least 10% fewer starts               |

- _Session-init fixture:_ two stores of 20 and 200 work units, a quarter of them finished, each with an inbox and
  working memory; one `arc status --session-init` counted on each. Listings and batch readers stay within 10% between
  the two; starts may grow only by the history walk that `terminal-reference-aliases.ts` takes for each finished unit
  (`store.history`).
- _Bases of the store-suite targets:_ in the follow and copy suites, repeated listings up to 3.8%, phase 4's session
  up to 10.7%, and phase 5's fixtures 16–30%; in withdraw, repeated listings up to 7.7%, the session up to 6.1%, and
  `arc.identity` 3.5%. Each is an upper bound, so the targets sit below their sum.

**Hypotheses for the nightly's 229 Git-cost timeouts:**

- 48 leave with `cutover-tracked-state-removal` (import suites 42, cutover-window suites 6); this unit claims none.
- Handler files (52): most clear, since each command sheds a quarter or more of its starts and a fixture-dominated case
  about half.
- Follow and copy suites (75) and withdraw suites (38): some clear; their per-step transactions and captures remain.
  Whatever still exceeds its limit after the re-measure goes to `test-suite-contention-hardening` as a per-file limit set
  from measured hosted durations (its inbound `d662b4df`).
- Other store suites (16): not measured; no hypothesis.

**Also:** no case limit is raised before the re-measure. Correctness: a test that changes the value between reads for
each phase 3 decision; a concurrent-write test for each reused capture; an interruption test, a failed-transaction
test, and a Windows mid-session cleanup test for phase 4's session.

## Boundary fit

`stays one WU`: one concern, Git process cost. Phase 4 changes the store's write seam and phase 5 changes only tests;
each is independently deliverable, so a cut stays possible and would be dated at the split. With blob staging and the
command-wide store scope dropped, the spec should sit well under the project's 1,500-line mark.

## Neighbors

- `store-cross-call-sharing`: closes on phase 3's and the declines' measurements, with its reopen trigger; its inbound
  entries go here (`fcd78bcf` to phase 3, `6fc9f9d9` to phase 1's capture reuse) or are disposed at the close.
- `cohort-state-storage.md`: owns the storage contract (§ Shared contracts) and the store-process-cost line this unit
  continues (§ Store process cost).
- `storage-native-windows-bulk-transport`: keeps push capacity; this unit's writes stay local and on stdin.
- `review-orchestration-right-sizing`: may change the review readers phase 3 decides; re-checked before tasks.
- `test-suite-contention-hardening`: holds limits until this unit's re-measure (`13ac8a2e`), then sets per-file limits
  from measured durations for what remains.
- `ci-cross-platform-hardening`: takes the timeouts outside Git cost; plans after this draft.
- `cutover-tracked-state-removal`: changes `lib/git/index.ts`, `object-id.ts`, `foreign-artifact-detection.ts`, and
  `worktree-marker.ts`, not the process seam; build after it lands or re-derive.

## Inbound dispositions

| Entry      | Outcome                    | Folded into                                      | Reason               |
| ---------- | -------------------------- | ------------------------------------------------ | -------------------- |
| `190c857a` | fold                       | Earlier evidence; phase 2                        | own-work coverage    |
| `49384a59` | fold (Git rereads)         | Earlier evidence; phases 1, 2, 3                 | own-work coverage    |
| `49384a59` | errand (Node-side stretch) | personal § Errand `50a0ab56`                     | not Git process cost |
| `7e639611` | fold                       | Phase 1; success measures (session-init fixture) | own-work coverage    |
| `3bf958d7` | fold                       | Phase 5                                          | own-work coverage    |

## Continuity

- **Resolved:**
    - Scope is Git process cost (Owner, 2026-12-07, 10:33 am CT, with `project-manager.ARC`'s changes); `Class`
      `Heavy`; priority `P1`; the slug stays `git-read-reuse`.
    - Nothing is remembered across commands, and no cache exists only in tests.
    - Hot readers first, with the seam memo behind the registered 10% trigger (10:50 am CT); the trigger's counter and
      the bare-ID check's object-format rule as the first design review settled them (11:35 am CT).
    - The first design review's sixteen findings fold here (11:35 am CT): the reuse rule, batched point reads, the
      review port's held listing, phase 3's decisions, and phase 5's snapshot boundary. Blob staging and the
      command-wide store scope are not built; `store-cross-call-sharing` closes on its measurement
      (`project-manager.ARC` agreed, with the reopen trigger).
    - Phase 4's ref-update session per store operation, with `project-manager.ARC`'s two conditions; the re-proposed
      targets with timeout effects as hypotheses; and store-suite timeouts still over their limit after the re-measure
      going to `test-suite-contention-hardening`'s per-file limits, not back to the migration's recovery design (Owner,
      11:46 am CT, `project-manager.ARC`'s view).
- **Open (spec grounding, not design):** each reused capture's compare-and-swap coverage; each fixture's runtime
  state; the withdraw suites' inline setup; the session-init fixture baseline; phase 4's Git for Windows check.
- **Next:** a fresh design review (loop 2), then the draft's interlock.

---
