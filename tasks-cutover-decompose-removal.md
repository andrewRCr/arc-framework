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
See `notes-cutover-decompose-removal.md` § Inventory at the planning basis.

### `[ ]` **1.1 Re-check the inventory and the prerequisites at the build head**

- _Goal:_ The recorded inventory holds at the build head, or each difference is recorded and any change in what the
  deletion rule keeps or removes has gone to the Owner before code changes.

    - Record the build head in `notes-cutover-decompose-removal.md` and confirm the tracked-state removal has landed
      on it.
    - Repeat the import search from `src/cli.ts` and the script entry points, with the string-reference search, and
      compare the result with that file's § Inventory at the planning basis; update the section in place.
    - Re-check the prerequisite contract at the head: `createStore` composes the ref backend unless the in-repo
      override is set, test callers name their backend, and `arc decompose --help` describes the store's modes.
    - Stop for the Owner on a new live caller of an old-machine module, or a module or export the rule now keeps or
      deletes differently.

### `[ ]` **1.2 Route every `arc decompose` invocation to the store implementation**

- _Goal:_ `handleDecompose` passes every validated invocation to `runStoreDecomposeCommand`, whichever store it
  composed, and nothing in the command reaches the repository-backed machine.

    - `handlers/decompose.ts`: remove the `usesOffBranchState` branch and the arm after it, with
      `inRepoDecomposeDispatchRefusal`, `readAdvanceBaseMap`, `emitV3DecomposeRefusal`, `v3DecomposeInvocation`,
      `v3DecomposeEmissionMode` and their imports. The input schema, its option mapping and the routing exports stay.
    - `lib/store/pre-flip-steps.ts`: remove `decomposeRevisionStep` and `decomposeDiscardStep`.
    - Tests: `notes-cutover-decompose-removal.md` § Tests, Task 1.2.

### `[ ]` **1.3 Remove the decomposition-candidate callers from teardown and in-flight derivation**

- _Goal:_ Teardown and in-flight derivation treat a `chore/decompose-*` branch as an ordinary branch, with no
  candidate cleanup left to reach.

    - `verbs/teardown.ts`: the `isDecomposeCandidateBranch` check, the `cleanupGitOwnedDecomposeCandidate` call, and any
      import only that path used.
    - `git/in-flight-derivation.ts`: the `isDecomposeCandidateBranch` filter.
    - Tests: `notes-cutover-decompose-removal.md` § Tests, Task 1.3.

## **Phase 2:** Delete the repository-backed machine

_Purpose:_ Delete the 31 old-machine modules in three batches, each batch's modules imported only by modules already
gone, so both type checks stay green at every commit; each suite goes with the module that is its only subject.

### `[ ]` **2.1 Delete the repository command layer**

- _Goal:_ The repository-backed command, finish, preflight and base-advancement modules are gone, and nothing live
  imports them.

    - Modules, suites and mixed-suite cases: `notes-cutover-decompose-removal.md` § Deleted modules and § Tests,
      batch 2.1.
    - `eslint.config.js`: the per-file rule for `git-decompose-transition-base-advancement.ts`, with its rows in the
      two eslint architecture tests.
    - Prune the deleted files' entries with a whole-project `lint:ts --prune-suppressions`.

### `[ ]` **2.2 Delete the planning core**

- _Goal:_ The repository planning, topology, conservation, thinning and materialization modules are gone, and nothing
  live imports them.

    - Modules, suites and mixed-suite cases: `notes-cutover-decompose-removal.md` § Deleted modules and § Tests,
      batch 2.2.
    - `src/lib/local-vitest-runner.ts`: drop `work-unit/decompose-v3-repository-plan` and
      `work-unit/decompose-v3-topology` from its suite list and any deleted suite from `PORTABILITY_SUITES`;
      `unit/vitest-controller-logic.test.ts` follows.
    - Prune the deleted files' suppression entries.

### `[ ]` **2.3 Cut the type-only modules down and delete the rest of the core**

- _Goal:_ Of `decompose-v3-plan.ts` and `decompose-v3-schema.ts` only the types graduation and the delivery reader use
  remain, `arc schema list` no longer shows `decompose-cut-map`, and the last old-machine modules are gone.

    - `decompose-v3-plan.ts`: keep `V3PlanCanonicalPathState`, `V3PlanObservedPathState` and the schemas they are
      inferred from.
    - `decompose-v3-schema.ts`: keep `V3DecomposeMachine` and the declarations it is inferred from, as written; remove
      `registerDecomposeSchemas` and its call in `production-schema-registry.ts`.
    - Modules, suites and mixed-suite cases: `notes-cutover-decompose-removal.md` § Deleted modules and § Tests,
      batch 2.3, with `decompose-candidate.ts`'s exports that have no live caller (the whole module once
      `scripts/cutover-window/` is gone).
    - Prune the deleted files' suppression entries.

