# Notes: Cutover Decompose Removal

## Contents

- **Basis:** [Prerequisite evidence pointers](#prerequisite-evidence-pointers)
- **Deletion inventory:** [Inventory at the planning basis](#inventory-at-the-planning-basis) —
  [callers removed first](#callers-removed-first), [deleted modules](#deleted-modules-by-batch),
  [cut-downs](#cut-down-not-deleted), [shared residue](#shared-residue-that-stays), [tests](#tests),
  [references outside the import graph](#references-outside-the-import-graph), [build order](#build-order)
- **Cohort closeout:** [the section's form and the close procedure](#cohort-closeout), [close results](#close-results)
- **Planning review:** [Task-list review](#task-list-review) — [pass 1](#pass-1-of-2-2026-12-04),
  [pass 2](#pass-2-of-2-2026-12-07-limit-reached), [pass 3](#pass-3-over-the-cap-2026-12-07)
- **Activation:** [Activation dispositions](#activation-dispositions)

## Prerequisite evidence pointers

| Contract in the specification                                                       | Evidence location                                                               |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Default store selects off-branch state.                                             | Task 3.3 - `tasks-cutover-flip.md`; `createStore` and `handleDecompose`.        |
| Surviving test callers use the ref backend or identify their old-substrate subject. | Tasks 3.4.b and 3.6 - `tasks-cutover-flip.md`; classified fixtures and callers. |
| Help describes store decomposition.                                                 | Task 4.2.c - `tasks-cutover-flip.md`; the `arc decompose` option descriptions.  |
| A representative cut passed on a flipped repository copy.                           | Task 6.4.e - `tasks-cutover-flip.md`; § 9.9 of `spec-cutover-flip.md`.          |

The workflow rewrite is recorded under Task 5.7 - `tasks-cutover-flip.md`. Shared deletion coordination is in
`cohort-storage-cutover.md` § Coordination; the exposed-option boundary is also recorded in
`spec-cutover-tracked-state-removal.md` § Non-Goals and § 1.

All four held at the planning basis: the flip's Tasks 3.3, 3.6, 4.2.c and 6.4.e are closed, and its Stage 2 cut
retired `operational-state-docs` into three members with no repair.

The build head is `0d27cf9018`, which merges `main` at `3803f2b580`, the tracked-state removal's landing (#1461). All
four still hold there: `selectStore` composes the ref backend unless `ARC_IN_REPO_STORE` is set; the unit, integration
and E2E setups clear that override, and a test whose subject is the in-repo implementation sets it through
`useInRepoStore`; `arc decompose --help` describes the store's preflight, execute, extract, finish, revise, discard and
apply; and the flip's Task 6.4.e records the representative cut, its execute half 8.4 s, applied after approval with
no repair.

The release condition is the product-renaming sweep's start. `naming-conventions` carries the sweep's dependency on this
change and was in task generation at the planning basis. Task 1.1 asks the Owner to confirm it before any code change,
with `arc status naming-conventions --fetch` as supporting evidence: that status reads the local store whatever the
pull's outcome (`handleStoreLifecycleStatus`), so no read here proves the sweep has not started elsewhere. If it has
started, this change waits until after the sweep's deadline and the Owner decides whether to drop that dependency. After
that the Owner holds the order, when the sweep starts and when this change's merge is approved: store activation
(`runStoreActivate`) does not refuse on an open dependency, so nothing in the code keeps the sweep from starting first.
At the build head the status showed the sweep in planning, not activated, and the Owner confirmed it had not started
(2026-12-08, 8:04 am CT).

## Inventory at the planning basis

Taken at `main` `0d8d09d32d`, after the flip landed (#1410), and repeated at the build head `0d27cf9018`. A one-off
import graph of `src/` and `__tests__/`, rooted at `src/cli.ts` and the script entry points, found what no production
root reaches once the callers below are gone; a search for string references (mocks, suite lists, source reads,
configuration) ran beside it. At the build head the deletion set, its batches, the survivor exports and each test's
step are unchanged; the differences the tracked-state removal made are stated where they fall below.

### Callers removed first

- `handleDecompose`'s repository-backed arm (`handlers/decompose.ts`): everything after the `usesOffBranchState`
  branch, with `inRepoDecomposeDispatchRefusal`, `emitV3DecomposeRefusal` and `v3DecomposeInvocation`; the
  tracked-state removal already took `readAdvanceBaseMap` and `v3DecomposeEmissionMode` with the exposed options. The
  schema parse and the project-root check before the branch stay, as do the input schema, its option mapping and the
  routing exports; the exposed-option removal owns them.
- Teardown (`verbs/teardown.ts`): the `isDecomposeCandidateBranch` check in `runBranchTeardown` and
  `tryCleanupDecomposeCandidate`, which calls `cleanupGitOwnedDecomposeCandidate`, with
  `BranchTeardownParams.protection`, which only it read. `handleTeardown` sends `arc teardown --branch` to
  `runBranchTeardown`, which reaches the check under every store; only `runTeardown` returns early to store teardown
  (`runStoreTeardown`). Afterwards a `chore/decompose-*` branch takes ordinary branch teardown
  (`teardownBranchProjection`), as any branch does.
- In-flight derivation (`git/in-flight-derivation.ts`): `deriveOwnedDecompositionCandidateBranches`, which filters
  marked branches by `isDecomposeCandidateBranch`, and what reads its set: the prepared-entries filter, the residue
  filter's condition on residue with no record or meta, and the branch-warnings filter. The residue filter's other
  condition, which drops residue for a branch that already has an entry, stays. Removing only the prefix filter would
  leave the marker lookup suppressing every marked branch. Afterwards a `chore/decompose-*` branch is an ordinary branch
  to both.

The tracked-state removal took the exposed options' share: `--advance-base` and a map given to `--finish`, their
input-schema fields and option mapping, `"advanceBase"` in `DECOMPOSE_MODE_KEYS`, and the store arm's refusals of them
are gone at the build head. Only the renderer's `v3DecomposeAdvanceBaseArgv` and `renderV3DecomposeAdvanceBaseCommand`
remain, which Task 3.1 removes.

### Deleted modules, by batch

All in `lib/work-unit/`. A batch deletes a module only when every module importing it is deleted in an earlier batch or
the same one. The batches follow each module's level in the deletion set's import graph, the longest chain of deleted
importers above it: batch 2.1 holds levels 0 to 2, batch 2.2 levels 3 to 7 and batch 2.3 levels 8 to 10. The set's one
import cycle (`decompose-v3-operation`, `decompose-v3-refusal`, `decompose-v3-materializer`,
`decompose-v3-result-report`, `decompose-result-occupation`) lies inside batch 2.3.

- **Batch 2.1** (13 modules, 5,748 lines): `git-decompose-transition-base-advancement`, `git-decompose-v3-finish`,
  `git-decompose-v3-operation`, `git-decompose-v3-retirement-delta`, `git-owned-decompose-candidate-cleanup`,
  `decompose-v3-execution-preflight`, `decompose-v3-finish`, `decompose-v3-refresh`,
  `git-decompose-v3-destination-validation`, `git-decompose-v3-operation-io`, `git-decompose-v3-repository-plan`,
  `decompose-v3-finish-operation`, `git-decompose-v3-preflight`.
- **Batch 2.2** (9 modules, 3,767 lines): `decompose-v3-thinning`, `decompose-v3-repository-plan`,
  `decompose-v3-repository-projections`, `decompose-v3-retirement-delta`, `decompose-v3-conservation`,
  `decompose-v3-repository-tree`, `decompose-sweep`, `decompose-v3-plan-composer`, `decompose-v3-preflight`.
- **Batch 2.3** (9 modules, 3,156 lines): `decompose-v3-operation`, `decompose-v3-materializer`,
  `decompose-v3-result-report`, `decompose-v3-topology`, `decompose-v3-refusal`, `decompose-result-occupation`,
  `decompose-transition-record`, `decompose-v3-finish-remedies`, `decompose-v3-remedy-definitions`; with
  `decompose-candidate.ts` and both cut-downs below. `decompose-v3-plan.ts` imports `decompose-v3-refusal`, so its
  cut-down lands with that deletion.

Total: 31 modules, 12,671 lines. Six are already unreachable from a production root at the build head:
`git-decompose-v3-retirement-delta.ts`, and the five whose only caller was an exposed option the tracked-state removal
deleted (`git-decompose-transition-base-advancement`, `git-decompose-v3-finish`, `decompose-v3-finish`,
`decompose-v3-refresh`, `git-decompose-v3-destination-validation`). Their batches are unchanged.

### Cut down, not deleted

- `decompose-v3-plan.ts` keeps `V3PlanCanonicalPathState`, `V3PlanObservedPathState` and the schemas they are inferred
  from. Readers: `planning-artifact-tuple.ts` and `validated-graduation-transaction.ts` (graduation's in-repo arm, which
  the in-repo removal deletes); `stateMatches` reads the first until Task 3.1 removes it.
- `decompose-v3-schema.ts` keeps `V3DecomposeMachine` and the declarations it is inferred from, as written (narrowing
  them to the machine's fields would be a refactor), read by the same two graduation modules.
  `registerDecomposeSchemas` and its call in `production-schema-registry.ts` go, so `arc schema list` stops showing
  `decompose-cut-map 3`; the store's map stays registered as `cut-map 4` (`registerCutMapSchemas`).
- `decompose-candidate.ts`: `decomposeCandidateWorktreeToken` loses its last caller in batch 2.1
  (`git-decompose-v3-operation-io.ts`) and `decomposeCandidateBranch` its last in batch 2.3
  (`decompose-result-occupation.ts`, `decompose-v3-refusal.ts`). `isDecomposeCandidateBranch` loses its last callers in
  Task 1.3: the tracked-state removal deleted `scripts/cutover-window/`, so the module goes whole in batch 2.3.
- Survivor exports that leave: exactly the list in spec Decision 4, and no others. A live caller is production code
  outside the export's module; a test, or a use inside the module, does not keep an export. Each listed export has
  none once the deletion lands, and a check of every export of each surviving module the deleted code or the edited
  callers import, for a remaining production import outside its module, found no other left without one. Exports that
  were already unused and are not listed stay, such as `GitTreeEntry` and `V3DecomposeContentScanResult`, return types
  of retained functions.
    - `decompose-content.ts`: `resolveV3DecomposeSourceUnit`, with the source-reference schema only it parses and
      `V3DecomposeSourceReference`; `v3SourceId`, whose other caller, the old decoder in `decompose-v3-schema.ts`,
      leaves in batch 2.3; and the export of `V3DecomposeContentLocator`, whose declaration the scanner in the module
      keeps using.
    - `decompose-command-renderer.ts`: the six mode argv builders, whose last caller is `decompose-v3-refusal.ts`;
      `renderV3DecomposePreflightCommand`, `renderV3DecomposeExecuteCommand`, `renderV3DecomposeExtractCommand` and
      `renderV3DecomposeAdvanceBaseCommand`, which already had no production caller; and the export of
      `renderV3DecomposeCommandArgument`, used only inside the module, whose declaration `renderV3DecomposeArgv` keeps
      calling.
    - `lib/io-context.ts`: `readGitObjectBytes`, called only by the removed arm.
    - `git-decomposition-object-readers.ts`: `stateMatches`, called only by its own test, with
      `GitDecompositionObjectReaderDependencies`, which only it takes; and `changedPaths`, which has no caller or test.
      Both lost their last caller when the sealed decomposition apparatus retired (2026-08-07). The module's other
      readers stay for delivery.
    - `lib/store/pre-flip-steps.ts`: `decomposeRevisionStep` and `decomposeDiscardStep`, removed with the arm.
    - `lib/git/remote-ref-reader.ts`: `readLiveRemoteBranchTip`, `LiveRemoteBranchTipResult` and
      `ReadLiveRemoteBranchTipOptions`; `work-unit-slug.ts`: `completedWorkUnitMetaSlug`.

### Shared residue that stays

Each keeps live callers outside the old machine at the basis, so only the old machine's imports of it go: the
transition-record cluster (`git-transition-record-enumeration.ts`, `terminal-transition-record-writer.ts`,
`transition-record-store.ts`, read by lifecycle, reconcile, status, user, rename, abandon, delivery and the in-repo
store), `transition-overlay.ts`, `artifactMatcher` and `pruneEmptyBacklogSource` (`mutators/relocate-artifacts.ts`),
`resolveProjectReadinessViewInput`, `deriveInFlight` with the meta-at-ref readers, and `ProtectionMode` (teardown's
other parameter types and two session-init sweeps).

The worktree marker's `decompositionCandidate` field (`worktree-marker.ts`) has had no production writer since the
sealed decomposition apparatus retired (2026-08-07), and none of this change's callers reads it. It stays, as the
already-unused exports do.

### Tests

Each test edit goes with the step that breaks it: the step that deletes a module the test imports or reads, or removes
the behavior an assertion drives. A file whose every subject this change deletes goes whole at the first step that
breaks it. A file with any surviving subject changes step by step: its imports, mocks and cases go with the steps that
break them, and a case goes only when everything it asserts is deleted behavior; an assertion of surviving behavior
stays, adapted, or moves into a surviving suite. The lists below are the planning basis's reading of each file, read
again at the build head; before a file or case goes, its step reads it for an assertion of surviving behavior.

- **Task 1.2:**
    - `unit/handlers/decompose-dispatch.test.ts`: its refusal cases and remedy imports give way to a case showing a
      validated request on a store without off-branch state reaching `runStoreDecomposeCommand`.
    - `unit/lib/store/pre-flip-steps.test.ts`: the two remedy cases.
    - `unit/decompose-preflight-handler.test.ts`: keeps the missing-preflight-authority and project-root refusal
      cases, which return before the store is chosen; loses the starter-map case, the selected-mode refusal cases (the
      configuration read is in the arm) with their `v3DecomposeRemedy` import, and the `git-decompose-v3-preflight`
      mock.
    - `unit/handlers/lifecycle-verbs.test.ts`: the arm's cases and module mocks.
    - `e2e/decompose-dormant.e2e.test.ts`: the refusal cases, keeping its help case; `e2e/lifecycle-exit.e2e.test.ts`:
      the decomposition fixture case, whose `arc start` provisioning assertions reach only the in-repo store's start,
      which the in-repo removal deletes; `integration/schema-command/work-unit-provisioning.test.ts` covers the shared
      reconciler's provisioning of a spawned checkout.
    - Whole: `e2e/decompose-command-modes.e2e.test.ts` and
      `integration/schema-command/decomposition-provisioning.test.ts`, which drive the arm through the CLI. The
      extraction case's check that `arc teardown` refuses a kept origin with "retirement evidence is missing" is
      asserted by three teardown cases in `e2e/lifecycle-exit.e2e.test.ts` and by
      `unit/work-unit/retirement-authority.test.ts`, so it leaves with the file.
- **Task 1.3:**
    - `integration/teardown.test.ts`: both candidate cases stay, retitled without the candidate and without the
      `protection` argument, on ordinary branch teardown: the staged-content case expects a refusal that keeps the
      staged file and the branch, and the unique-commit case still asserts that the unmerged branch survives.
    - `e2e/teardown.e2e.test.ts`: the self-disposition case on a `chore/decompose-*` branch stays, retitled without the
      candidate, as coverage of `arc teardown --branch`; its clean remove-mode run now takes ordinary branch teardown.
    - `unit/git/in-flight-derivation.test.ts`: the two cases on a validated decomposition candidate expect what the
      ordinary twin case, "does not suppress same-namespace evidence", expects for the same inputs.
- **Batch 2.1:**
    - Whole: `integration/decompose-v3-preflight-read-only.test.ts`, `integration/decompose-v3-repository-plan.test.ts`
      with `fixtures/decompose-v3-archive/`, `integration/work-unit/git-decompose-v3-operation-io.test.ts`,
      `integration/work-unit/git-owned-decompose-candidate-cleanup.test.ts`, and in `unit/work-unit/`:
      `decompose-v3-execution-preflight`, `decompose-v3-finish-operation`, `decompose-v3-finish`,
      `decompose-v3-refresh`, `decompose-v3-refusal`, `decompose-v3-refusal-source-totality` (it reads batch 2.1
      modules' source), `decompose-v3-thinning`, `git-decompose-v3-finish`, `git-decompose-v3-preflight`,
      `git-decompose-v3-retirement-delta`.
    - `integration/decompose-v3-repository-plan.test.ts`'s byte-input case moves into
      `integration/raw-git-files.test.ts`, over that suite's temporary repository, before the suite goes: it compares
      the shared Git executor's (`createSpawnRawGitExec`) result for in-memory input with the hash of the same bytes.
      Its archive case also checks that the content scanner's units reassemble a real task list byte for byte;
      `unit/work-unit/decompose-content.test.ts` asserts that property, so the case leaves with the suite.
    - `unit/status/in-repo-render-identity.test.ts`: the decomposition render leaves its golden comparison and
      `fixtures/status/in-repo-render-identity.json`; the tracked render reads the staged files through a test-local
      file system in place of the repository-tree helper; the other expected outputs stay.
    - `integration/eslint-architecture-rows.test.ts` and `unit/eslint-architecture-config.test.ts`: the
      base-advancement rule's rows.
- **Batch 2.2:**
    - Whole: `integration/work-unit/decompose-v3-repository-plan.test.ts`, and in `unit/work-unit/`: `decompose-sweep`,
      `decompose-v3-conservation`, `decompose-v3-plan-composer`, `decompose-v3-preflight`,
      `decompose-v3-repository-tree`, `decompose-v3-retirement-delta`.
    - `unit/vitest-controller-logic.test.ts`: the `work-unit/decompose-v3-repository-plan` row.
- **Batch 2.3:**
    - Whole: `integration/work-unit/decompose-v3-topology.test.ts`, and in `unit/work-unit/`:
      `decompose-result-occupation`, `decompose-transition-record`, `decompose-v3-materializer`,
      `decompose-v3-operation`, `decompose-v3-result-report`; `fixtures/decompose-v3.ts`, whose last users these are.
    - `unit/work-unit/decompose-v3-plan.test.ts` and `decompose-v3-schema.test.ts` test the deleted builders and
      decoders and go unless a case covers a retained type. Read at the build head, the schema suite holds the only
      assertion that the shared locator schema (`V3DecomposeLocatorSchema`, which the store's `CutLocatorSchema`
      extends) refuses ancestry at or below the section's level or out of order, made through `v3SourceId`; it moves
      to `unit/work-unit/decompose-content.test.ts` against the schema itself. The suite's other `v3SourceId` cases,
      its extra-operand refusal and pinned digest, leave with it: once this batch lands the function has no live
      caller, and Task 3.1 removes it.
    - `unit/lib/store/kinds/cohort/fanout-writer.test.ts` builds its input without `planV3DecomposeTopology` and keeps
      the writer's assertions; `unit/work-unit/decompose-content.test.ts` imports `v3SourceId` from
      `decompose-content.ts`; `unit/lib/decompose/cut-map-decode.test.ts` drops its comparison with the old decoder.
    - `integration/work-unit/decompose-v3-topology.test.ts`'s assertion that both copies of `assess-boundary-fit.md`
      require `cohort`, `subcohort` or `at-cap` for a multi-member cut moves into
      `integration/work-unit/decompose-v3-authority-boundary.test.ts` before the suite goes.
    - `integration/review-gate-workflows.test.ts`: the registry assertions drop `registerDecomposeSchemas` and check
      the surviving registration chain.
    - The schema listings drop `decompose-cut-map`: `unit/kernel/decompose-projection.test.ts` (with its
      `V3DecomposeCutMapSchema` use), `unit/kernel/authored-metadata.test.ts`, `unit/layout/record-addresses.test.ts`,
      `e2e/schema.e2e.test.ts`, `helpers/production-schema-ids.ts`.
    - `unit/vitest-controller-logic.test.ts`: the `work-unit/decompose-v3-topology` row.
- **Task 3.1:** `unit/work-unit/decompose-content.test.ts`'s cases on `resolveV3DecomposeSourceUnit`, while its
  hierarchy-movement case stays, comparing the scanned locators directly in place of `v3SourceId`;
  `unit/io-context.test.ts`'s `readGitObjectBytes` case and that entry in `unit/handlers/lifecycle-verbs.test.ts`'s
  `io-context` mock; the `readLiveRemoteBranchTip` cases in `unit/git/remote-ref-reader.test.ts`; the
  `completedWorkUnitMetaSlug` cases in `unit/work-unit/completed-index.test.ts`; the `stateMatches` cases in
  `unit/work-unit/git-decomposition-object-readers.test.ts`.

At the planning basis these steps touch about 58 test files of some 31,500 lines; 31 of them, about 18,600 lines, are
deleted whole.

The surviving decomposition suites run at the merge deadline: at the planning basis, 47 surviving integration and E2E
suites mention decomposition, among them the store suites. Task 3.2 therefore runs the integration, store and E2E tiers
whole rather than a list of them.

### References outside the import graph

- `eslint.config.js`: the per-file rule for `git-decompose-transition-base-advancement.ts`, with its rows in
  `integration/eslint-architecture-rows.test.ts` and `unit/eslint-architecture-config.test.ts` (batch 2.1).
- `src/lib/local-vitest-runner.ts`'s `ARC_CONTRACT_SUITES` names `work-unit/decompose-v3-repository-plan` (batch 2.2)
  and `work-unit/decompose-v3-topology` (batch 2.3); `unit/vitest-controller-logic.test.ts` asserts the list.
  `work-unit/decompose-v3-authority-boundary` stays: it checks method and workflow sync.
- `integration/review-gate-workflows.test.ts` reads `production-schema-registry.ts` as text and asserts
  `registerDecomposeSchemas` and the registration chain. It is an `ARC_CONTRACT_SUITES` member and runs at the commit
  gate through `test:arc-contracts`, so its assertions change with the registration (batch 2.3).
- `helpers/isolated-unit-mock-files.ts` lists every unit test file with a `vi.mock(` call, whatever it mocks, and its
  guard test (`unit/isolated-mock-files.guard.test.ts`) fails when the list drifts: a step that deletes a listed file,
  or removes a listed file's last `vi.mock(` call, updates it.
- `eslint-suppressions.json` holds entries for `handlers/decompose.ts` and most deleted files. ESLint 10.4.1 exits 2 on
  a linted file's unmatched entries, and the commit gate lints changed files, so each task prunes the record in its own
  commit with a whole-project `lint:ts --prune-suppressions`, which also drops entries for deleted files.
- `.arc/reference/supplemental/analysis/analysis-test-suite-cost-baseline.md` names deleted suites as a dated
  measurement and stays as written.

### Build order

The tracked-state removal edits `handlers/decompose.ts`, `handlers/decompose-store.ts`, `decompose-command-routing.ts`,
`decompose-v3-refusal.ts`, `transition-overlay.ts`, `verbs/teardown.ts`, `cli.ts`, `local-vitest-runner.ts`,
`eslint.config.js`, the suppressions, `integration/decompose-v3-repository-plan.test.ts` and other decompose suites,
and deletes `scripts/cutover-window/`. This change builds after it lands (PM, 2026-12-03 9:45 pm CT). The notes removal
builds alongside; whichever of the two lands second regenerates the suppressions. Nothing else in flight touches this
set.

## Cohort closeout

Each cohort record gains one `## Closeout` section in the form the readiness check reads (`validCohortCloseout`):

```markdown
## Closeout

- **Closed:** YYYY-MM-DD
- **Final member:** `<slug>`
- **Member archives:** <where each member's completed record is>
- **Outcome:** <the evidence for each closeout criterion>
- **Follow-up:** <what remains routed, or none>
```

- **Final member** is the cohort's last member to ship, a completed member of the cohort or of its subcohort. This
  change is not a member of either cohort, so it is named as closeout owner in the coordination text, not here.
- **Closeout owner:** `cohort-decompose-core-hardening.md` § Cross-cohort and `cohort-decompose-transform-integrity.md`
  § Retired members each name `storage-cutover` as owning representative rehearsal evidence and closeout; both then say
  `cutover-flip` supplied the rehearsal evidence, Stage 2's cut on run 14's copy, and this change owns the closeout.
- **Follow-up:** in the subcohort's, F16, F17 and F23 from the cutover's formal review, routed to capture `384df645`
  (inbound `eabd48da`).

`arc cohort close <cohort>` alone only previews the close and refuses with a remedy that repeats it by the cohort's ID
with `--yes`; the `--json` result carries that command (`confirmationRequired` builds it, `renderCohort` prints it).
Confirming with it keeps a name rebound between the two calls from redirecting the close. A confirmed close returns the
cohort `closed` with its reference, which must carry the previewed ID, and its completed placement. A close writes only
the placement (`runCohortClose`), so before each close `arc status --json` must report a ready projection with no
`files` or `copies` entry for the cohort document; `readProjectionStatus` lists there any record with a pending,
withheld or refused edit. No command reads back another cohort's stored content (`arc view` shows the projected file
when one exists, `presentStoreArtifact`), so the close checks only the projection: a stored revision it does not flag
goes unchecked, such as an edit it cannot see behind a symbolic link, or another session's save after this session's
closeout save. That gap is accepted (Owner, 2026-12-07). Each close's returned result is the record of it, kept below.

### Close results

- `decompose-core-hardening`, 2026-12-08, 10:37 am CT: confirmed with `arc cohort close
  097379ed-b219-4046-b21c-4f3566db076c --yes`, the ID its preview named. It returned `closed` for that ID, placed in
  `completed` for `2026-q4` at sequence `41` with closeout `a`, and reported its parent `decompose-transform-integrity`
  with no open holders.
- `decompose-transform-integrity`, 2026-12-08, 10:38 am CT: confirmed with `arc cohort close
  fd481d31-1046-4a11-ac6f-d1456b92595c --yes`, the ID its preview named. It returned `closed` for that ID, placed in
  `completed` for `2026-q4` at sequence `42` with closeout `b`, with no parent and no notices.

## Task-list review

Planning review of `tasks-cutover-decompose-removal.md` at generate-tasks' Finalize, with the spec and these notes as
its upstream chain: `Class: Heavy` (cap 2), fold verification on, and the independent pass recommended and accepted
(Owner, 2026-12-04). Each pass is one fresh whole-target reviewer, headless Codex `gpt-6.2-astra` at `xhigh`, and each
fix-check round headless Codex `gpt-6.2-sol` at `xhigh`, on a disposable clone at the planning basis `0d8d09d32d` with
the planning records copied in. The pass rubric is `task-audit` at `full` depth with its source-grounding floor, over
the task list with the spec and these notes as one suite; the rounds use the fix check's four axes. Every runner was
`independent`. The author verified each finding at source before its set went to the Owner. Kept prompts and reports
are in the work unit's scratch `adversarial-review/`, named by content hash, and each pass is recorded with
`arc review adversarial record` once its fix-check rounds settle.

### Pass 1 of 2 (2026-12-04)

- **Returned:** 13 major and 2 minor (F1 to F15), all FIX as local corrections, approved 2026-12-04, 9:26 am CT, with
  F7's live-caller definition and a fix check then pass 2. Two causes recurred: batches grouped by name rather than by
  imports (F1, F5), and a test inventory built only from imports of deleted modules (F2, F3, F4, F6).
- **Also approved:** the doctrine hold, routed to `decomposition-doctrine`'s inbound as `ad6dd2fa`; the ESLint pruning
  capture, personal inbox `3987ccf6`; and removing `stateMatches` in Task 3.1 (2026-12-04, 9:40 am CT).
- **Fix-check rounds 1 to 5:** critical and major findings per look ran 13 → 5 → 2 → 2 → 2 → 0.
    - Round 1, R1 to R5 (5 major), all FIX: the third in-flight filter (R1); the export of
      `renderV3DecomposeCommandArgument` (R2); Task 3.2 runs `test:integration`, a full `test:store` and `test:e2e`
      whole (R3); cohort closes confirm by the previewed ID (R4); a success criterion for the renaming sweep (R5).
    - Round 2, S1 to S3 (2 major, 1 minor), all FIX, each the third look on its cause. Owner decisions (2026-12-07,
      11:37 am CT): the build checks the sweep once, at its start, and the Owner holds the order after that, replacing
      R5's criterion (S1); Decision 4 names the two already-unused exports it reaches, `stateMatches` and
      `changedPaths` (S2). S3 cut the close steps back to confirming by the previewed ID.
    - Round 3, T1 to T3 (2 major, 1 minor), all FIX (2026-12-07, 11:49 am CT): the sweep check reads
      `arc status naming-conventions --fetch` (T1); the success criteria and Task 3.1's Goal follow Decision 4's reach,
      with a spec amendment line (T2); the added behavior claims name `runStoreActivate`, `confirmationRequired` and
      `renderCohort` (T3).
    - Round 4, U1 to U3 (2 major, 1 minor), all FIX, the sweep check and the export rule each at a fifth look. Owner
      decisions (2026-12-07, 11:58 am CT): the Owner confirms at build start that the sweep has not started, with the
      `--fetch` status as supporting evidence (U1); Decision 4 lists every export that leaves a surviving module, and
      no other export leaves (U2). U3 named the actors in these notes' cohort-close claim.
    - Round 5: no findings.
- **Author corrections while grounding:** after pass 1, the preflight-handler suite's selected-mode refusal cases, both
  in-flight-derivation cases, the result-report module in Task 2.3's Goal, `PORTABILITY_SUITES` dropped from
  § References, and the Task 3.1 test cases and mock entry; after round 2, Decision 4's retained-export clause removed
  and the survivor check described as a search for production imports; after round 4, Decision 4's list scoped past
  the two type-only cut-downs, and Task 3.1's Goal reduced to the list.
- **Stop:** none. The rounds converged at round 5, and pass 2 runs under the approval given with pass 1's set.
- **Kept looks:** pass prompt `03410750…` and report `74da6879…`; rounds 1 to 5, prompts `5465226c…`, `f77dca96…`,
  `00eac16a…`, `01f01cd8…`, `3db0bb7b…` and reports `e25610cf…`, `792b790a…`, `11a3cd22…`, `f65452c4…`, `f9247b74…`.

### Pass 2 of 2 (2026-12-07, limit reached)

- **Prior findings supplied:** pass 1's and rounds 1 to 5's findings, approved actions and the author's corrections, as
  context.
- **Returned:** 11 major and 4 minor (P1 to P15), all FIX as local corrections, approved 2026-12-07, 12:38 pm CT, with
  the spec amendment to Decisions 1, 4 and 6 and the first success criterion, a fix check, and the stop at the cap once
  the rounds converge. Three causes had passed three looks: the test inventory (P2, P5, P6, P7, P11), Task 1.3's callers
  (P1, P2, P6) and the cohort-close wording (P9, P10, P14). The fixes settled the test-assignment rule, grounded the
  reach of `arc teardown --branch`, and cut the status claim.
- **Fix-check rounds 1 and 2:** critical and major findings per look ran 11 → 4 → 2.
    - Round 1, V1 to V6 (4 major, 2 minor), all FIX (2026-12-07, 12:52 pm CT): the pre-close check read the stored
      document back (V1); batch 2.1 split the thinning suite (V2); the in-flight cases expect what the ordinary twin
      case expects (V3); the teardown passage cut back (V4); Decision 6's counts and Decision 4's `ProtectionMode`
      wording, with an amendment line (V5, V6).
    - Round 2, W1 and W2 (2 major), both FIX (2026-12-07, 1:04 pm CT): `arc view` shows the projected file, so the
      close went back to the projection-status check, and the Owner accepted its one gap, an edit the projection cannot
      see (W1); a file whose every subject this change deletes goes whole at its first breaking step again, which
      returns the thinning suite to batch 2.1 (W2).
- **Author corrections while grounding:** after pass 2, Task 1.3 points to these notes for ordinary branch teardown,
  Task 1.2 names `@typescript-eslint/no-unused-vars`, and the teardown passage stated candidate cleanup's self-teardown
  exception, which V4 later cut; none after rounds 1 and 2.
- **Stop:** `cap-exhausted`, under the Owner's approval with pass 2's set; round 3 was not run (Owner, 2026-12-07,
  1:04 pm CT). Residual: round 2's repairs, W1's status check with its named gap and W2's rule sentence, had no
  fix-check round; the post-settle re-read covered them.
- **Kept looks:** pass prompt `4e2085e6…`, report `e61e995e…` and its findings `d89f4b9c…`; rounds 1 and 2, prompts
  `7f866cf6…` and `8ccf84e1…`, reports `792d2d7c…` and `ea2bbc3b…`.

### Pass 3, over the cap (2026-12-07)

- **Approved over the cap** (Owner, 2026-12-07, 1:15 pm CT), with ground rules set before it ran: fix a finding that
  changes the kind of work, its correctness or what the build would miss; fix one the step's own gate would catch only
  when it takes a line or two; cut a bookkeeping claim rather than correct it; run a fix-check round only when a fix
  changes a task step; and run no fourth pass if few findings change the work.
- **Prior findings supplied:** every earlier pass's and round's findings with their approved actions, as context.
- **Returned:** 4 major and 3 minor (P3-1 to P3-7), approved 2026-12-07, 1:36 pm CT.
    - Fixed: the shared Git executor's byte-input case moves into `integration/raw-git-files.test.ts` (P3-2); the
      scanner's hierarchy-movement case stays (P3-3); Task 1.1's backend prerequisite reads as the spec does (P3-5);
      `BranchTeardownParams.protection` goes with candidate cleanup (P3-6); Task 4.2 points to run 14's replay (P3-7).
    - Not changed: the in-repo start's provisioning assertions leave with their fixture case (P3-1); another session's
      save before the close joins the accepted gap (P3-4).
    - The test inventory, a cause past three looks, is re-checked at the build head: Task 1.1 reads each listed
      deletion for an assertion of surviving behavior. Decision 6 and these notes round the test counts, with an
      amendment line.
- **Fix-check round 1:** 2 major and 1 minor (X1 to X3), all claims in these notes cut to what the source supports
  (2026-12-07, 2:07 pm CT): the provisioning replacement (X1), the accepted close gap stated in general terms (X2), and
  the byte-input case's uniqueness (X3). No fix changed a task step, so no further round ran. The store start's missing
  installed-CLI provisioning check, which predates this change, went to personal inbox `80e90150`.
- **Author corrections while grounding:** none.
- **Stop:** `owner-accepted`, with no fourth pass (Owner, 2026-12-07, 1:36 pm CT). Residual: round 1's cuts had no
  fix-check round; the post-settle re-read covered them.
- **Kept looks:** pass prompt `6314a9c6…` and report `b94b3319…`; round 1 prompt `36c63a06…` and report `46545e9b…`.

## Activation dispositions

Settled at activation's planning pass (Owner, 2026-12-08, 7:10 am CT). Both entries came from this unit's inbound list
and were already covered by the plan, so neither changed the spec or the task list.

| Entry      | Version               | Outcome                          | Covered by                                                           |
| ---------- | --------------------- | -------------------------------- | -------------------------------------------------------------------- |
| `f45d4d7d` | `v1:472a5e4e87015c9a` | `fold cutover-decompose-removal` | Decision 7; Tasks 4.1 and 4.2; § Cohort closeout                     |
| `eabd48da` | `v1:3b34534d96615663` | `fold cutover-decompose-removal` | Decision 7; Task 4.1 and Phase 4's exit criterion; § Cohort closeout |
