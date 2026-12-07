# Draft: Git Read Reuse

- **Origin:** [internal] — minted at the 2026-10-30 housekeep drain from a `USER-INBOX § Work Unit` capture (the
  review-fix continue speed Errand, 2026-10-29) and a retained `§ Errand` capture of the same concern (the
  review-status timeout repair, 2026-10-19). Widened at planning on 2026-12-07 from a memo of repeated Git reads to
  the Git process cost of ARC's commands as a whole, on that day's re-profile.
- **Purpose:** Cut the Git processes ARC starts per command where the starts actually are: the ref store's per-item
  reads, repeated reads in a handful of hot readers, and test fixtures rebuilt for every case. Hosted Windows pays far
  more per process start than Linux, so the same work that slows every session start times out the suite there.
- **Class:** `Heavy` (derivation: what may be reused within a command, each reader's freshness, and the store's
  batched reads must be designed; composed from existing store and process-seam patterns, not invented).
- **Readiness:** formalization-ready by the readiness check at loop exit (2026-12-07, 2:21 pm CT) and approved at the
  draft's interlock (Owner, about 2:22 pm CT). Direction approved 2026-12-07 (Owner, 10:33 am CT, with
  `project-manager.ARC`'s eight changes) and revised at 10:50 am CT. The first design review (11:35 am CT) returned the
  draft to shaping, and the decisions it left were approved at 11:46 am CT. The second review loop's first pass folded
  sixteen corrections (12:11 pm CT). Its fix check found the same two causes in a third consecutive look, and the draft
  was cut back (12:33 pm CT): the ref-update session moved to `store-cross-call-sharing`, and mutable-read decisions
  joined the reader fixes. A second fix check's five corrections folded at about 1 pm CT, and the second pass's thirteen
  at about 1:25 pm CT, when the Owner accepted a stop at the loop's limit after one fix check of those folds. That fix
  check's eight corrections folded at about 2 pm CT, and a check scoped to the counter's consistent use found six more,
  folded at about 2:15 pm CT, where the loop ends.

---

## Problem / Motivation

### Where the starts are (re-profile, 2026-12-07)

Traced with `GIT_TRACE2_EVENT` at `main` `00c64171` on Linux, each start attributed to its caller by the JavaScript
stack at spawn. Counts are top-level `git` starts.

| Workload                                          | Starts |
| ------------------------------------------------- | -----: |
| `arc status --session-init`, this repository      |  1,625 |
| `review-status-base-movement.test.ts`, 22 cases   | 31,364 |
| `pre-publication-delta.test.ts`, 24 cases         | 12,167 |
| `delivery-position` review-fix case, 1 case       |  5,329 |
| `store-ref-follow-copy-handoff.test.ts`, 24 cases | 17,523 |

- _Session start:_ 748 of `--session-init`'s starts are full `refs/arc/` tip listings and 487 are `cat-file --batch`
  readers. Two loops in the user-reference reconcile call the store once per item and cost 838 starts:
  `artifactAliasTransitions` calls `store.lookup` once per alias candidate (491 listings), and
  `revalidateLifecycleRecords` calls `store.read` once per acquired record (174 listings and 173 batch readers). Each
  `lookupRefRecord` runs `readRefTips` before it consults the process-level lookup cache in `readCapturedLookupTrees`,
  so a cached lookup still costs one full listing.
- _Session-start growth:_ each `store.history` call starts with its own tip listing, and two probes walk the same
  finished units' history through `readTerminalReferenceAliases`: the current work unit's (`storeLineageEnumeration`)
  and the personal one (`resolveTerminalAliases`), 15 walks each here. The personal reconcile then looks up each
  former name a walk finds, and `resolveAliases` each distinct alias, one slug at a time, each lookup with its own
  listing. Both counts grow with finished and renamed units.
