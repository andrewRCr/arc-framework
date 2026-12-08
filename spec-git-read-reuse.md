# Spec (`detailed` · `RFC`): git-read-reuse

- **Origin:** [internal]

- **Purpose:** Cut the Git processes ARC starts per command where the starts actually are. That means the ref store's
  per-item reads, the repeated reads in a few hot readers, and the slow test fixtures rebuilt for every case. Hosted
  Windows pays far more per Git start than Linux, so the same starts that slow every session start time the suite out
  there.

---

## Introduction / Context

### Where the starts are

All figures were counted with the counter defined in § 5 (Measurement) at `main` `00c64171`, on Linux. They describe
that head. The baselines the success criteria compare against are retaken at the work branch's base (§ 5.4).

| Workload                                                    |  Starts | Per case |
| ----------------------------------------------------------- | ------: | -------: |
| `arc status --session-init`, this repository                |   2,564 |        — |
| `pre-publication-delta.test.ts` (24 cases)                  |  12,164 |      507 |
| `review-status-base-movement.test.ts` (22 cases)            |  30,189 |    1,372 |
| `pre-publication-correction-proof.test.ts` (26 cases)       |  12,622 |      485 |
| `markdown-fix.test.ts`, its five large-corpus cases         |   1,183 |        — |
| `store-ref-follow-copy-handoff.test.ts` (24 cases)          |  17,520 |      730 |
| `store-ref-copy-journal-exits.test.ts` (21 cases)           |  12,833 |      611 |

- **Session start.** Of the 2,564 starts, 1,584 are two loops' tip listings.
    - In the current work unit's reconcile (`createStoreReconcilePrepareContext`), `artifactAliasTransitions` calls
      `store.lookup` once for each alias candidate, which is 1,410 tip listings. `artifactAliasCandidates` takes every
      hyphenated lowercase token in the current work unit's records as a candidate, so this loop grows with the
      length of that unit's text.
    - In the user-reference reconcile (`createStoreUserReferencePrepareContext`), `revalidateLifecycleRecords` calls
      `store.read` once for each acquired record, which is 174 listings.
    - Every `lookupRefRecord` lists the store's tips (`readLookupTrees` → `readRefTips`) before it consults the
      process-level lookup cache in `readCapturedLookupTrees`, so even a cached lookup costs one full listing.
    - A live `readRefRecord` of a reference that is not a work-item or cohort UID lists the tips
      (`readBoundRecord`). A UID read reads its ref directly when the live UID ref resolves to a commit
      (`readUidRefRecord`), and otherwise lists the tips, searching the archive when the ref is absent
      (`readArchivedRecord`).
- **Review and candidate commands.** Under § 5's definition, a start that repeats an identical successful read made
  earlier in the same invocation is 44.6% of `pre-publication-delta`'s starts and 55.0% of
  `review-status-base-movement`'s.
    - Reads a command-scoped memo could serve (§ 5.3) are 24.8% and 26.7%.
    - The rest are reads the design keeps fresh or does not change, such as `HEAD` and base movement checks, store
      listings and `arc.identity`.
- **Hot readers.** Two files carry the trigger's measure. In each, the readers that make the servable repeats
  concentrate:
    - The contribution coordinate reads lead in both: `verifyCoordinate` and `readContributionCoordinate`, which run
      the same `rev-parse --verify <oid>^{commit}` and `rev-parse <oid>^{tree}` pair. They make 48% and 76% of the
      servable repeats.
    - In `pre-publication-correction-proof`, servable repeats are 25.9% of starts.
- **Markdown fix.** 1,124 of the large-corpus cases' 1,183 starts resolve the checkout's two Git directories
  (`--absolute-git-dir`, `--git-common-dir`) again for each candidate path. `prepareMarkdownFix` validates each
  candidate through its own `validateExplicitMarkdownPaths` call, which runs `resolveMarkdownGitDirectories`
  (`resolveCheckoutGitDir` and `resolveGitCommonDir`).
- **Fixtures.** Some fixtures are rebuilt for every case:
    - `lateFollowFixture` makes 34.8% of `store-ref-follow-copy-handoff`'s starts (a median of 249 per case, in all 24
      cases) and 18.4% of `store-ref-copy-journal-exits`'s (9 of 21 cases).
    - `prepareMovedCandidate` and `interruptPublishedSelection` make 46.2% of `pre-publication-delta`'s starts (5,620),
      from seven `prepareMovedCandidate` variants across its 24 cases. `prepareMovedCandidate`'s body alone makes
      39.7%.

### Who pays

- Every person pays at each session start and in the review and candidate commands. The repository's Markdown fixer
  (`fix-markdown.ts`, behind `lint:md:fix`) pays per path.
- `store migrate` and `store remote` run rarely in a project's life, so their per-step work costs people little; it
  dominates the suite's Windows time.
- The nightly whole-suite run on hosted Windows (CI run `47789551373`) timed out 283 cases:
    - 177 in 43 store-suite files;
    - 52 in 14 review, candidate and lifecycle files;
    - the 5 large-corpus `markdown-fix` cases;
    - 49 in 13 files where Git process cost is not the evident cause.

  Raising time limits instead is not this design: the direction is to remove the cause.

## Goals

1. A batched store read of N items takes one tip listing per attempt, and the reconcile loops that read item by item
   use it.
2. The hot readers ranked in § 3.1 stop repeating their servable reads, and readers that repeat each other's reads
   share one answer.
3. The slow fixtures named in § 4 are built once per file rather than once per case.
4. One recorded rule says when an answer may be reused within a command, so later readers follow it.
5. The success criteria's start counts hold when measured by § 5's counter.

## Non-Goals

_Editable in place until activation, then frozen; changes after that append: `Amended YYYY-MM-DD — <delta> — <prompt>`_

- No change to stored formats, record encoding or ref topology. The `Store` contract gains § 2.1's two optional
  batched reads and nothing else.
- No change to push transport or command-line capacity, which stay with `storage-native-windows-bulk-transport`.
- No change to the migration's step boundaries, transaction boundaries or recovery design. `store migrate` and
  `store remote` keep one `update-ref --stdin` process per transaction.
