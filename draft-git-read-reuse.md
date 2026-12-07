# Draft: Git Read Reuse

- **Origin:** [internal] — minted at the 2026-10-30 housekeep drain from a `USER-INBOX § Work Unit` capture (the
  review-fix continue speed Errand, 2026-10-29) and a retained `§ Errand` capture of the same concern (the
  review-status timeout repair, 2026-10-19). Widened at planning on 2026-12-07 from a memo of repeated Git reads to
  the Git process cost of ARC's commands as a whole, on that day's re-profile.
- **Purpose:** Cut the Git processes ARC starts per command where the starts actually are: the ref store's per-item
  reads, repeated reads in a handful of hot readers, and test fixtures rebuilt for every case.
  Hosted Windows pays far more per process start than Linux, so the same work that slows every session start times out
  the suite there.
- **Class:** `Heavy` (derivation: what may be reused within a command, each reader's freshness, and the store's
  batched reads must be designed; composed from existing store and process-seam patterns, not invented).
- **Readiness:** maturing. Direction approved 2026-12-07 (Owner, 10:33 am CT, with `project-manager.ARC`'s eight
  changes) and revised at 10:50 am CT. The first design review (11:35 am CT) returned the draft to shaping, and the
  decisions it left were approved at 11:46 am CT. The second review loop's first pass folded sixteen corrections
  (12:11 pm CT). Its fix check found the same two causes in a third consecutive look, and the draft was cut back
  (12:33 pm CT): the ref-update session moved to `store-cross-call-sharing`, and mutable-read decisions joined the
  reader fixes. A second fix check's five corrections fold here (about 1 pm CT); that loop's second pass follows.

---

## Problem / Motivation

### Where the starts are (re-profile, 2026-12-07)

Traced with `GIT_TRACE2_EVENT` at `main` `00c64171` on Linux, each start attributed to its caller by the JavaScript
stack at spawn. Counts are top-level `git` starts. "Immutable repeats" counts repeats of an identical immutable read or
repository constant in the same test case with no Git write between them, an upper bound for one command.

| Workload                                          | Starts | Store reads | Immutable repeats | Mutable repeats |
| ------------------------------------------------- | -----: | ----------: | ----------------: | --------------: |
| `arc status --session-init`, this repository      |  1,625 |       1,474 |                2% |              1% |
| `review-status-base-movement.test.ts`, 22 cases   | 31,364 |       7,006 |               38% |             12% |
| `pre-publication-delta.test.ts`, 24 cases         | 12,167 |       1,401 |               36% |             17% |
| `delivery-position` review-fix case, 1 case       |  5,329 |         400 |               32% |             13% |
| `store-ref-follow-copy-handoff.test.ts`, 24 cases | 17,523 |       9,322 |                0% |              0% |

- _Session start:_ 748 of `--session-init`'s starts are full `refs/arc/` tip listings and 487 are `cat-file --batch`
  readers. Two loops in the user-reference reconcile call the store once per item and cost 838 starts:
  `artifactAliasTransitions` calls `store.lookup` once per alias candidate (491 listings), and
  `revalidateLifecycleRecords` calls `store.read` once per acquired record (174 listings and 173 batch readers). Each
  `lookupRefRecord` runs `readRefTips` before it consults the process-level lookup cache in `readCapturedLookupTrees`, so
  a cached lookup still costs one full listing.
- _Session-start growth:_ each `store.history` call starts with its own tip listing, and two probes walk the same
  finished units' history through `readTerminalReferenceAliases`: the current work unit's (`storeLineageEnumeration`)
  and the personal one (`resolveTerminalAliases`), 15 walks each here. The personal reconcile then looks up each
  former name a walk finds, and `resolveAliases` each distinct alias, one slug at a time, each lookup with its own
  listing. Both counts grow with finished and renamed units.
- _Review commands:_ in `review-status-base-movement`, 1,838 full listings. About 660 come from the review response
  port (`createReviewResponsePort`), whose every read and list takes a fresh outcomes listing through
  `createReviewFactAccess`'s kind-wide `snapshot`: a median of 6 per command and up to 63. `readReviewReadinessBinding`
  takes three kind listings per call (a median of 8 per command), the reconcile alias loop adds 207, and project
  identity reads about 100.
