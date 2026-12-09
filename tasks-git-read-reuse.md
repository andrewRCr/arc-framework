# Task List: Git Read Reuse

- **Design:** `spec-git-read-reuse.md`

---

## **Phase 1:** Store reads at one capture

_Purpose:_ Fix every baseline at the work branch's base, then give the store batched point reads from one tip listing
and route the two reconcile loops through them, so session start and publication stop paying one listing per item.

_Mode:_ `slice` — closes on the two reconcile loops reading their items from one tip listing per attempt on every
measured command path, through the stores those paths compose.

_Exit criterion:_ At the phase's head, the counting tests for session start's current-unit and user-reference
reconciles and for publication's reconcile each start no more Git processes at the larger of two item counts; the
existing single-read and slug-lookup suites pass through the batched reads; and § 5.5's fixture is counted at 20 and
200 work units beside its counts at the base.

_Design decisions:_ Until Task 2.4 has counted, new tests go in files other than `markdown-fix.test.ts`, so its count
compares the same tests on both revisions.

### `[x]` **1.1 The baselines at the work branch's base — § 5.4, § 5.5**

- _Goal:_ Every target, and § 5.5's session-start measurement, compares against a count taken with § 5's counter at
  the work branch's base, before any change, and recorded with that head.

    - `[x]` **1.1.a The file baselines**
        - Counted at `a6cb1bec`, each run passing and complete on a clean checkout. `markdown-fix.test.ts`'s five
          large-corpus cases (the two bounded-literal-batch cases and the three large-corpus preflights) start 1,188
          Git processes, 1,124 of them the per-path directory reads. `store-ref-follow-copy-handoff.test.ts` starts
          17,520 over 24 cases, 730 per case, `lateFollowFixture` 6,102 (34.8%) in all 24.
          `store-ref-copy-journal-exits.test.ts` starts 12,833 over 21, 611 per case, `lateFollowFixture` 2,367 (18.4%)
          in 9.
        - Every target still sits under its basis: the directory reads are 94.6% of the five cases against an 80%
          target, and the fixture built once saves about 31% and 15.5% against 15% and 12%.

    - `[x]` **1.1.b The session-start fixture and its first counts — § 5.5**
        - Built through the CLI as measurement tooling beside the counter, snapshotted for the recount after phase 1:
          stores of 20 and 200 work units, 5 and 50 renamed, 5 and 50 abandoned or decomposed (3 + 2, 25 + 25), the
          current unit claimed, and the person's inbox and working memory citing live and terminal former names.
        - One `arc status --session-init` at `a6cb1bec` starts 215 Git processes at 20 units and 845 at 200. History
          walks: 5 and 50 per probe, in both the current-unit and the user-reference probe, 3 starts each. Personal
          alias lookups, one start each: 2 and 10 terminal former names, 3 and 40 live aliases. By stack,
          `artifactAliasTransitions` starts 16 at both sizes (it grows with the current unit's text, not the store),
          and `revalidateLifecycleRecords` 7 and 52, without its batch readers' starts, which carry no caller frames.

    - `[x]` **1.1.c The two loops' counts at two item counts**
        - `__tests__/helpers/store/reconcile-loop-workload.ts` builds a ref-store repository through the store the
          commands compose (`createStore` over the default ports), sized by other work units, distinct words in the
          current unit's notes and its companions, with the person's inbox and working memory and the checkout's claim.
          `countLoopStarts` counts the Git processes started inside the store calls a loop makes, through a
          pass-through view that keeps the store's members as they are and an async context around each call, since
          a batch reader's process starts with no caller frames on its stack.
        - At `a6cb1bec`, at the two sizes (2 units, 5 words, 1 companion; 8, 20, 4): session start's user-reference
          revalidation 9 starts for 5 records, 15 for 11; the current-unit probe's alias loop 18 for 9 lookups, 54 for
          27; publication's alias loop the same; publication's revalidation 3 for 3 records, 6 for 6. Every count grows
          with the item count. The § 5 counter run over the same workload matches the alias counts exactly and the
          revalidation counts by row order.

### `[x]` **1.2 Batched point reads in the ref backend — § 2.1**

- _Goal:_ The ref backend's `readMany` and `lookupSlugs` return, in input order, each item's single-call result from one
  tip listing per attempt, and fail the whole call, with no results, on any thrown failure.

    - `[x]` **1.2.a The optional members on the contract**
        - `Store` and `ReadOnlyStore` carry optional `readMany` and `lookupSlugs`, each resolving to one `StoreResult`
          per item in input order and rejecting on a thrown failure.

    - `[x]` **1.2.b `readMany` in `refReadOperations`**
        - `readManyRefRecords` admits and reads each reference in turn inside one `restartOnVanishedStore` attempt,
          sharing one lazily taken tip capture with the single read's own path (`readBoundRecord` takes a capture
          callback; `admitPointReference` holds the key and personal-identity checks both share). The read-source
          view carries it too.
        - `store-ref-read-many.test.ts` covers the shared listing, identity and reader, no listing for live UIDs, a
          torn listing, the empty batch, listing, reader and item throws, strict order, and a full restart;
          `store-ref-archive.test.ts` a mixed batch against single reads; `store-ref-conflict-history-missing.test.ts`
          the missing-evidence refusal with its history listing. `store-ref-read.test.ts` runs its point reads
          through the single call, a batch of one and a batch of several (`point-read-routes.ts`), whose surrounding
          items must equal their own single reads; process-count assertions stay on the single route.

    - `[x]` **1.2.c `lookupSlugs` in `refReadOperations`**
        - `lookupRefSlugs` matches every slug against one `readLookupTrees` capture per attempt through the single
          lookup's own capture and match (`withLookupCapture`, `matchLookupCapture`).
        - `store-ref-lookup-slugs.test.ts` covers one capture and listing, per-slug refusals, the empty input, capture
          and match throws, order, and replay after the store vanishes; `store-ref-lookup.test.ts` and
          `store-ref-lookup-ties.test.ts` run their slug cases through the three routes.