- No raised test time limit.
- No new process-wide or persisted cache, and no store operation scope wider than one public call.
- No answer remembered across commands, and no cache that exists only in tests. The shipped lookup cache in
  `readCapturedLookupTrees` is unchanged.
- No reuse of `arc.identity` across store operations, of store tip captures across calls, or of endpoint observations.
- No change to how the review response port (`createReviewResponsePort`) and `readReviewReadinessBinding` list review
  records.
- No fixture change in `pre-publication-correction-proof.test.ts`, `review-fan-out-lifecycle.test.ts` or
  `session-init.e2e.test.ts` (§ 4).
- No change to the 49 nightly timeouts whose cause is not Git process cost, which `ci-cross-platform-hardening`
  triages, or to the store withdraw suites (`store-ref-withdraw-*`), whose setup is inline and whose cost is per-step
  transactions this design keeps.

## Proposed Design

### 1. When an answer may be reused within a command

Every part of this design applies one rule.

- **Reuse.** An answer read once may serve later reads in the same command only when no write the command makes can
  change it. The command's own fetch, ref, configuration or replace-ref writes drop the answers they can change. A
  holder may share a read still in flight with a later identical read. A read that fails is not kept, so a later read
  tries again.
- **Accepted staleness.** Within one command, a reused answer may miss another process's change that the command does
  not read in order to detect movement.
    - An object answer may miss another process's replace-ref or shallow-history change.
    - An object answer may also miss the object's removal. Git's automatic gc, which commands such as `commit` and
      `fetch` can start, and `maintenance run --auto` (`maintainRefStore`) prune unreachable objects older than
      `gc.pruneExpire`, so an object read present can be gone later in the command. A later read of the object's
      content still fails as it does today.

  For configuration, the rule extends the staleness the shipped per-call store scope accepts outside locks
  (`withRefOperation`'s `RefOperationScope.remember`, `spec-store-operation-git-access.md` § 7.5) from one call to one
  command. No reader in this design reuses a configuration answer beyond one store call.
- **Always fresh.** A read whose purpose is to detect movement is never served from an earlier answer. That covers:
    - revalidation of acquired records (§ 2.2);
    - every read in a movement check, an endpoint observation (`observeEndpoints`), full-ID reads included, such as
      the merge-base and `readCommit` reads in the hosted applicability context's and
      `projectGitCandidateEffectiveTarget`'s observations;
    - re-reads under a held lock or after the command's own write, such as push admission's re-read of designation
      and transport under the comparison lock;
    - the ref captures that store decisions act on.

  The unit test "checks endpoint movement before the subject-equality fast path" shows one endpoint observation.
- **Review locks.** An object read made while a review lock (`withRepositoryReviewOperationLock`,
  `withRepositoryLocalReviewLock`) is held is never served from an earlier answer, whether that answer was read before
  the lock was taken or under it.
    - The two review-lock primitives take the command's Git context (§ 3.1) and suspend its holder for the length of
      their action: while either is held, the holder serves no answer, a read still in flight included, and keeps
      none read meanwhile, for every reader in the command. Holds nest, so the holder resumes only once the command
      holds no review lock.
    - The suspension lives in the primitives, not at their call sites. A test enumerates every review-lock primitive
      and fails for one that does not suspend the holder.
- **Exact forms.** An immutable answer is keyed by repository, every argument (global options included) and every
  execution option that changes it. A diff never qualifies: its rename detection and path quoting follow later
  options and configuration.
- **Where an answer lives.** An answer this design reuses is held by an object whose lifetime is one command or less.
  Its holder is the command's Git context (§ 3.1, item 4), one object per command run that the command creates where it
  starts and passes down explicitly. A reader that never runs while a review lock is held may hold
  its answers in its own call instead, as the Markdown fix does. No such answer is held in module state,
  keyed by an executor instance, or reached through an ambient context. The shipped holders stay as they are: the
  process-level lookup cache in `readCapturedLookupTrees` and the per-executor capability answer (`capabilityByExec`).

### 2. Phase 1 — store reads at one capture

#### 2.1 Batched point reads

The `Store` contract, and its read-only view `ReadOnlyStore`, gain two optional operations:

```ts
readMany?(input: { references: readonly RecordReference[] }): Promise<StoreResult<StoreRecord>[]>;
lookupSlugs?(input: { slugs: readonly Slug[] }): Promise<StoreResult<LookupResult>[]>;
```

The two loops of § 2.2 call them when the store offers them. A store that does not offer them is read item by item
exactly as today.

- **Per-item equivalence.** Item `i`'s result is what one `read({ reference: references[i] })` or
  `lookup({ kind: "slug", slug: slugs[i] })` would return against the same captured state: the same record or match,
  and the same refusal. That includes a lookup's per-slug refusal for an unreadable holder (`lookupSkippedRefusal`)
  or an ambiguity (`ambiguous-match`), a read's absence, `version`, `conflicts` and refusal codes, and an archived
  record found through `readArchivedRecord`.
- **Order.** Results come back in input order. An empty input returns an empty array and starts no Git process.
- **One operation.** Each call is one public store operation (one `createRefReadCoordinator().read`, one
  `withRefOperation` scope).
    - It takes one tip listing per attempt, listed again within the attempt only when a listing is torn, as
      `retryTornRefListing` retries it today. A work-item or cohort UID read whose live UID ref resolves to a commit
      takes no listing (`readUidRefRecord`). Every other item, an archive fallback among them, shares that one
      listing. An item refused because its conflict evidence is missing is refused exactly as its single read refuses
      it, including the listing that read takes to name history refs (`missingHistoryRefs`); that listing is outside
      the bound.
    - It reads objects through that operation's batch reader (`GitBatchReadScope`), and resolves identity once
      (`withOperationIdentity`).
    - `lookupSlugs` takes one lookup capture (`readLookupTrees`) and matches every slug against it through
      `lookupCapturedRefTrees`.
- **Failure.** Items are read in input order. A thrown failure fails the whole call, whether it comes from shared work
  (the tip listing, the batch reader) or from any item, and no partial result is returned. When one item is refused
  and a later item fails, the call fails. A caller therefore never receives results unless every item was read
  cleanly. After a throw, the two loops of § 2.2 run today's loop instead.
- **Restart.** When the store directory vanishes mid-call, `restartOnVanishedStore` re-runs the whole batch, and the
  listing bound holds for each attempt.
- **One listing, not one state.** The batch promises answers from one tip listing, not one committed store state: on
  the files backend, a listing can see a multi-ref transaction half-applied. Writes keep their record-version
  observations (a batch write's `observations`) as the check that binds what they acted on.
- **Who offers them.**
    - The ref backend implements both in `refReadOperations`, so the read-source view (`createRefReadSourceBackend`)
      carries them. The store that refuses tracked state (`refusingStore`) offers them too: each item gets its
      refusal, and nothing starts.
    - `lazyStore` and `lazyReadStore` build their backend on first use, so they fix the capability when they are
      composed, as they fix `stateOffBranch`. `selectStore`'s in-repository override does not offer them; its ref
      path (the ref backend, or the refusing store over tracked state), `createRefStore` and `createReadSourceStore`
      do. An empty batch returns no results without building the backend.
    - `withFanOut`, which `createStore` puts around every operational store, forwards both when its inner store
      offers them.
    - `RefOperationScope.wrapStore` runs both through `nested`, as it runs `read` and `lookup`: the outer batch reader
      is reset before the call and the configuration refreshed after it, on refusal or throw too. An empty batch
      returns no results without entering `nested`.
    - A wrapper or view that changes, pins, observes or retries a read does not offer them, so its callers read item
      by item through its own `read` and `lookup`, as today. That includes `storeAtVersion`, the projection
      preparation view (`createProjectionPreparationView`), the rename plan view in `rename-admission.ts`, and
      `retryEndedItemHistory`. Any other wrapper offers them only when it passes reads through unchanged.
    - The in-repository backend (`lib/store/in-repo/`) does not offer them.
    - The savings rest on the command paths § 5's measures take; counting tests pin each one (§ Cross-cutting
      Considerations › Testing).
- **Recorded contract change.** The addition is recorded, dated and naming this work unit, in the `state-storage`
  cohort record's § Shared contracts.

#### 2.2 The reconcile loops

- **`artifactAliasTransitions`**, when the store offers `lookupSlugs`, collects the candidates that parse as slugs and
  are absent from the index, resolves them in one call, and handles each result in candidate order exactly as
  `artifactAliasLookup` does today, its work-item check on a rename included, returning the first refusal. Otherwise,
  and after a thrown `lookupSlugs`, it runs today's loop, one lookup per candidate, and returns what that loop
  returns.
- **`revalidateLifecycleRecords`**, when the store offers `readMany`, reads every acquired record in one call and
  compares each version in item order, returning the first refusal or version conflict. Otherwise, and after a thrown
  `readMany`, it runs today's loop, which stops at the first refusal or conflict, and returns what that loop returns.
    - It stays fresh: the read is taken after preparation, so it binds the acquired record versions. Freshness binds
      records, never the store as a whole.
    - Its parameter takes a store with `read` and the optional `readMany`, so every current argument, the rename plan
      view among them, still fits.
    - After a thrown `readMany`, a refusal before the failing item therefore still surfaces with its recovery.
      `runStoreDecomposeAdditive`, for one, sends a refusal to `recheckDecomposeAdditiveRefusal`, which prepares again
      and, for a version conflict, offers a retry command.
    - Its twelve call sites keep calling it unchanged: the user-reference reconcile and its store preparation, the
      four decompose paths, rename, the lifecycle store executor, the current-unit reconcile,
      `applyPreparedLifecycleWrite`, materialize and archive.
- The other per-item store reads at session start stay as they are: each `store.history` walk in
  `readTerminalReferenceAliases`, and the personal reconcile's lookup of each former name (`resolveTerminalAliases`)
  and each distinct alias (`resolveAliases`). § 5.5 counts them so their growth is visible.

### 3. Phase 2 — repeated reads in hot readers

#### 3.1 Servable reads

Each reader below stops repeating its own servable reads, and readers that repeat each other's reads share one answer.
The list takes the readers that make the most servable repeats (§ 5.3) in either trigger file, ranked by the counter at
`00c64171`. The local review target's `readGit` and the Candidate target base's merge-base are left as they are
(§ Alternatives & Rationale), and reads in movement checks or under a review lock stay fresh (§ 1).

1. **Contribution coordinates.**
    - `readContributionCoordinate` reads a commit and its tree in one Git process instead of two
      (`rev-parse <oid>^{commit} <oid>^{tree} --`, the `--` keeping a revision that fails from being read as a path),
      refusing as today a commit Git resolves to anything else. The command's Git context holds the coordinate, so every
      proof in the command that names it shares one read.
    - `proveGitDeliveryContribution` accepts the coordinates `proveContributionFacts` has just read through
      `readContributionCoordinate` and does not verify them again. While a review lock is held the holder serves
      nothing, so they are verified as today.
    - The two `verifyCoordinate` copies (`git-contribution-proof.ts`, `chain-containment.ts`) become one reader.
2. **The Candidate subject.** `collectGitCandidateSubject`'s merge-base read (`resolveSoleMergeBase`'s
   `merge-base --all` of two full IDs) and `readEntries`' `ls-tree` of a revision by full ID are held by the command's
   Git context, so each stops repeating for the same arguments: one merge base per pair, and one `ls-tree` per distinct
   pathspec batch (`readGitBlobEntries` splits a large path selection into bounded batches, and a different base selects
   different paths). The subject's changed-path diff
   (`diff --name-only`, which rename detection changes) and a staged subject's index reads (`ls-files --stage`,
   `diff --cached`) keep their forms and are read as today. When publication refreshes the Candidate authorization
   under the review operation lock (`refreshCandidateAuthorization`), the subject is read again (§ 1, review locks).