- _Handler readers:_ counted within each command and keyed by visible repository, most repeated immutable reads are a
  reader repeating its own read: 18.4% of `pre-publication-delta`'s starts against 5.5% that repeat another reader's,
  and 34.1% against 3.8% in `review-status-base-movement`. The contribution proofs (`verifyCoordinate` and
  `readContributionCoordinate`, which run the same `rev-parse <oid>^{tree}` and `rev-parse --verify <oid>^{commit}`
  reads) hold 44% of `pre-publication-delta`'s repeats and 66% of `review-status-base-movement`'s, and ten readers hold
  90% in the first. After the proofs come `readGit` in the local review repository target, `resolveCommonDir`, the
  candidate subject's reads (`collectGitCandidateSubject`, `readEntries`), the local review lock helpers
  (`withRepositoryReviewOperationLock`, `withRepositoryLocalReviewLock`), `readMergeBases`, `readCommit` in the
  effective target, and `ancestry`. Repository constants add 848 starts, 376 of them `resolveCommonDir`: each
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
  the shipped per-call scope (`withRefOperation`) does not already share; the rows record no public-call or lock
  boundary, so the figure includes reads a held lock requires fresh.

### Per command (2026-12-07)

Each test statement's product starts grouped as one command, keyed by the visible repository and arguments. A repeat
counts when its reader, or another, made the same immutable read earlier in the command:

| File                                  | Starts | Immutable, same reader | Immutable, another reader's |
| ------------------------------------- | -----: | ---------------------: | --------------------------: |
| `pre-publication-delta.test.ts`       | 12,076 |                  18.4% |                        5.5% |
| `review-status-base-movement.test.ts` | 29,429 |                  34.1% |                        3.8% |

- On the same grouping, with a ref-moving write ending a stretch, the effective target's repeated HEAD and base reads
  are up to 0.6% and 0.3% of starts, and merge-tree capability checks up to 0.1% each. In
  `review-status-base-movement`, the readiness binding's repeated listings are up to 0.7% and the reconcile loops' up
  to 0.7%; most store listings' stacks end inside the store, so the review response port's share cannot be split by
  command.
- The `delivery-position` case and `candidate-lineage.test.ts` traces carry no test-statement frame, so they cannot be
  split by command.
- These are upper bounds: one test statement can make several invocations, no lock boundary is recorded (so a read a
  held lock keeps fresh can count as a repeat), the rows record no working directory or exit status, and arguments
  are cut at 160 characters. The rows and scripts behind every figure here are kept with the run evidence.

### Store-suite composition (2026-12-07)

- _Import and cutover-window suites:_ 42 of the 177 store-suite timeouts are in the `store-ref-import-*` files and 6 in
  the cutover-window suites. `cutover-tracked-state-removal` deletes the import (`lib/store/ref/import/`) with its 39
  suites and the window's tooling with its suites, so those 48 timeouts leave with it.
- _Withdraw suites:_ in `store-ref-withdraw-entry-inverse`, `readSyncRefs` captures are 25%, configuration reads about
  10%, ref transactions 9%, `syncRefIsAncestor` checks 4%, and `arc.identity` reads 3.5%, of which 128 (0.4%) repeat
  within a command. Their fixture setup is inline in the test bodies.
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

One unit for ARC's Git process cost, phased by payoff and risk. Phases 1 and 2 cut what people pay on every command;
phase 3 cuts what the suite rebuilds for every case. Phase 3 touches only tests and builds alongside the product phases
with no file overlap.

### When an answer may be reused within a command

Every phase applies one rule. Nothing is remembered beyond one command, and no cache exists only in tests.

- **Reuse:** an answer read once may serve later reads in the same command only when no write the command makes can
  change it. The command's own fetch, ref, configuration, or replace-ref writes drop the answers they can change.
- **Accepted staleness:** the command accepts one command's staleness to other processes' changes that do not detect
  movement: configuration, replace refs, shallow-history changes, and records another process writes. It is the
  staleness the shipped per-call store scope already accepts outside locks
  (`spec-store-operation-git-access.md` § 7.5), held for one command.