- _Review commands:_ in `review-status-base-movement`, 1,838 full listings. 582 come through the review response port's
  outcomes read (`createReviewResponsePort`, through `createReviewFactAccess`'s kind-wide `snapshot`), and every read
  and list through the port takes a fresh listing. Another 94 evidence listings do not come through the port.
  `readReviewReadinessBinding` takes three kind listings per call, the reconcile alias loop adds 207, and project
  identity reads about 100.
- _Handler readers:_ estimated on the statement grouping (§ Per command), keyed by visible repository, most repeated
  immutable reads are a reader repeating its own read: 18.4% of `pre-publication-delta`'s starts against 5.5% that
  repeat another reader's, and 34.1% against 3.8% in `review-status-base-movement`. The contribution proofs
  (`verifyCoordinate` and `readContributionCoordinate`, which run the same `rev-parse <oid>^{tree}` and `rev-parse
  --verify <oid>^{commit}` reads) hold 44% of `pre-publication-delta`'s repeats and 66% of
  `review-status-base-movement`'s, and ten readers hold 90% in the first. After the proofs come `readGit` in the local
  review repository target, `resolveCommonDir`, the candidate subject's reads (`collectGitCandidateSubject`,
  `readEntries`), the local review lock helpers (`withRepositoryReviewOperationLock`, `withRepositoryLocalReviewLock`),
  `readMergeBases`, `readCommit` in the effective target, and `ancestry`. Repository constants add 848 starts, 376 of
  them `resolveCommonDir`: each `RepositoryGitCommonStatePublisher` resolves its common directory once, but about ten
  call sites build a new publisher per call (the delivery repository entry, the local disposition record store, the
  local attest and prepare compositions, the pre-publication composition, and others). `rev-parse --verify <full-oid>`
  without a peel (392 in `review-status-base-movement`) checks only the object ID's form, not that the object exists.
- _Mutable repeats:_ the store resolves `arc.identity` on every snapshot read (1,370 in `review-status-base-movement`)
  and every lookup (416) through `resolveIdentity`; `withOperationIdentity` keeps it for one public operation only.
- _Markdown fix:_ the five large-corpus cases of `markdown-fix.test.ts` make 1,163 starts, setup included, and 1,124 of
  them resolve the checkout's Git directories again for each candidate path, two commands for each of 562 resolutions:
  `prepareMarkdownFix` validates each candidate through its own `validateExplicitMarkdownPaths` call, which resolves
  both directories (`resolveMarkdownGitDirectories`, `resolveCheckoutGitDir`). The file's other cases make about 20
  starts each. On Windows each fixture also commits the workspace `node_modules` junction as about 17,640 real files
  through one `git add --all` (personal capture `e11055d8`, an Errand), which likely dominates every case's Windows
  time.
- _Store suites:_ about 95% of their starts are product code, the production `store migrate` and `store remote` commands
  under test, driven through Commander; test code calling Git directly is 2–3%. Estimated on the store-suite grouping
  (repository and test statement), with fetch, push, ref, and object writes ending a stretch:

| Suite                                      | Starts | Listings | Repeated listings | Ref transactions | Config read repeats |
| ------------------------------------------ | -----: | -------: | ----------------: | ---------------: | ------------------: |
| `store-ref-follow-copy-handoff.test.ts`    | 17,504 |    43.8% |              3.7% |            13.8% |                1.8% |
| `store-ref-copy-journal-exits.test.ts`     | 12,798 |    42.9% |              3.8% |            14.0% |                1.5% |
| `store-ref-withdraw-entry-inverse.test.ts` | 32,348 |    33.6% |              7.7% |             8.8% |                8.6% |

- Each ref transaction (`updateRefTransaction`, through `update-ref --stdin`) starts its own process; transactions are
  counted by that caller, since arguments cut at 160 characters hide some. Blob writes, `mktree`, and `commit-tree` add
  2–5% each. "Config read repeats" are identical configuration and remote reads that the shipped per-call scope
  (`withRefOperation`) does not already share; the rows record no public-call or lock boundary, so the figure includes
  reads a held lock requires fresh.