3. **Merge bases.** `readMergeBases` answers each revision pair once per command through the command's Git context,
   sharing the answer with the subject's merge-base read of the same pair.
4. **The command's Git context.** One per command run, the CLI invocation, created where the command starts and passed
   down explicitly. The review and delivery compositions share it instead of building a
   `RepositoryGitCommonStatePublisher` per call.
    - **What it carries.** One publisher for each checkout the command touches, and the holder of the answers items
      1–3 share. It carries nothing bound to a work item: a composition built through `createReviewCompositionContext`
      takes its publisher from the context and binds its review family ports (`bindReviewFamilyPorts`) to its own
      invocation's work item as today, so a hosted request that selects its work item after the command starts binds
      them then.
    - **What it holds.** Only reads whose revisions are full object IDs, keyed by their exact arguments and execution
      options (§ 1, exact forms). A read naming a ref, an abbreviated ID or `HEAD` goes to Git every time, so no ref
      write the command makes can leave a held answer stale. The only other writes that could change these answers
      are a replace ref and a move of the shallow boundary, and no ARC command makes either.
    - **Who shares it.** Every reader making the same read gets one answer, whichever reader asked first. A caller
      handed the context shares its answers; a caller without it reads from Git as today, and none creates a holder of
      its own.
    - **The common directory.** `withRepositoryLocalReviewLock` and `withRepositoryReviewOperationLock` read it from
      the publisher for the checkout they lock instead of resolving it on every call, and suspend the holder while they
      are held (§ 1). The local review's source descriptor (`createLocalReviewSourceDescriptor`) and its release
      (`releaseWithinLock`) read it from the same publisher. Other direct resolutions, such as delivery's, stay as they
      are.