- _Outcome:_ The lazy compositions' forwarding, listed under Task 1.3.a, landed here: tests may reach the ref backend
  only through `createRefStore`, so `lazyStore` and `lazyReadStore` fix at composition whether they offer the batched
  reads (an empty batch builds no backend), `createRefStore` and `createReadSourceStore` offer them, and `selectStore`
  offers neither until Task 1.3.

### `[x]` **1.3 The stores that offer the batched reads, and the views that do not — § 2.1**

- _Goal:_ Every store a measured command path composes over the ref backend carries both batched reads, and every view
  that changes, pins, observes or retries a read leaves them out, so its callers read item by item as today.

    - `[x]` **1.3.a The forwarding compositions**
        - `selectStore`'s ref path now offers both (its in-repository override neither); `refusingStore` answers each
          item with its refusal; `withFanOut` forwards each member its inner store offers, bound to it;
          `RefOperationScope.wrapStore` runs each through `nested`, an empty batch skipping it. The lazy compositions'
          forwarding landed with Task 1.2.
        - Tests in `selection-override.test.ts`, `selection-tracked-state.test.ts`, `ref-construction.test.ts`,
          `with-fan-out.test.ts` and `store-ref-operation-batches.test.ts` (reset before, refresh after, on success,
          refusal and throw).

    - `[x]` **1.3.b The views that leave them out**
        - `decomposeReadCache` masks both members (`get`, `has`, own keys and descriptors), and the admission
          planner's checked view deletes the members its spread inherits. The other named views and the
          in-repository backend already list their members explicitly; `decomposeSurvivingStore`, which changes only
          listings and passes point reads through, keeps forwarding them.
        - Tests: `read-cache.test.ts`, `projection-preparation-reads.test.ts` (the preparation view, and the checked
          view's caller getting each result checked), `rename-admission.test.ts`, `history-retry.test.ts`,
          `store-in-repo-batch-capability.test.ts` (the in-repository backend and personal command view), and
          `derived-locus-state-probe.test.ts` (revalidation over a version-pinned view reading item by item).

### `[x]` **1.4 Acquired records revalidated in one read — § 2.2**

- _Goal:_ `revalidateLifecycleRecords` reads every acquired record in one `readMany` when the store offers it and
  returns the same first refusal or version conflict today's loop returns, while its twelve call sites keep calling it
  unchanged.

    - `[x]` **1.4.a The batched path, and today's loop after a throw**
        - `revalidateLifecycleRecords` takes `read` and the optional `readMany`, reads every acquired record in one
          `readMany` when offered, and compares the results in item order through the same loop as the single reads;
          without it, or after it throws, it reads one record at a time and stops at the first refusal or conflict.
        - Tests: `revalidate-lifecycle-records.test.ts` (order, both failure orders, the fallbacks) and
          `additive-revalidation.test.ts` (a refusal before the thrown batch keeps its retry command; a thrown batch
          then a clean loop reaches the write).

    - `[x]` **1.4.b The counting tests on the two paths that revalidate**
        - `reconcile-revalidation-git-starts.test.ts`, through the command store at the workload's two sizes:
          session start's user-reference revalidation starts 3 Git processes for 5 and for 11 records (9 and 15 at the
          base); publication's reconcile apply 1 for 3 and for 6 records (3 and 6).

