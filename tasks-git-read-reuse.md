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

_Design decisions:_ Until Task 2.8 has counted, new tests go in files other than the four per-command files
(`pre-publication-delta`, `review-status-base-movement`, `pre-publication-correction-proof`, `markdown-fix`), so the
per-command counts compare the same tests on both revisions.

### `[ ]` **1.1 The baselines at the work branch's base — § 5.4, § 5.5**

- _Goal:_ Every target and every measurement with no pass mark compares against a count taken with § 5's counter at the
  work branch's base, before any change, and recorded with that head.

- _Note:_ The counter is `count-v7.mjs`, with its spawn hook and its Vitest configuration rendered for the measured
  checkout, kept with this unit's run evidence. It is measurement tooling and is never committed. A run that reports
  itself incomplete gives no figure.

    - `[ ]` **1.1.a The per-command and per-case baselines**
        - Count `pre-publication-delta.test.ts`, `review-status-base-movement.test.ts`,
          `pre-publication-correction-proof.test.ts`, `markdown-fix.test.ts`'s five large-corpus cases,
          `store-ref-follow-copy-handoff.test.ts` and `store-ref-copy-journal-exits.test.ts`. Record total starts, the
          runner's case count, servable and non-servable repeats, concurrent duplicates and the fixture shares.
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
        - Write each counting test first and record its counts at both record counts before the change: they are the
          loop's baseline in the spec's Success Criteria.
        - Through the store `arc status --session-init` composes, `createStoreUserReferencePrepareContext`'s
          revalidation starts no more Git processes at the larger of two acquired-record counts.
        - Publication's reconcile applies through `applyStoreCurrentWuReconcile`, which revalidates its prepared
          records directly or through `applyPreparedLifecycleWrite`; through the store publication composes, that
          revalidation starts no more Git processes at the larger of two record counts.

### `[ ]` **1.5 Alias candidates resolved from one lookup capture — § 2.2**

- _Goal:_ `artifactAliasTransitions` resolves every slug candidate absent from the index in one `lookupSlugs` call
  when the store offers it, and handles each result in candidate order as `artifactAliasLookup` does, so the
  current-unit reconcile no longer grows with the length of the unit's records.

    - `[ ]` **1.5.a The batched path, and today's loop after a throw**
        - Build `test-first` (one behavior at a time):
            - Each result is handled in candidate order: a work-item match under another name becomes a rename, an
              `ambiguous-match` adds no transition, `not-found` yields the candidate's retired targets, and any other
              refusal is returned first.
            - Without `lookupSlugs`, or after it throws, today's loop runs, one lookup per candidate, and its result
              is returned.

    - `[ ]` **1.5.b The counting tests on the two reconciles that resolve aliases**
        - Write each counting test first and record its counts at both candidate counts before the change: they are the
          loop's baseline in the spec's Success Criteria.
        - Session start's current-unit reconcile probe and publication's reconcile (`runStorePublish` through
          `reconcilePublication`) each start no more Git processes at the larger of two candidate counts, through the
          stores their commands compose.
        - Only the alias candidates vary between the two counts. The unit's paired spec references stay fixed:
          `readPairedReferenceOwners` looks each up on its own after `artifactAliasTransitions`, outside this change.

### `[ ]` **1.6 Session start's loops at one listing** — validate exit criterion at segment scope

- _Goal:_ Phase 1's exit criterion holds at the phase's head, with the scenario run and its result recorded.

    - Request `arc check segment`, and run the counting tests and the single-read and slug-lookup suites.
    - Count § 5.5's fixture at 20 and 200 work units and record the counts beside Task 1.1.b's.

## **Phase 2:** Repeated reads in hot readers

_Purpose:_ Give each review and delivery command one Git context that shares the common-state publisher and the
answers § 3.1's readers repeat, suspended while a review lock is held; route those readers and § 3.2's push-URL read
through the reuse rule; record that rule as an ADR; and measure the per-command targets and § 3.3's trigger.

