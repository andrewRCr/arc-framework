# Notes: Cutover Decompose Removal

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

## Inventory at the planning basis

Taken at `main` `0d8d09d32d`, after the flip landed (#1410). A one-off import graph of `src/` and `__tests__/`, rooted
at `src/cli.ts` and the script entry points, found what no production root reaches once the callers below are gone; a
search for string references (mocks, suite lists, configuration) ran beside it. Task 1.1 repeats both at the build head
and updates this section in place.

### Callers removed first

- `handleDecompose`'s repository-backed arm (`handlers/decompose.ts`): everything after the `usesOffBranchState`
  branch, with `inRepoDecomposeDispatchRefusal`, `readAdvanceBaseMap`, `emitV3DecomposeRefusal`,
  `v3DecomposeInvocation` and `v3DecomposeEmissionMode`. The input schema, its option mapping and the routing exports
  stay; the exposed-option removal owns them.
- Teardown (`verbs/teardown.ts`): the `isDecomposeCandidateBranch` check and the `cleanupGitOwnedDecomposeCandidate`
  call.
- In-flight derivation (`git/in-flight-derivation.ts`): the `isDecomposeCandidateBranch` filter. Afterwards a
  `chore/decompose-*` branch is an ordinary branch to both.

The tracked-state removal takes the exposed options' share first: `--advance-base` and a map given to `--finish`, their
input-schema fields and option mapping, `"advanceBase"` in `DECOMPOSE_MODE_KEYS`, and the store arm's refusals of them.
Task 1.1 confirms they are gone at the build head; any that remain stay with their option until it goes.

### Deleted modules, by batch

All in `lib/work-unit/`; each batch's modules import only modules in the same or a later batch.

- **Batch 2.1** (13 modules, 5,761 lines): `git-decompose-transition-base-advancement`, `git-decompose-v3-finish`,
  `git-decompose-v3-operation`, `git-decompose-v3-retirement-delta`, `git-owned-decompose-candidate-cleanup`,
  `decompose-v3-execution-preflight`, `decompose-v3-finish`, `decompose-v3-refresh`,
  `git-decompose-v3-destination-validation`, `git-decompose-v3-operation-io`, `git-decompose-v3-repository-plan`,
  `decompose-v3-finish-operation`, `git-decompose-v3-preflight`.
- **Batch 2.2** (12 modules, 4,510 lines): `decompose-v3-thinning`, `decompose-v3-repository-plan`,
  `decompose-v3-repository-projections`, `decompose-v3-retirement-delta`, `decompose-v3-conservation`,
  `decompose-v3-repository-tree`, `decompose-v3-result-report`, `decompose-sweep`, `decompose-v3-materializer`,
  `decompose-v3-plan-composer`, `decompose-v3-preflight`, `decompose-v3-topology`.
- **Batch 2.3** (6 modules, 2,432 lines): `decompose-v3-refusal`, `decompose-v3-finish-remedies`,
  `decompose-v3-operation`, `decompose-result-occupation`, `decompose-transition-record`,
  `decompose-v3-remedy-definitions`.

Total: 31 modules, 12,703 lines. `git-decompose-v3-retirement-delta.ts` was already unreachable before this change.

### Cut down, not deleted

- `decompose-v3-plan.ts` keeps `V3PlanCanonicalPathState`, `V3PlanObservedPathState` and the schemas they are inferred
  from. Readers: `planning-artifact-tuple.ts` and `validated-graduation-transaction.ts` (graduation's in-repo arm, which
  the in-repo removal deletes) and `stateMatches` (`git-decomposition-object-readers.ts`, called only by its own test).
- `decompose-v3-schema.ts` keeps `V3DecomposeMachine` and the declarations it is inferred from, as written (narrowing
  them to the machine's fields would be a refactor), read by the same two graduation modules.
  `registerDecomposeSchemas` and its call in `production-schema-registry.ts` go, so `arc schema list` stops showing
  `decompose-cut-map 3`; the store's map stays registered as `cut-map 4` (`registerCutMapSchemas`).
- `decompose-candidate.ts`: `decomposeCandidateBranch` and `decomposeCandidateWorktreeToken` lose their last callers in
  batch 2.3. `isDecomposeCandidateBranch` keeps one caller at the basis, `scripts/cutover-window/decomposition.ts`,
  which the tracked-state removal deletes; once that has landed the module goes whole.
- Survivor exports left with no caller: `resolveV3DecomposeSourceUnit` and `V3DecomposeContentLocator`
  (`decompose-content.ts`); the six mode argv builders and `renderV3DecomposePreflightCommand`,
  `renderV3DecomposeExecuteCommand`, `renderV3DecomposeExtractCommand` and `renderV3DecomposeAdvanceBaseCommand`
  (`decompose-command-renderer.ts`), keeping `renderV3DecomposeArgv` and the `renderV3DecomposeCommandArgument` it
  calls; `decomposeRevisionStep` and
  `decomposeDiscardStep` (`lib/store/pre-flip-steps.ts`); `readLiveRemoteBranchTip` and its types
  (`lib/git/remote-ref-reader.ts`); `completedWorkUnitMetaSlug` (`work-unit-slug.ts`).

### Shared residue that stays

Each keeps live callers outside the old machine at the basis, so only the old machine's imports of it go: the
transition-record cluster (`git-transition-record-enumeration.ts`, `terminal-transition-record-writer.ts`,
`transition-record-store.ts`, read by lifecycle, reconcile, status, user, rename, abandon, delivery and the in-repo
store), `transition-overlay.ts`, `artifactMatcher` and `pruneEmptyBacklogSource` (`mutators/relocate-artifacts.ts`),
`resolveProjectReadinessViewInput`, `deriveInFlight` with the meta-at-ref readers, and `ProtectionMode` (the plan
handler and two session-init sweeps).

### Tests

Suites whose only subject is deleted behavior go with the batch that deletes their subject; each imports a module of
that batch or names it. Mixed suites lose only the cases on deleted behavior:

- Task 1.2: the arm's cases and module mocks in `unit/handlers/lifecycle-verbs.test.ts`; the refusal cases in
  `e2e/decompose-dormant.e2e.test.ts`, keeping its help case; the decomposition fixture case in
  `e2e/lifecycle-exit.e2e.test.ts`. `e2e/decompose-command-modes.e2e.test.ts` and
  `unit/decompose-preflight-handler.test.ts` exercise only the arm and go whole.
- Task 1.3: the candidate-branch cases in `integration/teardown.test.ts` and `e2e/teardown.e2e.test.ts`, and any
  in-flight derivation case on that filter.
- Batch 2.1: `unit/status/in-repo-render-identity.test.ts` loses its cases built on the git v3 repository tree;
  `integration/schema-command/decomposition-provisioning.test.ts` drives the deleted command and goes unless a case
  covers surviving provisioning. `fixtures/decompose-v3-archive/` goes with
  `integration/decompose-v3-repository-plan.test.ts`.
- Batch 2.2: `unit/lib/store/kinds/cohort/fanout-writer.test.ts` builds its input without `planV3DecomposeTopology`
  and keeps the writer's assertions.
- Batch 2.3: `unit/work-unit/decompose-v3-plan.test.ts` and `decompose-v3-schema.test.ts` test the deleted builders and
  decoders and go unless a case covers a retained type; `fixtures/decompose-v3.ts` goes with its last user;
  `unit/work-unit/decompose-content.test.ts` imports `v3SourceId` from `decompose-content.ts`;
  `unit/lib/decompose/cut-map-decode.test.ts` drops its comparison with the old decoder; the schema listings
  (`unit/kernel/decompose-projection.test.ts`, `unit/kernel/authored-metadata.test.ts`,
  `unit/layout/record-addresses.test.ts`, `e2e/schema.e2e.test.ts`, `helpers/production-schema-ids.ts`) drop
  `decompose-cut-map`.

About 40 test files, roughly 22,000 lines, nearly all deleted.

### References outside the import graph

- `eslint.config.js`: the per-file rule for `git-decompose-transition-base-advancement.ts`, with its rows in
  `integration/eslint-architecture-rows.test.ts` and `unit/eslint-architecture-config.test.ts` (batch 2.1).
- `src/lib/local-vitest-runner.ts` lists `work-unit/decompose-v3-repository-plan` and `work-unit/decompose-v3-topology`
  among its suites, and `PORTABILITY_SUITES` may name deleted suites; `unit/vitest-controller-logic.test.ts` asserts
  the list (batch 2.2). `work-unit/decompose-v3-authority-boundary` stays: it checks method and workflow sync.
- `eslint-suppressions.json` holds entries for most deleted files; each batch prunes them with a whole-project
  `lint:ts --prune-suppressions`.
- `.arc/reference/supplemental/analysis/analysis-test-suite-cost-baseline.md` names deleted suites as a dated
  measurement and stays as written.

### Build order

The tracked-state removal edits `handlers/decompose.ts`, `handlers/decompose-store.ts`, `decompose-command-routing.ts`,
`decompose-v3-refusal.ts`, `transition-overlay.ts`, `verbs/teardown.ts`, `cli.ts`, `local-vitest-runner.ts`,
`eslint.config.js`, the suppressions, `integration/decompose-v3-repository-plan.test.ts` and other decompose suites,
and deletes `scripts/cutover-window/`. This change builds after it lands (PM, 2026-12-03 9:45 pm CT). The notes removal
builds alongside; whichever of the two lands second regenerates the suppressions. Nothing else in flight touches this
set.

---