- **Always fresh:** a read whose purpose is to detect movement is never served from an earlier answer. That covers
  revalidation of acquired records, every endpoint observation that validates a Candidate request, re-reads under a
  held lock or after the command's own write (push admission's re-read of designation and transport under the
  comparison lock, § 7.4), and the ref captures store decisions act on.
- **Exact forms:** an immutable answer is keyed by repository, arguments, and every execution option that changes it.
  A diff qualifies only with rename detection pinned (`--no-renames`), since `diff.renames` changes its output.

### Phase 1 — store reads at one capture

- **Batched point reads.** The `Store` contract gains a batched read of exact references and a batched slug lookup.
  Each runs as one public operation that lists the store's tips once and reads objects through that operation's batch
  reader:
    - Each item's result is what one `store.read` or `store.lookup` of that item returns today: the same record or
      match, and the same refusal, including a lookup's per-slug refusal for an unreadable holder or an ambiguity.
    - Results come back in item order, and an error thrown for one item is that item's result, met at its position.
      A caller consuming them in order therefore stops at the same outcome as its loop of single calls today: an
      earlier item's refusal or changed version still reaches it before a later item's error. An error that belongs
      to no one item, such as a failed listing, ends the call.
    - The only change is shared state: where a single call lists the store's tips today, the batch's items share one
      listing, and all items share the operation's batch reader.
    - The lookup takes slugs only: `artifactAliasLookup` is the loop that needs it, and the lineage lookup in
      `queryUidDisposition` resolves one UID at a time.
    - The batch promises answers from one tip listing, not one committed store state: on the files backend a listing
      can see a multi-ref transaction half-applied. Writes keep their record-version observations (a batch write's
      `observations`) as the check that binds what they acted on.
    - Acceptance: the existing single-read and lookup suites pass through the batched path, with one item and with
      several; a batch mixing results (a record beside a missing, unreadable, or ambiguous one) returns each item's
      single-call result; and an item whose outcome ends a caller's loop, followed by one that throws, still ends it
      with the earlier outcome.
    - The in-repository backend answers with its existing per-item reads. The addition is recorded in
      `cohort-state-storage.md` § Shared contracts.
- **The reconcile loops.** `artifactAliasTransitions` resolves every alias candidate through one batched lookup.
  `revalidateLifecycleRecords` reads every acquired record through one batched read and compares each version in item
  order as it does today, returning the first refusal or version conflict. It stays fresh and keeps today's guarantee
  and per-record refusals: each acquired record's version is compared against a read taken after preparation, which
  binds the acquired record versions as the storage-evolution strategy's freshness rule asks ("Freshness binds records,
  never the store"). Its ten callers (session init's reconcile, the decompose paths, rename, the lifecycle executor,
  and others) keep calling it unchanged.
- **The review response port.** `createReviewResponsePort` keeps the outcomes listing it took for the life of its review
  port binding (`bindReviewFamilyPorts`) and passes its state to the evidence and selector reads, as `responses.ts`
  already does within one read. A review write through the same binding drops it, and a read under a held review lock
  takes a fresh listing. `readReviewReadinessBinding` reads through the same held listings, and a command binds its
  review ports once. Each request's diagnostics stay scoped to the kinds it reads.
- Snapshot reads (`readSnapshotRecord`, through `snapshotView`) read a saved manifest and the objects it names without
  listing tips on the ordinary path; when saved objects are missing, `unavailableSnapshot` lists the history refs to
  name the remedy, and that stays.

### Phase 2 — repeated reads in hot readers

Within each command, a reader repeating its own read is 18.4% of `pre-publication-delta`'s starts and 34.1% of
`review-status-base-movement`'s, and another reader's read 5.5% and 3.8%. The design-proportionality check therefore
returned `revise` on a seam memo first: fixing the hot readers meets the goal with no new mechanism, and a trigger
registered now decides whether anything more is designed (approved 2026-12-07, 10:50 am CT).