5. **Markdown fix.** `prepareMarkdownFix` resolves the checkout's Git directories once per fix run and validates every
   candidate against them. Each path keeps its own containment check (`assertOutsideGitDirectories`) and its own
   refusal.

Every read keeps its form. A bare `rev-parse --verify <full-oid>` still goes to Git; a listed reader's repeats of it are
removed with its other repeats. The peeled forms (`<oid>^{commit}`, `<oid>^{tree}`) check existence and type, and a
reader's several checks may share one Git process whose arguments name each object. A standard-input batch is not
used for them: § 5.2 attributes no repeat to a command fed by standard input, so its repeats would leave the trigger.

#### 3.2 Mutable reads, decided per reader

Each decision applies § 1's rule. Each carries a test that changes the value between the two reads and shows the
decided behavior.

- **Push URL.** `readRemoteTransports` and `readNamedTransport` both run `remote get-url` (and `--push --all`) under
  different remembered keys. They derive from one remembered read per operation scope, and each keeps its own
  validation (`validateNamedTransport`).

#### 3.3 The trigger for a seam memo

After the reader fixes, § 5's counter measures servable repeats (§ 5.3) in `pre-publication-delta.test.ts` and
`review-status-base-movement.test.ts`.

- **Above 10% in either file:** a command-scoped seam memo is designed as a follow-on. It is scoped to the same
  invocations and admits calls only through an allowlist of execution options.
- **10% or below in both:** none is designed.
- **Reported beside it:**
    - the most-repeated reads with their readers, so a memo is not designed to cover repeats an unfinished reader fix
      should remove; servable reads the design leaves unshared, such as the local review target's `readGit`, count
      toward the trigger and are named there;
    - the repeats that are not servable, as their own figure (19.7% and 28.4% at `00c64171`), which no memo could
      serve;
    - the concurrent duplicates (§ 5.2), as their own figure (1.1% and 0.2% at `00c64171`), which only a holder that
      shares a pending read serves.

### 4. Phase 3 — build each slow fixture once per file

- **Scope.** Each fixture variant below is built once per file in a setup hook with its own time limit, snapshotted at
  the end of its repeated setup, and restored for each case.
    - **The follow and copy suites** (`store-ref-follow-copy-handoff.test.ts`, `store-ref-copy-journal-exits.test.ts`):
      `lateFollowFixture()` with its defaults, one variant in each file. The repeated setup is `followFixture`'s steps
      from `preparedRefSync`'s template through `store migrate --to`, the follower's pull and its pointer write, plus
      the late publication's write and its landing (`landLate`). The case's own work starts after
      `lateFollowFixture()` returns. The snapshot extends `preparedRefSync`'s per-file template (`templates`,
      `copyPreparedRepository`, `relocate`), whose restore starts no Git process.
    - **`pre-publication-delta.test.ts`:** each of the seven `prepareMovedCandidate(fullFinal, publication)` argument
      pairs the file uses: `(true, true)`, `(true, false)`, `(false, true)`, `(false, false)`,
      `(false, "interrupted")`, `(false, "approved")` and `(false, "unreadable")`. The repeated setup is
      `prepareMovedCandidate`'s whole body. The case's own work starts after it returns, including
      `interruptPublishedSelection`'s interrupted write and `candidateDelta`'s steps. File setup runs under the
      in-repository store (`withInRepoStore`), the backend `useInRepoStoreForEach` selects for each case.
- **Runtime state.** Restoring files does not restore runtime state. What a fixture returns besides files is rebound
  per case:
    - the actor and virtual clock `preparedRefSync` reattaches (`attachRefSync`);
    - closures over tip maps, such as `lateFollowFixture`'s `landLate`;
    - `prepareMovedCandidate`'s returned helpers (`git`, `commit`, `status`), bound to the case's own copy.

  A restore copies to a fresh path and relocates the returned data, as `preparedRefSync` does. A variant whose objects
  would name its own path is built per case instead, as `preparedRefSync` already requires.
- **Containment.** First confirm that each fixture writes nothing outside its temporary directory. A fixture that
  does is restored in full or left per case.
- **End-to-end cases.** The first case of `store-ref-follow-copy-handoff.test.ts` and of `pre-publication-delta.test.ts`
  keeps building its fixture in its own body, so the setup path stays tested. The copy suite relies on the follow
  suite's case for the same fixture.
