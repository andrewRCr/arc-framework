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
| `pre-publication-delta.test.ts` (24 cases)                  |  12,193 |      508 |
| `review-status-base-movement.test.ts`                       |  31,361 |    1,568 |
| `markdown-fix.test.ts`, its five large-corpus cases         |   1,183 |        — |
| `store-ref-follow-copy-handoff.test.ts` (24 cases)          |  17,520 |      730 |
| `store-ref-copy-journal-exits.test.ts` (21 cases)           |  12,833 |      611 |

- **Session start.** Of the 2,564 starts, two loops in the user-reference reconcile account for 1,584.
    - `artifactAliasTransitions` calls `store.lookup` once for each alias candidate, which is 1,410 tip listings.
      `artifactAliasCandidates` takes every hyphenated lowercase token in the current work unit's records as a
      candidate, so this loop grows with the length of that unit's text.
    - `revalidateLifecycleRecords` calls `store.read` once for each acquired record, which is 174 listings.
    - Every `lookupRefRecord` lists the store's tips (`readLookupTrees` → `readRefTips`) before it consults the
      process-level lookup cache in `readCapturedLookupTrees`, so even a cached lookup costs one full listing.
    - A live `readRefRecord` of a reference that is not a work-item or cohort UID lists the tips too (`readBoundRecord`);
      a UID read (`readUidRefRecord`) reads its ref directly.
- **Review and candidate commands.** Under § 5's definition, a start that repeats an identical successful read made
  earlier in the same invocation is 45.6% of `pre-publication-delta`'s starts and 54.1% of
  `review-status-base-movement`'s.
    - Reads a command-scoped memo could serve (§ 5.3) are 28.4% and 34.2%.
    - The rest are reads the design keeps fresh or does not change, such as HEAD and base movement checks, store
      listings and `arc.identity`.
- **Hot readers.** Two files carry the trigger's measure. In each, the readers that make the servable repeats
  concentrate:
    - In `pre-publication-delta`, 22 readers make them, and 11 make 91%.
    - In `review-status-base-movement`, 24 readers make them, and 7 make 91%.
    - The contribution coordinate reads lead in both: `verifyCoordinate` and `readContributionCoordinate`, which run the
      same `rev-parse --verify <oid>^{commit}` and `rev-parse <oid>^{tree}` pair. They make 42% and 66% of the servable
      repeats.
- **Markdown fix.** 1,144 of the large-corpus cases' 1,183 starts resolve the checkout's two Git directories again for
  each candidate path. `prepareMarkdownFix` validates each candidate through its own `validateExplicitMarkdownPaths`
  call, which runs `resolveMarkdownGitDirectories` (`resolveCheckoutGitDir` and `resolveGitCommonDir`).
- **Fixtures.** Some fixtures are rebuilt for every case:
    - `lateFollowFixture` makes 34.8% of `store-ref-follow-copy-handoff`'s starts (249 per case, all 24 cases) and
      18.4% of `store-ref-copy-journal-exits`'s (9 of 21 cases).
    - The pre-publication fixtures (`prepareMovedCandidate`, `interruptPublishedSelection`) make 49.2% of
      `pre-publication-delta`'s.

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

1. A batched store read of N items lists the store's tips at most once, and the reconcile loops that read item by item
   use it.
2. A review port binding stops listing the review outcomes kind for every read it serves.
3. The hot readers ranked in § 3.1 stop repeating their servable reads, and readers that repeat each other's reads
   share one answer.
4. The slow fixtures named in § 4 are built once per file rather than once per case.
5. One recorded rule says when an answer may be reused within a command, so later readers follow it.
6. The success criteria's start counts hold when measured by § 5's counter.

## Non-Goals

_Editable in place until activation, then frozen; changes after that append: `Amended YYYY-MM-DD — <delta> — <prompt>`_

- No change to stored formats, record encoding or ref topology. The `Store` contract gains § 2.1's two batched reads
  and nothing else.