### Per command (2026-12-07)

Each test statement's starts grouped as one command, keyed by the visible repository and arguments. A repeat
counts when its reader, or another, made the same immutable read earlier in the command:

| File                                  | Starts | Immutable, same reader | Immutable, another reader's |
| ------------------------------------- | -----: | ---------------------: | --------------------------: |
| `pre-publication-delta.test.ts`       | 12,076 |                  18.4% |                        5.5% |
| `review-status-base-movement.test.ts` | 29,429 |                  34.1% |                        3.8% |

- The `delivery-position` case and `candidate-lineage.test.ts` traces carry no test-statement frame, so they cannot be
  split by command.
- These are estimates, not bounds. One test statement can make several invocations, and one invocation's starts can
  carry different innermost test lines; the denominator includes the tests' own Git calls (28% of
  `pre-publication-delta`'s starts); and no lock boundary, working directory, or exit status is recorded. Arguments are
  cut at 160 characters. Targets and the trigger use the counter in § Success measures instead. The rows and scripts
  behind every figure here are kept with the run evidence.

### Store-suite composition (2026-12-07)

- _Import and cutover-window suites:_ 42 of the 177 store-suite timeouts are in the `store-ref-import-*` files and 6 in
  the cutover-window suites. `cutover-tracked-state-removal` deletes the import (`lib/store/ref/import/`) with its 39
  suites and the window's tooling with its suites, so those 48 timeouts leave with it.
- _Withdraw suites:_ in `store-ref-withdraw-entry-inverse`, `readSyncRefs` captures are 25%, configuration reads about
  10%, ref transactions 9%, `syncRefIsAncestor` checks 4%, and `arc.identity` reads 3.5%, of which 128 (0.4%) repeat
  on the store-suite grouping (repository and test statement). Their fixture setup is inline in the test bodies.
- _Follow and copy suites:_ named fixtures are 16–35% of starts (`lateFollowFixture` 16–30%, `followAccountFixture`
  35%). `preparedRefSync` already builds the shared prefix of `followFixture` once per file and copies it per test; the
  measured share is the per-case suffix (the migrate and follow steps). The rest is the cases' own migrate, remote, and
  resume steps.

### Who pays

- Every person pays at each session start and in the review and candidate commands, and anyone running the repository's
  Markdown fixer (`fix-markdown.ts`, behind `lint:md:fix`) over many paths pays too: the per-item store reads and the
  repeated reads.
- `store migrate` and `store remote` run rarely in a project's life, so their per-step work costs people little; it
  dominates the suite's Windows time.
- The nightly whole-suite run on hosted Windows (run `47789551373`, 2026-12-07) timed out 283 cases: 177 in 43
  store-suite files, 52 in 14 review, candidate, and lifecycle files, the 5 large-corpus `markdown-fix` cases, and 49 in
  13 other files (`markdown-fix`'s small cases, `verify-integrity`, `local-vitest-related`, and similar) where this
  unit's Git cost is not the evident cause; for `markdown-fix`'s cases, capture `e11055d8`'s fixture commit likely is.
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

Every phase applies one rule. No new answer is remembered beyond one command, and no cache exists only in tests. The
shipped lookup cache in `readCapturedLookupTrees` is unchanged by this unit.

- **Reuse:** an answer read once may serve later reads in the same command only when no write the command makes can
  change it. The command's own fetch, ref, configuration, or replace-ref writes drop the answers they can change.
- **Accepted staleness:** within one command, a remembered answer may miss another process's change that the command
  does not read to detect movement. For configuration this extends the staleness the shipped per-call store scope
  accepts outside locks (`spec-store-operation-git-access.md` § 7.5) from one call to one command. Two kinds are new: a
  review port binding's held outcomes listing may miss review records another process writes while the command holds
  no review lock, and an object answer may miss another process's replace-ref or shallow-history change.
- **Always fresh:** a read whose purpose is to detect movement is never served from an earlier answer. That covers
  revalidation of acquired records, every endpoint observation that validates a Candidate request (the unit test
  "checks endpoint movement before the subject-equality fast path" shows one such check), re-reads under a
  held lock or after the command's own write (push admission's re-read of designation and transport under the
  comparison lock, § 7.4), and the ref captures store decisions act on.