### `[x]` **1.5 Alias candidates resolved from one lookup capture — § 2.2**

- _Goal:_ `artifactAliasTransitions` resolves every slug candidate absent from the index in one `lookupSlugs` call
  when the store offers it, and handles each result in candidate order as `artifactAliasLookup` does, so the starts
  inside `artifactAliasTransitions` no longer grow with the number of alias candidates.

    - `[x]` **1.5.a The batched path, and today's loop after a throw**
        - `artifactAliasTransitions` collects the candidates that parse as slugs and are absent from the index, in
          first-seen order, resolves them in one `lookupSlugs` when offered, and handles each result through one rule
          (`artifactAliasLookupTransitions`) whichever way it was read; without it, or after it throws, it looks up
          one candidate at a time and stops at the first other refusal.
        - Tests: `store-reconcile-context-aliases.test.ts` (the ordered batch, mixed outcomes, the first other
          refusal, both fallbacks, an earlier refusal kept when a later candidate throws).

    - `[x]` **1.5.b The counting tests on the two reconciles that resolve aliases**
        - `reconcile-alias-git-starts.test.ts`, through the command store at the workload's two sizes: the alias loop
          starts 2 Git processes for 9 and for 27 candidates on both session start's current-unit probe and
          publication's prepare (18 and 54 at the base).

### `[x]` **1.6 Session start's loops at one listing** — validate exit criterion at segment scope

- _Goal:_ Phase 1's exit criterion holds at the phase's head, with the scenario run and its result recorded.

- _Outcome:_ Held at `1c75e69c`. `arc check segment` passed; the counting tests and the single-read and slug-lookup
  suites passed, 266 cases in 14 files (`arc-offload` run `26170c06`), each loop starting no more Git processes at the
  larger item count (revalidation 3 and 1, the alias loop 2, against 9–15, 3–6 and 18–54 at the base). § 5.5's
  fixture, recounted on the rebuilt CLI: `arc status --session-init` starts 173 Git processes at 20 units (215 at the
  base) and 578 at 200 (845). History walks (5 and 50 per probe, 3 starts each) and personal alias lookups (2 and 10
  terminal former names, 3 and 40 live aliases) are unchanged, as § 2.2 leaves them; by stack, each loop starts 1.
  Windows and macOS feedback dispatched at that head (CI run `48138611661`) over 73 files: the phase's changed tests
  and the tests importing its changed modules, since the import graph selects 2,072 of the suite's files.

## **Phase 2:** Repository constants and the push URL

_Purpose:_ Resolve the Markdown fix's Git directories once per run, derive both push-URL readers from one remembered
read, and record the reuse rule as an ADR.

_Mode:_ `replication` — closes on every reader § 3.1 and § 3.2 name reading its repository constant or remembered value
once per fix run or operation scope, read again under a newer held lock, each keeping its own refusals.

_Exit criterion:_ At the phase's head, with `markdown-fix.test.ts`'s tests unchanged since Task 1.1.a, § 5's counter
records its five large-corpus cases against their baseline.