- **Files only.** Phase 3 changes only tests and test helpers, and shares no file with phases 1 and 2.
- **Declined suites,** each on its measurement at `00c64171`:
    - `pre-publication-correction-proof.test.ts`: its fixtures (`candidateFix`, `publishedSingletonFix`) make 32.4% of
      its starts across about 14 variants in 26 cases, so building each once saves little. Its per-command target
      rests on phases 1 and 2.
    - `review-fan-out-lifecycle.test.ts`: its harnesses (`createHarness`, `createEightMemberHarness`) made 8.7% of the
      starts over the 13 of its 38 cases counted before the run reached its memory cap.
    - `session-init.e2e.test.ts`: it already builds its repository templates once in `beforeAll`.

### 5. Measurement

#### 5.1 The counter

One counter serves every start-count criterion and the trigger. It is measurement tooling kept with this work unit's
evidence, not shipped code.

- **What counts.** Every Git process a Node process launches while a test file runs, directly or through a shell, the
  tests' own included. Git's own trace (`GIT_TRACE2_EVENT`) records each Git process with its ancestry (`cmd_ancestry`):
  a process counts when its nearest ancestor other than a shell is Node. A launch that reports a spawn error with no
  signal or timeout, such as one refused with `ENOENT`, starts no process; one stopped by a signal or timeout ran. The
  tests stay unchanged between the two counts of a per-command criterion.
- **Reported beside it.** The same trace reports, for each file, the Git processes outside the population, which still
  cost time on Windows:
    - those launched by other processes, such as a fixture's fake host CLI (`gh`, 1,172 in
      `review-status-base-movement`);
    - those whose nearest ancestor other than a shell is Git, such as `pack-objects` under a push (216 in
      `pre-publication-delta`).
- **Attribution.** Each Node process's spawn record (`ChildProcess.prototype.spawn` and the synchronous spawn
  functions) attributes its launches to readers and invocations, and marks a launch that failed, synchronous ones
  included. At `00c64171`, its launches that ran match the trace's count in every file measured. A run where they
  differ, or with a read form the counter does not recognize (§ 5.3), reports itself incomplete and gives no trigger
  decision.
- **Invocation.**
    - A Node process with no test code in it, such as the CLI, is one invocation.
    - In a test process, each call from test code to a function not defined in test code, made while no invocation is
      open, opens one. Native functions and Vitest's own API open none.
    - Work in the invocation's asynchronous context belongs to it, including test callbacks that product code runs. A
      test helper's single Git call is an invocation of one start.
    - A start outside every invocation is its own invocation, and its count is reported (none in the target files at
      `00c64171`).
- **Repository.** A start's repository is its working directory, resolved with any `-C` operand. A `-c` option changes
  how Git runs, not which repository it acts on.
- **Checkout.** The counter runs the measured checkout's own tests and Vitest configuration, and records that
  checkout's head with each run.

#### 5.2 Repeats

Repeats are counted over the spawn record's launches that ran. A start repeats when it is a read identical to a
successful read started earlier in the same invocation, by any reader. A repeat that starts before that earlier read has
finished is a concurrent duplicate, also reported on its own.

- **Identity.** Two reads are identical when their repository, every argument, global options included, and
  answer-changing Git environment (`GIT_DIR`, `GIT_INDEX_FILE`, `GIT_OBJECT_DIRECTORY`, configuration parameters, the
  variables that choose configuration files such as `GIT_CONFIG_GLOBAL`, `GIT_CONFIG_SYSTEM`, `HOME` and
  `XDG_CONFIG_HOME`, and the like) are the same.
- **Stretches.** A ref-moving write to that repository ends the stretch: `update-ref`, `commit`, `fetch`, `push`,
  `reset`, `switch`, a branch or tag change, and the like. Any `git config` the counter does not recognize as a read,
  a `--get` or `--list` form or a lone key with only options that do not write, ends every stretch in the invocation,
  whatever its repository or spelling.
- **Not repeats.** Commands fed by standard input (`--batch`, `--stdin`, `mktree`, `commit-tree`) never count, and
  neither does `merge-tree` in any form, which writes objects.

#### 5.3 Servable reads

A repeat is servable when no write can change its answer, so a command-scoped memo could serve it with no
invalidation. This is a closed list:

- **Object reads by full ID.** `rev-parse`, `cat-file`, `ls-tree`, `diff-tree`, `merge-base`, `rev-list`, `show` and
  `log`, when every revision operand is a full object ID, optionally peeled (`^{commit}`, `^{tree}`). Each command's
  options are a closed list too: those that select no refs, reflogs or input and do not change the answer between
  identical calls, such as `--verify`, `cat-file -t`, `ls-tree --full-tree` and `merge-base --all`. A `log` or `show`
  format may use only placeholders the mailmap cannot change (`%H`, `%P`, `%T`, `%B` and the like). A full-ID read with
  any other option is not servable, and the counter reports how many such reads each run had (none at `00c64171`).
  An object read made while a review lock is held, or in a movement check, stays fresh (§ 1) and is not servable.
  `diff` and `merge-tree` are not on the list: a diff's output follows later options and configuration, and `merge-tree`
  writes objects.
- **Repository constants.** `rev-parse --git-common-dir`, `--absolute-git-dir` or `--git-dir`, and `--show-toplevel`,
  and `git --version`.

#### 5.4 Baselines

Each baseline is taken with the counter at the work branch's base, before phase 1's first change, and recorded with
that head. Units that land before this one change the test files the targets read.
`pre-publication-delta.test.ts`'s pre-publication suite also runs on the in-repository store, and a later unit can
move it to the ref store. The `00c64171` figures in § Introduction are that head's measurement and the bases of the
targets below.

#### 5.5 The session-start fixture

This is a measurement with no pass mark. It records how session start grows with work units.

- **Fixture.** A checkout holding a current work-unit claim, with the invoking person's inbox and working memory, in
  two stores of 20 and 200 work units. A quarter of the units carry a renamed alias and a quarter an abandon or
  decompose transition, which both probes read.