- No change to push transport or command-line capacity, which stay with `storage-native-windows-bulk-transport`.
- No change to the migration's step boundaries, transaction boundaries or recovery design. `store migrate` and
  `store remote` keep one `update-ref --stdin` process per transaction.
- No raised test time limit.
- No new process-wide or persisted cache, and no store operation scope wider than one public call.
- No answer remembered across commands, and no cache that exists only in tests. The shipped lookup cache in
  `readCapturedLookupTrees` is unchanged.
- No reuse of `arc.identity` across store operations, of store tip captures across calls, or of endpoint observations.
- No change to the 49 nightly timeouts whose cause is not Git process cost, which `ci-cross-platform-hardening`
  triages, or to the store withdraw suites (`store-ref-withdraw-*`), whose setup is inline and whose cost is per-step
  transactions this design keeps.

## Proposed Design

### 1. When an answer may be reused within a command

Every part of this design applies one rule.

- **Reuse.** An answer read once may serve later reads in the same command only when no write the command makes can
  change it. The command's own fetch, ref, configuration or replace-ref writes drop the answers they can change.
- **Accepted staleness.** Within one command, a reused answer may miss another process's change that the command does
  not read in order to detect movement. Two kinds of answer are newly allowed to:
    - A review port binding's held outcomes listing (§ 2.3) may miss review records another process writes while the
      command holds no review lock.
    - An object answer may miss another process's replace-ref or shallow-history change.

  For configuration, the rule extends the staleness the shipped per-call store scope accepts outside locks
  (`withRefOperation`'s `RefOperationScope.remember`, `spec-store-operation-git-access.md` § 7.5) from one call to one
  command. No reader in this design reuses a configuration answer beyond one store call.
- **Always fresh.** A read whose purpose is to detect movement is never served from an earlier answer. That covers:
    - revalidation of acquired records (§ 2.2);
    - every endpoint observation that validates a Candidate request;
    - re-reads under a held lock or after the command's own write, such as push admission's re-read of designation and
      transport under the comparison lock;
    - the ref captures that store decisions act on.

  The unit test "checks endpoint movement before the subject-equality fast path" shows one endpoint observation.
- **Exact forms.** An immutable answer is keyed by repository, arguments and every execution option that changes it.
  A diff qualifies only with rename detection pinned (`--no-renames`), since `diff.renames` changes its output.
- **Objects stay present.** ARC's only pruning is `maintainRefStore`'s `git maintenance run --auto`. Its `gc` keeps
  unreachable objects younger than `gc.pruneExpire`, so an object answered present stays present for a command.
- **Where an answer lives.** A reused answer is held by an object whose lifetime is one command or less. Its holder is
  either the reader's own call or an object the command creates where it starts and passes down explicitly, as § 3.1's
  shared publisher is. No answer is held in module state, keyed by an executor instance, or reached through an
  ambient context. One exception: the review lock marker of § 2.3 says only whether a lock is held, and holds no
  answer.

### 2. Phase 1 — store reads at one capture

#### 2.1 Batched point reads

The `Store` contract, and its read-only view `ReadOnlyStore`, gain two operations:

```ts
readMany(input: { references: readonly RecordReference[] }): Promise<StoreResult<StoreRecord>[]>;
lookupSlugs(input: { slugs: readonly Slug[] }): Promise<StoreResult<LookupResult>[]>;
```

- **Per-item equivalence.** Item `i`'s result is what one `read({ reference: references[i] })` or
  `lookup({ kind: "slug", slug: slugs[i] })` would return against the same captured state: the same record or match,
  and the same refusal. That includes a lookup's per-slug refusal for an unreadable holder (`lookupSkippedRefusal`) or
  an ambiguity (`ambiguous-match`), and a read's absence, `version`, `conflicts` and refusal codes.
- **Order.** Results come back in input order. An empty input returns an empty array and starts no Git process.
- **One operation.** Each call is one public store operation (one `createRefReadCoordinator().read`, one
  `withRefOperation` scope).
    - It lists the store's tips at most once, and not at all when every item is a work-item or cohort UID read.
    - It reads objects through that operation's batch reader (`GitBatchReadScope`), and resolves identity once
      (`withOperationIdentity`).
    - `lookupSlugs` takes one lookup capture (`readLookupTrees`) and matches every slug against it through
      `lookupCapturedRefTrees`.
- **Failure.** Items are read in input order. A thrown failure fails the whole call, whether it comes from shared work
  (the tip listing, the batch reader) or from any item, and no partial result is returned. When one item is refused and
  a later item fails, the call fails. A caller therefore never receives results unless every item was read cleanly.
  Today's loops stop at the first refusal, so this changes which outcome surfaces when both occur, but not whether
  the caller succeeds. All twelve callers of `revalidateLifecycleRecords` return on any refusal and let a thrown error
  propagate.
- **Restart.** When the store directory vanishes mid-call, `restartOnVanishedStore` re-runs the whole batch.
- **One listing, not one state.** The batch promises answers from one tip listing, not one committed store state: on
  the files backend, a listing can see a multi-ref transaction half-applied. Writes keep their record-version
  observations (a batch write's `observations`) as the check that binds what they acted on.
- **Implementations.**
    - The ref backend implements both in `refReadOperations`, so the read-source view (`createRefReadSourceBackend`)
      carries them.
    - The in-repository backend (`lib/store/in-repo/`), while it exists, answers with a loop of its existing single
      reads.
    - Every forwarding wrapper of `Store` or `ReadOnlyStore` forwards both: `lazyReadStore` and `lazyStore`,
      `refusingStore` (each item refused with its refusal), `withFanOut`, `RefOperationScope.wrapStore`, and the
      wrappers in `history-retry.ts`, `operational-sync.ts`, `projection/removal-persist.ts` and
      `handlers/derived-locus-state-probe.ts`. The same goes for test doubles that implement the whole contract.
- **Recorded contract change.** The addition is recorded, dated and naming this work unit, in the `state-storage`
  cohort record's § Shared contracts.

#### 2.2 The reconcile loops

- **`artifactAliasTransitions`** collects the candidates that parse as slugs and are absent from the index, resolves
  them with one `lookupSlugs`, and handles each result in candidate order exactly as `artifactAliasLookup` does today:
    - an `ambiguous-match` refusal yields no transition;
    - `not-found` yields the retired targets;
    - any other refusal is returned (the first in candidate order);
    - a match renamed from its slug yields a rename.
- **`revalidateLifecycleRecords`** reads every acquired record with one `readMany` and compares each version in item
  order, returning the first refusal or version conflict.
    - It stays fresh: the read is taken after preparation, so it binds the acquired record versions. Freshness binds
      records, never the store as a whole.
    - Its parameter narrows to `Pick<Store, "readMany">`.
    - Its twelve call sites keep calling it unchanged: the user-reference reconcile and its store preparation, the four
      decompose paths, rename, the lifecycle store executor, the current-unit reconcile,
      `applyPreparedLifecycleWrite`, materialize and archive.
- The other per-item store reads at session start stay as they are: each `store.history` walk in
  `readTerminalReferenceAliases`, and the personal reconcile's lookup of each former name (`resolveTerminalAliases`) and
  each distinct alias (`resolveAliases`). § 5.5 counts them so their growth is visible.

#### 2.3 The review response port

- **Held listing.** Each stored-mode binding from `bindReviewFamilyPorts` holds the outcomes listing its response port
  first takes. One binding serves one store and one work-item owner (`requireReviewWorkItem`).
    - Later `read` and `list` calls through `createReviewResponsePort` reuse it.
    - The evidence and selector reads stay pinned to its state version (`asOf`), as `responses.ts` already does within
      one read. A snapshot read takes no tip listing on its ordinary path (`readSnapshotRecord`, `listSnapshotRecords`).
    - A command that reads two owners' reviews holds one listing per binding.
- **Writes drop it.** A review record written through any port of the same binding drops the held listing, and the
  next read takes a fresh one. That covers outcome, evidence and decision writes, and in-flight writes that land review
  records.
- **Review locks bypass it.** `withRepositoryLocalReviewLock` and `withRepositoryReviewOperationLock` run their action
  inside a marker saying a review lock is held. A read through a binding while that marker is present takes a fresh
  listing and leaves the held one unused and unchanged.
    - Bindings are created before locks are taken and used inside them. Hosted settlement, for one, reads through a
      binding both before and inside `withRepositoryReviewOperationLock`. Explicit passing cannot reach every such read.
    - The marker holds no answer, only whether a lock is held.
- **Readiness.** `readReviewReadinessBinding` reads through its binding. It takes the outcomes listing the binding
  holds, or a fresh one under a lock, and lists the evidence and decision kinds as snapshot listings at that listing's
  state version. Today it takes three live listings.
    - Each kind keeps its own listing diagnostics, so each request's diagnostics stay scoped to the kinds it reads.
    - Its callers in `handlers/review.ts` and `handlers/lifecycle-publication-boundary.ts` pass the binding.

### 3. Phase 2 — repeated reads in hot readers

#### 3.1 Servable reads

Each reader below stops repeating its own servable reads, and readers that repeat each other's reads share one answer.
The list is every reader in the top 90% of servable repeats (§ 5.3) in either trigger file, ranked by the counter at
`00c64171`.

1. **Contribution coordinates.**
   - `readContributionCoordinate` reads a commit and its tree in one Git process instead of two, refusing as today a
     commit Git resolves to anything else.
   - `proveGitDeliveryContribution` accepts coordinates `readContributionCoordinate` already read in the same call and
     does not verify them again.
   - The two `verifyCoordinate` copies (`git-contribution-proof.ts`, `chain-containment.ts`) become one reader.
2. **The Candidate subject.** `collectGitCandidateSubject`, its merge-base read and `readEntries` read each subject
   revision's merge base, entries and diff once per subject.
3. **The Candidate effective target.** `readCommit` and `resolveSoleMergeBase`, through
   `projectGitCandidateEffectiveTarget`, stop repeating object reads by full ID. Its HEAD and base observations are
   movement checks and stay fresh (§ 1).
4. **The local review repository target.** `readGit` in `repository-target.ts` reads each object (`cat-file -t`, the
   tree peel, `rev-parse --verify`) once per target derivation.
5. **Merge bases.** `readMergeBases` answers each revision pair once per caller.
6. **Common directory.**
   - The review and delivery compositions share one `RepositoryGitCommonStatePublisher` per command and checkout,
     created where the command starts and passed down, instead of building one per call. Where a publisher comes from
     `createReviewCompositionContext`, the context is what is passed, so its binding is shared too.
   - `withRepositoryLocalReviewLock` and `withRepositoryReviewOperationLock` take the common directory from the
     publisher instead of resolving it on every call.
7. **Merge-tree capability.** `supportsMergeTreeWriteTree` remembers its answer per executor (`capabilityByExec`), but
   one command builds several executors. The command's answer is shared per repository by passing it down with the
   command's executor. Its canary (`resolveCanary`) is read once.
8. **Markdown fix.** `prepareMarkdownFix` resolves the checkout's Git directories once per fix run and validates every
   candidate against them. Each path keeps its own containment check (`assertOutsideGitDirectories`) and its own
   refusal.

Two forms change how they read:

- **Bare full IDs.** A bare `rev-parse --verify <full-oid>` is replaced by a local check, but only for an input already
  known to be a full object ID in the repository's own object format, read once per command.
    - The check keeps today's behavior: Git checks a bare full ID's form, not the object's existence, and accepts it only
      in the repository's format. A SHA-1 repository refuses a 64-digit ID and a SHA-256 repository a 40-digit one.
      `GIT_OBJECT_ID_PATTERN` alone accepts both lengths.
    - Any other input still goes to Git.
    - A reader that meant to check existence is a defect, reported rather than preserved.
- **Peeled forms.** `<oid>^{commit}` and `<oid>^{tree}` check existence and type, so they stay. A reader's several
  checks may go through one `cat-file --batch-check`.

#### 3.2 Mutable reads, decided per reader

Each decision applies § 1's rule. Each carries a test that changes the value between the two reads and shows the
decided behavior.

- **Push URL.** `readRemoteTransports` and `readNamedTransport` both run `remote get-url` (and `--push --all`) under
  different remembered keys. They derive from one remembered read per operation scope, and each keeps its own
  validation (`validateNamedTransport`).
- **Merge-tree canary.** `resolveCanary` reads HEAD to find a known commit. Its answer feeds only the capability probe,
  never a movement check, so § 3.1's shared answer covers it within a command.

#### 3.3 The trigger for a seam memo

After the reader fixes, § 5's counter measures servable repeats (§ 5.3) in `pre-publication-delta.test.ts` and
`review-status-base-movement.test.ts`.

- **Above 10% in either file:** a command-scoped seam memo is designed as a follow-on. It is scoped to the same
  invocations and admits calls only through an allowlist of execution options.
- **10% or below in both:** none is designed.
- **Reported beside it:** the measurement lists the most-repeated reads with their readers, so a memo is not designed
  to cover repeats an unfinished reader fix should remove. It also reports the repeats that are not servable as their
  own figure (17.2% and 19.9% at `00c64171`). No memo could serve those.

### 4. Phase 3 — build each slow fixture once per file

- **Scope.** Each fixture variant is built once per file in a setup hook with its own time limit. It is snapshotted at
  the case's repeated suffix and restored for each case whose subject the setup is not. The fixtures:
    - `lateFollowFixture` and `followAccountFixture` in the follow and copy store suites, following
      `preparedRefSync`'s existing per-file template (`templates`, `copyPreparedRepository`, `relocate`) rather than
      rebuilding it;
    - the attest, prepare, review, push, pre-publication and publish fixture of `pre-publication-delta.test.ts`
      (`prepareMovedCandidate` and `interruptPublishedSelection`, about eight variants);
    - the matching fixtures of `pre-publication-correction-proof.test.ts`, `review-fan-out-lifecycle.test.ts` and
      `session-init.e2e.test.ts`.
- **Runtime state.** Restoring files does not restore runtime state. What a fixture returns besides files is rebound
  per case:
    - the actor and virtual clock `preparedRefSync` reattaches (`attachRefSync`);
    - closures over tip maps, such as `lateFollowFixture`'s `landLate`;
    - their equivalents in the handler fixtures.

  A restore copies to a fresh path and relocates the returned data, as `preparedRefSync` does. It restores at the
  original path only where a fixture embeds its own paths.
- **Containment.** First confirm that each fixture writes nothing outside its temporary directory. A fixture that
  does is restored in full or left per case.
- **End-to-end cases.** A few cases keep the whole migration or review flow end to end, so the setup path stays
  tested.
- **Files only.** Phase 3 changes only tests and test helpers, and shares no file with phases 1 and 2.

### 5. Measurement

#### 5.1 The counter

One counter serves every start-count criterion and the trigger. It is measurement tooling kept with this work unit's
evidence, not shipped code.

- **What counts.** Every Git process start while a test file runs, the tests' own included; the tests stay unchanged
  between the two counts of a per-command criterion. Two records are reconciled:
    - each Node process's spawn record (`ChildProcess.prototype.spawn` and the synchronous spawn functions);
    - Git's own trace of top-level processes (`GIT_TRACE2_EVENT`).

  For each distinct argument vector, the larger of the two counts is taken. Starts by non-Node processes appear only in
  the trace, such as a fixture's fake host CLI written as a shell script (1,172 in `review-status-base-movement`).
  Starts whose caller cleared Git's trace environment appear only in the spawn record (29 in
  `pre-publication-delta`).
- **Invocation.**
    - A Node process with no test code in it, such as the CLI, is one invocation.
    - In a test process, each call from test code to a function not defined in test code, made while no invocation is
      open, opens one. Native functions and Vitest's own API open none.
    - Work in the invocation's asynchronous context belongs to it, including test callbacks that product code runs. A
      test helper's single Git call is an invocation of one start.
    - A start outside every invocation is its own invocation, and its count is reported (none at `00c64171`).
- **Repository.** A start's repository is its working directory, resolved with any `-C` operand.

#### 5.2 Repeats

A start repeats when it is a read identical to a successful read made earlier in the same invocation, by any reader.

- **Identity.** Two reads are identical when their repository, argument vector and answer-changing Git environment
  (`GIT_DIR`, `GIT_INDEX_FILE`, `GIT_OBJECT_DIRECTORY`, configuration parameters and the like) are the same.
- **Stretches.** A ref-moving write to that repository ends the stretch: `update-ref`, `commit`, `fetch`, `push`,
  `reset`, `switch`, a branch or tag change, and the like.
- **Not repeats.** Commands fed by standard input (`--batch`, `--stdin`, `mktree`, `commit-tree`) never count.

#### 5.3 Servable reads

A repeat is servable when no write can change its answer, so a command-scoped memo could serve it with no invalidation.
This is a closed list:

- **Object reads by full ID.** `rev-parse`, `cat-file`, `ls-tree`, `diff-tree`, `merge-base`, `rev-list`, `show`,
  `merge-tree`, `log`, and `diff` with `--no-renames`, when every revision operand is a full object ID, optionally
  peeled (`^{commit}`, `^{tree}`). Operands that name the index (`--cached`), standard input or ref patterns exclude
  the read.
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
      `storeLineageEnumeration` and `resolveTerminalAliases`), at most one per probe for each unit whose transition the
      probe reads;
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
    - It records the rule in § 1, the store's batched point reads from one tip listing (§ 2), and hot readers first,
      behind the trigger (§ 3).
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
    - the change set is estimated at 3,000–5,000 changed lines, under 10,000.

