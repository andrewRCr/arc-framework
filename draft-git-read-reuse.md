# Draft: Git Read Reuse

- **Origin:** [internal] — minted at the 2026-10-30 housekeep drain from a `USER-INBOX § Work Unit` capture (the
  review-fix continue speed Errand, 2026-10-29) and a retained `§ Errand` capture of the same concern (the
  review-status timeout repair, 2026-10-19). Widened at planning on 2026-12-07 from a memo of repeated Git reads to
  the Git process cost of ARC's commands as a whole, on that day's re-profile.
- **Purpose:** Cut the Git processes ARC starts per command where the starts actually are: the ref store's per-item
  reads, repeated immutable reads in a handful of hot readers, repeated mutable reads with a once-per-command answer,
  the store's per-blob writes and repeated captures in migration, configuration lookups repeated across store calls,
  and test fixtures rebuilt for every case. Windows pays 35–80 ms per start, so the same work that slows every session
  start times out the suite there.
- **Class:** `Heavy` (derivation: the read scope, what is safe to remember, each reader's freshness, and the write
  path's recovery must be designed; composed from existing store and process-seam patterns, not invented).
- **Readiness:** maturing. Direction approved 2026-12-07 (Owner, 10:33 am CT, with `project-manager.ARC`'s eight
  changes); a re-cut of the same traces corrected two lever sizes, and the revisions they prompted were approved at
  10:50 am CT with `project-manager.ARC`'s conditions: hot readers before a seam memo (phase 2), the migration's
  recovery design declined (phase 4), and test-side fixture reuse added (phase 6).

---

## Problem / Motivation

### Where the starts are (re-profile, 2026-12-07)

Traced with `GIT_TRACE2_EVENT` at `main` `00c64171` on Linux, each start attributed to its caller by the JavaScript
stack at spawn. Counts are top-level `git` starts. "Memo-removable" counts repeats of an identical immutable read or
repository constant (same command, same repository) in the same test case with no Git write between them; it is an
upper bound for one command, because one stretch between writes can span several handler calls.

| Workload                                          | Starts | Store reads | Memo-removable | Mutable repeats |
| ------------------------------------------------- | -----: | ----------: | -------------: | --------------: |
| `arc status --session-init`, this repository      |  1,625 |       1,474 |             2% |              1% |
| `review-status-base-movement.test.ts`, 22 cases   | 31,364 |       7,006 |            38% |             12% |
| `pre-publication-delta.test.ts`, 24 cases         | 12,167 |       1,401 |            36% |             17% |
| `delivery-position` review-fix case, 1 case       |  5,329 |         400 |            32% |             13% |
| `store-ref-follow-copy-handoff.test.ts`, 24 cases | 17,523 |       9,322 |             0% |              0% |

- _Session start:_ 748 of `--session-init`'s starts are full `refs/arc/` tip listings and 487 are `cat-file --batch`
  reads. About 665 listings come from two loops in the user-reference reconcile, each calling the store once per item:
  `artifactAliasTransitions` calls `store.lookup` once per alias candidate (491), and `revalidateLifecycleRecords` calls
  `store.read` once per acquired record (174). Each `lookupRefRecord` runs `readRefTips` to check the process-level
  lookup cache in `readCapturedLookupTrees`, so a cached lookup still costs one full listing. The same per-item pattern
  shows in the handler files: `review-status-base-movement` runs 1,838 full listings.
- _Handler commands:_ the repeated immutable reads concentrate in a few readers. In `pre-publication-delta`, the
  repeats of the immutable reads this draft would remember come to 30% of starts; 14 readers hold all of them, five
  hold 77%, and eight hold 93%: `verifyCoordinate` and `readContributionCoordinate` (the contribution proofs, which
  run the same `rev-parse <oid>^{tree}` and `rev-parse --verify <oid>^{commit}` reads), `readGit` in the local review
  repository target, `resolveSoleMergeBase` through the candidate subject (`merge-base --all`),
  `collectGitCandidateSubject`, `readMergeBases`, `readCommit`, and the local review materialization. Half the repeats
  (52%) repeat the same reader's own earlier read; the rest repeat another reader's. Repository constants add 848
  starts, 376 of them `RepositoryGitCommonStatePublisher.resolveCommonDir`. The review-status lifecycle case still
  starts 7,561 processes (7,750 on 2026-10-19, before the storage cutover). `rev-parse --verify <full-oid>` without a
  peel (392 in `review-status-base-movement`) needs no object database at all: Git accepts a full object ID without
  reading it.
- _Mutable repeats:_ `readConfiguredIdentity` reads `arc.identity` 1,996 times in `review-status-base-movement`;
  `resolveGitCandidateBaseRevision` reads `refs/remotes/origin/main` and `readCommit` reads `HEAD^{commit}` from each
  of `observeEndpoints`, `projectGitCandidateEffectiveTarget`, and `currentBase` within one command.
- _Store suites:_ about 95% of their starts are product code: the production `store migrate` and `store remote`
  commands under test, driven through Commander. Test code calling Git directly is 2–3%, so test-side fixture snapshots
  do not move these files. In `store-ref-follow-copy-handoff` (17,504 starts with stacks):
    - 30.5% are `readSyncRefs` captures over `refs/arc/tmp/migrate/*`, and another 9.4% list other `refs/arc/`
      namespaces; store reads that repeat with no write between them are 7.1% of starts. Inbound `6fc9f9d9` in
      `store-cross-call-sharing` measured the same flows: 2,696 of 13,709 captures outside any public store call
      repeated one with no ref-moving Git command between them.
    - 12.7% are `update-ref` through `updateRefTransaction`, each a step's durability point.
    - 4.5% are `hash-object -w --stdin`, one per journal or record blob through `writeRefBlob` (from `saveJournal`,
      `saveMoveRecord`, `retainCleanupReport`, `retainCopiedTips`, `writeForwardingRecord`, and others), and 4.2%
      `mktree` or `commit-tree`.
    - 10.1% are configuration, remote, and `ls-remote --get-url` lookups repeated across store calls; fetch and push
      are 5.8%.

### Per command (2026-12-07)

Grouping each test's product starts by the test statement that invoked them gives a per-command share, a closer
bound than the per-case figures above:

| File (commands)                                    | Immutable, same reader | Immutable, across readers | Mutable, no write between | Store reads |
| -------------------------------------------------- | ---------------------: | ------------------------: | ------------------------: | ----------: |
| `pre-publication-delta.test.ts` (236)              |                  10.2% |                      7.6% |                     14.8% |       10.3% |
| `review-status-base-movement.test.ts` (591)        |                  15.3% |                     18.3% |                     16.6% |       11.0% |
| `delivery-position` review-fix case (31)           |                  18.9% |                     13.6% |                     15.6% |        8.0% |
| `candidate-lineage.test.ts` (361)                  |                   7.6% |                      6.6% |                     25.0% |       15.2% |

Percentages are of all starts in the file. Repository constants add 2–5% and bare `rev-parse --verify <full-oid>` up
to 3%. Before any reader fix, two files are above phase 2's 10% trigger; the trigger is read after the reader fixes,
which include sharing the contribution proofs' answers across their two readers.

### Store-suite composition (2026-12-07)

- _Import and cutover-window suites:_ 42 of the 177 store-suite timeouts are in the `store-ref-import-*` files, which
  spend their starts reading the in-repo store for the one-time import, and 6 in the cutover-window suites.
  `cutover-tracked-state-removal` deletes the import (`lib/store/ref/import/`) with its 39 suites and the window's
  tooling with its suites, so those 48 timeouts leave with it.
- _Withdraw suites:_ in `store-ref-withdraw-entry-inverse` (32,348 starts over 92 cases), `readSyncRefs` captures are
  25%, configuration reads about 10%, `update-ref` per step 9%, `syncRefIsAncestor` checks 4%, and `arc.identity` reads
  3.5%. Their fixture setup is inline in the test bodies, so its share is attributed line by line at spec grounding.
- _Follow and copy suites:_ named fixtures are 16–35% of starts (`lateFollowFixture` 16–30%, `followAccountFixture`
  35%); the rest is the cases' own migrate, remote, and resume steps.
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

The traces, stack logs, and classifier are kept outside the repository with this work unit's run evidence.

## Direction

One unit for ARC's Git process cost, phased by payoff and risk. Phases 1–3 cut what people pay on every command;
phases 4–5 cut the store's migration and cross-call cost; phase 6 cuts what the suite rebuilds for every case. Phase 6
touches only tests and builds alongside the product phases with no file overlap. If the readiness gate splits phases
4–5 into their own member, it carries a date from the split.

### Phase 1 — one store capture per command for the per-item loops

- The two reconcile loops stop calling the store once per item. `artifactAliasTransitions` resolves every alias
  candidate against one capture; `revalidateLifecycleRecords` compares every acquired record's version against one
  fresh capture. Revalidation is a deliberate freshness check and stays fresh: one capture taken after preparation
  answers "did any acquired record change" at a single instant, which is the guarantee the loop gives today, read
  consistently. Binding the acquired record versions is the storage-evolution strategy's own freshness rule
  ("Freshness binds records, never the store").
- Existing substrate: the ref backend matches lookups against one captured tree set (`lookupCapturedRefTrees`); `read`
  and `list` already serve a captured state through `asOf`, and a snapshot read (`readSnapshotRecord`, through
  `snapshotView`) reads the saved manifest and the objects it names without listing tips. Taking a state version
  (`refStateVersion`) costs one listing, plus a manifest write when the version moved (`saveCapturedManifest`). The
  public `lookup` takes no `asOf`. _Settled (Owner, 2026-12-07, 11:07 am CT):_ callers take one explicit capture.
  Record loops (the review evidence loader, the readiness binding, revalidation) read through one `list` at a single
  state; the alias loop uses a batched `lookup` that resolves many inputs against one capture, reusing
  `lookupCapturedRefTrees`. The batched lookup is a `Store` contract addition, answered by the in-repository backend
  too, and recorded in `cohort-state-storage.md` § Shared contracts.
- The review path repeats the pattern. Of `review-status-base-movement`'s 1,838 full listings, about 660 come from
  the review evidence loader reading one fact at a time (`fact-access.ts` snapshots under the evidence-root-selection
  `loader.ts` and `responses.ts`), 171 from `readReviewReadinessBinding`, about 100 from the project identity reads
  (`readProjectIdentityBinding`), and 207 from the same reconcile alias loop. These take the same treatment where they
  read without writing in between; spec grounding maps the rest.

### Phase 2 — repeated immutable reads

Eight readers hold 93% of the removable repeats in `pre-publication-delta`, so the design-proportionality check
returned `revise` on a seam memo first: the least elaborate design that meets the goal fixes those readers, and the
seam memo follows only past a trigger registered now, before any re-measure (approved 2026-12-07, 10:50 am CT).

- _Trigger for the seam memo:_ after the reader fixes, if repeated immutable reads across readers (the drafted set,
  repeats of another reader's identical read within one command) exceed 10% of starts in any of
  `pre-publication-delta.test.ts`, `review-status-base-movement.test.ts`, or the `delivery-position` review-fix case,
  measured per command, the memo goes in as designed below; otherwise it does not.

- _Reader fixes:_ each hot reader stops repeating its own reads (52% of the repeats); readers that repeat each other's
  reads share one answer. The contribution proofs (`verifyCoordinate`, `readContributionCoordinate`) run the same
  coordinate reads and share one proof. `RepositoryGitCommonStatePublisher` resolves its common directory once per
  publisher, as `b04dc82ed` did for another publisher. Bare `rev-parse --verify <full-oid>` calls, and only those, are
  replaced by local validation of the object ID format, since Git checks a bare full object ID's format, not its
  existence; that keeps today's behavior, and a reader that meant an existence check is a defect to surface, not to
  preserve silently. The peeled forms (`<oid>^{commit}`, `<oid>^{tree}`) check existence and type, so they stay, or a
  reader's several checks go through one `cat-file --batch-check`.
- _The seam memo, if the trigger fires:_
    - _Scope:_ one invocation scope per command, held in `AsyncLocalStorage` as `runWithMachineOutput` holds the
      machine-output scope. The CLI opens it at each action's entry (`withInteractionContext` for the wrapped actions).
      Commands spawned by tests (`runCli` runs the built CLI as a child process) and commands driven in-process through
      Commander (`invokeStoreMigrate`, `invokeStoreRemote`) get it unchanged. The in-process harness entries that call
      handlers directly (`runHandlerAt`, and `invoke` in the in-process review helper) open the same scope once per
      call, so tests measure what people get. No cache exists only in tests, and outside a scope nothing is
      remembered.
    - _Where:_ the production adapters (`createExecaGitExec`, `createExecaRawGitExec`) consult the scope, so every
      executor built on them shares it: handlers' `createGitExec`, the store's default ports, and the test helper
      `makeGitExec`.
    - _What:_ only successful answers that cannot change within the command, since an object missing now may arrive
      with a fetch: object queries whose every revision operand is a full object ID, optionally peeled to a commit or
      tree (`rev-parse [--verify] <oid>^{commit|tree}`, `cat-file -t|-e|-s <oid>`, `merge-base [--all] <oid> <oid>`,
      `ls-tree <oid>`, `diff --name-only` between two full object IDs), and repository constants
      (`rev-parse --git-common-dir`, `--absolute-git-dir`, `--show-toplevel`, `git --version`).
    - _Key and exclusions:_ the resolved working directory, the arguments, and every execution option that changes
      the answer (`objectAccess`, the bound environment). A call carrying `input`, `indexFile`, or a push gate is
      never served from memory.
    - _Invalidation within the scope:_ a worktree add, move, or remove, an `init`, or a `clone` run through the scope
      drops the repository constants; a `gc`, `prune`, `repack`, or `maintenance` run drops the object answers.
    - _Override:_ a per-call option that bypasses the memory for a freshness-sensitive caller, the explicit override
      over a strong default that the project's flexibility rule asks for. No global switch: no caller has shown a
      need for one.

### Phase 3 — repeated mutable reads, one decision per reader

- The readers that repeat a mutable read within one command (`readConfiguredIdentity` for `arc.identity`,
  `resolveGitCandidateBaseRevision` for `refs/remotes/origin/main`, `readCommit` for `HEAD^{commit}`,
  `resolveCanary` in the merge-tree capability probe) each get a recorded decision: read once per command and pass the
  answer down, or keep each read because a later decision rests on the latest value.
- Each decision states what could move the value during the command (the command's own writes, another process) and
  carries a test that writes between the two reads and shows the decided behavior.
- The review readers feed base-movement handling, which `review-orchestration-right-sizing`'s draft (from 2026-12-08)
  may change; their decisions are re-checked against that draft before the task list.

### Phase 4 — the migration and copy write path

_Reach:_ blob writes are 4.5% of the top store-suite file's starts and repeated captures with no write between them
about 7%, so this phase reaches roughly a tenth of that file's starts, and phase 5 another tenth. The rest is per-step
durability work (`update-ref` per step, a capture per step, tree and commit writes) that batching within a step cannot
remove. Fewer steps per migration is declined (approved 2026-12-07, 10:50 am CT): the per-step captures and ref
transactions are the migration's durability points by design, `store migrate` and `store remote` run rarely for
people, and redesigning recovery to save test time is not proportionate; native-Windows scale for large stores is
`storage-native-windows-bulk-transport`'s. Fewer migration runs per test is phase 6.

- `writeRefBlob` writes one blob per process unless the context carries a blob stage; `flushRefBlobStage` already
  writes a whole stage through one `hash-object -w --no-filters --stdin-paths`. The migration journal and record
  writers run without a stage. The phase stages their blobs within one step and flushes before that step's ref update.
- Journal-before-effect is the migration's recovery guarantee, so batching stays within a step and never crosses that
  durability boundary. The batched path stays recovery-complete (DEV-RULES.PROJECT § Engineering Standards), with an
  interruption test for each batched write.
- A capture after a step may be what catches a concurrent writer. Each capture the phase reuses states its concurrency
  argument, such as the compare-and-swap the following write already performs (the approach `6fc9f9d9` names); a
  capture with no such argument stays.
- Boundary with `storage-native-windows-bulk-transport`: this phase changes local object and ref writes only, which
  already take their payload on stdin (`hash-object --stdin-paths`, `update-ref --stdin`). It never changes push
  arguments, leases, refspecs, or transport; that unit keeps native-Windows push capacity.

### Phase 5 — configuration and remote answers across store calls

- Folded in from `store-cross-call-sharing`: its draft's two shapes (a backend-instance scope or a caller-held one),
  the configuration-change detection it leaves to design, the lock rule (under a lock, only answers read since the
  newest held lock was taken are served), and push admission's re-read of designation and transport under the
  comparison lock. Its prototype evidence (`spec-store-operation-git-access.md` § Prototype evidence: 22–27%, then
  14–25%, fewer processes in four sync-heavy store files; configuration, remote, and `ls-remote --get-url` were 16% of
  their processes) and its inbound entries (`fcd78bcf`, `6fc9f9d9`, `7086b310`) carry over rather than being
  re-derived.
- _Decision (pending approval at this draft's interlock):_ one store operation scope per command, held by the
  caller and adopted by every store call in that command through the shipped composition rule
  (`spec-store-operation-git-access.md` § 3.3: the coordinator opens a scope only when the context carries none). It
  keeps that spec's refresh events (§ 4: readers closed at a fetch or maintenance, remembered answers dropped at any
  configuration change, nested call, restart, or store-directory event, and only answers read since the newest held
  lock served under a lock), its key (§ 7.2), and its invariant that push admission re-reads designation and
  transport under the comparison lock (§ 7.4). Bounding the sharing to one command makes the cross-call problem
  `store-cross-call-sharing` left open (noticing another process's configuration write between calls) the same
  accepted staleness the per-call scope already has outside locks (§ 7.5), widened from one call to one command;
  spec grounding checks each unlocked lookup against that rule.
- This continues the storage cohort's store-process-cost line (`cohort-state-storage.md` § Store process cost:
  `store-operation-git-access` shipped the per-call scope and left sharing across calls as a follow-on).
  `store-cross-call-sharing`'s own record is disposed of as a lifecycle step once the fold settles.

### Phase 6 — build each slow fixture once per file

- Most store-suite and slow handler-suite cases rebuild an expensive fixture before the step they assert: in
  `store-ref-follow-copy-handoff`, the shared late-follow fixture (`lateFollowFixture`, which migrates and follows) is
  about 28% of the file's starts, and in `pre-publication-delta` the attest, prepare, review, push, pre-publication, and
  publish fixture is about half of each case (inbound `3bf958d7`). Each fixture variant is built once per file in a
  setup hook with its own time limit, snapshotted, and restored at the same path for each case whose subject it is not.
  A few cases keep the whole migration or review flow end to end, so the setup path stays tested.
- First confirm each fixture writes nothing outside its temporary directory; a fixture that does is restored in full or
  left per case.
- `3bf958d7` names the handler files (`pre-publication-delta`, `pre-publication-correction-proof`,
  `review-fan-out-lifecycle`, `session-init.e2e`). Among the store files, the follow and copy suites carry named
  fixtures worth 16–35% of their starts; the withdraw suites' setup is inline and is measured line by line; the import
  suites leave with `cutover-tracked-state-removal`.
- Test-only, so it overlaps no product phase's files; it waits for `cutover-tracked-state-removal` and
  `cutover-notes-removal`, which edit `pre-publication-delta.test.ts`, `e2e/session-init.e2e.test.ts`, and
  `helpers/session-init-fixtures.ts`.

### ADR dispositions

- **New ADR** (delivered by this unit): ARC reuses Git answers within one command and never across commands. It
  records three settled decisions, each weighed against alternatives and likely to be revisited as costs change:
  explicit store captures with a batched lookup (phase 1), hot readers first with the seam memo behind a registered
  trigger (phase 2), and one store operation scope per command with its widened staleness (phase 5).
- **Phase 3's per-reader freshness rule:** `none`: each decision is recorded beside its reader with a test, obvious
  from code.
- **Phase 4's within-step batching and the declined recovery redesign:** `none`: batching reuses the existing blob
  stage without changing the migration's recovery design, and the decline changes nothing.
- **Phase 6's fixture reuse:** `none`: a tactical test-organization choice.
- **The six-phase scope and order:** `none`: a temporary planning choice.

## Alternatives

- **The per-item store loops (settled: explicit captures, with a batched lookup):**
    - _One `list` at a single state for record loops, and a batched lookup for the alias loop (chosen):_ one capture
      per loop through the contract, following the storage strategy's rule that freshness binds records.
    - _The command's store scope remembering the tip capture:_ no caller changes, but every read in a command would
      silently see the command-start state, a snapshot the contract does not have, and revalidation would need a
      bypass.
    - _`lookup` accepting `asOf`, as `read` and `list` do:_ removes the listings and keeps one contract shape for
      reading at a captured state, but each snapshot lookup still reads the saved manifest and its objects, so a
      loop of lookups still starts processes per item unless the reads share one view.
    - _Callers building their own index from one `list`:_ no contract change, but each caller re-implements the
      lookup rules `lookupCapturedRefTrees` already owns.
    - _Revalidation through a change query restricted to the acquired records:_ the contract's own freshness surface
      for "did these records change"; its process cost is unmeasured.
- **Repeated immutable reads:**
    - _Reader fixes at the hot readers (chosen, with the registered trigger):_ no new mechanism; eight readers hold
      93% of the measured repeats; repeats recur when new readers are added.
    - _A seam memo per command:_ catches every reader, current and future, with one mechanism, at the cost of an
      ambient scope, a remembered-command grammar, invalidation rules, and an override.
    - _A memo per executor instance:_ no ambient state, but executor lifetimes vary (module-level executors live for
      the process, `makeGitExec` for a test case, the store's ports for their store), so the scope would be accidental
      rather than one command.
    - _Callers marking reads as immutable:_ explicit, but every reader must opt in.
- **The store boundary (settled 2026-12-07):** leaving all store reads to `store-cross-call-sharing` would leave
  `--session-init` and the store suites unowned, since that unit covered only configuration, remote, and reader
  sharing across calls. Absorbing its sharing design here, with the per-item loops and the write path, puts the whole
  process cost in one draft.

## Unknowns and Assumptions

- _Per-command share:_ the removable figures are upper bounds measured per test case between writes; the share inside
  one command is measured by tagging each start with its command before any target is set.
- _Session-start baseline:_ inbound `190c857a` recorded 3,358 starts for `--session-init` on 2026-12-04; this
  checkout measured 1,625 on 2026-12-07. The difference (checkout, records held, changes landed between) is
  unreconciled; the measure is fixed on a fixture with two record counts.
- _Object pruning:_ a remembered answer assumes an object answered present stays present for the command. A
  `gc --prune` from another process could remove an unreachable object mid-command; ARC's readers ask about reachable
  commits and trees. Verify at spec grounding that no reader depends on an unreachable object's presence.
- _Shallow and replaced history:_ `merge-base` and peeled answers assume a complete, unreplaced history; a fetch that
  deepens a shallow clone can change them. Spec grounding checks for a shallow-repository path ARC supports.
- _Windows cost:_ the hosted Windows `--session-init` wall time and per-process cost are not yet measured; they are
  taken as baselines before building.

## Scope boundary (Won't Do)

- No change to stored formats, record encoding, or ref topology. Public `Store` contract changes are limited to phase
  1's batched lookup and whatever phase 5's command scope needs, each recorded in `cohort-state-storage.md` § Shared
  contracts.
- No push transport or command-line capacity work (`storage-native-windows-bulk-transport`).
- No change to the migration's step boundaries or recovery design (declined under phase 4); no raised test time
  limit.
- No process-wide or persisted cache; nothing is remembered beyond one command.
- The 54 nightly timeouts in files where Git cost is not the evident cause go to `ci-cross-platform-hardening`'s
  cause triage, not to this unit or to `test-suite-contention-hardening`'s limits.

## Success measures

Baselines from 2026-12-07: start counts at `main` `00c64171` on Linux; hosted Windows durations from the nightly run
`47789551373`. At the Linux start counts, hosted Windows pays about 38–49 ms per start, so a case's Windows time
tracks its start count. Targets and predictions accepted (Owner, 2026-12-07, 11:07 am CT); each prediction is checked
by `13ac8a2e`'s re-measure. The fixture baseline at two record counts is taken before building.

**Baselines and targets:**

| Measure                                          | Baseline                                          | Target                                   |
| ------------------------------------------------ | ------------------------------------------------- | ---------------------------------------- |
| `arc status --session-init`, this repository     | 1,625 starts                                      | at most 800                              |
| `--session-init` on a fixture, two record counts | not yet taken                                     | within 10% between the two counts        |
| `pre-publication-delta.test.ts`                  | about 500 starts per case; Windows median 19.0 s  | 40% fewer starts; Windows median ≤ 12 s  |
| `review-status-base-movement.test.ts`            | median about 500 per case; lifecycle case 7,561   | 40% fewer starts per case                |
| `store-ref-follow-copy-handoff.test.ts`          | median 716 per case; every case fails on Windows  | 30% fewer starts per case                |
| `store-ref-copy-journal-exits.test.ts`           | 609 per case; Windows median 34.8 s where passing | 30% fewer starts per case                |
| `store-ref-withdraw-entry-inverse.test.ts`       | 352 per case; Windows median 17.4 s               | 15% fewer starts per case                |

**Predicted effect on the nightly's Git-cost timeouts** (229 in run `47789551373`):

- 48 leave with `cutover-tracked-state-removal`, which deletes the import suites (42) and the cutover-window suites
  (6); this unit claims none of them.
- Handler files (52): phases 1–3 remove roughly a quarter to a third of each command's starts, and phase 6 the
  rebuilt fixture (about half of a `pre-publication-delta` case). Predicted: at least 40 clear.
- Follow and copy suites (75): phases 4 and 5 about a tenth each, phase 6 the named fixtures' 16–35%. Predicted: at
  least 50 clear.
- Withdraw suites (38): phase 5's configuration reads, phase 3's `arc.identity` reads, and within-call capture reuse,
  about 15–20% together. Predicted: about half clear; the rest is per-step sync work this unit does not change.
- Other store suites (16): not yet measured; no prediction until they are.

**Also:**

- No case limit is raised.
- Correctness: a concurrent-write test for each phase 3 freshness decision; an interruption test for each phase 4
  batched write.

## Boundary fit

`stays one WU`, provisionally: one concern, Git process cost, with the design not yet stable enough for real cuts.
Phases 4–5 change separate store subsystems (the migration write path, cross-call configuration sharing) and phase 6
changes only tests; each is independently deliverable, so the readiness gate re-reads the boundary, and any cut is
dated at the split. Size heads-up: six phases may forecast a spec near the project's 1,500-line mark, which returns
the boundary decision to the Owner.

## Neighbors

- `store-cross-call-sharing`: folded in by phase 5; its record is disposed of once the fold settles.
- `cohort-state-storage.md`: owns the storage contract (§ Shared contracts) and the store-process-cost line this unit
  continues (§ Store process cost).
- `storage-native-windows-bulk-transport`: keeps push capacity; boundary under phase 4.
- `review-orchestration-right-sizing`: may change the review readers phase 3 decides; re-checked before tasks.
- `test-suite-contention-hardening`: holds limits until this unit's re-measure (`13ac8a2e`); fixture reuse for the
  timed-out files is this unit's phase 6.
- `ci-cross-platform-hardening`: takes the timeouts outside Git cost; plans after this draft.
- `cutover-tracked-state-removal`: changes `lib/git/index.ts`, `object-id.ts`, `foreign-artifact-detection.ts`, and
  `worktree-marker.ts`, not the process seam; build after it lands or re-derive.

## Inbound dispositions

| Entry      | Outcome                     | Folded into                                                      | Reason                          |
| ---------- | --------------------------- | ---------------------------------------------------------------- | ------------------------------- |
| `190c857a` | fold                        | Earlier evidence; phase 2                                        | own-work coverage               |
| `49384a59` | fold (Git rereads)          | Earlier evidence; phases 1, 2, 3, 5                              | own-work coverage               |
| `49384a59` | errand (Node-side stretch)  | personal § Errand `50a0ab56`                                     | not Git process cost            |
| `7e639611` | fold                        | Phase 1; success measures (two record counts)                    | own-work coverage               |
| `3bf958d7` | fold                        | Phase 6                                                          | own-work coverage               |

## Continuity

- **Resolved:**
    - Scope is Git process cost across six phases, with the store boundary settled (Owner, 2026-12-07, 10:33 am CT,
      with `project-manager.ARC`'s changes on order, write-path correctness, per-reader freshness, scope opening,
      measures, the other timeouts, and the fold).
    - `Class` is `Heavy`; priority `P1`; the slug stays `git-read-reuse`.
    - Nothing is remembered across commands, and no cache exists only in tests.
    - Phase 2 fixes the hot readers first, with the seam memo behind the registered 10% trigger; only the bare
      full-object-ID verify is replaced locally (Owner, 2026-12-07, 10:50 am CT).
    - Phases 4–5 stay at their measured reach; the migration's recovery redesign is declined; test-side fixture
      reuse is phase 6, with `3bf958d7` routed into this unit's inbound list (same approval).
    - Phase 1 reads through explicit captures: one `list` per record loop and a batched `lookup` for the alias loop;
      targets and predictions accepted (Owner, 2026-12-07, 11:07 am CT).
- **Open (spec grounding, not design):**
    1. Phase 3's per-reader decisions under the settled rule, the review readers after right-sizing's draft.
    2. Phase 4's step boundary map and each reused capture's concurrency argument, under the settled rule.
    3. Phase 5: each unlocked lookup checked against the settled rule (one command's staleness, § 7.4's locked
       re-reads kept fresh); `store-cross-call-sharing`'s disposition.
    4. Phase 6: the withdraw suites' inline setup, line by line.
    5. The `--session-init` fixture baseline at two record counts.
- **Next:** the independent planning review, then the draft's interlock.

---
