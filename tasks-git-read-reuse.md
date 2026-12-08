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

_Design decisions:_ Until Task 2.5 has counted, new tests go in files other than `markdown-fix.test.ts`, so its count
compares the same tests on both revisions.

### `[ ]` **1.1 The baselines at the work branch's base — § 5.4, § 5.5**

- _Goal:_ Every target and every measurement with no pass mark compares against a count taken with § 5's counter at the
  work branch's base, before any change, and recorded with that head.

- _Note:_ The counter is `count-v7.mjs`, with its spawn hook and its Vitest configuration rendered for the measured
  checkout, kept with this unit's run evidence. It is measurement tooling and is never committed. A run that reports
  itself incomplete gives no figure.

    - `[ ]` **1.1.a The file baselines**
        - Count `markdown-fix.test.ts`'s five large-corpus cases, `store-ref-follow-copy-handoff.test.ts` and
          `store-ref-copy-journal-exits.test.ts`. Record total starts, the runner's case count and the fixture
          shares.
        - Compare each with its basis at `00c64171` in the spec's Success Criteria. If a basis has moved so far that its
          target no longer sits under it, stop for the Owner before Task 1.2: the targets are commitments, and
          restating one is not this list's call.

    - `[ ]` **1.1.b The session-start fixture and its first counts — § 5.5**
        - Build the fixture as measurement tooling beside the counter: a checkout holding a current work-unit claim,
          with the invoking person's inbox and working memory, over two stores of 20 and 200 work units, a quarter of
          them carrying a renamed alias and a quarter an abandon or decompose transition.
        - Count one `arc status --session-init` on each store. Report separately the history walks per probe
          (`store.history` in `storeLineageEnumeration` and `resolveTerminalAliases`) and the personal alias lookups
          (`resolveTerminalAliases`' lookup of each former name, and `resolveAliases`).

    - `[ ]` **1.1.c The two loops' counts at two item counts**
        - Write the workloads Tasks 1.4.b and 1.5.b's counting tests use, and record each loop's starts at both item
          counts on each command path, before any change: session start's user-reference reconcile and current-unit
          reconcile probe, and publication's reconcile and its revalidation. They are the loops' baseline in the
          spec's Success Criteria.
        - Each count takes only the Git processes started inside the loop's own call (`revalidateLifecycleRecords`,
          `artifactAliasTransitions`) on the store the command composes.
        - At the base each count grows with the item count. A workload whose count does not grow is corrected before
          Task 1.2.

### `[ ]` **1.2 Batched point reads in the ref backend — § 2.1**

- _Goal:_ The ref backend's `readMany` and `lookupSlugs` return, in input order, each item's single-call result from one
  tip listing per attempt, and fail the whole call, with no results, on any thrown failure.

- _Context:_ Per-item equivalence is the contract. Item `i`'s result is what one `read({ reference: references[i] })` or
  `lookup({ kind: "slug", slug: slugs[i] })` would return against the same captured state: the same record or match,
  and the same refusal.