_Design decisions:_ Each answer this phase reuses lives in the reader's own call (the Markdown fix's directories) or
the store operation scope (the push URL). None lives in module state, is keyed by an executor, or is reached through an
ambient context (§ 1).

### `[x]` **2.1 The Markdown fix's Git directories resolved once per run — § 3.1**

- _Goal:_ `prepareMarkdownFix` resolves the checkout's Git directories once per fix run and validates every candidate
  against them, each path keeping its own containment check (`assertOutsideGitDirectories`) and its own refusal.

- _Outcome:_ `prepareMarkdownFix` holds the resolved directories in its own call and passes a reader to each
  candidate's `validateExplicitMarkdownPaths` (a new optional `readGitDirectories`; other callers resolve as before);
  a rejected resolution is not assigned, so the next candidate resolves again. `fix-plan.test.ts` covers one read of
  each directory per run, refusals inside both Git directories beside fixed neighbors, recovery after a first
  failure, and a failure that persists keeping each path's reason. `markdown-fix.test.ts` is unchanged.

### `[x]` **2.2 The push URL from one remembered read per operation scope and lock — § 3.2**

- _Goal:_ Within one store operation scope, `readRemoteTransports` and `readNamedTransport` derive their URLs from one
  remembered `remote get-url` read for each remote and form, each keeping its own `validateNamedTransport` call. The
  remembered read follows `RefOperationScope.remember`'s lock rule: under a newer held lock it is read again.

- _Outcome:_ The memo moved from each reader to the shared `remote get-url` read (`readRemoteUrlOutput`, remembered by
  remote and form through `rememberRefLookup`); each reader validates and parses on its own, its validation's
  configuration reads already remembered. `RefOperationScope` is unchanged. `store-ref-transport-reuse.test.ts`
  covers, through the public push and migration entry points, one read of each form within a scope, the replacement
  URL seen under the later comparison lock, fresh reads after the operation's own configuration write and after
  another process's change between store calls, and a retry after a failed read.

### `[x]` **2.3 The reuse rule recorded as an ADR — § 7**

- _Goal:_ An accepted ADR states that ARC reuses a Git answer within one command and never across commands. It records
  § 1's rule and the store's optional batched point reads from one tip listing, with the spec's declines as its
  rejected alternatives and the shipped lookup cache in `readCapturedLookupTrees` outside the decision.

- _Outcome:_ ADR-043, `adr-043-reuse-git-answers-within-one-command.md`, reading `Proposed` until the delivering change
  accepts it before merge, as the ADR methodology sets. Its Decision states § 1's rule and the batched point reads,
  its Context the declines as rejected alternatives, and it leaves the process-level lookup cache and the
  per-executor capability answer outside the decision. Per the Owner's decision of 12:16 pm CT (unit notes,
  § Execution), it governs answers a command holds in memory, so an index persisted across commands and validated
  against current tips is outside it too; the amend-design entry gate's step 1 held (the ADR still records reuse
  within one command and never across commands), so no amendment. The ADR directory keeps no index (its README finds
  records by filename), so no entry was added. An independent read of the draft led to eight corrections toward the
  spec: every decline of § Alternatives & Rationale restored as a rejected alternative, the batched reads' listing
  exceptions stated, the wrapper rule narrowed to point reads and slug lookups, and the gain limited to the two loops.
  Its finding that every read under a review lock should read fresh, wider than § 1's object-read rule, was declined
  on review, keeping § 1's form.

### `[x]` **2.4 The Markdown fix's count** — validate exit criterion at segment scope

- _Goal:_ Phase 2's exit criterion holds at the phase's head, with the scenario run and its result recorded.

- _Outcome:_ Held at `87a79b7d`. `arc check segment` passed. With `markdown-fix.test.ts` unchanged since `a6cb1bec`,
  § 5's counter, complete on a clean checkout, records its five large-corpus cases at 72 Git starts against 1,188
  (93.9% fewer, against at least 80%): 16 and 14 for the bounded-literal-batch cases, 14 for each preflight. The file
  as a whole starts 256 against 1,400.

