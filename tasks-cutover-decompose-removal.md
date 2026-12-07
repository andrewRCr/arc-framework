# Task List: Cutover Decompose Removal

- **Design:** `spec-cutover-decompose-removal.md`

---

## **Phase 1:** Basis re-check and the old machine's callers

_Purpose:_ Confirm the inventory at the head this change builds on, then remove every live caller of the
repository-backed machine, so the deletions that follow remove only code nothing reaches.

_Mode:_ `replication` through Phase 3 — closes when the recorded inventory is exhausted and batch-verified.

_Design decisions:_ This change builds after the tracked-state removal lands: that change edits the decompose handler,
teardown, the routing module and one old-machine module, and deletes the cutover-window scripts, which hold a caller
this inventory counts. The inventory was taken at `main` `0d8d09d32d`; Task 1.1 re-checks it where the build starts.
Each task prunes the suppression record in its own commit. See `notes-cutover-decompose-removal.md` § Inventory at the
planning basis and § References outside the import graph.

### `[ ]` **1.1 Re-check the inventory and the prerequisites at the build head**

- _Goal:_ The recorded inventory and prerequisites hold at the build head and the release condition still allows the
  build, or each difference is recorded, and any failed or changed prerequisite, any change in what the deletion rule
  keeps or removes, and any change in the release condition has gone to the Owner before code changes.

    - Record the build head in `notes-cutover-decompose-removal.md` and confirm the tracked-state removal has landed
      on it.
    - Before any code change, ask the Owner to confirm the product-renaming sweep has not started implementation,
      showing `arc status naming-conventions --fetch` and any pull warning as supporting evidence. If it has started,
      this change waits until after the sweep's deadline, and that sweep's dependency on it is removed at the Owner's
      call.
    - Repeat the import search from `src/cli.ts` and the script entry points, with the string-reference search, and
      compare the result with that file's § Inventory at the planning basis. Re-derive the batches by § Deleted modules'
      ordering rule and each test's step by § Tests' assignment rule, reading each test file or case listed for deletion
      for an assertion of surviving behavior, and update the sections in place.
    - Re-check the prerequisite contract at the head: `createStore` composes the ref backend unless the in-repo override
      is set, surviving test callers use the ref backend or name an old-substrate subject, `arc decompose --help`
      describes the store's modes, and the flip's records hold the representative cut (Task 6.4.e -
      `tasks-cutover-flip.md`).
    - Stop for the Owner on a prerequisite that fails or has changed, a new live caller of an old-machine module, or a
      module or export the rule now keeps or deletes differently.

### `[ ]` **1.2 Route every `arc decompose` invocation to the store implementation**

- _Goal:_ `handleDecompose` passes every validated invocation inside an ARC project to `runStoreDecomposeCommand`,
  whichever store it composed, and nothing in the command reaches the repository-backed machine.

    - `handlers/decompose.ts`: remove the `usesOffBranchState` branch and the arm after it, with
      `inRepoDecomposeDispatchRefusal`, `readAdvanceBaseMap`, `emitV3DecomposeRefusal`, `v3DecomposeInvocation`,
      `v3DecomposeEmissionMode` and their imports. The input schema, its option mapping and the routing exports stay.
      `DecomposeDispatchRefusal` stays exported for `decompose-store.ts` as a plain type of the same shape:
      `DecomposeDispatchRefusalSchema` loses its last value use with the arm, and `@typescript-eslint/no-unused-vars`
      rejects a value used only as a type.
    - `lib/store/pre-flip-steps.ts`: remove `decomposeRevisionStep` and `decomposeDiscardStep`.
    - `unit/handlers/decompose-dispatch.test.ts` shows a validated request on a store without off-branch state
      reaching `runStoreDecomposeCommand`, in place of its refusal cases.
    - Other tests: `notes-cutover-decompose-removal.md` § Tests, Task 1.2.
    - Prune the suppression record.

### `[ ]` **1.3 Remove the decomposition-candidate callers from teardown and in-flight derivation**

- _Goal:_ Teardown and in-flight derivation treat a `chore/decompose-*` branch as an ordinary branch, with no
  candidate cleanup or suppression left to reach.

    - `verbs/teardown.ts`: the `isDecomposeCandidateBranch` check in `runBranchTeardown`, `tryCleanupDecomposeCandidate`
      with its `cleanupGitOwnedDecomposeCandidate` call, `BranchTeardownParams.protection`, which only that path read,
      with the argument `handlers/lifecycle.ts` passes for it, and any import only that path used.
      `arc teardown --branch` reaches this path under every store, so a marked `chore/decompose-*` branch then takes
      ordinary branch teardown (`notes-cutover-decompose-removal.md` § Callers removed first).
    - `git/in-flight-derivation.ts`: `deriveOwnedDecompositionCandidateBranches`, its call, the entries and warnings
      filters that read its result, and the residue filter's candidate condition, whose same-branch condition stays;
      entries, residue and warnings on such a branch are then reported as on any other.
    - Tests: `notes-cutover-decompose-removal.md` § Tests, Task 1.3.
    - Prune the suppression record.