- _Note:_ `createRefReadFixture` (`__tests__/helpers/store/ref-read.ts`) already counts a ref store's Git processes.
  Recording the arguments its `rawExec` receives, which runs `readRefTips`' `for-each-ref`, shows how many tip listings
  a call takes.

    - `[ ]` **1.2.a The optional members on the contract**
        - `Store` and `ReadOnlyStore` (`lib/store/contract.ts`) gain optional
          `readMany(input: { references: readonly RecordReference[] })` and
          `lookupSlugs(input: { slugs: readonly Slug[] })`, each resolving to one `StoreResult` per item in input order.

    - `[ ]` **1.2.b `readMany` in `refReadOperations`**
        - One public operation: one `createRefReadCoordinator().read`, one `withRefOperation` scope, identity resolved
          once (`withOperationIdentity`), and objects read through that operation's `GitBatchReadScope`.
        - One `readRefTips` per attempt, shared by every item that needs a listing and listed again within the attempt
          only when `retryTornRefListing` retries a torn listing. A work-item or cohort UID read whose live ref
          resolves to a commit takes none (`readUidRefRecord`).
        - Build `test-first` (one behavior at a time):
            - The existing single-read suites pass through `readMany`, with one item and with several.
            - A batch mixing a present record with a missing, an unreadable, an archived (`readArchivedRecord`) and a
              person-owned one returns each item's single-call result, its `version` and `conflicts` included.
            - A batch of name-resolved items takes one tip listing, and a UID item whose live ref resolves to a commit
              takes none.
            - An item refused for missing conflict evidence is refused exactly as its single read refuses it, with
              the listing that read takes to name history refs (`missingHistoryRefs`).
            - A failure thrown by the listing, the batch reader or any item fails the call with no results, including
              after an earlier item's refusal.
            - Items are read one at a time in input order: a later item's read starts only after the earlier one
              settles, and none starts after a thrown failure, so no read uses the operation's closing batch reader.
            - An empty batch returns `[]` and starts no Git process.
            - A store directory that vanishes mid-call re-runs the whole batch (`restartOnVanishedStore`), with one
              listing per attempt.

    - `[ ]` **1.2.c `lookupSlugs` in `refReadOperations`**
        - One lookup capture (`readLookupTrees`) per attempt, each slug matched against it through
          `lookupCapturedRefTrees`.
        - Build `test-first` (one behavior at a time):
            - The existing slug-lookup suites pass through `lookupSlugs`, with one slug and with several.
            - Per-slug refusals survive the batch: an unreadable holder (`lookupSkippedRefusal`), `ambiguous-match`
              with its tie and remedy, and `not-found`.
            - Several slugs take one tip listing and one tree capture.
            - An empty input starts no Git process, and a thrown failure fails the call with no results.
            - Slugs are matched one at a time in input order, and none after a thrown failure.

### `[ ]` **1.3 The stores that offer the batched reads, and the views that do not — § 2.1**

- _Goal:_ Every store a measured command path composes over the ref backend carries both batched reads, and every view
  that changes, pins, observes or retries a read leaves them out, so its callers read item by item as today.

    - `[ ]` **1.3.a The forwarding compositions**
        - Build `test-first` (one behavior at a time):
            - `refusingStore` answers each item with its refusal and starts nothing.
            - `lazyStore` and `lazyReadStore` fix the capability when composed, as they fix `stateOffBranch`, and an
              empty batch builds no backend.
            - `selectStore`'s in-repository override offers neither; its ref path, `createRefStore` and
              `createReadSourceStore` offer both.
            - `withFanOut` forwards both when its inner store offers them.
            - `RefOperationScope.wrapStore` runs both through `nested`, as it runs `read` and `lookup`: the outer batch
              reader is reset before the call and configuration refreshed after it, on refusal or throw too, and an
              empty batch skips `nested`.

    - `[ ]` **1.3.b The views that leave them out**
        - `storeAtVersion`, `createProjectionPreparationView`, the rename plan view in `rename-admission.ts`,
          `retryEndedItemHistory` and the in-repository backend (`lib/store/in-repo/`) offer neither, and each other
          wrapper offers them only where it passes reads through unchanged.
        - A view built by spreading a store inherits the batched members unless it removes them. The admission
          planner's checked view (`lib/store/projection/admission-planner.ts`) spreads the store and checks `read`,
          `list` and `lookup`, so it leaves both batched members out; `createPersonalCommandStore` spreads only the
          in-repository store, which offers neither, and a test pins that it carries none.
        - A test shows a caller of either loop over a version-pinned view running today's loop, and one over the
          checked view getting every result checked.

### `[ ]` **1.4 Acquired records revalidated in one read — § 2.2**

- _Goal:_ `revalidateLifecycleRecords` reads every acquired record in one `readMany` when the store offers it and
  returns the same first refusal or version conflict today's loop returns, while its twelve call sites keep calling it
  unchanged.

    - `[ ]` **1.4.a The batched path, and today's loop after a throw**
        - Its parameter takes `read` and the optional `readMany`, so every current argument, the rename plan view
          among them, still fits.
        - Build `test-first` (one behavior at a time):
            - With `readMany`, versions are compared in item order, and the first refusal or `version-conflict` is
              returned.
            - Without `readMany`, or after it throws, today's loop runs and its result is returned, stopping at its
              first refusal or conflict.
            - In the additive decompose path, a batch that throws after an earlier item's refusal still yields
              `recheckDecomposeAdditiveRefusal`'s recovery for that refusal, and one that throws while today's loop
              then completes returns that loop's result.

    - `[ ]` **1.4.b The counting tests on the two paths that revalidate**
        - Each test uses Task 1.1.c's workload and counts only the starts inside `revalidateLifecycleRecords`.
        - Through the store `arc status --session-init` composes, `createStoreUserReferencePrepareContext`'s
          revalidation starts no more Git processes at the larger of two acquired-record counts.
        - Publication's reconcile applies through `applyStoreCurrentWuReconcile`, which revalidates its prepared
          records directly or through `applyPreparedLifecycleWrite`; through the store publication composes, that
          revalidation starts no more Git processes at the larger of two record counts.

