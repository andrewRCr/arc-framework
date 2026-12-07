# Draft: Git Read Reuse

- **Origin:** [internal] — minted at the 2026-10-30 housekeep drain from a `USER-INBOX § Work Unit` capture (the
  review-fix continue speed Errand, 2026-10-29) and a retained `§ Errand` capture of the same concern (the
  review-status timeout repair, 2026-10-19). Widened at planning on 2026-12-07 from a memo of repeated Git reads to
  the Git process cost of ARC's commands as a whole, on that day's re-profile.
- **Purpose:** Cut the Git processes ARC starts per command where the starts actually are: the ref store's per-item
  reads, repeated immutable reads in a handful of hot readers, repeated mutable reads with a once-per-command answer,
  the store's per-blob writes and repeated captures in migration, and configuration lookups repeated across store calls.
  Windows pays 35–80 ms per start, so the same work that slows every session start times out the suite there.
- **Class:** `Heavy` (derivation: the read scope, what is safe to remember, each reader's freshness, and the write
  path's recovery must be designed; composed from existing store and process-seam patterns, not invented).
- **Readiness:** maturing. Direction approved 2026-12-07 (Owner, 10:33 am CT, with `project-manager.ARC`'s eight
  changes). A re-cut of the same traces later that day corrected two lever sizes (phases 2 and 4); the revisions those
  corrections propose are marked below and wait on the Owner.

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
phases 4–5 cut the store suites' cost and the store's cross-call repeats. If the readiness gate splits phases 4–5 into
their own member, that member builds alongside phases 1–3, not after them, and carries a date from the split.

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
  public `lookup` takes no `asOf`. Which surface the loops use is open (§ Alternatives); the phase composes the
  substrate through the public `Store` contract, so the in-repository backend answers the same contract, and any
  contract change is recorded in `cohort-state-storage.md` § Shared contracts.
- Other per-item store callers found by the same stack attribution (the review-status path's 1,838 listings) are
  mapped at spec grounding and take the same treatment where they read without writing in between.

### Phase 2 — repeated immutable reads

_Approved direction:_ a memo at the Git execution seam for one command. _Proposed revision (pending the Owner):_ the
re-cut shows eight readers hold 93% of the removable repeats in `pre-publication-delta`, so the design-proportionality
check returns `revise`: the least elaborate design that meets the goal fixes those readers first, and the seam memo is
added only if the per-command re-measure after them shows a cross-reader tail worth a shared mechanism.

- _Reader fixes:_ each hot reader stops repeating its own reads (52% of the repeats); readers that repeat each other's
  reads share one answer. The contribution proofs (`verifyCoordinate`, `readContributionCoordinate`) run the same
  coordinate reads and share one proof. `RepositoryGitCommonStatePublisher` resolves its common directory once per
  publisher, as `b04dc82ed` did for another publisher. Bare `rev-parse --verify <full-oid>` calls are replaced by local
  validation of the object ID format, since Git answers them without reading the object database; that keeps today's
  behavior, and a reader that meant an existence check is a defect to surface, not to preserve silently.
- _The seam memo, if the tail warrants it:_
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

_Reach (re-cut):_ blob writes are 4.5% of the top store-suite file's starts and repeated captures with no write
between them about 7%, so this phase reaches roughly a tenth of that file's starts, and phase 5 another tenth. The
rest is per-step durability work (`update-ref` per step, a capture per step, tree and commit writes) that batching
within a step cannot remove. _Proposed revision (pending the Owner):_ phases 4–5 stay in scope at that size, and the
store-suite timeouts beyond their reach are named as a separate question: fewer migration steps per case is a change
to the migration's recovery design, and fewer migration runs per test is test design. Neither is decided here.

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
- This continues the storage cohort's store-process-cost line (`cohort-state-storage.md` § Store process cost:
  `store-operation-git-access` shipped the per-call scope and left sharing across calls as a follow-on).
  `store-cross-call-sharing`'s own record is disposed of as a lifecycle step once the fold settles.

## Alternatives

- **The per-item store loops:**
    - _`lookup` accepting `asOf`, as `read` and `list` do:_ removes the listings and keeps one contract shape for
      reading at a captured state, but each snapshot lookup still reads the saved manifest and its objects, so a
      loop of lookups still starts processes per item unless the reads share one view.
    - _A batched lookup over many inputs:_ one capture for the whole loop; a second contract shape for the same rule.
    - _Callers building their own index from one `list`:_ no contract change, but each caller re-implements the
      lookup rules `lookupCapturedRefTrees` already owns.
    - _Revalidation through a change query restricted to the acquired records:_ the contract's own freshness surface
      for "did these records change"; its process cost is unmeasured.
- **Repeated immutable reads:**
    - _Reader fixes at the hot readers (proposed lead):_ no new mechanism; eight readers hold 93% of the measured
      repeats; repeats recur when new readers are added.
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

- No change to stored formats, record encoding, or ref topology. Public `Store` contract changes are limited to what
  phases 1 and 5 settle, each recorded in `cohort-state-storage.md` § Shared contracts.
- No push transport or command-line capacity work (`storage-native-windows-bulk-transport`).
- No change to the migration's step boundaries or recovery design; no raised test time limit; no fixture snapshots,
  which are test-side reuse (`3bf958d7`) and touch the 2–3% of store-suite starts test code makes itself.
- No process-wide or persisted cache; nothing is remembered beyond one command.
- The 54 nightly timeouts in files where Git cost is not the evident cause go to `ci-cross-platform-hardening`'s
  cause triage, not to this unit or to `test-suite-contention-hardening`'s limits.

## Success measures

Baselines from 2026-12-07 at `main` `00c64171` on Linux. Targets are set once starts are tagged per command; the
figures here are the measured upper bounds, not commitments.

- `arc status --session-init`: 1,625 starts on this repository; on a fixture, the count stays flat between two record
  counts.
- Hosted Windows `--session-init` wall time, the time people feel: baseline to take before building.
- `pre-publication-delta.test.ts`: 12,167 starts, median about 520 per case; `review-status-base-movement.test.ts`:
  31,364, median about 500, its lifecycle case 7,561; the `delivery-position` review-fix case: 5,329.
- Store suites: `store-ref-follow-copy-handoff.test.ts` 17,523 starts, median 716 per case;
  `store-ref-copy-journal-exits.test.ts` 12,798.
- The nightly hosted Windows run: the store-suite and handler-file timeouts (229 of 283 in run `47789551373`) measured
  again with no case limit raised; then `13ac8a2e`'s re-measure. Whether phases 4–5 clear the store-suite share is
  the open question their reach raises.
- Correctness: a concurrent-write test for each phase 3 freshness decision; an interruption test for each phase 4
  batched write.

## Boundary fit

`stays one WU`, provisionally: one concern, Git process cost, with the design not yet stable enough for real cuts.
Phases 4–5 change separate store subsystems (the migration write path, cross-call configuration sharing) and are
independently deliverable, so the readiness gate re-reads the boundary; a cut there builds alongside phases 1–3 and is
dated at the split. Size heads-up: five phases may forecast a spec near the project's 1,500-line mark, which returns
the boundary decision to the Owner.

## Neighbors

- `store-cross-call-sharing`: folded in by phase 5; its record is disposed of once the fold settles.
- `cohort-state-storage.md`: owns the storage contract (§ Shared contracts) and the store-process-cost line this unit
  continues (§ Store process cost).
- `storage-native-windows-bulk-transport`: keeps push capacity; boundary under phase 4.
- `review-orchestration-right-sizing`: may change the review readers phase 3 decides; re-checked before tasks.
- `test-suite-contention-hardening`: holds limits until this unit's re-measure (`13ac8a2e`).
- `ci-cross-platform-hardening`: takes the timeouts outside Git cost; plans after this draft.
- `cutover-tracked-state-removal`: changes `lib/git/index.ts`, `object-id.ts`, `foreign-artifact-detection.ts`, and
  `worktree-marker.ts`, not the process seam; build after it lands or re-derive.

## Continuity

- **Resolved:**
    - Scope is Git process cost across five phases, with the store boundary settled (Owner, 2026-12-07, 10:33 am CT,
      with `project-manager.ARC`'s changes on order, write-path correctness, per-reader freshness, scope opening,
      measures, the other timeouts, and the fold).
    - `Class` is `Heavy`; priority `P1`.
    - Nothing is remembered across commands, and no cache exists only in tests.
- **Open:**
    1. Phase 2's revision: reader fixes first, with the seam memo conditional on a measured cross-reader tail.
    2. Phase 4's reach: keep phases 4–5 at about a fifth of the store-suite starts, and decide where the store-suite
       timeouts beyond that go.
    3. Phase 1's surface: `lookup` at a captured state, a batched lookup, caller-built indexes, or a restricted change
       query for revalidation.
    4. Phase 3's per-reader decisions, the review readers after right-sizing's draft.
    5. Phase 4's step boundary map and each reused capture's concurrency argument.
    6. Phase 5's fold: which shape, configuration-change detection, and `store-cross-call-sharing`'s disposition.
    7. Per-command measurement and targets; Windows baselines.
    8. Whether the slug should name the wider scope.
- **Next:** settle open items 1–2 with the Owner and `project-manager.ARC`; tag starts per command and re-measure;
  attribute the review-status path's per-item listings; read `spec-store-operation-git-access.md` §§ 3.3, 5, and 7
  for phase 5.

---