## Alternatives & Rationale

- **The per-item store loops** — batched point reads from one tip listing, chosen. The rejected alternatives:
    - _One `list` per loop:_ a listing covers exactly one family (`ListInputSchema`), while revalidation guards personal,
      work-item and lineage records together.
    - _The command's store remembering its tip capture:_ no caller changes, but every read in a command would silently
      see the command-start state, and revalidation would need a bypass.
    - _`lookup` accepting `asOf`, as `read` and `list` do:_ each snapshot lookup still reads the saved manifest and its
      objects, so a loop of lookups still starts processes per item.
    - _Callers building their own index from listings:_ each caller would re-implement the lookup rules
      `lookupCapturedRefTrees` already owns.
    - _Revalidation through `changes` restricted to the acquired records:_ it needs a starting state version the callers
      do not hold.
    - _Batch failure surfacing in item order (a refusal before a later failure):_ the batch would have to catch
      per-item failures and carry them as results. No caller distinguishes the two, so failure-wins is simpler with
      nothing lost.
- **The review listing under locks.** Bypassing the held listing whenever a review lock is held was chosen over:
    - _reusing a listing taken after the lock's acquisition_, the rule `RefOperationScope.remember` applies to
      configuration: it saves a few listings under locks, at the cost of acquisition sequencing in the marker;
    - _callers requesting fresh reads explicitly:_ a read site added later under a lock would read stale silently, on
      an authority path.