### `[ ]` **1.5 Alias candidates resolved from one lookup capture — § 2.2**

- _Goal:_ `artifactAliasTransitions` resolves every slug candidate absent from the index in one `lookupSlugs` call
  when the store offers it, and handles each result in candidate order as `artifactAliasLookup` does, so the starts
  inside `artifactAliasTransitions` no longer grow with the number of alias candidates.

    - `[ ]` **1.5.a The batched path, and today's loop after a throw**
        - Build `test-first` (one behavior at a time):
            - Each result is handled in candidate order: a work-item match under another name becomes a rename, an
              `ambiguous-match` adds no transition, `not-found` yields the candidate's retired targets, and any other
              refusal is returned first.
            - Without `lookupSlugs`, or after it throws, today's loop runs, one lookup per candidate, and its result
              is returned.

    - `[ ]` **1.5.b The counting tests on the two reconciles that resolve aliases**
        - Each test uses Task 1.1.c's workload and counts only the starts inside `artifactAliasTransitions`.
        - Session start's current-unit reconcile probe and publication's reconcile (`runStorePublish` through
          `reconcilePublication`) each start no more Git processes in that loop at the larger of two candidate counts,
          through the stores their commands compose.

### `[ ]` **1.6 Session start's loops at one listing** — validate exit criterion at segment scope

- _Goal:_ Phase 1's exit criterion holds at the phase's head, with the scenario run and its result recorded.

    - Request `arc check segment`, and run the counting tests and the single-read and slug-lookup suites.
    - Count § 5.5's fixture at 20 and 200 work units and record the counts beside Task 1.1.b's.

## **Phase 2:** Repository constants and the push URL

_Purpose:_ Share one common-state publisher across a local review command, resolve the Markdown fix's Git directories
once per run, derive both push-URL readers from one remembered read, and record the reuse rule as an ADR.

_Mode:_ `replication` — closes on every reader § 3.1 and § 3.2 name reading its repository constant or remembered value
once per command or operation scope, each keeping its own refusals.

_Exit criterion:_ At the phase's head, the local review commands' counting test passes, and with
`markdown-fix.test.ts`'s tests unchanged since Task 1.1.a, § 5's counter records its five large-corpus cases against
their baseline.

_Design decisions:_ Each answer this phase reuses lives in the reader's own call (the Markdown fix's directories), the
store operation scope (the push URL), or the publisher a local review command creates where it starts and passes down
explicitly. None lives in module state, is keyed by an executor, or is reached through an ambient context (§ 1).

### `[ ]` **2.1 One common-state publisher per local review — § 3.1 (1)**

- _Goal:_ In a local review of a work unit or Errand, `arc review local prepare` and `arc review local attest` each run
  `rev-parse --git-common-dir` once per checkout, while each composition binds its review family ports to its own work
  item as today.

    - `[ ]` **2.1.a The counting test**
        - Write it first: a work unit's `arc review local prepare` and `arc review local attest`, each counted as its
          own command run, start one common-directory resolution per checkout. It fails at the base.

    - `[ ]` **2.1.b The review-lock primitives read the common directory from a publisher**
        - `withRepositoryLocalReviewLock` and `withRepositoryReviewOperationLock` take an optional publisher from their
          caller and read the common directory from it, a failed resolution not kept. A caller that passes none, such
          as the hosted review and publication paths, resolves it as today.

    - `[ ]` **2.1.c The command's publisher reaches every composition**
        - Each command creates one `RepositoryGitCommonStatePublisher` per checkout where it starts and passes it down.
          Every publisher its compositions build for that checkout, and every common-directory resolution they make,
          takes it instead, until Task 2.1.a's test passes. Each composition binds its review family ports
          (`bindReviewFamilyPorts`) to its own invocation's work item as today.
        - A delivery member's review keeps its member lookup's own publisher (`RepositoryDeliveryMemberLookup`).
          Pre-publication's and delivery's compositions, and their direct resolutions, stay as they are.