- _Immutable reads:_
    - Each hot reader stops repeating its own reads, and readers that repeat each other's reads share one answer, in
      the order the command-local ranking gives: the contribution proofs (`verifyCoordinate`,
      `readContributionCoordinate`) first, which run the same coordinate reads and share one proof.
    - The review and delivery compositions share one `RepositoryGitCommonStatePublisher` per command, passed down from
      where the command starts, instead of building one per call.
    - A bare `rev-parse --verify <full-oid>` is replaced by a local check only for an input already known to be a full
      object ID in the repository's own object format, read once per command. The check keeps today's behavior: Git
      checks a bare full ID's form, not the object's existence, and accepts it only in the repository's format
      (`GIT_OBJECT_ID_PATTERN` accepts both lengths). Any other input still goes to Git. A reader that meant an
      existence check is a defect to surface.
    - The peeled forms (`<oid>^{commit}`, `<oid>^{tree}`) check existence and type, so they stay, or a reader's several
      checks go through one `cat-file --batch-check`.
- _Mutable reads, decided per reader:_ each decision applies the reuse rule and carries a test that changes the value
  between the two reads and shows the decided behavior.
    - _Endpoints and base:_ every `observeEndpoints` call in `projectGitCandidateApplicability` stays fresh, including
      the `currentBase` read inside it. On the subject-equality path the first call is the only movement check, as the
      unit test "checks endpoint movement before the subject-equality fast path" requires. Only the reads that build
      the request are read once and passed down: the live HEAD and base `projectGitCandidateEffectiveTarget` reads when
      no fixed target is given.
    - _Push URL:_ `readRemoteTransports` and `readNamedTransport` both run `remote get-url --push --all <name>` under
      different remembered keys. They derive from one remembered read, and each keeps its own validation (inbound
      `fcd78bcf`). Push-URL reads are 1.0–2.5% of the three store suites' starts.
    - _Merge-tree capability:_ `supportsMergeTreeWriteTree` already remembers the answer per executor; its repeats
      (`resolveCanary`) come from separate executors in one command, which share the answer per repository.
    - The review readers feed base-movement handling, which `review-orchestration-right-sizing`'s draft (from
      2026-12-08) may change; these decisions are re-checked against that draft before the task list.
- _Trigger for a seam memo:_ after the reader fixes, measure repeats of another reader's identical successful read
  within one invocation. Invocations are each CLI action, each `runHandlerAt` call and in-process review `invoke`,
  `invokeStoreMigrate` and `invokeStoreRemote`, and the tests' direct calls into a command's entry
  (`resolveReviewStatus` through `createReviewStatusPort`, and `handleReviewLocalPrepare`); never a test statement. In
  the `delivery-position` case, each replayed `delivery review-fix continue` is its own `runHandlerAt` call through
  `runArcWithStdin`. Reads are keyed by working directory, arguments, and the options that change the answer; the trace
  records each start's working directory, exit status, and invocation. If those repeats exceed 10% of all starts in
  `pre-publication-delta.test.ts`, `review-status-base-movement.test.ts`, or the `delivery-position` review-fix case, a
  seam memo is designed as a follow-on, scoped at the same invocations and admitting calls only through an allowlist of
  execution options. Otherwise none is. Before any reader fix those repeats are 5.5% and 3.8% in the first two files.

### Phase 3 — build each slow fixture once per file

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
- _One store operation scope per command:_ declined as this unit's scope decision. `store migrate` and `store remote`
  already share configuration answers within each call (`withRefOperation`). Identical configuration reads repeated
  beyond that are 1.8% and 1.5% of the follow and copy suites' starts and 8.6% of withdraw's (8.2% without
  `arc.identity`), measured without public-call or lock boundaries, so how much a wider scope could serve outside locks
  is unknown. `store-cross-call-sharing` stays open for that question with a decision point: at this unit's landing
  re-measure, withdraw's cross-call configuration repeats are measured with call and lock boundaries, and the Owner
  schedules or closes it on the numbers.
- _A ref-update session per store operation:_ moved to `store-cross-call-sharing` (Owner, 12:33 pm CT), decided at the
  same re-measure. One `update-ref --stdin` process would run each step's transaction in turn, absorbing up to 10.7%,
  9.5%, and 6.1% of the three store suites' starts. Two behaviors are unresolved. A retained process keeps the
  configuration it started with: on Git 2.55, after a `core.hooksPath` change between transactions, it committed
  through the old hook where a fresh process refused. And the sync deadline has two boundaries: `bindDeadline` admits
  an uninterruptible transaction while the deadline signal is live, even past the clock end, as
  `store-ref-transaction-deadline.test.ts` requires. Its conditions and probes are that unit's inbound `56c3c8fa`.