- **Exact forms:** an immutable answer is keyed by repository, arguments, and every execution option that changes it.
  A diff qualifies only with rename detection pinned (`--no-renames`), since `diff.renames` changes its output.

### Phase 1 — store reads at one capture

- **Batched point reads.** The `Store` contract gains a batched read of exact references and a batched slug lookup.
  Each runs as one public operation that lists the store's tips at most once and reads objects through that
  operation's batch reader:
    - Each item's result is what one `store.read` or `store.lookup` of that item returns today: the same record or
      match, and the same refusal, including a lookup's per-slug refusal for an unreadable holder or an ambiguity.
    - Results come back in item order, and a caller never gets success unless every item read cleanly: a failure of
      any item, or of work shared across items (the tip listing, the batch reader), fails the call. When an item's
      refusal and a failure both occur, which one the caller sees first is settled in create-spec. No caller depends
      on it: the twelve callers of `revalidateLifecycleRecords` return on any refusal and none continues after a
      thrown error, and the decompose rechecks distinguish only between refusal codes, which the per-item results
      keep.
    - The only change is shared state: where a single call lists the store's tips today, the batch's items share one
      listing, and all items share the operation's batch reader.
    - The lookup takes slugs only: `artifactAliasLookup` is the loop that needs it, and the lineage lookup in
      `queryUidDisposition` resolves one UID at a time.
    - The batch promises answers from one tip listing, not one committed store state: on the files backend a listing
      can see a multi-ref transaction half-applied. Writes keep their record-version observations (a batch write's
      `observations`) as the check that binds what they acted on.
    - Acceptance: the existing single-read and lookup suites pass through the batched path, with one item and with
      several; a batch mixing results (a record beside a missing, unreadable, or ambiguous one) returns each item's
      single-call result; and a batch with any failing item or failing shared work never returns success.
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
  port binding and passes its state to the evidence and selector reads, as `responses.ts` already does within one
  read. A binding (`bindReviewFamilyPorts`) serves one store and one work-item owner, so a command that reads two
  owners' reviews holds one listing per binding: session init's locus probe can visit several changed Candidates, each
  with its own owner. A review write through the same binding drops its listing, and a read under a held review lock
  takes a fresh one. `readReviewReadinessBinding` reads through its binding's held listings. Each request's diagnostics
  stay scoped to the kinds it reads. Acceptance includes one command reading two owners' review state.
- Snapshot reads (`readSnapshotRecord`, through `snapshotView`) read a saved manifest and the objects it names without
  listing the store's tips on the ordinary path, and are unchanged.

### Phase 2 — repeated reads in hot readers

Estimated on the statement grouping, a reader repeating its own read is 18.4% of `pre-publication-delta`'s starts and
34.1% of `review-status-base-movement`'s, and another reader's read 5.5% and 3.8%. The design-proportionality check
therefore returned `revise` on a seam memo first: fixing the hot readers meets the goal with no new mechanism, and a
trigger registered now decides whether anything more is designed (approved 2026-12-07, 10:50 am CT).