_Mode:_ `replication` — closes on every reader § 3.1 and § 3.2 name serving each servable answer once, with every
movement check and every read under a review lock still fresh.

_Exit criterion:_ At the phase's head, with the per-command files' tests unchanged since Task 1.1.a, § 5's counter
records `pre-publication-delta`, `review-status-base-movement` and `pre-publication-correction-proof` per command and
`markdown-fix`'s five large-corpus cases, and § 3.3's trigger value is reported with its ranked list, the non-servable
share and the concurrent duplicates.

_Design decisions:_ The answers § 3.1's items 1–3 share live in the command's Git context (Task 2.1): one per command
run, created where the command starts and passed down explicitly, holding only full-ID reads keyed by their exact
arguments and options, and carrying nothing bound to a work item (§ 3.1, item 4). The two review-lock primitives
suspend its holder while held. The Markdown fix, which never runs under a review lock, holds its directories in its
own call.

### `[ ]` **2.1 The command's Git context — § 3.1 (4), § 1**

- _Goal:_ Each review and delivery command run creates one Git context where it starts, carrying one
  `RepositoryGitCommonStatePublisher` per checkout it touches and the holder of the answers items 1–3 share. The holder
  keeps only full-ID reads and serves nothing under a review lock; the context carries nothing bound to a work item; and
  the review-lock primitives and the local review's source descriptor and release read the common directory from its
  publisher.

- _Note:_ The review-lock primitives are `withRepositoryReviewOperationLock` and `withRepositoryLocalReviewLock`
  (`scripts/review-gate/hosts/local/git-common-state.ts`). Every lock member the compositions bind
  (`withLocalReviewLock`, `withLaneOperationLock`, `withOperationLock`, `withStandardLaneLock`) is one of them.

    - `[ ]` **2.1.a The context and its holder**
        - Answers are keyed by repository, every argument, and every execution option that changes them (§ 1, exact
          forms). Only reads whose revisions are full object IDs are held; a read still in flight is shared, and a read
          that fails is not kept.
        - Build `test-first` (one behavior at a time):
            - Two identical reads through one context start one Git process, and a concurrent second read shares the
              first while it is in flight.
            - A read naming a ref, an abbreviated ID or `HEAD` starts a Git process every time.
            - A read that fails is read again by the next caller.
            - While the holder is suspended, a read starts even when the holder has its answer, a read in flight
              when the suspension began is not shared, and nothing read meanwhile is kept.
            - Suspensions nest: the holder resumes only once every hold has ended.

    - `[ ]` **2.1.b The review-lock primitives take the context**
        - Each primitive reads the common directory from the publisher for the checkout it locks, a failed
          resolution not kept, and suspends the context's holder for the length of its action, on throw too.
        - Build `test-first` (one behavior at a time):
            - A test enumerates every review-lock primitive and fails for one that does not suspend the holder.
            - Under each primitive, a reader starts its read even when the holder has the answer, and an answer read
              there is not kept.
            - Nested holds, such as local prepare's local review lock inside its lane-operation lock
              (`replayFreshPendingAdmission`), keep the holder suspended until the outer hold ends.

    - `[ ]` **2.1.c The review compositions share the context**
        - A composition built through `createReviewCompositionContext` takes its publisher from the command's context
          and binds its review family ports (`bindReviewFamilyPorts`) to its own invocation's work item, as today.
        - The local review's source descriptor (`createLocalReviewSourceDescriptor`) and its release
          (`releaseWithinLock`) read the common directory from the publisher instead of calling `resolveGitCommonDir`.
        - Build `test-first` (one behavior at a time):
            - A hosted request that selects its work item after the command starts (`readHostedRequestContext`) binds
              its review ports to that item, for an indexed replay and for a fresh selection.

    - `[ ]` **2.1.d The delivery compositions share the context**
        - Where a delivery composition builds its own publisher, it takes the one its command created. Delivery's
          direct common-directory resolutions stay as they are.

    - `[ ]` **2.1.e The counting test**
        - `arc review local prepare` and `arc review local attest`, each counted as its own command run, resolve the
          common directory once per checkout they touch.