- **Repeated immutable reads.** Reader fixes at the hot readers were chosen, with the registered trigger: no new
  mechanism, and the ranked readers make 90% of the servable repeats. The rejected alternatives:
    - _A seam memo per command:_ catches every reader, current and future, with one mechanism. Its cost is an ambient
      scope, a remembered-command grammar, invalidation rules and an override. It is designed only if the trigger fires.
    - _A memo per executor instance:_ no ambient state, but executor lifetimes vary (module-level executors live for the
      process, `makeGitExec` for a test case, the store's ports for their store), so the scope would be accidental rather
      than one command.
    - _Callers marking reads as immutable:_ explicit, but every reader must opt in.
- **The trigger's numerator.** Servable repeats only, chosen. Repeats the design keeps fresh or does not change are
  17.2% and 19.9% at `00c64171`. Counted, they would fire the trigger whatever the reader fixes did, and a memo could
  serve none of them.
- **The store suites' remaining cost.** Each slow fixture built once per file, chosen: it removes the per-case
  rebuild, 18–35% of the follow and copy suites' starts. The rejected or deferred alternatives:
    - _A ref-update session per store operation:_ one `update-ref --stdin` process would run each step's transaction in
      turn, removing all but one transaction process per store operation. Not built here, for two unresolved behaviors:
        - A retained process keeps the configuration it started with: on Git 2.55, after a `core.hooksPath` change between
          transactions, it committed through the old hook where a fresh process refused.
        - The sync deadline has two admission boundaries: `bindDeadline` admits an uninterruptible transaction while the
          deadline signal is live, even past the clock end, as `store-ref-transaction-deadline.test.ts` requires.

      `store-cross-call-sharing` decides it with the cross-call store scope at this unit's landing re-measure.
    - _Capture reuse in the store suites:_ no capture site is guarded on every branch. `markSwitchBegun` returns without
      a transaction when its captured value already matches, so a compare-and-swap on its write branch protects nothing
      on the other. Repeated store listings are left for a measurement that shows them worth it.
    - _Identity once per store instance:_ a store instance can outlive one invocation (`lazyStore` keeps its backend,
      and test helpers reuse instances across operations), and identity falls back to `user.name`. A longer lifetime
      could serve another invocation's identity. `withOperationIdentity` keeps it per public operation.
    - _One store operation scope per command:_ how much a wider scope could serve outside locks is unmeasured.
      `store-cross-call-sharing` decides it at the landing re-measure, which counts the withdraw suites' configuration
      repeats with call and lock boundaries.
    - _Fewer steps per migration:_ the per-step transactions are the migration's durability points, and
      `store migrate` and `store remote` run rarely for people. Redesigning recovery to save test time is not
      proportionate.
    - _Blob staging within a step:_ almost every step writes one blob or none, so staging saves no process.
    - _Per-file time limits set from measured hosted durations:_ `test-suite-contention-hardening` sets them for what
      still exceeds its limit after this unit's re-measure; that is not this design.
- **Session start's other per-item reads.** Sharing the history walks and batching the personal alias lookups was
  declined. Each finished unit with a lineage transition costs up to one walk per probe that reads it, and the personal
  reconcile costs one lookup per former name and per distinct alias. § 5.5 counts both at two record counts, so a later
  decision has the numbers.
- **Reading the Candidate's endpoints once.** Declined. The repeated HEAD and base reads in
  `projectGitCandidateEffectiveTarget` are the staged read and the final re-observation, both movement checks, and the
  committed request already receives the first observation.

## Cross-cutting Considerations

- **Correctness and freshness.** Every reuse follows § 1. The freshness-bearing paths keep fresh reads:
    - revalidation reads after preparation;
    - endpoint observations;
    - reads under review locks;
    - ref captures that store decisions act on.

  Phase 2's mutable-read decisions each carry a test that changes the value between the two reads.
- **Concurrency.** A batch is one tip listing, not one committed state (§ 2.1). Writes still bind what they acted on
  through record-version observations. A held review listing may miss another process's review write while no review
  lock is held, which is § 1's accepted staleness.
- **Performance.** On Linux the cost is process starts. Hosted Windows pays far more per start, so the same counts
  bound its time. The nightly timeouts are hypotheses checked at the re-measure, not claims:
    - 48 store-suite timeouts (the import and cutover-window suites) leave with `cutover-tracked-state-removal`; this
      unit claims none.
    - The handler files' review-status commands shed a quarter or more of their starts, and a fixture-dominated case
      about half.
    - Few follow, copy or withdraw store-suite timeouts clear: follow and copy rest on phase 3's fixtures alone, and
      withdraw keeps its per-step transactions.
    - The large-corpus `markdown-fix` cases get no Windows prediction: their fixture commits the workspace's
      `node_modules` junction as real files on Windows, which likely dominates their time.
- **Testing.** For each part:
    - § 2.1 passes the existing single-read and lookup suites through the batched path, with one item and with
      several.
    - A batch mixing results (a record beside a missing, unreadable or ambiguous one) returns each item's single-call
      result.
    - A batch with a failing item or failing shared work never returns results.
    - § 2.2's loops start no more Git processes at the larger of two item counts. This is an integration test through a
      counting executor that stays in the suite as a regression guard.
    - § 2.3 includes one command reading two owners' review state, a write through the binding followed by a read, and
      a read under each review lock.
    - § 3.1's markdown fix keeps its containment refusals with the directories resolved once.
    - § 3.2 has its value-change tests.
- **Compatibility.** The `Store` contract grows. Every implementation, wrapper and full test double gains the two
  operations, and TypeScript reports any it misses. ARC is pre-release, so no stored state, format or command surface
  changes.
- **User-facing impact.** Session start, review and candidate commands, and the Markdown fixer start fewer processes.
  No output, refusal or exit status changes, apart from § 2.1's failure-wins case.
- **Rollout.** No migration and no configuration. Each phase lands behind the existing quality gates.

## Success Criteria

Start counts are commitments, measured with § 5's counter against § 5.4's baselines. The `00c64171` figures are shown
for scale.

| Measure                                                  | At `00c64171`    | Target                                   |
| -------------------------------------------------------- | ---------------- | ---------------------------------------- |
| § 2.2's two loops, at two item counts                    | taken before § 2 | starts do not grow with the item count   |
| `pre-publication-delta.test.ts`, per command             | 12,193 starts    | at least 15% fewer after phases 1 and 2  |
| `pre-publication-delta.test.ts`, per case                | 508 starts       | at least 35% fewer after phases 1–3      |
| `review-status-base-movement.test.ts`, per command       | 31,361 starts    | at least 25% fewer after phases 1 and 2  |
| `markdown-fix.test.ts`, its five large-corpus cases      | 1,183 starts     | at least 80% fewer                       |
| `store-ref-follow-copy-handoff.test.ts`, per case        | 730 starts       | at least 15% fewer after phase 3         |
| `store-ref-copy-journal-exits.test.ts`, per case         | 611 starts       | at least 15% fewer after phase 3         |

- **Per command:** a file's total starts before and after phases 1 and 2, with the file's tests unchanged.
- **Per case:** a file's total starts, setup and hooks included, divided by its cases, counted the same way on both
  revisions.
- **Bases.** Each target sits under its basis at `00c64171`:
    - `pre-publication-delta` per command: servable repeats are 28.4% of starts.
    - `review-status-base-movement` per command: 34.2%, plus the review listings § 2.3 removes.
    - `markdown-fix`: per-path resolution is 1,144 of 1,183 starts.
    - Follow and copy suites: the fixture makes 34.8% and 18.4%.
    - `pre-publication-delta` per case: the fixtures make 49.2% of starts across about eight variants, before phases 1
      and 2 act on the rest.
- **No target.** `store-ref-withdraw-entry-inverse.test.ts` and the `delivery-position` review-fix case carry none:
  this design has no lever for the withdraw suites, and the case is measured inside a whole-file run.
- **Correctness:** every test listed under § Cross-cutting Considerations › Testing passes.
- **Measurements with no pass mark:**
    - § 3.3's trigger value, with its ranked list and the non-servable share;
    - § 5.5's session-start counts;
    - the cross-call configuration repeats of `store-ref-withdraw-entry-inverse.test.ts`, with call and lock boundaries.
- **Re-measure.** No case time limit is raised before the re-measure of the hosted suite that follows this unit's
  landing.

## Open Questions

None that block building. Two implementation details are left to each task's grounding:

- each fixture variant's runtime state and its rebinding;
- the exact signature that passes § 3.1's shared answers down each composition.

---