- **Count.** One `arc status --session-init` is counted on each store, before and after phase 1.
- **Reported separately:**
    - the history walks per probe, each starting with its own tip listing (`store.history`, in
      `storeLineageEnumeration` and `resolveTerminalAliases`), at most one per probe for each unit whose transition
      the probe reads;
    - the personal alias lookups (`resolveTerminalAliases`' lookup of each former name, and `resolveAliases`).

### 6. Order and dependencies

- Phases 1 and 2 build after `cutover-tracked-state-removal` lands. That unit changes `lib/git/index.ts`,
  `object-id.ts`, `foreign-artifact-detection.ts` and `worktree-marker.ts`, which the readers above touch; if it has
  not landed, re-derive against it.
- Phase 3 waits for `cutover-tracked-state-removal` and `cutover-notes-removal`, which edit
  `pre-publication-delta.test.ts`, `e2e/session-init.e2e.test.ts` and `helpers/session-init-fixtures.ts`.
- Phase 2's review readers feed base-movement handling, which `review-orchestration-right-sizing` may change. Its
  design is re-read before this unit's task list, and § 3.1's review readers are re-checked against it.
- Measurement order: § 5.4's baselines and § 5.5's first counts before phase 1, the per-command counts after phase 2,
  the per-case counts after phase 3, and the trigger after phase 2.
- After landing, the hosted suite is re-measured. On its numbers `store-cross-call-sharing` decides the ref-update
  session and a wider store scope, and `test-suite-contention-hardening` sets per-file limits for what still exceeds
  its limit.

### 7. ADR dispositions and records

- **New ADR (delivered by this unit).** ARC reuses a Git answer within one command and never across commands.
    - It records the rule in § 1, the store's optional batched point reads from one tip listing (§ 2), and hot readers
      first, behind the trigger (§ 3).
    - Its rejected alternatives record the declines in § Alternatives & Rationale.
    - The shipped lookup cache in `readCapturedLookupTrees` is outside this decision and unchanged.
- **Phase 2's per-reader mutable-read decisions:** covered by the new ADR, whose rule each applies.
- **Phase 3's fixture reuse:** `none`, a tactical test-organization choice.
- **The three-phase scope and order, and the ref-update session's move to `store-cross-call-sharing`:** `none`, a
  temporary planning choice.
- **The counter and the targets:** `none`, a tactical measurement choice.
- **Records.** The cohort record's § Shared contracts entry (§ 2.1).

### 8. Boundary fit

The concern stays one work unit: Git process cost, designed as one reuse rule over three phases.

- Phase 3 changes only tests and could be delivered alone, but its targets are read together with the product phases'.
  A cut stays possible and would be dated at the split.
- Size forecast, against the project's three marks:
    - this spec is well under 1,500 lines;
    - the task list is three phases, well under 1,000 lines;
    - the change set is estimated at 2,500–4,500 changed lines, under 10,000.

## Alternatives & Rationale

- **The per-item store loops** — optional batched point reads from one tip listing, chosen. The rejected alternatives:
    - _One `list` per loop:_ a listing covers exactly one family (`ListInputSchema`), while revalidation guards
      personal, work-item and lineage records together.
    - _The command's store remembering its tip capture:_ no caller changes, but every read in a command would silently
      see the command-start state, and revalidation would need a bypass.
    - _`lookup` accepting `asOf`, as `read` and `list` do:_ each snapshot lookup still reads the saved manifest and its
      objects, so a loop of lookups still starts processes per item.
    - _Callers building their own index from listings:_ each caller would re-implement the lookup rules
      `lookupCapturedRefTrees` already owns.
    - _Revalidation through `changes` restricted to the acquired records:_ it needs a starting state version the
      callers do not hold.
    - _Required batched members:_ every wrapper and view would need its own batched form, and each that pins,
      observes or retries reads would need per-item semantics written for it. Optional members with a per-item
      fallback keep every view correct and leave the savings to the paths the counting tests pin.
    - _A batch that surfaces failures in item order:_ the batch would carry per-item failures as results. Instead the
      two loops run today's loop after a throw and return its result, which costs only on failure.
    - _A fallback that reads every item before the loop interprets them:_ today's loops stop at the first refusal,
      and through `retryEndedItemHistory` a later read can pull history and write notices. A store without the
      batched reads runs today's loops unchanged.
- **The review response port's listings.** Holding a port binding's outcomes listing across reads in one command was
  declined. The response port makes 5.8% of `review-status-base-movement`'s starts (582 listings and 1,164 identity
  reads) and none of `pre-publication-delta`'s, and holding the listing would save about 5.1%. But review records are
  also committed straight to the store (`native-review-successor.ts`, `native-terminus-persistence.ts`), outside the
  ports, so invalidating on port writes would miss them. Invalidation at every commit is cross-call sharing that
  writes invalidate, which `store-cross-call-sharing` decides.