### `[ ]` **2.2 The Markdown fix's Git directories resolved once per run — § 3.1 (2)**

- _Goal:_ `prepareMarkdownFix` resolves the checkout's Git directories once per fix run and validates every candidate
  against them, each path keeping its own containment check (`assertOutsideGitDirectories`) and its own refusal.

    - Build `test-first` (one behavior at a time):
        - A fix run over several candidate paths starts one `--absolute-git-dir` and one `--git-common-dir` read.
        - A candidate inside a Git directory is still skipped with `markdown.git-administration`, and its neighbors
          are still fixed.
        - A failed resolution is not kept: after a failure on the first candidate, the next resolves again and is
          fixed.
        - A resolution that keeps failing skips each candidate with today's reason.

### `[ ]` **2.3 The push URL from one remembered read per operation scope — § 3.2**

- _Goal:_ Within one store operation scope, `readRemoteTransports` and `readNamedTransport` derive their URLs from one
  remembered `remote get-url` read for each remote and form, each keeping its own `validateNamedTransport` call.

    - Build `test-first` (one behavior at a time):
        - Within one operation scope, both readers' URLs come from one read of each form.
        - A URL the operation's own configuration write changes is read fresh after the write.
        - A URL another process changes between two store calls is read fresh by the later call.
        - A read that fails is read again.

### `[ ]` **2.4 The reuse rule recorded as an ADR — § 7**

- _Goal:_ An accepted ADR states that ARC reuses a Git answer within one command and never across commands. It records
  § 1's rule and the store's optional batched point reads from one tip listing, with the spec's declines as its
  rejected alternatives and the shipped lookup cache in `readCapturedLookupTrees` outside the decision.

- **Additional Context:** `strategy-adr-methodology.md` — load before writing.

    - Write the ADR in `.arc/reference/adr/` at the next free number and add its index entry. Its body stands without
      planning references, which stay in its Status section.

### `[ ]` **2.5 The Markdown fix's count** — validate exit criterion at segment scope

- _Goal:_ Phase 2's exit criterion holds at the phase's head, with the scenario run and its result recorded.

    - Request `arc check segment`, and run the local review commands' counting test.
    - Count `markdown-fix.test.ts`'s five large-corpus cases with § 5's counter, their tests unchanged since Task
      1.1.a.

## **Phase 3:** Each slow fixture built once per file

_Purpose:_ Build the late-follow fixture once per file and restore it for each case, then measure the per-case targets
and the withdraw suite's configuration repeats.

_Mode:_ `replication` — closes on every fixture variant § 4 names built once per file and restored for each case, with
the follow suite's first case still building it end to end.

_Exit criterion:_ At the phase's head, the follow and copy suites pass with the late-follow fixture built once per file,
nothing it writes lands outside its temporary directory, and § 5's counter records each file's per-case count against
its baseline.

### `[ ]` **3.1 The late-follow fixture's containment confirmed — § 4**

- _Goal:_ `lateFollowFixture()` with its defaults is confirmed to write only inside its temporary directory and to
  restore as a working copy, before either suite takes the restored fixture.

    - List what the fixture writes outside its temporary directory and which of its files name the directory's path,
      and build it as a template once. If it writes outside it, restore that in full or leave it per case.
    - Choose the template's shape from the files found to name its root, not from how the fixture was built.
      `copyPreparedRepository` rewrites a `remote-bearing` copy's `.git/config`, refusing one whose configuration does
      not name the root, and a `multi-clone` copy's non-object files that `prepareRepositoryTemplate`'s scan found
      naming it; that scan refuses a template whose reachable Git objects name the root.
    - A test restores the template and shows the copy resolving its own remotes and store state, not the template's.
    - If the fixture has to stay per case, stop for the Owner: the follow and copy targets assume it is built once.