- _Immutable reads:_
    - Each hot reader stops repeating its own reads, and readers that repeat each other's reads share one answer, in
      the order the statement-grouped ranking gives: the contribution proofs (`verifyCoordinate`,
      `readContributionCoordinate`) first, which run the same coordinate reads and share one proof.
    - The review and delivery compositions share one `RepositoryGitCommonStatePublisher` per command, passed down from
      where the command starts, instead of building one per call.
    - `prepareMarkdownFix` resolves the checkout's Git directories once per fix run and validates every candidate
      against them, instead of resolving both for each candidate path; each path keeps its own containment check.
    - A bare `rev-parse --verify <full-oid>` is replaced by a local check only for an input already known to be a full
      object ID in the repository's own object format, read once per command. The check keeps today's behavior: Git
      checks a bare full ID's form, not the object's existence, and accepts it only in the repository's format
      (`GIT_OBJECT_ID_PATTERN` accepts both lengths). Any other input still goes to Git. A reader that meant an
      existence check is a defect to surface.
    - The peeled forms (`<oid>^{commit}`, `<oid>^{tree}`) check existence and type, so they stay, or a reader's several
      checks go through one `cat-file --batch-check`.
- _Mutable reads, decided per reader:_ each decision applies the reuse rule and carries a test that changes the value
  between the two reads and shows the decided behavior.
    - _Push URL:_ `readRemoteTransports` and `readNamedTransport` both run `remote get-url --push --all <name>` under
      different remembered keys. They derive from one remembered read, and each keeps its own validation (inbound
      `fcd78bcf`). Push-URL reads are 1.0–2.5% of the three store suites' starts.
    - _Merge-tree capability:_ `supportsMergeTreeWriteTree` already remembers the answer per executor; its repeats
      (`resolveCanary`) come from separate executors in one command, which share the answer per repository.
    - The review readers feed base-movement handling, which `review-orchestration-right-sizing`'s draft (from
      2026-12-08) may change; these decisions are re-checked against that draft before the task list.
- _Trigger for a seam memo:_ after the reader fixes, the counter (§ Success measures) measures the starts that repeat
  an identical successful read made earlier in the same invocation, by the same reader or another, keyed by working
  directory, arguments, and the options that change the answer, with a ref-moving write to that repository ending a
  stretch. If they exceed 10% of all starts in `pre-publication-delta.test.ts` or `review-status-base-movement.test.ts`,
  a seam memo is designed as a follow-on, scoped at the same invocations and admitting calls only through an allowlist
  of execution options. Otherwise none is. The measurement lists the most-repeated reads with their call sites, so a
  memo is not designed to cover repeats an unfinished reader fix should remove. This counts every remaining repeat
  where the 10:50 am trigger counted only another reader's, so it fires more readily (Owner, about 2:15 pm CT).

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
  same re-measure. One `update-ref --stdin` process would run each step's transaction in turn. Transactions are 13.8%,
  14.0%, and 8.8% of the three store suites' starts, and a session would remove all but one process per store operation.
  Two behaviors are unresolved. A retained process keeps the configuration it started with: on Git 2.55, after a
  `core.hooksPath` change between transactions, it committed through the old hook where a fresh process refused. And the
  sync deadline has two boundaries: `bindDeadline` admits an uninterruptible transaction while the deadline signal is
  live, even past the clock end, as `store-ref-transaction-deadline.test.ts` requires. Its conditions and probes are
  that unit's inbound `56c3c8fa`.
- _Capture reuse in the store suites:_ no capture site today is guarded on every branch. `markSwitchBegun` returns
  without a transaction when its captured value already matches, so a compare-and-swap on its write branch protects
  nothing on the other. Repeated listings are 3.7–7.7% of the store suites' starts.
- _Identity once per store instance:_ a store instance can outlive one invocation (`lazyStore` keeps its backend, and
  test helpers reuse instances across operations), and identity falls back to `user.name`, so a longer lifetime could
  serve another invocation's identity. `withOperationIdentity` keeps it per public operation; on the store-suite
  grouping its repeats are 0.4% of withdraw's starts.
- _A seam memo designed now:_ another reader's repeats are estimated at 3.8–5.5% of starts before any reader fix, on
  the statement grouping, so the trigger decides.
- _Reading the Candidate's endpoints once:_ the repeated HEAD and base reads in `projectGitCandidateEffectiveTarget`
  are the staged read and the final re-observation, both movement checks the reuse rule keeps fresh, and the
  committed request already receives the first observation. Nothing there is left to remove.