- _Capture reuse in the store suites:_ no capture site today is guarded on every branch. `markSwitchBegun` returns
  without a transaction when its captured value already matches, so a compare-and-swap on its write branch protects
  nothing on the other. Repeated listings are 3.7–7.7% of the store suites' starts.
- _Identity once per store instance:_ a store instance can outlive one invocation (`lazyStore` keeps its backend, and
  test helpers reuse instances across operations), and identity falls back to `user.name`, so a longer lifetime could
  serve another invocation's identity. `withOperationIdentity` keeps it per public operation; within a command its
  repeats are 0.4% of withdraw's starts.
- _A seam memo designed now:_ another reader's repeats are 3.8–5.5% of starts before any reader fix, so the trigger
  decides.
- _Sharing session start's history walks and batching its personal alias lookups:_ the growth stays. Each finished
  unit with a lineage transition costs up to one walk per probe that reads it, and the personal reconcile one lookup
  per former name and per distinct alias, each with its own listing. The session-init fixture counts both at two
  record counts, so a later decision has the numbers (Owner, 12:33 pm and about 1 pm CT).
- _Fewer steps per migration:_ declined (2026-12-07, 10:50 am CT). The per-step transactions are the migration's
  durability points, `store migrate` and `store remote` run rarely for people, and redesigning recovery to save test
  time is not proportionate. Native-Windows scale for large stores is `storage-native-windows-bulk-transport`'s.

### ADR dispositions

- **New ADR** (delivered by this unit): ARC reuses Git answers within one command and never across commands. It
  records the reuse rule above, the store's batched point reads from one tip listing (phase 1), and hot readers first
  behind a registered trigger (phase 2). Its rejected alternatives record the measured declines: blob staging, a
  command-wide store scope, fewer migration steps, capture reuse, identity per store instance, and a seam memo designed
  now. Each was weighed against alternatives and is likely to be revisited as costs change.
- **Phase 2's per-reader decisions on mutable reads:** covered by the new ADR, whose rule each applies.
- **Phase 3's fixture reuse:** `none`: a tactical test-organization choice.
- **The three-phase scope and order:** `none`: a temporary planning choice.

## Alternatives