## **Phase 2:** Delete the repository-backed machine

_Purpose:_ Delete the 31 old-machine modules in three batches. A batch deletes a module only when every module importing
it is already gone or goes in the same batch, so both type checks stay green at every commit; each test edit goes with
the step that breaks it.

### `[ ]` **2.1 Delete the repository command layer**

- _Goal:_ The repository-backed command, finish, preflight and base-advancement modules are gone, and nothing live
  imports them.

    - Modules, suites and mixed-suite cases: `notes-cutover-decompose-removal.md` § Deleted modules and § Tests,
      batch 2.1.
    - `eslint.config.js`: the per-file rule for `git-decompose-transition-base-advancement.ts`, with its rows in the
      two eslint architecture tests.
    - Prune the suppression record.

### `[ ]` **2.2 Delete the repository planning layer**

- _Goal:_ The repository plan, projection, tree, conservation, retirement-delta, thinning, sweep, plan-composer and
  preflight modules are gone, and nothing live imports them.

    - Modules, suites and mixed-suite cases: `notes-cutover-decompose-removal.md` § Deleted modules and § Tests,
      batch 2.2.
    - `src/lib/local-vitest-runner.ts`: drop `work-unit/decompose-v3-repository-plan` from `ARC_CONTRACT_SUITES`,
      with its row in `unit/vitest-controller-logic.test.ts`.
    - Prune the suppression record.

### `[ ]` **2.3 Delete the operation core and cut the type-only modules down**

- _Goal:_ The operation, materializer, result-report, topology, refusal, occupation, transition-record and remedy
  modules are gone with `decompose-candidate.ts`; of `decompose-v3-plan.ts` and `decompose-v3-schema.ts` only the
  types graduation uses remain; and `arc schema list` no longer shows `decompose-cut-map`.

    - `decompose-v3-plan.ts`: keep `V3PlanCanonicalPathState`, `V3PlanObservedPathState` and the schemas they are
      inferred from.
    - `decompose-v3-schema.ts`: keep `V3DecomposeMachine` and the declarations it is inferred from, as written; remove
      `registerDecomposeSchemas` and its call in `production-schema-registry.ts`, with the two registry assertions in
      `integration/review-gate-workflows.test.ts`.
    - Modules, suites and mixed-suite cases: `notes-cutover-decompose-removal.md` § Deleted modules and § Tests,
      batch 2.3, with `decompose-candidate.ts` whole once `scripts/cutover-window/` is gone, or otherwise its exports
      that have no live caller.
    - `src/lib/local-vitest-runner.ts`: drop `work-unit/decompose-v3-topology` from `ARC_CONTRACT_SUITES`, with its
      row in `unit/vitest-controller-logic.test.ts`.
    - Prune the suppression record.

## **Phase 3:** Leftover exports and the inventory's close

_Purpose:_ Remove the exports the deletion left without a caller, then show the inventory is exhausted and the store
implementation still runs end to end.

_Exit criterion:_ Over a disposable ref-store fixture, the built `arc decompose` runs a retirement (preflight, execute,
destination authoring, `--finish` and `--finish --apply`) and an extraction to their approved finish, with no candidate
branch or base advancement; both type checks, `lint:ts` and the surviving decomposition suites pass; and a search finds
no reference to a deleted module or export outside the dated cost analysis.

### `[ ]` **3.1 Remove the exports left without a caller**

- _Goal:_ The exports spec Decision 4 lists are gone from their surviving modules.

    - `decompose-content.ts`: `resolveV3DecomposeSourceUnit` with the source-reference schema only it parses and
      `V3DecomposeSourceReference`, and `v3SourceId`, whose last caller that is; `V3DecomposeContentLocator` loses its
      export and keeps its declaration, which the scanner in the module uses.
    - `decompose-command-renderer.ts`: the six mode argv builders and the four mode `render…Command` functions
      (`notes-cutover-decompose-removal.md` § Cut down, not deleted); `renderV3DecomposeArgv` stays, and
      `renderV3DecomposeCommandArgument` loses its export and keeps its declaration, which `renderV3DecomposeArgv`
      calls.
    - `lib/io-context.ts`: `readGitObjectBytes`, whose only caller was the removed arm.
    - `git-decomposition-object-readers.ts`: `stateMatches`, with `GitDecompositionObjectReaderDependencies`, which only
      it takes, and `changedPaths`.
    - `lib/git/remote-ref-reader.ts`: `readLiveRemoteBranchTip` and its types; `work-unit-slug.ts`:
      `completedWorkUnitMetaSlug`.
    - Their test cases and mock entries: `notes-cutover-decompose-removal.md` § Tests, Task 3.1.
    - Prune the suppression record.

### `[ ]` **3.2 Prove the inventory exhausted and decomposition intact** — validate exit criterion at segment scope