- _Sharing session start's history walks and batching its personal alias lookups:_ the growth stays. Each finished
  unit with a lineage transition costs up to one walk per probe that reads it, and the personal reconcile one lookup
  per former name and per distinct alias, each with its own listing. The session-init fixture counts both at two
  record counts, so a later decision has the numbers (Owner, 12:33 pm and about 1 pm CT).
- _Fewer steps per migration:_ declined (2026-12-07, 10:50 am CT). The per-step transactions are the migration's
  durability points, `store migrate` and `store remote` run rarely for people, and redesigning recovery to save test
  time is not proportionate. Native-Windows scale for large stores is `storage-native-windows-bulk-transport`'s.

### ADR dispositions

- **New ADR** (delivered by this unit): ARC reuses a new Git answer within one command and never across commands; the
  shipped lookup cache in `readCapturedLookupTrees` is outside this decision and unchanged. It records the reuse rule
  above, the store's batched point reads from one tip listing (phase 1), and hot readers first, `markdown-fix`'s among
  them, behind a registered trigger (phase 2). Its rejected alternatives record the measured declines: blob staging, a
  command-wide store scope, fewer migration steps, capture reuse, identity per store instance, a seam memo designed
  now, and sharing session start's history walks and alias lookups. Each was weighed against alternatives and is
  likely to be revisited as costs change.
- **Phase 2's per-reader decisions on mutable reads:** covered by the new ADR, whose rule each applies.
- **Phase 3's fixture reuse:** `none`: a tactical test-organization choice.
- **The three-phase scope and order, and the ref-update session's move to `store-cross-call-sharing`:** `none`: a
  temporary planning choice.
- **The counter and the targets:** `none`: a tactical measurement choice, which create-spec re-measures before its
  task list.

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
      repeats are estimated at 18–34% of starts and another reader's at 4–6%; repeats recur when new readers are added.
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
- _Shipped behavior the design rests on:_ shown by a test, probe, or trace where one is named; otherwise an assumption
  read from source, which create-spec verifies against a test before building on it.
    - Shown: endpoint observations as movement checks (the unit test "checks endpoint movement before the
      subject-equality fast path"); a files-backend listing can see a multi-ref transaction half-applied (loop 2's
      listing probe); the per-path directory resolution in `markdown-fix`, the per-item store reads at session start,
      and the response port's listings (the 2026-12-07 trace).
    - Assumptions: `revalidateLifecycleRecords` and `artifactAliasTransitions` stop at the first refusal or conflict;
      `lookupRefRecord` lists tips before consulting its cache; `lookupCapturedRefTrees` refuses per slug for an
      unreadable holder; each port binding serves one store and owner; each `RepositoryGitCommonStatePublisher` resolves
      its common directory once; a bare `rev-parse --verify <full-oid>` checks only the ID's form;
      `supportsMergeTreeWriteTree` remembers per executor; and the two push-URL readers use different remembered keys.

## Scope boundary (Won't Do)

- No change to stored formats, record encoding, or ref topology. The `Store` contract gains phase 1's batched read and
  batched slug lookup only, recorded in `cohort-state-storage.md` § Shared contracts.
- No push transport or command-line capacity work (`storage-native-windows-bulk-transport`).
- No change to the migration's step boundaries, transaction boundaries, or recovery design, and no ref-update session
  (`store-cross-call-sharing`); no raised test time limit.
- No new process-wide or persisted cache, and no store scope wider than one public operation.
- The 49 nightly timeouts in files where Git cost is not the evident cause go to `ci-cross-platform-hardening`'s
  cause triage, not to this unit or to `test-suite-contention-hardening`'s limits.

## Success measures

Baselines from 2026-12-07 at `main` `00c64171` on Linux; hosted Windows durations from the nightly run `47789551373`.
Start counts are the commitments. Effects on the nightly's timeouts are hypotheses that `13ac8a2e`'s re-measure checks.
Targets accepted 2026-12-07 (Owner, 11:46 am CT) and revised at 12:11, 12:33, and about 1:25 pm CT.