- **The per-item store loops (batched point reads from one tip listing, chosen):**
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
    - _Reader fixes at the hot readers (chosen, with the registered trigger):_ no new mechanism; a reader's own
      repeats are 18–34% of starts and another reader's 4–6%; repeats recur when new readers are added.
    - _A seam memo per command:_ catches every reader, current and future, with one mechanism, at the cost of an
      ambient scope, a remembered-command grammar, invalidation rules, and an override; designed only if the trigger
      fires.
    - _A memo per executor instance:_ no ambient state, but executor lifetimes vary (module-level executors live for
      the process, `makeGitExec` for a test case, the store's ports for their store), so the scope would be accidental
      rather than one command.
    - _Callers marking reads as immutable:_ explicit, but every reader must opt in.
- **The store suites' remaining cost:**
    - _Each slow fixture built once per file (chosen, phase 3):_ removes the per-case rebuild, 16–30% of the follow and
      copy suites' starts.
    - _A ref-update session per store operation:_ removes the per-step process start, the cost Windows pays, but
      leaves the process's start-time configuration and the deadline's admission boundary to settle; moved to
      `store-cross-call-sharing` above.
    - _Capture reuse with every branch guarded:_ `markSwitchBegun`'s no-op branch would verify its expected value
      too, through a transaction that only verifies, rather than taking a new capture; left for a measurement that
      shows the 3.7–7.7% of repeated listings is worth it.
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

## Scope boundary (Won't Do)

- No change to stored formats, record encoding, or ref topology. The `Store` contract gains phase 1's batched read and
  batched slug lookup only, recorded in `cohort-state-storage.md` § Shared contracts.
- No push transport or command-line capacity work (`storage-native-windows-bulk-transport`).
- No change to the migration's step boundaries, transaction boundaries, or recovery design, and no ref-update session
  (`store-cross-call-sharing`); no raised test time limit.
- No process-wide or persisted cache, and no store scope wider than one public operation.
- The 54 nightly timeouts in files where Git cost is not the evident cause go to `ci-cross-platform-hardening`'s
  cause triage, not to this unit or to `test-suite-contention-hardening`'s limits.

## Success measures

Baselines from 2026-12-07 at `main` `00c64171` on Linux; hosted Windows durations from the nightly run `47789551373`.
Start counts are the commitments. A per-command target counts each invocation's starts with phase 2's counter; a
per-case target is the file's total starts, setup and hooks included, divided by its cases, counted the same way on
both revisions. Effects on the nightly's timeouts are hypotheses that `13ac8a2e`'s re-measure checks. Targets accepted
2026-12-07 (Owner, 11:46 am CT) and revised at 12:11 and 12:33 pm CT:

| Measure                                                | Baseline                           | Target                                  |
| ------------------------------------------------------ | ---------------------------------- | --------------------------------------- |
| `arc status --session-init`, this repository           | 1,625 starts                       | at most 850 (phase 1 predicts ~790)     |
| `--session-init` on a fixture at 20 and 200 work units | to take before building            | see below                               |
| `pre-publication-delta.test.ts`, per command           | phase 2's counter, before building | at least 15% fewer starts               |
| `pre-publication-delta.test.ts`, per case              | 507 starts                         | at least 50% fewer starts, with phase 3 |
| `review-status-base-movement.test.ts`, per command     | phase 2's counter, before building | at least 25% fewer starts               |
| `store-ref-follow-copy-handoff.test.ts`, per case      | 730 starts                         | at least 15% fewer starts               |
| `store-ref-copy-journal-exits.test.ts`, per case       | 609 starts                         | at least 15% fewer starts               |

- _Session-init fixture:_ a checkout holding a current work-unit claim, with the invoking person's inbox and working
  memory, in two stores of 20 and 200 work units. A quarter of the units carry a renamed alias and a quarter an
  abandon or decompose transition, which both probes read. One `arc status --session-init` is counted on each.
  Listings and batch readers outside history walks and the personal alias lookups stay within 10% between the two.
  History walks (`store.history`, each starting with its own tip listing) are counted per probe,
  `storeLineageEnumeration` and `resolveTerminalAliases`, at most one per probe for each unit whose transition that
  probe reads. The personal alias lookups (`resolveTerminalAliases`' lookup of each former name, and
  `resolveAliases`) are counted separately.
- _Bases of the targets:_ per command, `pre-publication-delta`'s repeats are up to 18.4% of starts from a reader's own
  reads, 5.5% from another's, and up to 0.7% from the mutable reads phase 2 decides, about 25% in all;
  `review-status-base-movement`'s are 34.1%, 3.8%, and up to 1.8% with phase 1's listings, about 40%. In the follow
  and copy suites, phase 3's fixtures are 16–30% of starts. Each is an upper bound, so the targets sit below it.
  `store-ref-withdraw-entry-inverse` and the `delivery-position` case carry no target: withdraw's only measured lever
  was the ref-update session, and the case's repeats cannot be split by command.

**Hypotheses for the nightly's 229 Git-cost timeouts:**

- 48 leave with `cutover-tracked-state-removal` (import suites 42, cutover-window suites 6); this unit claims none.
- Handler files (52): some clear; review-status commands shed a quarter or more of their starts, and a
  fixture-dominated case about half.
- Follow and copy suites (75) and withdraw suites (38): few clear. Follow and copy rest on phase 3's fixtures alone,
  withdraw has no lever in this unit, and their per-step transactions and captures remain. Whatever still exceeds its
  limit after the re-measure goes to `test-suite-contention-hardening` as a per-file limit set from measured hosted
  durations (its inbound `d662b4df`).
- Other store suites (16): not measured; no hypothesis.

**Also:** no case limit is raised before the re-measure. Correctness: a test that changes the value between reads for
each of phase 2's mutable-read decisions, and phase 1's batched-path acceptance.

## Boundary fit

`stays one WU`: one concern, Git process cost. Phase 3 changes only tests and is independently deliverable, so a cut
stays possible and would be dated at the split. The ref-update session went to `store-cross-call-sharing`, where it is
decided with the cross-call scope. With the declines, the spec should sit well under the project's 1,500-line mark.

## Neighbors

- `store-cross-call-sharing`: stays open with a decision point at this unit's landing re-measure (§ Not built), now
  covering the ref-update session too, whose conditions and probes are in its inbound. It keeps `6fc9f9d9` and today's
  proxy figure; its inbound `fcd78bcf` (the push-URL read) is phase 2's here and moves at that unit's next pass.
- `cohort-state-storage.md`: owns the storage contract (§ Shared contracts) and the store-process-cost line this unit
  continues (§ Store process cost).
- `storage-native-windows-bulk-transport`: keeps push capacity.
- `review-orchestration-right-sizing`: may change the review readers phase 2 decides; re-checked before tasks.
- `test-suite-contention-hardening`: holds limits until this unit's re-measure (`13ac8a2e`), then sets per-file limits
  from measured durations for what remains.
- `ci-cross-platform-hardening`: takes the timeouts outside Git cost; plans after this draft.
- `cutover-tracked-state-removal`: changes `lib/git/index.ts`, `object-id.ts`, `foreign-artifact-detection.ts`, and
  `worktree-marker.ts`, not the process seam; build after it lands or re-derive.

## Inbound dispositions

| Entry      | Outcome                    | Folded into                                      | Reason               |
| ---------- | -------------------------- | ------------------------------------------------ | -------------------- |
| `190c857a` | fold                       | Earlier evidence; phase 2                        | own-work coverage    |
| `49384a59` | fold (Git rereads)         | Earlier evidence; phases 1 and 2                 | own-work coverage    |
| `49384a59` | errand (Node-side stretch) | personal § Errand `50a0ab56`                     | not Git process cost |
| `7e639611` | fold                       | Phase 1; success measures (session-init fixture) | own-work coverage    |
| `3bf958d7` | fold                       | Phase 3                                          | own-work coverage    |

## Continuity

- **Resolved:**
    - Scope is Git process cost (Owner, 2026-12-07, 10:33 am CT, with `project-manager.ARC`'s changes); `Class`
      `Heavy`; priority `P1`; the slug stays `git-read-reuse`.
    - Nothing is remembered across commands, and no cache exists only in tests.
    - Hot readers first, with a seam memo behind the registered 10% trigger (10:50 am CT); the trigger's counter and
      the bare-ID check's object-format rule as the first design review settled them (11:35 am CT).
    - The first design review's findings (11:35 am CT): the reuse rule, batched point reads, the review port's held
      listing, the per-reader mutable-read decisions, and the fixtures' snapshot boundary. Blob staging and the
      command-wide store scope are not built. Store-suite timeouts still over their limit after the re-measure go to
      `test-suite-contention-hardening`'s per-file limits, not to the migration's recovery design (11:46 am CT).
    - The second loop's first pass (12:11 pm CT, with `project-manager.ARC`'s view): every endpoint observation stays
      fresh; batched reads promise one tip listing, not one state; the lookup takes slugs only; capture reuse,
      identity per store instance, and a seam memo designed now are not built; `store-cross-call-sharing` stays open
      with a decision point; per-case targets use file totals.
    - The cut-back after that pass's fix check (12:33 pm CT, with `project-manager.ARC`'s view): batched reads are a
      contract on each item's single-call result; the ref-update session moves to `store-cross-call-sharing`, decided
      at the same re-measure; mutable-read decisions join phase 2; the `delivery-position` and `candidate-lineage`
      traces carry no per-command claim; targets sit below measured upper bounds, with no withdraw or
      `delivery-position` target; session start's history-walk growth is stated and counted, not shared.
    - The cut-back's fix check (about 1 pm CT): batched results come back in item order with a thrown item error at its
      position; the trigger counts invocations, never test statements; statement-grouped figures are upper bounds;
      the personal alias lookups' growth is stated and counted, as the history walks' is.
- **Open (spec grounding, not design):** each fixture's runtime state; the withdraw suites' inline setup; the
  session-init fixture baseline.
- **Next:** the second loop's second pass, its last, then the draft's interlock.

---