- _Goal:_ The segment's exit criterion is shown by a run of each check it names, recorded with its result.

    - Run `arc check segment`, then `arc check run typecheck typecheck:test lint:ts test:unit --all`, since a segment is
      measured from the branch's upstream (`automaticBase`) and a pushed head selects none of them.
    - Run the test tiers the segment check leaves to the merge gate, which hold the surviving decomposition suites:
      `test:integration`, `test:store` in full (`ARC_STORE_CHECK=full`) and `test:e2e`.
    - Run `packages/arc-framework/__tests__/unit/lib/decompose/`,
      `packages/arc-framework/__tests__/unit/handlers/decompose-store.test.ts` and
      `packages/arc-framework/__tests__/unit/handlers/decompose-dispatch.test.ts` through `test:file`.
    - Run the scenario on a disposable fixture through the built CLI.
    - Repeat the reference search over source, tests and configuration.

## **Phase 4:** Close the decomposition cohorts

_Purpose:_ Record each decomposition cohort's closeout against its unchanged criteria and close both, the subcohort
first.

_Mode:_ `layer` — closes on both cohort records closed with their evidence.

_Exit criterion:_ A close confirmed by the previewed ID has reported each cohort closed and completed, the subcohort
first, with each result recorded in `notes-cutover-decompose-removal.md`; each record carries the `## Closeout` section
the readiness check reads, with its per-criterion evidence and corrected closeout owner, and the subcohort's follow-up
lists F16, F17 and F23 as routed to capture `384df645`.

### `[ ]` **4.1 Close `decompose-core-hardening`**

- _Goal:_ The subcohort's record shows each closeout criterion met by recorded evidence, names this change as its
  closeout owner, and is closed.

    - Evidence: every member shipped or retired; the flip's Stage 2 cut (`operational-state-docs` into three members,
      terminal batch applied after approval, no repair) for preserved content, actionable refusals and an expressive
      cut map; bounded cost recorded out of scope with `decompose-scaling`'s retirement.
    - Add the `## Closeout` section and correct the closeout owner (`notes-cutover-decompose-removal.md` § Cohort
      closeout), with F16, F17 and F23 as the follow-up routed to capture `384df645`.
    - Save, confirm that `arc status --json` reports a ready projection with no `files` or `copies` entry for the cohort
      document, then close it with `arc cohort close decompose-core-hardening`, confirming by the ID its preview names
      (the preview's `--json` result carries the exact command, which `confirmationRequired` builds and `renderCohort`
      prints), and record the result once it names that ID.
    - A criterion the evidence does not meet goes to the Owner instead of closing.

### `[ ]` **4.2 Close `decompose-transform-integrity`**

- _Goal:_ The parent's record shows each closeout criterion met by recorded evidence, including its interrupted-execute
  caveat, names this change as its closeout owner, and is closed.

    - Evidence: every direct and subcohort member shipped or retired; reviewed decomposition as the ordinary default,
      traced at the build head in the shipped `decompose-work-unit.md` (the specification review in step 4 and the
      approval of the distribution in step 5) and its install through `init-recipe.json`; an origin-addressable anchor
      for each completed cut without a scheduler or status record, traced in `lib/decompose/`; the representative cut's
      execute time on run 14's copy for the interrupted-execute caveat (`notes-cutover-flip.md`, Run 14's step 7
      replay).
    - Add the `## Closeout` section and correct the closeout owner (`notes-cutover-decompose-removal.md` § Cohort
      closeout).
    - Save, confirm that `arc status --json` reports a ready projection with no `files` or `copies` entry for the cohort
      document, then close it with `arc cohort close decompose-transform-integrity`, confirming by the ID its preview
      names (the preview's `--json` result carries the exact command, which `confirmationRequired` builds and
      `renderCohort` prints), and record the result once it names that ID.
    - A criterion the evidence does not meet goes to the Owner instead of closing.

## **Phase 5:** Verification

### `[ ]` **5.1 Complete verification** — load and follow `verify-work-unit.md`

---

## Success Criteria

- `[ ]` The recorded inventory is exhausted at the build head: the repository-backed decomposition machine and its dead
  callers are removed, no dangling reference remains, shared residue stays only while a live caller needs it, and the
  exports spec Decision 4 lists are gone from their modules.

- `[ ]` `arc decompose` passes every validated invocation inside an ARC project to the store implementation, and
  `arc schema list` no longer shows `decompose-cut-map`.

- `[ ]` Both type checks pass, and the surviving store-decomposition and shared-helper suites pass.

- `[ ]` A disposable ref-store fixture completes a retirement and an extraction through the built `arc decompose`,
  including preflight, additive creation, destination authoring and approved finish, with no candidate branch or
  base advancement, and the store's preview and apply checks intact.

- `[ ]` Both decomposition cohorts are closed, each record carrying its per-criterion closeout evidence and corrected
  closeout owner, and the subcohort's listing F16, F17 and F23 as routed.

- `[ ]` All quality gates pass (tests, linting, type checking)

- `[ ]` Ready for integration