## **Phase 3:** Each slow fixture built once per file

_Purpose:_ Build the late-follow fixture once per file and restore it for each case, then measure the per-case targets
and the withdraw suite's configuration repeats.

_Mode:_ `replication` — closes on every fixture variant § 4 names built once per file and restored for each case, with
the follow suite's first case still building it end to end.

_Exit criterion:_ At the phase's head, the follow and copy suites pass with the late-follow fixture built once per file,
nothing it writes lands outside its temporary directory, and § 5's counter records each file's per-case count against
its baseline.

### `[x]` **3.1 The late-follow fixture's containment confirmed — § 4**

- _Goal:_ `lateFollowFixture()` with its defaults is confirmed to write only inside its temporary directory and to
  restore as a working copy, before either suite takes the restored fixture.

- _Outcome:_ Containment held (evidence in `notes-git-read-reuse.md` § Execution), so the fixture is built once.
  `prepareLateFollowFixture()` in `follow.ts` builds the default state through the late push's landing once per file
  on a copy of the follow baseline (`prepareRefSyncFrom` in `ref-sync.ts`); each restore rebinds the actor, clock
  and `landLate` to its copy, pulling 3.2.a's template and 3.2.b's rebinding forward as the restore this task tests.
  The follower's pointer is now written by the production writer and read back, since the hand-written JSON doubled
  Windows backslashes and the push interception missed; the copy step keeps each path form's spelling and rewrites
  reflogs naming the root. `store-ref-late-follow-restore.test.ts` passes on Linux and native Windows.

### `[x]` **3.2 The follow suite's late-follow fixture built once — § 4**

- _Goal:_ `store-ref-follow-copy-handoff.test.ts` builds `lateFollowFixture()` with its defaults once per file in a
  setup hook with its own time limit and restores it for each case, while its first case still builds the fixture in
  its own body.

    - `[x]` **3.2.a The template over the whole repeated setup**
        - Met by Task 3.1's `prepareLateFollowFixture()`: its template ends after the move, the follower's pull and
          pointer write, and the late publication's landing, and a restore starts no Git process.

    - `[x]` **3.2.b Runtime state rebound per case**
        - Met by the same helper: each restore reattaches the checkouts' actor and clock and binds `landLate` to its
          copy.

    - `[x]` **3.2.c The end-to-end case**
        - The file's first case calls `lateFollowFixture()` in its own body; the other 23 restore from a template a
          `beforeAll` builds under a 60-second limit (about 1.9 s on Linux).

- _Outcome:_ On native Windows (`arc-offload` run `1479f21c`) the suite fails all 24 cases, its fresh first case
  included, as on `main`'s nightly run `48028489830`: suspected cause its own pointer write (`JSON.stringify`, line
  63), which doubles Windows backslashes as the fixture's did, plus case time limits. Unattributed, with no
  same-runner baseline.

### `[x]` **3.3 The copy suite on the restored fixture — § 4**

- _Goal:_ The cases of `store-ref-copy-journal-exits.test.ts` that use `lateFollowFixture()` with its defaults take
  the restored fixture, relying on the follow suite's first case for the end-to-end build.

- _Outcome:_ The eight `follow` rows and the recorded-follow case restore from a template a `beforeAll` builds under
  a 60-second limit. The recorded-follow exit (`store migrate --leave-source --to h.to`) passes on the restored copy,
  on Linux and native Windows.

### `[x]` **3.4 The withdraw suite's cross-call configuration repeats — § Success Criteria**

- _Goal:_ The cross-call configuration repeats of `store-ref-withdraw-entry-inverse.test.ts` are counted at the
  phase's head with each public store call's and each lock's boundaries, as a measurement with no pass mark.

- _Outcome:_ At `65620b3f`, § 5's counter (extended to mark each top-level `withRefOperation` scope and each lock the
  ref lock factory acquires, and pinned first on a serial pair with a lock between and an overlapping pair, both by
  hand-built rows and in the run's own rows) records 2,120 cross-call repeats among the 6,380 configuration and remote
  reads made inside 1,536 public store calls over 92 cases: 1,770 serial with a lock taken between, 328 serial with
  none (all `arc.identity`), and 22 concurrent, counted apart (29 and 32 in trial runs; overlap depends on timing).
  Apart from them, the file's per-invocation repeats are 3,555 of 33,727 starts (10.5%), 120 servable.