### `[ ]` **2.2 Contribution coordinates read once — § 3.1 (1)**

- _Goal:_ Within one command and outside review locks, each coordinate's commit and tree are read once:
  `readContributionCoordinate` reads them in one Git process whose arguments name both, held by the command's Git
  context and shared by every proof that names the coordinate; `proveGitDeliveryContribution` does not verify
  coordinates `proveContributionFacts` has just read; and one coordinate verifier serves both delivery modules.

    - `[ ]` **2.2.a The commit and its tree in one process**
        - One `rev-parse <oid>^{commit} <oid>^{tree} --`, not a standard-input batch, so § 5.2's counter still
          attributes its repeats. The `--` keeps a revision that fails from being read as a path, and the output's last
          line is that separator. The peeled forms keep their meaning: they check existence and type, and a failure is
          still a Git process failure, which `contributionReadFailure` reports as `git-failure`.
        - Build `test-first` (one behavior at a time):
            - An exact commit returns its coordinate from one Git start.
            - A revision Git resolves to a different commit still raises `MalformedGitEvidenceError`, and a missing or
              non-commit object still reaches `contributionReadFailure` with the reason it gets today.
            - Two proofs in one command that name one coordinate read it once.

    - `[ ]` **2.2.b The proof without verifying coordinates it was handed**
        - `proveGitDeliveryContribution` accepts endpoints `proveContributionFacts` has just read through the command's
          Git context, and `proveContributionFacts` passes them that way; every other caller is verified as today.
        - Build `test-first` (one behavior at a time):
            - A proof through `proveContributionFacts` starts no further commit or tree read for its endpoints.
            - The same proof under a review-lock primitive verifies its endpoints as today.
            - A direct caller whose coordinate's tree does not match still gets `contribution-endpoints-unverified`.

    - `[ ]` **2.2.c One coordinate verifier**
        - The two `verifyCoordinate` copies in `git-contribution-proof.ts` and `chain-containment.ts` become one
          reader, and both modules' suites pass unchanged.

### `[ ]` **2.3 The Candidate subject read once per argument list — § 3.1 (2), § 1**

- _Goal:_ Within one command and outside review locks, `collectGitCandidateSubject` reads each merge-base pair and
  each distinct `ls-tree` argument list once through the command's Git context, sharing the merge base with
  `readMergeBases`, while the changed-path diff, a staged subject's index reads, and the `HEAD` and base reads keep
  their forms and are read as today, and publication's refresh under the review operation lock reads the subject again.