- **Repeated immutable reads.** Reader fixes at the hot readers were chosen, with the registered trigger: no new
  mechanism. The rejected alternatives:
    - _A seam memo per command:_ catches every reader, current and future, with one mechanism. Its cost is an ambient
      scope, a remembered-command grammar, invalidation rules and an override. It is designed only if the trigger
      fires.
    - _A memo per executor instance:_ no ambient state, but executor lifetimes vary (module-level executors live for
      the process, `makeGitExec` for a test case, the store's ports for their store), so the scope would be accidental
      rather than one command.
    - _Callers marking reads as immutable:_ explicit, but every reader must opt in.
- **Sharing the Candidate target base's merge-base.** Declined. `readGitCandidateTargetBase`'s merge-base repeats (916
  in `review-status-base-movement`) are nearly all (906) made in the hosted applicability context's movement checks
  (`observeEndpoints` in `hosted-applicability-context.ts`), which § 1 keeps fresh.
- **Sharing the local review target's object reads.** Declined. `readGit` in `repository-target.ts` repeats its
  full-ID reads (`rev-parse --verify <oid>`, `cat-file -t <oid>`, `rev-parse <oid>^{tree}`) across the target
  derivations of one command: in local preparation and attestation (`prepareLocalReview`,
  `attestLocalReviewFromWorkingState`), pre-publication (`confirmNoPullRequestCandidatePriorProducer`), hosted requests
  and corrections (`handleReviewHostedRequest`, `confirmHostedCurrentCorrection`) and the candidate's Git proof
  (`privateCandidateGitProof`). One holder would have to reach all of those compositions, and two kinds of its reads
  must stay fresh:
    - a delivery member's confirmation (`verifyMemberCommits`) reads each recorded commit's type to check that it still
      exists;
    - attestation confirms its target under the local review lock (`withLocalReviewLock`), before and after it appends
      the receipt.

  Those made outside a review lock or a movement check count toward § 3.3's trigger, and a seam memo designed from it
  keeps the member check fresh too.
- **Keeping shared answers out of review locks.** The review-lock primitives suspend the command's holder, chosen.
  Keeping the holder out of every composition a lock action reaches was declined: about twenty lock sites bind their
  compositions before the lock is taken, so each would need its own judgment. Dropping the sharing of items 1–3 was
  declined too: the contribution coordinate reads alone make 48% and 76% of the two trigger files' servable repeats.
- **A local check for a bare full-ID `rev-parse --verify`.** Declined. Those reads are 0.7% and 1.3% of the two
  trigger files' starts, and the repository's object format, which the check would need, costs one read per
  invocation.
- **The trigger's numerator.** Servable repeats only, chosen. Repeats the design keeps fresh or does not change are
  19.7% and 28.4% at `00c64171`. Counted, they would fire the trigger whatever the reader fixes did, and a memo could
  serve none of them.
- **The store suites' remaining cost.** Each slow fixture built once per file, chosen: it removes the per-case
  rebuild, 18–35% of the follow and copy suites' starts. The rejected or deferred alternatives:
    - _A ref-update session per store operation:_ one `update-ref --stdin` process would run each step's transaction in
      turn, removing all but one transaction process per store operation. Not built here, for two unresolved
      behaviors:
        - A retained process keeps the configuration it started with: on Git 2.55, after a `core.hooksPath` change
          between transactions, it committed through the old hook where a fresh process refused.
        - The sync deadline has two admission boundaries: `bindDeadline` admits an uninterruptible transaction while
          the deadline signal is live, even past the clock end, as `store-ref-transaction-deadline.test.ts` requires.

      `store-cross-call-sharing` decides it with the cross-call store scope at this unit's landing re-measure.
    - _Capture reuse in the store suites:_ no capture site is guarded on every branch. `markSwitchBegun` returns
      without a transaction when its captured value already matches, so a compare-and-swap on its write branch
      protects nothing on the other. Repeated store listings are left for a measurement that shows them worth it.
    - _Identity once per store instance:_ a store instance can outlive one invocation (`lazyStore` keeps its backend,
      and test helpers reuse instances across operations), and identity falls back to `user.name`. A longer lifetime
      could serve another invocation's identity. `withOperationIdentity` keeps it per public operation.
    - _One store operation scope per command:_ how much a wider scope could serve outside locks is unmeasured.
      `store-cross-call-sharing` decides it at the landing re-measure, which counts the withdraw suites'
      configuration repeats with call and lock boundaries.
    - _Fewer steps per migration:_ the per-step transactions are the migration's durability points, and
      `store migrate` and `store remote` run rarely for people. Redesigning recovery to save test time is not
      proportionate.
    - _Blob staging within a step:_ almost every step writes one blob or none, so staging saves no process.
    - _Fixture reuse in the correction-proof, fan-out and session-init suites:_ declined on their measurements (§ 4).
    - _Per-file time limits set from measured hosted durations:_ `test-suite-contention-hardening` sets them for what
      still exceeds its limit after this unit's re-measure; that is not this design.
- **A command-wide merge-tree capability answer.** Declined. `supportsMergeTreeWriteTree`'s probe, a canary read and two
  `merge-tree --write-tree` executions, repeats once per executor; those executions write objects and are outside
  § 5.3's list. The probe answers `false` alike for Git without the form and for a failed execution, so a shared answer
  could carry a transient failure across a command. `capabilityByExec` keeps its per-executor answer.
- **Session start's other per-item reads.** Sharing the history walks and batching the personal alias lookups was
  declined. Each finished unit with a lineage transition costs up to one walk per probe that reads it, and the
  personal reconcile costs one lookup per former name and per distinct alias. § 5.5 counts both at two record
  counts, so a later decision has the numbers.
- **Reading the Candidate's endpoints once.** Declined. The repeated `HEAD` and base reads in
  `projectGitCandidateEffectiveTarget` are the staged read and the final re-observation, both movement checks, and
  the committed request already receives the first observation.

## Cross-cutting Considerations

- **Correctness and freshness.** Every reuse follows § 1. The freshness-bearing paths keep fresh reads:
    - revalidation reads after preparation;
    - every read of a movement check (an endpoint observation);
    - reads under review locks;
    - ref captures that store decisions act on.

  Phase 2's mutable-read decisions each carry a test that changes the value between the two reads.
- **Concurrency.** A batch is one tip listing, not one committed state (§ 2.1). Writes still bind what they acted on
  through record-version observations. A read shared while in flight fails for every caller sharing it, as each
  would have failed alone, and is not kept.
- **Performance.** On Linux the cost is process starts. Hosted Windows pays far more per start, so the same counts
  bound its time. The nightly timeouts are hypotheses checked at the re-measure, not claims:
    - 48 store-suite timeouts (the import and cutover-window suites) leave with `cutover-tracked-state-removal`; this
      unit claims none.
    - The handler files' review and candidate commands shed about the share their targets set, and a
      fixture-dominated case about a third.
    - `pre-publication-correction-proof`'s timeouts rest on phases 1 and 2.
    - `review-fan-out-lifecycle`'s and `session-init.e2e`'s timeouts are not this unit's; they go to
      `test-suite-contention-hardening`'s per-file limits.
    - Few follow, copy or withdraw store-suite timeouts clear: follow and copy rest on phase 3's fixtures alone, and
      withdraw keeps its per-step transactions.
    - The large-corpus `markdown-fix` cases get no Windows prediction: their fixture commits the workspace's
      `node_modules` junction as real files on Windows, which likely dominates their time.
- **Testing.** For each part:
    - § 2.1 passes the existing single-read and lookup suites through the batched path, with one item and with
      several.
    - A batch mixing results (a record beside a missing, unreadable, archived or ambiguous one) returns each item's
      single-call result.
    - A batch with a failing item or failing shared work never returns results.
    - A store without the batched reads, such as a version-pinned view, the preparation view or
      `retryEndedItemHistory`, runs today's loops, which stop at the first refusal.
    - Each command path § 5's measures take that calls either loop of § 2.2 has a counting test: the loop starts no
      more Git processes at the larger of two item counts. A wrapper that falls back to per-item reads on a measured
      path fails its test, and so does a batched read that throws there and falls back. The tests stay in the suite as
      regression guards.
    - A batched read that throws after an earlier item's refusal still yields today's refusal from
      `recheckDecomposeAdditiveRefusal`; one that throws while today's loop then completes returns that loop's
      result.
    - § 1's review-lock rule:
        - a test enumerates every review-lock primitive and fails for one that does not suspend the command's holder;
        - under each primitive, a reader starts its read even when the holder has the answer, and an answer read there
          is not kept;
        - publication's refresh of the Candidate authorization under the review operation lock reads the subject's
          merge base again, counted by a test.
    - § 3.1's command Git context:
        - a read naming a ref goes to Git every time, and a full-ID read is held;
        - two readers making one read, such as the subject's merge base and `readMergeBases` for the same pair, start
          one Git process, as do two proofs naming one coordinate;
        - a subject's `ls-tree` runs once per distinct pathspec batch, over a selection that spans several batches;
        - a hosted request that selects its work item after the command starts binds its review ports to that item.
    - § 3.1's markdown fix keeps its containment refusals with the directories resolved once, and a failed resolution is
      not kept: the next candidate resolves again.
    - § 3.2 has its value-change tests.
- **Compatibility.** The `Store` contract gains two optional members. A store that lacks them reads item by item, as
  today. ARC is pre-release, so no stored state, format or command surface changes.
- **User-facing impact.** Session start, review and candidate commands, and the Markdown fixer start fewer processes.
  No output, refusal or exit status changes.
- **Rollout.** No migration and no configuration. Each phase lands behind the existing quality gates.

## Success Criteria

Start counts are commitments, measured with § 5's counter against § 5.4's baselines. The `00c64171` figures are shown
for scale.

| Measure                                                  | At `00c64171`    | Target                                   |
| -------------------------------------------------------- | ---------------- | ---------------------------------------- |
| § 2.2's two loops, at two item counts                    | taken before § 2 | starts do not grow with the item count   |
| `pre-publication-delta.test.ts`, per command             | 12,164 starts    | at least 15% fewer after phases 1 and 2  |
| `pre-publication-delta.test.ts`, per case                | 507 starts       | at least 35% fewer after phases 1–3      |
| `review-status-base-movement.test.ts`, per command       | 30,189 starts    | at least 16% fewer after phases 1 and 2  |
| `pre-publication-correction-proof.test.ts`, per command  | 12,622 starts    | at least 12% fewer after phases 1 and 2  |
| `markdown-fix.test.ts`, its five large-corpus cases      | 1,183 starts     | at least 80% fewer                       |
| `store-ref-follow-copy-handoff.test.ts`, per case        | 730 starts       | at least 15% fewer after phase 3         |
| `store-ref-copy-journal-exits.test.ts`, per case         | 611 starts       | at least 12% fewer after phase 3         |

- **Per command:** a file's total starts before and after phases 1 and 2, with the file's tests unchanged.
- **Per case:** a file's total starts, setup and hooks included, divided by the cases the test runner reports it ran,
  counted the same way on both revisions.
- **Bases.** Each target sits under its basis at `00c64171`:
    - `pre-publication-delta` per command: servable repeats are 24.8% of starts.
    - `review-status-base-movement` per command: servable repeats are 26.7%.
    - `pre-publication-correction-proof` per command: servable repeats are 25.9%.
    - `markdown-fix`: per-path directory resolution is 1,124 of 1,183 starts.
    - Follow and copy suites: the fixture makes 34.8% and 18.4%. Built once in each file, it saves about 31% and
      15.5%: the build each file keeps costs 375 starts, since it also builds `preparedRefSync`'s template.
    - `pre-publication-delta` per case: `prepareMovedCandidate`'s body, which § 4 builds once, makes 39.7% of starts.
      Built once for each of seven variants, with one end-to-end case, it makes about a third of that. With phases 1
      and 2's 15% on what remains, the case total falls about 37%, close to the target.
- **No target.** `store-ref-withdraw-entry-inverse.test.ts`, `review-fan-out-lifecycle.test.ts`,
  `session-init.e2e.test.ts` and the `delivery-position` review-fix case carry none: this design has no lever for the
  withdraw suites, the fan-out and session-init suites' fixtures are declined (§ 4), and the case is measured inside a
  whole-file run.
- **Correctness:** every test listed under § Cross-cutting Considerations › Testing passes.
- **Measurements with no pass mark:**
    - § 3.3's trigger value, with its ranked list, the non-servable share and the concurrent duplicates;
    - § 5.5's session-start counts;
    - the cross-call configuration repeats of `store-ref-withdraw-entry-inverse.test.ts`, with call and lock
      boundaries.
- **Re-measure.** No case time limit is raised before the re-measure of the hosted suite that follows this unit's
  landing.

## Open Questions

None that block building. Two implementation details are left to each task's grounding:

- any runtime state a fixture variant returns beyond what § 4 names, and its rebinding;
- the exact signature that passes § 3.1's shared answers down each composition.

---
