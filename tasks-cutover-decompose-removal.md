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

### `[x]` **1.1 Re-check the inventory and the prerequisites at the build head**

- _Goal:_ The recorded inventory and prerequisites hold at the build head and the release condition still allows the
  build, or each difference is recorded, and any failed or changed prerequisite, any change in what the deletion rule
  keeps or removes, and any change in the release condition has gone to the Owner before code changes.

- _Outcome:_ Build head `0d27cf9018`, merging `main` at `3803f2b580` with the tracked-state removal (#1461). The import
  graph, string search and test read there match the recorded deletion set, batches, survivor exports and test steps.
  What the tracked-state removal changed leaves the rule's result unchanged and is recorded in place in
  `notes-cutover-decompose-removal.md` § Inventory at the planning basis: `readAdvanceBaseMap` and the exposed options
  already gone, five more modules already unreachable, and `decompose-candidate.ts` going whole. All four prerequisites
  hold, and the Owner confirmed the renaming sweep had not started (§ Prerequisite evidence pointers).

### `[x]` **1.2 Route every `arc decompose` invocation to the store implementation**

- _Goal:_ `handleDecompose` passes every validated invocation inside an ARC project to `runStoreDecomposeCommand`,
  whichever store it composed, and nothing in the command reaches the repository-backed machine.

- _Outcome:_ `handleDecompose` keeps the schema parse and the project-root check, then passes the request to
  `runStoreDecomposeCommand` whichever store it composed; `DecomposeDispatchRefusal` is a plain type. The arm's suites
  and cases went as `notes-cutover-decompose-removal.md` § Tests lists them; `decompose-dispatch.test.ts` now shows an
  in-repo store reaching the store implementation.

### `[x]` **1.3 Remove the decomposition-candidate callers from teardown and in-flight derivation**

- _Goal:_ Teardown and in-flight derivation treat a `chore/decompose-*` branch as an ordinary branch, with no
  candidate cleanup or suppression left to reach.

- _Outcome:_ `runBranchTeardown` no longer special-cases a `chore/decompose-*` branch, so such a branch takes ordinary
  branch teardown, which refuses a dirty worktree and keeps an unmerged branch; `BranchTeardownParams.protection` and
  the handler's argument for it are gone. In-flight derivation reports entries, residue and warnings on such a branch as
  on any other. The four candidate test cases stay, retitled, as that coverage.

## **Phase 2:** Delete the repository-backed machine

_Purpose:_ Delete the 31 old-machine modules in three batches. A batch deletes a module only when every module importing
it is already gone or goes in the same batch, so both type checks stay green at every commit; each test edit goes with
the step that breaks it.

### `[x]` **2.1 Delete the repository command layer**

- _Goal:_ The repository-backed command, finish, preflight and base-advancement modules are gone, and nothing live
  imports them.

- _Outcome:_ The 13 batch 2.1 modules, their 14 suites and the archive fixture are gone, with the per-file import rule
  for base advancement and its rows in the two architecture tests. The byte-input case now runs in
  `integration/raw-git-files.test.ts`, and the render-identity test reads its staged fixture through a test-local file
  system, its decomposition render gone with that implementation.

### `[x]` **2.2 Delete the repository planning layer**

- _Goal:_ The repository plan, projection, tree, conservation, retirement-delta, thinning, sweep, plan-composer and
  preflight modules are gone, and nothing live imports them.

- _Outcome:_ The nine batch 2.2 modules and their seven suites are gone, with the repository plan's contract-suite
  entry and its controller test row. The store path's scaffold, allocation, binding and dependency suites under
  `unit/lib/decompose/` already assert the behavior these suites shared with it.

### `[x]` **2.3 Delete the operation core and cut the type-only modules down**

- _Goal:_ The operation, materializer, result-report, topology, refusal, occupation, transition-record and remedy
  modules are gone with `decompose-candidate.ts`; of `decompose-v3-plan.ts` and `decompose-v3-schema.ts` only the
  types graduation uses remain; and `arc schema list` no longer shows `decompose-cut-map`.

- _Outcome:_ The nine batch 2.3 modules and `decompose-candidate.ts` are gone with their suites; the two type-only
  modules keep only graduation's declarations, unchanged, and `arc schema list` no longer shows `decompose-cut-map`.
  The schema suite's assertion of the locator's ancestry rule moved to `decompose-content.test.ts` against the schema
  itself (`notes-cutover-decompose-removal.md` § Tests, batch 2.3), and the boundary-fit assertion to the
  authority-boundary suite.

## **Phase 3:** Leftover exports and the inventory's close

_Purpose:_ Remove the exports the deletion left without a caller, then show the inventory is exhausted and the store
implementation still runs end to end.

_Exit criterion:_ Over a disposable ref-store fixture, the built `arc decompose` runs a retirement (preflight, execute,
destination authoring, `--finish` and `--finish --apply`) and an extraction to their approved finish, with no candidate
branch or base advancement; both type checks, `lint:ts` and the surviving decomposition suites pass; and a search finds
no reference to a deleted module or export outside the dated cost analysis.

### `[x]` **3.1 Remove the exports left without a caller**

- _Goal:_ The exports spec Decision 4 lists are gone from their surviving modules.

- _Outcome:_ Exactly the Decision 4 exports are gone, with the private code only they used (the bounded remote
  runner's timeout flag, which only the branch-tip reader read); `V3DecomposeContentLocator` and
  `renderV3DecomposeCommandArgument` stay as private declarations. The hierarchy-movement case compares scanned locators
  directly.

### `[x]` **3.2 Prove the inventory exhausted and decomposition intact** — validate exit criterion at segment scope

- _Goal:_ The segment's exit criterion is shown by a run of each check it names, recorded with its result.

- _Outcome:_ At `5ab8ed5c0e` the exit criterion holds. `arc check segment` passed, and so did `typecheck`,
  `typecheck:test`, `lint:ts` and `test:unit` with `--all`; `test:integration`, `test:store` (full, 446 of 451
  suites) and `test:e2e` passed with `--all`; the decomposition unit suites and both handler suites passed (93 files).
  Over a disposable ref-store fixture the built CLI retired a started origin (preflight, `--execute`, each member's
  projected draft edited and saved, `--finish`, `--finish --apply`), leaving the origin nonexistent and both members
  planned with their authored drafts, and extracted from one, keeping the origin with its retained section; after every
  command no `chore/decompose-*` ref existed and `main` was unchanged locally and on the remote. The reference search
  over source, tests, configuration and the shipped documentation found none outside the dated cost analysis.

## **Phase 4:** Close the decomposition cohorts

_Purpose:_ Record each decomposition cohort's closeout against its unchanged criteria and close both, the subcohort
first.

_Mode:_ `layer` — closes on both cohort records closed with their evidence.

_Exit criterion:_ A close confirmed by the previewed ID has reported each cohort closed and completed, the subcohort
first, with each result recorded in `notes-cutover-decompose-removal.md`; each record carries the `## Closeout` section
the readiness check reads, with its per-criterion evidence and corrected closeout owner, and the subcohort's follow-up
lists F16, F17 and F23 as routed to capture `384df645`.

### `[x]` **4.1 Close `decompose-core-hardening`**

- _Goal:_ The subcohort's record shows each closeout criterion met by recorded evidence, names this change as its
  closeout owner, and is closed.

- _Outcome:_ The record's `## Closeout` meets each criterion: every member shipped or retired; the Stage 2 cut shows
  preserved content, an actionable refusal and an expressive map with no repair, the store implementation's checks
  named; bounded cost is out of scope with `decompose-scaling`'s retirement; F16, F17 and F23 are recorded as routed to
  `decompose-reporting`. The closeout owner reads `cutover-decompose-removal`, and the close returned the previewed ID
  (`notes-cutover-decompose-removal.md` § Close results).

### `[x]` **4.2 Close `decompose-transform-integrity`**

- _Goal:_ The parent's record shows each closeout criterion met by recorded evidence, including its interrupted-execute
  caveat, names this change as its closeout owner, and is closed.

- _Outcome:_ The record's `## Closeout` meets each criterion: every direct and subcohort member shipped or retired;
  the shipped decomposition workflow reviews each member's specification and stops for the distribution's approval;
  the store's lineage record, keyed by origin, anchors each completed retirement and the kept origin each extraction;
  and the 8.4 to 8.9 s execute halves leave the interrupted-execute caveat without effect. The closeout owner reads
  `cutover-decompose-removal`, and the close returned the previewed ID (`notes-cutover-decompose-removal.md` § Close
  results).

## **Phase 5:** Verification

### `[ ]` **5.1 Complete verification** — load and follow `verify-work-unit.md`

- _Quality gates:_ `arc check gate merge --force` at `0ef7d43346` passed 20 checks, among them both type checks,
  whole-project TypeScript and Markdown lint, the build, unit tests, the ARC contract checks and the 435 of 451 store
  suites the change reaches. Hosted CI run 48144714572 at `0ef7d43346`, dispatched with no diagnostic inputs, passed on
  its first attempt. The six Phase 1 Windows cases attributed by rule passed alone on Windows and macOS (48120295046).
- _Success criteria:_ 7 criteria, all met, the first with a deviation, walked as one whole-target review (36,784
  changed lines, 33,574 of them in 69 files deleted whole). Independent criteria verification pass 1 of 2 (headless
  Codex) found 1 minor, fixed as narrowed in `0ef7d43346`, and 2 not supported, and converged. The subcohort's
  preserved-content evidence rests on coverage, one allocation per source unit with drops shown at preview and each
  destination locator resolved at finish, since `decompose-conservation-coverage` excluded a post-authoring byte proof.

---

## Success Criteria

- `[x]` The recorded inventory is exhausted at the build head: the repository-backed decomposition machine and its dead
  callers are removed, no dangling reference remains, shared residue stays only while a live caller needs it, and the
  exports spec Decision 4 lists are gone from their modules.
    - **Deviation:** The two type-only modules keep three schema exports graduation does not import
      (`V3PathStateSchema`, `V3PlanObservedPathStateSchema`, `V3DecomposeCutMapSchema`): each serves its module only to
      infer a type, and lint refuses such a value once private. `V3DecomposeCutMap` lost its export.

- `[x]` `arc decompose` passes every validated invocation inside an ARC project to the store implementation, and
  `arc schema list` no longer shows `decompose-cut-map`.

- `[x]` Both type checks pass, and the surviving store-decomposition and shared-helper suites pass.

- `[x]` A disposable ref-store fixture completes a retirement and an extraction through the built `arc decompose`,
  including preflight, additive creation, destination authoring and approved finish, with no candidate branch or
  base advancement, and the store's preview and apply checks intact.

- `[x]` Both decomposition cohorts are closed, each record carrying its per-criterion closeout evidence and corrected
  closeout owner, and the subcohort's listing F16, F17 and F23 as routed.

- `[x]` All quality gates pass (tests, linting, type checking)

- `[x]` Ready for integration