- _Note:_ The repeats come from repeated `projectGitCandidateEffectiveTarget` calls within one command
  (`projectCheckoutSubjectMeta`, `readCandidate`, `readCandidateAuthorization`, `runAttest`, the integration
  checkpoint's projection), delivery's re-derivation of its current target, and `privateCandidateGitProof`.

    - `[ ]` **2.3.a The subject reads the context holds**
        - The merge base (`resolveSoleMergeBase`'s `merge-base --all` of two full IDs) and `readEntries`' `ls-tree` of
          a revision by full ID go through the context's holder. `readGitBlobEntries` splits a large path selection into
          bounded pathspec batches and reads nothing for an empty one; its blob reads stay as they are.
        - Build `test-first` (one behavior at a time):
            - Two collections of one committed subject revision against one base in one command start each
              `merge-base --all` and `ls-tree` argument list once between them.
            - A path selection that spans several pathspec batches starts one `ls-tree` per batch, once.
            - A different subject revision, or a different base that selects other paths, starts its own reads.
            - Every collection reads its `diff --name-only`, and a staged subject's `ls-files --stage` and
              `diff --cached`, again.

    - `[ ]` **2.3.b A fresh subject under the review operation lock**
        - A counting test shows publication's refresh of the Candidate authorization (`refreshCandidateAuthorization`)
          reads the subject's merge base again under the review operation lock.

    - `[ ]` **2.3.c The context passed to the collecting callers that repeat**
        - The callers the note names take the command's Git context from where their command starts and pass it to
          `projectGitCandidateEffectiveTarget` or `collectGitCandidateSubject`.
        - Every other caller passes none and reads from Git as today; neither function creates a holder of its own.

### `[ ]` **2.4 Merge bases answered once per command — § 3.1 (3)**

- _Goal:_ `readMergeBases` answers each revision pair once per command through the command's Git context, sharing the
  answer with the subject's merge-base read of the same pair, and a pair with no common ancestor still answers `null`.

    - Build `test-first` (one behavior at a time):
        - Two reads of one pair within one command start one Git process.
        - `readMergeBases` and the subject's merge-base read of one pair (head, then base) start one Git process
          between them, each keeping its own handling of a Git failure.
        - A pair with no common ancestor answers `null` each time it is asked.
        - A read that throws is read again, and a read under a review-lock primitive starts its own process.

### `[ ]` **2.5 The Markdown fix's Git directories resolved once per run — § 3.1 (5)**

- _Goal:_ `prepareMarkdownFix` resolves the checkout's Git directories once per fix run and validates every candidate
  against them, each path keeping its own containment check (`assertOutsideGitDirectories`) and its own refusal.

    - Build `test-first` (one behavior at a time):
        - A fix run over several candidate paths starts one `--absolute-git-dir` and one `--git-common-dir` read.
        - A candidate inside a Git directory is still skipped with `markdown.git-administration`, and its neighbors
          are still fixed.
        - A failed resolution is not kept: after a failure on the first candidate, the next resolves again and is
          fixed.
        - A resolution that keeps failing skips each candidate with today's reason.

### `[ ]` **2.6 The push URL from one remembered read per operation scope — § 3.2**

- _Goal:_ Within one store operation scope, `readRemoteTransports` and `readNamedTransport` derive their URLs from one
  remembered `remote get-url` read for each remote and form, each keeping its own `validateNamedTransport` call.

    - Build `test-first` (one behavior at a time):
        - Within one operation scope, both readers' URLs come from one read of each form.
        - A URL the operation's own configuration write changes is read fresh after the write.
        - A URL another process changes between two store calls is read fresh by the later call.
        - A read that fails is read again.

### `[ ]` **2.7 The reuse rule recorded as an ADR — § 7**

- _Goal:_ An accepted ADR states that ARC reuses a Git answer within one command and never across commands. It records
  § 1's rule, the review-lock primitives' suspension of the command's holder, the store's optional batched point reads
  from one tip listing, and hot readers first behind the trigger, with the spec's declines as its rejected alternatives
  and the shipped lookup cache in `readCapturedLookupTrees` outside the decision.

- **Additional Context:** `strategy-adr-methodology.md` — load before writing.

    - Write the ADR in `.arc/reference/adr/` at the next free number and add its index entry. Its body stands without
      planning references, which stay in its Status section.

### `[ ]` **2.8 The per-command counts and the trigger** — validate exit criterion at segment scope

- _Goal:_ Phase 2's exit criterion holds at the phase's head, with the scenario run and its result recorded.

    - Request `arc check segment`.
    - Count the four per-command files with § 5's counter, their tests unchanged since Task 1.1.a.
    - Report the trigger: servable repeats in `pre-publication-delta.test.ts` and
      `review-status-base-movement.test.ts`, whether either exceeds 10%, the most-repeated reads with their readers,
      the non-servable share and the concurrent duplicates.

## **Phase 3:** Each slow fixture built once per file

_Purpose:_ Once `main` carries both cutover removals, build each slow fixture § 4 names once per file and restore it
for each case, then measure the per-case targets and the withdraw suite's configuration repeats.

_Mode:_ `replication` — closes on every fixture variant § 4 names built once per file and restored for each case, with
each file's first case still building it end to end.

_Exit criterion:_ At the phase's head, the follow, copy and `pre-publication-delta` suites pass with each fixture
variant built once per file, nothing a fixture writes lands outside its temporary directory, and § 5's counter records
each file's per-case count against its baseline.

### `[ ]` **3.1 `main` merged after both cutover removals, and the fixtures' containment confirmed — § 6, § 4**

- _Goal:_ Phase 3 starts from a branch carrying `cutover-tracked-state-removal` and `cutover-notes-removal`, with a
  supplemental merged-`main` count for each measured file the merge changed, and each fixture variant confirmed to
  write only inside its temporary directory and to restore as a working copy.

    - `[ ]` **3.1.a Merge `main`**
        - Confirm `cutover-notes-removal` has shipped (`arc status cutover-notes-removal`); until it has, this phase
          waits. Merge `main`, never rebasing the pushed branch, and re-read Phase 3's tasks against the merged test
          files and helpers.

    - `[ ]` **3.1.b The per-case comparisons the merge moved**
        - Each per-case target is judged against Task 1.1.a's baseline at the work branch's base (§ 5.4).
        - For each of the three per-case files whose tests or shared helpers the merge changed (both store suites
          import `__tests__/helpers/store/follow.ts`), also count it with § 5's counter at the merged `main` commit,
          and report that same-workload comparison beside the target as supplemental.

    - `[ ]` **3.1.c Containment**
        - For `lateFollowFixture()` with its defaults and each of the seven `prepareMovedCandidate` pairs, list what
          the fixture writes outside its temporary directory and which of its files name the directory's path, and
          build each as a template once. One that writes outside it is restored in full or left per case.
        - Choose each template's shape from the files found to name its root, not from how the fixture was built.
          `copyPreparedRepository` rewrites a `remote-bearing` copy's `.git/config`, refusing one whose configuration
          does not name the root, and a `multi-clone` copy's non-object files that `prepareRepositoryTemplate`'s scan
          found naming it; that scan refuses a template whose Git objects name the root. The moved candidate's
          `url.<path>.insteadOf` rule is relative (`rev-parse --git-common-dir` answers `.git` in the fixture's
          checkout) and needs no rewrite. A variant no shape restores is built per case.
        - A test restores each template and shows the copy resolving its own review state and remote, not the
          template's.
        - If any variant has to stay per case, stop for the Owner before building the others: the per-case targets
          assume every variant § 4 names is built once.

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

### `[ ]` **3.4 `pre-publication-delta`'s seven moved-candidate variants built once — § 4**

- _Goal:_ Each of the seven `prepareMovedCandidate(fullFinal, publication)` pairs the file uses is built once per file
  and restored for each case, `interruptPublishedSelection`'s interrupted write and `candidateDelta`'s steps staying
  case work, and the file's first case still building its fixture in its own body.

    - `[ ]` **3.4.a One template per argument pair**
        - Build `(true, true)`, `(true, false)`, `(false, true)`, `(false, false)`, `(false, "interrupted")`,
          `(false, "approved")` and `(false, "unreadable")` in a setup hook with its own time limit, under the
          in-repository store (`withInRepoStore`), the backend `useInRepoStoreForEach` selects for each case.
        - The templates are removed once per file, outside the `roots` list that `afterEach` empties and
          `prepareMovedCandidate` joins today; restored copies and the end-to-end case keep per-case cleanup.
        - A test shows a case after the first restoring from a template the first case's teardown left in place.

    - `[ ]` **3.4.b The returned helpers rebound per case**
        - Each restore copies to a fresh path, relocates the returned data, and rebinds the returned helpers (`git`,
          `commit`, `status` and the rest) to the case's copy.

    - `[ ]` **3.4.c The end-to-end case**
        - The file's first case keeps building its fixture in its own body.

### `[ ]` **3.5 The withdraw suite's cross-call configuration repeats — § Success Criteria**

- _Goal:_ The cross-call configuration repeats of `store-ref-withdraw-entry-inverse.test.ts` are counted at the
  phase's head with each public store call's and each lock's boundaries, as a measurement with no pass mark.

    - Extend the counter to mark public store call boundaries and lock holds, count the file, and record the repeats
      that cross a call boundary, separating those that cross a lock.

### `[ ]` **3.6 The per-case counts** — validate exit criterion at segment scope

- _Goal:_ Phase 3's exit criterion holds at the phase's head, with the scenario run and its result recorded.

    - Request `arc check segment`.
    - Count `pre-publication-delta.test.ts`, `store-ref-follow-copy-handoff.test.ts` and
      `store-ref-copy-journal-exits.test.ts` per case with § 5's counter against Task 1.1.a's baseline, with Task
      3.1.b's merged-`main` comparison beside it for a file the merge changed.

## **Phase 4:** Verification

### `[ ]` **4.1 Complete verification** — load and follow `verify-work-unit.md`

---

## Success Criteria

- `[ ]` On each measured command path that calls one of the two reconcile loops (session start's current-unit and
  user-reference reconciles, and publication's reconcile), the loop starts no more Git processes at the larger of two
  item counts, pinned by a counting test that stays in the suite.

- `[ ]` `pre-publication-delta.test.ts` starts at least 15% fewer Git processes per command after phases 1 and 2 than at
  the base, its tests unchanged.

- `[ ]` `pre-publication-delta.test.ts` starts at least 35% fewer Git processes per case after phases 1–3.

- `[ ]` `review-status-base-movement.test.ts` starts at least 16% fewer Git processes per command after phases 1 and 2.

- `[ ]` `pre-publication-correction-proof.test.ts` starts at least 12% fewer Git processes per command after phases 1
  and 2.

- `[ ]` `markdown-fix.test.ts`'s five large-corpus cases start at least 80% fewer Git processes.

- `[ ]` `store-ref-follow-copy-handoff.test.ts` starts at least 15% fewer Git processes per case after phase 3.

- `[ ]` `store-ref-copy-journal-exits.test.ts` starts at least 12% fewer Git processes per case after phase 3.

- `[ ]` The batched reads return each item's single-call result: the single-read and slug-lookup suites pass through
  them with one item and with several, a mixed batch returns each item's own result, a batch with a failing item or
  failing shared work returns no results, and a store without them runs today's loops.

- `[ ]` Every freshness-bearing read stays fresh: revalidation reads after preparation, publication's refresh of the
  Candidate authorization under the review operation lock reads the subject's merge base again, no movement check or
  read under a review lock is served from an earlier answer, and a test enumerating every review-lock primitive shows
  each suspends the command's holder.

- `[ ]` The command's Git context holds only full-ID reads, gives readers making the same read one answer, and leaves
  each review composition binding its ports to its own work item.

- `[ ]` The Markdown fix keeps its containment refusals with the Git directories resolved once and a failed resolution
  retried, and the push-URL value-change tests pass.

- `[ ]` An accepted ADR records that ARC reuses a Git answer within one command and never across commands.

- `[ ]` Reported, with no pass mark: § 3.3's trigger value with its ranked list, non-servable share and concurrent
  duplicates; § 5.5's session-start counts before and after phase 1; and the withdraw suite's cross-call configuration
  repeats with call and lock boundaries.

- `[ ]` No test time limit is raised, and no stored format, record encoding, ref topology, command output, refusal or
  exit status changes; the `Store` contract gains only the two optional batched reads.

- `[ ]` All quality gates pass (the build, both type checks, lint, and the unit, integration and E2E tiers).

- `[ ]` Ready for integration