## **Phase 3:** Leftover exports and the inventory's close

_Purpose:_ Remove the exports the deletion left without a caller, then show the inventory is exhausted and the store
implementation still runs end to end.

_Exit criterion:_ Over a disposable ref-store fixture, the built `arc decompose` runs a retirement (preflight, execute,
destination authoring, `--finish` and `--finish --apply`) and an extraction to their approved finish, with no candidate
branch or base advancement; both type checks, `lint:ts` and the surviving decomposition suites pass; and a search finds
no reference to a deleted module or export outside the dated cost analysis.

### `[ ]` **3.1 Remove the exports left without a caller**

- _Goal:_ Every export that stays in a module this change touched has a live caller.

    - `decompose-content.ts`: `resolveV3DecomposeSourceUnit`, `V3DecomposeContentLocator`.
    - `decompose-command-renderer.ts`: the six mode argv builders and the four mode `render…Command` functions
      (`notes-cutover-decompose-removal.md` § Cut down, not deleted); `renderV3DecomposeArgv` and
      `renderV3DecomposeCommandArgument` stay.
    - `lib/git/remote-ref-reader.ts`: `readLiveRemoteBranchTip` and its types; `work-unit-slug.ts`:
      `completedWorkUnitMetaSlug`.
    - Their test cases, and the suppression record pruned again if it changed.

### `[ ]` **3.2 Prove the inventory exhausted and decomposition intact** — validate exit criterion at segment scope

- _Goal:_ The segment's exit criterion is shown by a run of each check it names, recorded with its result.

    - Run `arc check segment`, then the scenario on a disposable fixture through the built CLI.
    - Repeat the reference search over source, tests and configuration.

## **Phase 4:** Close the decomposition cohorts

_Purpose:_ Record each decomposition cohort's closeout against its unchanged criteria and close both, the subcohort
first.

_Mode:_ `layer` — closes on both cohort records closed with their evidence.

_Exit criterion:_ `arc status` reports both cohorts closed, and each record carries its per-criterion evidence and
corrected closeout owner; the subcohort's also lists F16, F17 and F23 as routed to capture `384df645`.

### `[ ]` **4.1 Close `decompose-core-hardening`**

- _Goal:_ The subcohort's record shows each closeout criterion met by recorded evidence, names this change as its
  closeout owner, and is closed.

    - Evidence: every member shipped or retired; the flip's Stage 2 cut (`operational-state-docs` into three members,
      terminal batch applied after approval, no repair) for preserved content, actionable refusals and an expressive
      cut map; bounded cost recorded out of scope with `decompose-scaling`'s retirement.
    - Record F16, F17 and F23 as routed to capture `384df645`, then save and run `arc cohort close
      decompose-core-hardening`.
    - A criterion the evidence does not meet goes to the Owner instead of closing.

### `[ ]` **4.2 Close `decompose-transform-integrity`**

- _Goal:_ The parent's record shows each closeout criterion met by recorded evidence, including its interrupted-execute
  caveat, names this change as its closeout owner, and is closed.

    - Evidence: every direct and subcohort member shipped or retired; whether and how the store implementation keeps
      reviewed decomposition the default and anchors each completed cut on its origin without a scheduler or status
      record, traced in `lib/decompose/`; the Stage 2 cut's execute time for the interrupted-execute caveat.
    - Save, then run `arc cohort close decompose-transform-integrity`; a criterion the evidence does not meet goes to
      the Owner instead of closing.

## **Phase 5:** Verification

### `[ ]` **5.1 Complete verification** — load and follow `verify-work-unit.md`

---

## Success Criteria

- `[ ]` The recorded inventory is exhausted at the build head: the repository-backed decomposition machine and its dead
  callers are removed, no dangling reference remains, and every retained module and export this change touched has a
  live caller.

- `[ ]` `arc decompose` passes every validated invocation to the store implementation, and `arc schema list` no longer
  shows `decompose-cut-map`.

- `[ ]` Both type checks pass, and the surviving store-decomposition and shared-helper suites pass.

- `[ ]` A disposable ref-store fixture completes a retirement and an extraction through the built `arc decompose`,
  including preflight, additive creation, destination authoring and approved finish, with no candidate branch or
  base advancement, and the store's preview and apply checks intact.

- `[ ]` Both decomposition cohorts are closed, each record carrying its per-criterion closeout evidence and corrected
  closeout owner, and the subcohort's listing F16, F17 and F23 as routed.

- `[ ]` All quality gates pass (tests, linting, type checking)

- `[ ]` Ready for integration