- _The counter:_ one definition serves every per-command target and the trigger.
    - It counts every Git start in the file, the tests' own included; the tests stay unchanged between the two counts,
      so their starts are the same on both sides.
    - An invocation is each CLI action, and each call from test code into `src/` with no `src/` frame above it; work a
      test callback does inside an invocation belongs to that invocation. A test helper's single Git call is an
      invocation of one start and holds no repeat. That covers the harness entries (`runHandlerAt`, the in-process
      review `invoke`, `invokeStoreMigrate`, `invokeStoreRemote`) and direct calls such as `resolveReviewStatus`,
      `checkpointIntegration`, and `composePrePublicationReviewRequest`, never a test statement. Each replayed `delivery
      review-fix continue` is its own invocation.
    - The trace records each start's invocation, working directory, and exit status.
    - Before its task list, create-spec builds the counter, re-measures every target with it, and restates any target
      whose basis moves.
    - A per-command target compares a file's total starts before and after phases 1 and 2, with the file's tests
      unchanged; phase 3's fixture changes are measured by the per-case targets instead.
- _Per-case targets:_ the file's total starts, setup and hooks included, divided by its cases, counted the same way on
  both revisions.
- Every other figure in this draft is an estimate from the 2026-12-07 trace under the grouping it names; none is a
  target's baseline or the trigger's value.

| Measure                                             | Baseline                     | Target                                  |
| --------------------------------------------------- | ---------------------------- | --------------------------------------- |
| the two batched loops, at two item counts           | to take before building      | starts do not grow with the item count  |
| `pre-publication-delta.test.ts`, per command        | the counter, before building | at least 15% fewer starts               |
| `pre-publication-delta.test.ts`, per case           | 507 starts                   | at least 50% fewer starts, with phase 3 |
| `review-status-base-movement.test.ts`, per command  | the counter, before building | at least 25% fewer starts               |
| `markdown-fix.test.ts`, its five large-corpus cases | 1,163 starts                 | at least 80% fewer starts               |
| `store-ref-follow-copy-handoff.test.ts`, per case   | 730 starts                   | at least 15% fewer starts               |
| `store-ref-copy-journal-exits.test.ts`, per case    | 609 starts                   | at least 15% fewer starts               |

- _Session-init fixture:_ a checkout holding a current work-unit claim, with the invoking person's inbox and working
  memory, in two stores of 20 and 200 work units. A quarter of the units carry a renamed alias and a quarter an
  abandon or decompose transition, which both probes read. One `arc status --session-init` is counted on each, before
  and after phase 1, as a measurement with no pass mark: it records how session start grows with work units. The pass
  mark is the target row above: `artifactAliasTransitions` and `revalidateLifecycleRecords`, each run at two item
  counts, start no more Git processes at the larger. History walks (`store.history`, each starting with its own tip
  listing) are counted per probe, `storeLineageEnumeration` and `resolveTerminalAliases`, at most one per probe for
  each unit whose transition that probe reads. The personal alias lookups (`resolveTerminalAliases`' lookup of each
  former name, and `resolveAliases`) are counted separately.
- _Bases of the targets, estimated on the statement grouping:_ per command, `pre-publication-delta`'s immutable repeats
  are about 18% of starts from a reader's own reads and 6% from another's, and `review-status-base-movement`'s about 34%
  and 4%. As plain shares of all starts, `lateFollowFixture`'s frames carry 29.9% of the follow suite's starts and 15.8%
  of the copy suite's, and per-path directory resolution is 1,124 of `markdown-fix`'s 1,163 large-corpus starts. The
  targets sit below these figures. `store-ref-withdraw-entry-inverse` and the `delivery-position` case carry no target:
  withdraw's only measured lever was the ref-update session, and the case cannot be split by command in the 2026-12-07
  trace.