### `[x]` **3.5 The per-case counts** — validate exit criterion at segment scope

- _Goal:_ Phase 3's exit criterion holds at the phase's head, with the scenario run and its result recorded.

- _Outcome:_ Held at `65620b3f`. `arc check segment` passed; the follow and copy suites passed with the late-follow
  fixture built once per file; Task 3.1's trace found nothing it writes outside its temporary directories that a copy
  depends on. § 5's counter, complete on a clean checkout, records `store-ref-follow-copy-handoff.test.ts` at 502
  starts per case against 730 (31.2% fewer, against at least 15%; 12,051 over 24 cases) and
  `store-ref-copy-journal-exits.test.ts` at 516 against 611 (15.5% fewer, against at least 12%; 10,841 over 21).

## **Phase 4:** Verification

### `[ ]` **4.1 Complete verification** — load and follow `verify-work-unit.md`

- _Quality gates:_ The forced merge gate at `d44974c2` passed 23 checks and left the 4 CI-only checks unselected; CI run
  48196179806 at `d44974c2`, dispatched with no diagnostic inputs, passed every job it ran (24 passed, 8 skipped). Phase
  2–3 platform feedback (runs 48164001048 and 48185561060, read against `main`'s nightly 48028489830) attributes no
  failure to this work: that nightly's head differs from the merge base in files the failing tests load, so it gives no
  verdict. On one Windows machine the four files holding the hosted timeouts ran at the merge base's speed, and the two
  twice-failed timeouts failed there at the merge base too; the two macOS `markdown-file-lint` cases that fail only on
  hosted macOS pass natively at `d44974c2`.
- _Success criteria:_ 12 criteria: 12 met. Criterion 9's withdraw figures are the corrected count, 3,168 repeats among
  6,380 configuration and remote reads (2,804 across a lock, 334 with no lock, 30 concurrent), which replaces Task 3.4's
  first count; session start fell from 215 and 845 starts at 20 and 200 units to 173 and 578. Criterion 10's late-follow
  fixtures are built in setup hooks that carry their own 60 s limit. An independent criteria review ran its two allowed
  passes, and both passes' fixes landed.

---

## Success Criteria

- `[x]` On each measured command path that calls one of the two reconcile loops (session start's current-unit and
  user-reference reconciles, and publication's reconcile), the loop starts no more Git processes at the larger of two
  item counts, pinned by a counting test that stays in the suite.

- `[x]` `markdown-fix.test.ts`'s five large-corpus cases start at least 80% fewer Git processes after phase 2.

- `[x]` `store-ref-follow-copy-handoff.test.ts` starts at least 15% fewer Git processes per case after phase 3.

- `[x]` `store-ref-copy-journal-exits.test.ts` starts at least 12% fewer Git processes per case after phase 3.

- `[x]` The batched reads return each item's single-call result: the single-read and slug-lookup suites pass through
  them with one item and with several, a mixed batch returns each item's own result, a batch with a failing item or
  failing shared work returns no results, and a store without them runs today's loops.

- `[x]` Every freshness-bearing read stays fresh: revalidation reads after preparation, and no movement check or read
  under a review lock is served from an earlier answer.

- `[x]` The Markdown fix keeps its containment refusals with the Git directories resolved once and a failed resolution
  retried, and the push-URL value-change tests pass.

- `[x]` An accepted ADR records that ARC reuses a Git answer within one command and never across commands.

- `[x]` Reported, with no pass mark: § 5.5's session-start counts before and after phase 1, and the withdraw suite's
  cross-call configuration repeats with call and lock boundaries.

- `[x]` No test time limit is raised, and no stored format, record encoding, ref topology, command output, refusal or
  exit status changes; the `Store` contract gains only the two optional batched reads.

- `[x]` All quality gates pass (the build, both type checks, lint, and the unit, integration and E2E tiers).

- `[x]` Ready for integration