### `[ ]` **3.2 The follow suite's late-follow fixture built once — § 4**

- _Goal:_ `store-ref-follow-copy-handoff.test.ts` builds `lateFollowFixture()` with its defaults once per file in a
  setup hook with its own time limit and restores it for each case, while its first case still builds the fixture in
  its own body.

    - `[ ]` **3.2.a The template over the whole repeated setup**
        - Extend `preparedRefSync`'s per-file template (`templates`, `copyPreparedRepository`, `relocate`) to end
          after `followFixture`'s `store migrate --to`, the follower's pull and pointer write, and the late
          publication's write and its landing (`landLate`). A restore starts no Git process.

    - `[ ]` **3.2.b Runtime state rebound per case**
        - Each restore reattaches the actor and virtual clock (`attachRefSync`) and rebinds the closures over tip maps,
          such as `landLate`, to the case's copy.

    - `[ ]` **3.2.c The end-to-end case**
        - The file's first case keeps building `lateFollowFixture()` in its own body, so the setup path stays tested.

### `[ ]` **3.3 The copy suite on the restored fixture — § 4**

- _Goal:_ The cases of `store-ref-copy-journal-exits.test.ts` that use `lateFollowFixture()` with its defaults take
  the restored fixture, relying on the follow suite's first case for the end-to-end build.

### `[ ]` **3.4 The withdraw suite's cross-call configuration repeats — § Success Criteria**

- _Goal:_ The cross-call configuration repeats of `store-ref-withdraw-entry-inverse.test.ts` are counted at the
  phase's head with each public store call's and each lock's boundaries, as a measurement with no pass mark.

    - Extend the counter to mark public store call boundaries and lock holds, count the file, and record the repeats
      that cross a call boundary, separating those that cross a lock.

### `[ ]` **3.5 The per-case counts** — validate exit criterion at segment scope

- _Goal:_ Phase 3's exit criterion holds at the phase's head, with the scenario run and its result recorded.

    - Request `arc check segment`.
    - Count `store-ref-follow-copy-handoff.test.ts` and `store-ref-copy-journal-exits.test.ts` per case with § 5's
      counter against Task 1.1.a's baseline.

## **Phase 4:** Verification

### `[ ]` **4.1 Complete verification** — load and follow `verify-work-unit.md`

---

## Success Criteria

- `[ ]` On each measured command path that calls one of the two reconcile loops (session start's current-unit and
  user-reference reconciles, and publication's reconcile), the loop starts no more Git processes at the larger of two
  item counts, pinned by a counting test that stays in the suite.

- `[ ]` `markdown-fix.test.ts`'s five large-corpus cases start at least 80% fewer Git processes after phase 2.

- `[ ]` `store-ref-follow-copy-handoff.test.ts` starts at least 15% fewer Git processes per case after phase 3.

- `[ ]` `store-ref-copy-journal-exits.test.ts` starts at least 12% fewer Git processes per case after phase 3.

- `[ ]` The batched reads return each item's single-call result: the single-read and slug-lookup suites pass through
  them with one item and with several, a mixed batch returns each item's own result, a batch with a failing item or
  failing shared work returns no results, and a store without them runs today's loops.

- `[ ]` Every freshness-bearing read stays fresh: revalidation reads after preparation, and no movement check or read
  under a review lock is served from an earlier answer.

- `[ ]` In a local review of a work unit or Errand, `arc review local prepare` and `arc review local attest` each
  resolve the Git common directory once per checkout, each composition binding its review ports to its own work item.

- `[ ]` The Markdown fix keeps its containment refusals with the Git directories resolved once and a failed resolution
  retried, and the push-URL value-change tests pass.

- `[ ]` An accepted ADR records that ARC reuses a Git answer within one command and never across commands.

- `[ ]` Reported, with no pass mark: § 5.5's session-start counts before and after phase 1, and the withdraw suite's
  cross-call configuration repeats with call and lock boundaries.

- `[ ]` No test time limit is raised, and no stored format, record encoding, ref topology, command output, refusal or
  exit status changes; the `Store` contract gains only the two optional batched reads.

- `[ ]` All quality gates pass (the build, both type checks, lint, and the unit, integration and E2E tiers).

- `[ ]` Ready for integration