**Hypotheses for the nightly's 234 Git-cost timeouts:**

- 48 leave with `cutover-tracked-state-removal` (import suites 42, cutover-window suites 6); this unit claims none.
- Handler files (52): some clear; review-status commands shed a quarter or more of their starts, and a fixture-dominated
  case about half.
- Follow and copy suites (75) and withdraw suites (38): few clear. Follow and copy rest on phase 3's fixtures alone,
  withdraw has no lever in this unit, and their per-step transactions and captures remain. Whatever still exceeds its
  limit after the re-measure goes to `test-suite-contention-hardening` as a per-file limit set from measured hosted
  durations (its inbound `d662b4df`).
- `markdown-fix`'s large-corpus cases (5): no prediction until capture `e11055d8` lands, since its fixture commit
  likely dominates their Windows time; the reader fix's target stands on process count.
- Other store suites (16): not measured; no hypothesis.

**Also:** no case limit is raised before the re-measure. Correctness: a test that changes the value between reads for
each of phase 2's mutable-read decisions, phase 1's batched-path acceptance and two-owner review case, and
`markdown-fix`'s containment refusals with the directories resolved once.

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
    - No new answer is remembered across commands, and no cache exists only in tests; the shipped lookup cache is
      unchanged.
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
      contract on each item's single-call result; the ref-update session moves to `store-cross-call-sharing`, decided at
      the same re-measure; mutable-read decisions join phase 2; the `delivery-position` and `candidate-lineage` traces
      carry no per-command claim; targets sit below measured estimates, with no withdraw or `delivery-position` target;
      session start's history-walk growth is stated and counted, not shared.
    - The cut-back's fix check (about 1 pm CT), later narrowed: batched results come back in item order; the trigger
      counts invocations, never test statements; statement-grouped figures are labelled as such; the personal alias
      lookups' growth is stated and counted, as the history walks' is.
    - The second pass's findings (about 1:25 pm CT, with `project-manager.ARC`'s view), later narrowed: one counter for
      targets and the trigger; batched reads match a loop of single calls, shared failures included; the review listing
      is held per port binding; the endpoint optimization is removed; the session-init target moves to the fixture;
      `markdown-fix`'s per-path directory resolution joins phase 2; staleness is stated on its own terms. The loop ends
      at an accepted stop after one fix check of these folds.
    - That fix check's findings (about 2 pm CT, with `project-manager.ARC`'s view): a batched read never reports
      success unless every item read cleanly, and which failure surfaces first is create-spec's; the counter counts
      every start in the file; the session-start pass mark is the two loops' starts not growing with item count, with
      the 20/200 fixture as measurement only; `markdown-fix`'s target rises to 80%; and the lookup cache is unchanged
      by this unit.
    - The check scoped to the counter's consistent use (about 2:15 pm CT, with `project-manager.ARC`'s view): the
      invocation that owns a test callback's work is the call outermost in `src/`; the trigger counts every repeat left
      after the reader fixes and lists the most-repeated reads, revising the 10:50 am trigger toward firing; the
      `delivery-position` case leaves the trigger; `markdown-fix`'s baseline includes its setup. The loop ends there,
      with no further check.
- **Residual risk carried to create-spec's review:** across both loops, two causes kept drawing findings: claims about
  shipped behavior made without behavior-grade grounding, and figures from a proxy grouping used as a decision basis.
  create-spec verifies each assumption in § Unknowns and Assumptions against a test. It builds the counter and
  re-measures every target with it before its task list, restating any target whose basis moves, so the counter's
  exact definition is settled by measurement.
- **Open (spec grounding, not design):** each fixture's runtime state; the withdraw suites' inline setup; the
  session-init fixture baseline.
- **Next:** create-spec. Verify each assumption in § Unknowns and Assumptions against a test, build the counter and
  re-measure every target before the task list, and re-check phase 2's review-reader decisions against
  `review-orchestration-right-sizing`'s draft.

---
