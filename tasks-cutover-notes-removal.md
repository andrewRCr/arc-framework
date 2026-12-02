# Task List: Cutover Notes Removal

- **Design:** `spec-cutover-notes-removal.md`

---

## **Phase 1:** The census on `main`, and the survivors moved off the deletion set

_Purpose:_ Re-measure the inventory at activation and settle what the flip left, then move the two survivors the
deletion would strand, so every removal starts from a confirmed inventory and no survivor imports a module that goes.

_Mode:_ `layer` — closes on a confirmed inventory and survivors that no longer reach the deletion set.

_Exit criterion:_ The census at activation places every caller into the deletion set in a class of § 1, with this list
amended to match and the result recorded; the store's default ports and the projection's engine ports take the machine
ID from `lib/store/machine-id.ts`; and `arc rename`'s in-repo workspace move lives outside `save-load.ts` and saves no
notes.

### `[ ]` **1.1 The census at activation — § 6**

- _Goal:_ Every removal below starts from the inventory as it stands when implementation begins: each caller into the
  deletion set sits in a class of § 1, a new member joins its rule's task, a member that has gone leaves it, and this
  list matches.

- **Additional Context:** `notes-cutover-notes-removal.md` § Census at task generation, the baseline this run repeats.

    - `[ ]` **1.1.a Confirm the base**
        - The work branch has `main` merged in. Record its head and whether `main` already carries the tracked-state
          removal; if it does, Task 6.1's merge has happened and Phase 6's held deletions join the tasks that reach
          them.

    - `[ ]` **1.1.b Re-run the census and amend this list**
        - Repeat the baseline's import-graph sweep over `src/`, `__tests__/`, and `scripts/`, the symbol sweep for the
          surfaces § 2.4 to § 2.9 name inside surviving files, and § 1's reference sweep over every tracked file outside
          `docs/`, the size gate's record (`eslint-suppressions.json`) among them. Run it the other way too: anything
          outside the set that only members reach joins the set.
        - Compare with the baseline. A new member joins the task of the rule that covers it, a member that has gone
          leaves its task, and a caller no class covers, or a member no rule covers, stops for the spec.
        - Record the run and its differences from the baseline in the same notes section.
        - Re-run each task's removed-surface search (`notes-cutover-notes-removal.md` § Removed-surface search) at this
          head, and amend the files each task names to match.

    - `[ ]` **1.1.c Confirm every clone holds its machine ID under the common Git directory (D4)**
        - For each of the owner's clones, `<common Git directory>/arc/user/andrew/.internal/.machine-id` exists and
          holds a machine ID. Record any clone that holds only a legacy ID (`.arc/user/andrew/.internal/.machine-id` or
          `.sync-state.json`'s `machineId`): after Task 1.2 it mints a new ID and writes under a new actor.

### `[ ]` **1.2 The machine ID read from the store module — D4**

- _Goal:_ The store's write actor and the projection engine's actor take the machine ID from `lib/store/machine-id.ts`
  alone, so deleting the notes sync-state module strands neither, and a clone with no shared ID mints one under the
  common Git directory without adopting a legacy one.

    - Build `test-first` (one behavior at a time):
        - The store's default ports (`createDefaultRefStorePorts`' `actor`, `lib/store/default-ports.ts`) return
          `<identity>@<id>` from an existing `<commonDir>/arc/user/<identity>/.internal/.machine-id`.
        - With no shared ID, they mint and persist one there, ignoring a checkout-local legacy `.machine-id` and a
          `.sync-state.json` `machineId`.
        - The projection's engine ports (`createProjectionEnginePorts`' `actor`, `lib/store/projection/engine-ports.ts`)
          do both the same way.
        - `integration/store-ref-legacy-actor.test.ts`, which asserts the adoption today, asserts instead that a legacy
          `.machine-id` or `.sync-state.json` ID is ignored and a new ID minted.
    - Both callers already hold the common Git directory; each calls `getOrCreateMachineId` (`lib/store/machine-id.ts`)
      with it, the identity, its file access, and its exclusive create, and stops importing
      `getOrCreateMachineIdAtCommonDir` (`lib/user-sync/sync-state.ts`). The wrappers themselves go in Task 4.3.

### `[ ]` **1.3 `arc rename`'s in-repo workspace move, relocated without its notes save — D1**

- _Goal:_ With the capability false, `arc rename` still refuses once the store is imported, takes the notes lock, and
  moves the workspace directory, reporting `moved`, `already-moved`, or `absent` alone, from a module that outlives the
  notes code.

    - `[ ]` **1.3.a Pin the move in tests**
        - Beside `lib/work-unit/rename-user-workspace.ts`'s existing coverage: the move refuses through the sealing
          guard (`refuseWriteIfStoreImported`, with its `projected-files` guidance), with `store.notes-retired` by
          default and once the store is imported under the in-repo override; holds the notes lock (`getNotesLockPath`)
          across the directory move; reports each of the three statuses; and writes no notes ref.
        - The rename case in `__tests__/integration/user.test.ts` ("user workspace rename") keeps its directory-move
          assertions and loses its notes-save assertions (the manifest read through `readNote`).
        - The rename cases in `integration/notes-writer-refusal.test.ts` and `integration/store-imported-seal.test.ts`
          call the moved function with its narrowed options and keep the two refusals apart: `store.notes-retired` by
          default, and `store.imported` once the store is imported under the in-repo override.

    - `[ ]` **1.3.b Move the function and its adapter**
        - `runUserRenameWorkspace`, without `saveUserDirectoryUnderHeldLock` and `finishUserSave`, and
          `nodeRenameUserWorkspaceFs` move from `commands/user/save-load.ts` to
          `lib/work-unit/rename-user-workspace.ts`, beside `reconcileRenameUserWorkspaceDirectory`. Its result type
          narrows to the move's status, and its options to what the move uses: the checkout, the Git executor, the
          identity, and the two slugs.
        - `commands/rename.ts`'s `renameUserWorkspace` port imports it from there; the `commands/user.ts` barrel stops
          exporting it.
        - Prune what this task left unused in the size gate's record: `lint:ts` names it,
          `lint:ts --prune-suppressions` removes it, and the shrunk `eslint-suppressions.json` lands in the task's
          commit.

## **Phase 2:** Session-init's notes surfaces and the in-repo store's personal family

_Purpose:_ Remove the notes slots session-init and handoff still compose, and the personal family's pull and publish
from the in-repo store, first, since neither touches the registrations, help, handlers, or configuration the
tracked-state removal also edits.

_Mode:_ `replication` through Phase 5 — closes on the deletion set removed, short of the pieces held for the
tracked-state removal, and batch-verified.

### `[ ]` **2.1 The session-init notes slots, recommendations, and the user slot's notes variant — § 2.5, § 2.3**

- _Goal:_ `arc status --session-init --json` carries no `partialPushMarker`, `compactionAdvisory`, `retiredSubdirs`, or
  `recommendedCombinedPrompt`, its `user` slot is the store's value or `null` on both arms, and the handoff probes'
  `user` slot is `null` on both arms, with the envelope still registered `strict-current` at version 1.

- _Note:_ The envelope narrows in place (`STRICT_CURRENT_V1`, `lib/session-envelope/registry.ts`), so the
  wire-compatibility goldens (`e2e/session-envelope-compat.e2e.test.ts`) change in the same commit as the slots.

    - `[ ]` **2.1.a Pin the narrowed envelope**
        - The goldens and the view schema's cases (`unit/status/schema.test.ts`,
          `unit/session-envelope/registry.test.ts`) assert the four slots absent, the exact-presence rule kept for
          `pausedWork` alone, and a capability-false `user` slot equal to the store's user pull (`getStoreUser()`),
          which is `null` there.

    - `[ ]` **2.1.b Remove the slots and their modules**
        - `lib/session-init/notes-compaction-advisory.ts` and `lib/session-init/partial-push-marker-surface.ts`, with
          their slots in `handlers/status.ts` and `NOTES_COMPACTION_NUDGE_MARKER_RELATIVE`
          (`handlers/status/session-evidence.ts`); `resolveNudgeState` stays for the Errand and work-unit nudges.
        - The retired-subdirectory slot, `inferRetiredSubdirs` (`lib/session-init/recommended-action.ts`), and
          `lib/session-init/retired-subdir-detection.ts`, with `commands/status/run.ts`'s read of
          `session.init_load.notes` that feeds it.
        - The view schema's entries (`commands/status/schema.ts`): `retiredSubdirs` and `partialPushMarker` leave the
          exact-presence rule, `compactionAdvisory`'s presence rule goes, and `lib/session-envelope/registry.ts` drops
          `notesCompactionSessionAdvisory`, `partialPushMarkerSurface`, and `retiredSubdirDetection`.
        - The suites whose subject goes (`unit/session-init/notes-compaction-advisory.test.ts`,
          `partial-push-marker-surface.test.ts`, `retired-subdir-detection.test.ts`), and in the same commit the shared
          fixtures and mixed suites that build the removed slots or call the removed modules:
          `helpers/session-init-fixtures.ts`, `helpers/production-schema-ids.ts`,
          `unit/session-envelope/type-authority.test.ts`, `unit/session-init/recommended-action.test.ts`,
          `unit/session-init/notes-policy-cutover.test.ts`, `unit/session-init/retired-subdir-store.test.ts`,
          `unit/status/run.test.ts`, `unit/status/session-envelope-schema.test.ts`, `integration/status.test.ts`,
          `unit/status/run-recommendations.test.ts`, `unit/status/run-dormant-slots.test.ts`,
          `unit/status/store-user-slot.test.ts`, `unit/agenda/diagnostics.test.ts`, `unit/agenda/resume.test.ts`, and
          `unit/status-format.test.ts`. They keep their assertions on what survives: the agenda's, the worktree
          recommendation's, and the store user's. `integration/user.test.ts` loses its detection cases
          (`runRetiredSubdirDetection`, `inferRetiredSubdirs`) and keeps its standalone-reconcile cases until Task 6.2.
        - The agenda fixture and suites that pass a notes-shaped `userSessionInit` value as the `user` probe pass a
          store-user or `null` value instead and keep their agenda assertions: `helpers/agenda-signal-fixtures.ts`,
          `unit/agenda/reads.test.ts`, `unit/agenda/recovery-held.test.ts`, `unit/agenda/start-legacy.test.ts`,
          `unit/agenda/sync-state.test.ts`, and `unit/agenda/prefix.test.ts`.

    - `[ ]` **2.1.c Remove the combined prompt and the user slot's notes variant**
        - `composeNotesPromptText`, `composeCombinedPrompt`, and `recommendedCombinedPrompt`, with its view-schema
          entry, its clause in `refineRecommendationPrerequisites`, and its fields in `commands/status/types.ts`,
          `commands/status/run.ts`, and `recommended-action.ts`.
        - `inferUser`'s notes branch and the refinement's clause forcing a notes-shaped `user` value to `skip`; the
          notes drift verdict `commands/status/run.ts` folds in, in session-init and handoff
          (`resolveCleanArmNotesVerdict`).
        - The capability-false `user` slot's call to `runUserSessionInitStatus`, which reads `getStoreUser()` on both
          arms instead; `createHandoffProbes` (`handlers/status/session.ts`) returns `null` on both arms.
        - `NotesSessionInitUserValueSchema` (`commands/user/session-init-schema.ts`), so `SessionInitUserValueSchema`
          admits `StoreSessionInitUserValueSchema` or `null`; `isNotesSessionUser`; and `commands/status/format.ts`'s
          call to `buildUserSessionInitStatusSummary`.
        - `SessionInitUserProbeValue` and `SessionHandoffResult`'s `user` (`commands/status/types.ts`) narrow to the
          store value or `null`, and `SessionUserValueSchema` (`commands/user/session-init-schema.ts`) and
          `SessionUserValue` go, since only the handoff's notes enrichment this task removes used them;
          `UserSessionInitStatusResultSchema` stays until Task 3.2 removes it with `arc user status --session-init`,
          which returns it.
        - `arc user status` keeps what it still uses until Task 3.2: `runUserSessionInitStatus` and
          `buildUserSessionInitStatusSummary`, which its `--session-init` path calls, and `commands/user/drift.ts` and
          `commands/user/sync-status.ts`.
        - `e2e/session-init.e2e.test.ts`'s mixed in-repo generation case no longer expects the notes `ls-remote`
          (`ls-remote origin refs/notes/arc/user/<id>`) and keeps its all-heads generation, availability batch, Errand
          discovery, and code-ref mutation assertions.
        - Task 2.1's removed-surface search (`notes-cutover-notes-removal.md` § Removed-surface search) passes.
        - Prune what this task left unused in the size gate's record: `lint:ts` names it,
          `lint:ts --prune-suppressions` removes it, and the shrunk `eslint-suppressions.json` lands in the task's
          commit.

### `[ ]` **2.2 The in-repo store's pull and push without the personal family — § 2.3, § 2.8, D1**

- _Goal:_ Under the in-repo store, a pull reports its configuration states (`no-remote`, `no-identity`) and pulls no
  personal state, a push publishes the transient families alone (`work-item` and `claims`), its `no-identity` result
  no longer names `personal`, and `PublishOutcomeSchema` keeps only the outcomes the transient publish produces.

    - `[ ]` **2.2.a Pin the arms' remaining results**
        - The in-repo declarations (`helpers/store/in-repo-declarations.ts`) stop listing `personal` among the families
          the in-repo pull and push sync. The personal family stays served, so the personal kinds' sync assertions
          that `everyKind` registers (publication, remote movement, concurrent sync) take exclusions saying the in-repo
          backend no longer pulls or publishes personal files; the `no-identity` exclusion stays. The remote fixture
          stops pulling notes before its personal reads (`runUserPull`, `helpers/store/in-repo-remote.ts`). The shared
          pull and publish assertions (`helpers/store/suite-sync.ts`) keep exercising the ref store's personal family.
        - The in-repo suites lose the cases that pin the personal family's pull and publish, among them
          `integration/store-pull.test.ts`'s notes cases; its configuration-state and interim-backend maintenance cases
          stay.
        - The in-repo store's suites and the differential harnesses keep the cases for the configuration states and the
          transient publish (`reconcileErrandPush`, `transientPublish`), its `conflict` outcome among them; a configured
          in-repo pull reports an empty `pulls`.
        - The in-repo sync suites follow the single transient publish. `integration/store-sync-admission.test.ts` goes,
          its subject being the notes save; `integration/store-sync-publication.test.ts` and
          `integration/store-sync-failures.test.ts` lose their notes cases and keep their configuration-state and outage
          cases; `integration/store-in-repo-fixture-sync.test.ts` keeps its transient cases and drops its personal
          records and notes cases. Every kept case that reads the transient result as `publishes[1]` or expects two
          publishes, in those suites and in `integration/store-sync-identity.test.ts`,
          `integration/store-sync-transient-observation.test.ts`, and `integration/store-sync-captured-tree.test.ts`,
          reads it as the only publish.
        - The suites that reach the personal publish through the store's push follow it too:
          `integration/store-notes-merge-observation.test.ts`, `integration/store-notes-push-observation.test.ts`,
          `integration/store-notes-tip-observation.test.ts`, and `integration/store-notes-merge-lock-release.test.ts` go
          whole, since the store's push is how each reaches the notes publish; and `integration/store-sync.test.ts`
          keeps its absent-identity case, with no `personal` among its families, and loses its two notes cases.
        - The suites that read the published notes ref after the store's push follow it as well:
          `integration/store-sync-derived-status.test.ts` goes whole, since its one case reads the published notes
          manifest; `integration/store-sync-batch.test.ts` drops its seeding push and the notes ref's before-and-after
          comparison around the refused batch, and keeps its tracked, personal, and identity checks; and `syncNotesRef`
          leaves `helpers/store/sync-fixture.ts`, since every suite that reads it loses that read in this task.
        - The transient publish runs Git at the checkout root when the process runs elsewhere.

    - `[ ]` **2.2.b Remove the personal legs**
        - `pullPersonal` (`lib/store/in-repo/pull.ts`), which runs `runUserFetch` and then `runUserLoad`.
        - The personal publish in `pushInRepo` (`lib/store/in-repo/sync.ts`): `runUserSave`, `reconcileNotesPush`, and
          `notesPublish` (`lib/store/in-repo/sync-outcomes.ts`), with `NotesPushOutcome`'s import.
        - `notesIO` and `lib/store/in-repo/sync-io.ts`: the transient publish takes Git executors bound to the checkout
          root straight from the store's ports (`context.ports.exec`, `context.ports.execInput`, with
          `cwd: checkoutRoot`).
        - `PublishOutcomeSchema` (`lib/store/sync.ts`) loses `blocked`, `unpublished-history`, `history-diverged`,
          `compaction-lineage`, and `proof-unavailable`.
        - `commands/user/push-fetch.ts` stays for the `arc user` handlers and `arc sync`'s push recovery until Task 4.1.
        - Task 2.2's removed-surface search (`notes-cutover-notes-removal.md` § Removed-surface search) passes.
        - Prune what this task left unused in the size gate's record: `lint:ts` names it,
          `lint:ts --prune-suppressions` removes it, and the shrunk `eslint-suppressions.json` lands in the task's
          commit.

## **Phase 3:** The notes-era `arc user` subcommands and `arc status`'s user section

_Purpose:_ Remove the notes commands a person can still run or read, with their registrations, input declarations, help,
and handlers, so the user-visible surface goes and the machinery behind it loses its command callers.

### `[ ]` **3.1 `arc user load`, `push`, `fetch`, `pull`, `compact`, and `sync` — § 2.2**

- _Goal:_ `arc user` registers none of these six subcommands, their help and input declarations are gone, and no
  handler of theirs remains, while `save`, `add`, `reconcile-references`, and `inbox-remove` behave as before.

- _Note:_ Each command leaves with its registration, input declarations, and help in one commit, since the command-input
  inventory (`repository-inventory.test.ts`) requires every registered command's input to be declared (§ 7). The notes
  save/load core (`runUserSave`, `runUserLoad`) stays until Task 6.2, and `commands/user/push-fetch.ts` stays for
  `arc sync`'s paired push and push recovery until Task 4.1.

- _Note:_ `arc user save` stays registered until Task 6.2: the window's rehearsal runs it through the built CLI
  (`saveRehearsalPersonalState`, `scripts/cutover-window/rehearse-window.ts`), and the tracked-state removal deletes
  that rehearsal (§ 4).

- _Note:_ This phase and the next edit files the tracked-state removal also edits: the command and help registrations,
  the user and sync handlers, and the configuration. If `main` carries that removal by now, run `arc save`, merge
  `main`, and re-run the census first, which is Task 6.1's merge done early. Otherwise go ahead, keep each edit to the
  lines removed with no reformatting, and expect mechanical conflicts at Task 6.1's merge.

    - Build `test-first` (one behavior at a time):
        - `arc user --help` lists none of the six, and running each fails with `unknown command '<name>'`, as
          `e2e/cli-help.e2e.test.ts` pins for a removed command.
    - `cli.ts`: the six registrations and their handler imports, `UserSyncOptions` among them.
    - `command-input-registrations.ts` and `handlers/user.ts`: their input registrations and policy declarations
      (`userCommandInputRegistrations`, `userCommandInputPolicyDeclarations`, `userSyncCommandInputPolicyDeclarations`),
      with the prompt sites only they use (`userPullOverwritePromptSite`).
    - `handlers/user.ts`: `handleUserLoad`, `handleUserPush`, `handleUserFetch`, `handleUserPull`, `handleUserCompact`,
      and their option types; `handlers/user-sync.ts` whole; `handlers/shared.ts`'s
      `isUserFetchOutcome`, `isUserFetchSuccess`, and `reportUserFetchOutcome`, which only these handlers call.
    - `lib/cli-help-summaries.ts` and `lib/cli-help-content.ts`: their entries.
    - `commands/user/compact.ts` whole, since only `arc user compact` calls it, with the `commands/user.ts` barrel's
      exports of what goes. The sealing guard's calls go with the modules that hold them (§ 2.2).
    - Their suites: the handlers' cases in `unit/user-handlers.test.ts`, `e2e/user.e2e.test.ts`'s cases for them, and
      the suites whose only subject is a command removed here.
    - Among what else still reaches them, in the same commit:
        - `integration/user-notes-compaction.test.ts`, whose subject is the notes compaction `arc user compact` drives
          (`runUserCompact`), and `integration/notes-export-state-coherence.test.ts`, which drives `decideSyncAction`
          (`handlers/user-sync.ts`), both whole; and `e2e/notes-writer-refusal.e2e.test.ts` whole, whose only cases
          are `fetch` and `pull`.
        - `unit/sync.test.ts` whole, since every case drives `handleUserSync` or `decideSyncAction`;
          `integration/user.test.ts`'s `decideSyncAction` cases; and the `runUserCompact` cases in
          `integration/notes-writer-refusal.test.ts` and `integration/store-imported-seal.test.ts`.
        - `commands/user/format.ts`'s compact formatter, which imports `UserCompactResult`, with its cases in
          `unit/user-format.test.ts`.
        - The command-input inventory's expectation of the `user sync` conflict prompt
          (`unit/command-input/repository-inventory.test.ts`), and the `user` help groups
          `unit/lib/cli-help-coverage.test.ts` pins.
        - The built-CLI runs of the removed commands in shared E2E suites: `e2e/materializing-fetch.e2e.test.ts`'s
          `user sync` cases, whose `sync` and release cases stay, and the no-input matrix's `user pull` row
          (`fixtures/command-input/no-input-matrix.ts`) with the `local-notes` setup it alone uses in
          `e2e/command-input-no-input.e2e.test.ts`.
        - `unit/handlers-shared.test.ts`'s remote fetch reporting cases, which call `reportUserFetchOutcome`; the CLI
          loading boundary's two exact module inventories (`unit/cli-loading-boundary.test.ts`), which drop
          `./handlers/user-sync.js`; and the isolated-tier list (`helpers/isolated-unit-mock-files.ts`), which
          `unit/isolated-mock-files.guard.test.ts` compares exactly with the module-mocking unit files, and which drops
          `unit/sync.test.ts`.
    - Task 3.1's removed-surface search (`notes-cutover-notes-removal.md` § Removed-surface search) passes.
    - Prune what this task left unused in the size gate's record: `lint:ts` names it, `lint:ts --prune-suppressions`
      removes it, and the shrunk `eslint-suppressions.json` lands in the task's commit.

### `[ ]` **3.2 `arc user status` and `arc status`'s user section — § 2.2, § 2.6, D9**

- _Goal:_ Neither `arc user status` nor the plain `arc status` reports notes state: `arc user` registers no `status`,
  and `arc status` and `arc status --json` carry no user section, while the identity, configuration, active-work, and
  projection sections are unchanged.

    - Build `test-first` (one behavior at a time):
        - `arc status` prints no `User:` section, and `arc status --json` has no `user` field.
        - `arc user status` reports an unknown command.
    - `handleUserStatus` (`handlers/user.ts`) with its registration, input declaration, help entries, and option type.
      `arc status --user` is a different view (`handleUserStatus` in `handlers/status/views.ts`, which reads the store
      and lifecycle) and stays.
    - `handleCompositeStatus` (`handlers/status/session.ts`) loses the `user` probe (`runUserStatus`), and
      `commands/status/format.ts` its `renderSlot("User", …)` with `buildUserStatusSummary`.
    - The `status` entry in `lib/cli-help-content.ts` loses the sentence saying bare status can check the identity's
      notes ref on `origin`; the description in `cli.ts` no longer names user sync.
    - `runStatus` (`commands/status/run.ts`) loses its `user` probe call and result field, and `StatusProbes` and
      `StatusResult` (`commands/status/types.ts`) their `user` members, with `unit/status/run.test.ts`'s cases, the
      missing-identity path among them.
    - `runUserStatus`, `runUserSessionInitStatus`, and the rest of `commands/user/sync-status.ts` go, with
      `commands/user/drift.ts` and `commands/user/format.ts`'s `buildUserStatusSummary` and
      `buildUserSessionInitStatusSummary`, `unit/user-status.test.ts`, and the drift cases.
    - `UserSessionInitStatusResultSchema` (`commands/user/session-init-schema.ts`) and `UserSessionInitStatusResult`
      (`commands/user/types.ts`) go with their last producer, with `commands/user.ts`'s re-export and every remaining
      reference in the same commit: among them `unit/status/schema.test.ts`'s import of the schema and its cases, and
      `unit/session-envelope/type-authority.test.ts`'s entry for the type, which it looks up by name.
    - `integration/user.test.ts` and `integration/multi-clone.test.ts` stop calling `runUserSessionInitStatus`, with the
      assertions it fed, and `unit/lib/cli-help-coverage.test.ts`'s `user` groups drop `status`.
    - Among what else still reaches the two status surfaces, in the same commit: `unit/status-format.test.ts`'s full
      result and its `User:` section order; `integration/status.test.ts`'s full-mode user result and missing-identity
      path; `integration/user.test.ts`'s `runUserStatus` and `buildUserStatusSummary` cases;
      `unit/user-handlers.test.ts`'s `handleUserStatus` import and cases; `e2e/user.e2e.test.ts`'s "user status from a
      subdirectory" describe; `e2e/session-init-remote-boundary.e2e.test.ts`'s local-flags case, which stops expecting
      bare status's notes `ls-remote` and the help's notes-ref sentence and keeps its registry assertions; the
      `user status` entry in `e2e/cli-help-examples.e2e.test.ts`; and the closing `user status` run in
      `e2e/wu-reconcile.e2e.test.ts`, whose reference reconcile assertions stay.
    - Task 3.2's removed-surface search (`notes-cutover-notes-removal.md` § Removed-surface search) passes.
    - Prune what this task left unused in the size gate's record: `lint:ts` names it, `lint:ts --prune-suppressions`
      removes it, and the shrunk `eslint-suppressions.json` lands in the task's commit.

### `[ ]` **3.3 `arc user inbox-list`, which `arc inbox` replaces — § 2.2**

- _Goal:_ `arc user` registers no `inbox-list`, and `arc inbox` with `--target` still lists the captures naming a work
  unit through `listInboxEntriesNamingTarget`.

    - Build `test-first` (one behavior at a time):
        - `arc user inbox-list` reports an unknown command; `arc inbox`'s target listing cases pass unchanged.
    - `handlers/user-inbox-list.ts` whole, its registration and help, its input registration and policy declarations
      in `command-input-registrations.ts`, and `commands/user/inbox-list.ts` with its barrel export.
    - `handlers/user.ts`'s re-export of `handleUserInboxList`, and the suites that still reach the command:
      `e2e/user-inbox-list.e2e.test.ts` goes; `unit/handlers/store-inbox.test.ts`'s retired-commands case loses its
      listing half and keeps the mark writer's; the in-repo case in
      `integration/work-unit/activation-capture-order.test.ts` checks its capture in the inbox file it wrote instead of
      listing it through `arc user inbox-list`; and `unit/lib/cli-help-coverage.test.ts`'s `user` groups drop
      `inbox-list`.
    - `arc inbox`'s in-repo refusal stops naming the command: `inboxListStep`'s two targeted branches
      (`lib/store/pre-flip-steps.ts`) send the reader to the personal inbox file, as its untargeted branch does, for the
      captures whose `WU_Target` names the target, and the work-unit branch keeps its sentence on the draft's Inbound
      Buffer; the two cases in `unit/lib/store/pre-flip-steps.test.ts` that expect `arc user inbox-list` expect the
      file.
    - Task 3.3's removed-surface search (`notes-cutover-notes-removal.md` § Removed-surface search) passes.
    - Prune what this task left unused in the size gate's record: `lint:ts` names it, `lint:ts --prune-suppressions`
      removes it, and the shrunk `eslint-suppressions.json` lands in the task's commit.

## **Phase 4:** `arc sync`'s notes leg, the sync-state contracts, and the notes keys

_Purpose:_ Remove the notes leg from `arc sync` on both arms, then the sync-state ref, the partial-push markers, and the
machine-ID wrappers once their writers are gone, then the three keys once their last readers are gone, so no live or
dormant path reads or writes notes state except through the pieces held for the tracked-state removal.

### `[ ]` **4.1 `arc sync`'s notes leg with the capability false — § 2.4, D1**

- _Goal:_ With the capability false, `arc sync` saves and pushes no notes and records no notes outcome: it keeps the
  branch leg it shares with the store path and the Errand reconcile leg, and each cell names the worktree action alone.

    - `[ ]` **4.1.a Pin the arm's remaining result**
        - The capability-false cases in the sync suite (`unit/sync-orchestrator.test.ts`) assert
          the worktree-only cells: a worktree push reports `worktree-only` or `worktree-only-with-upstream-init`, an
          inbound pull `inbound-pull`, a blocked worktree `blocked-<reason>`, and a skipped push `noop`. They fail until
          the notes action leaves the matrix.
        - A capability-false worktree inspection failure writes an audit entry with no `notes` record, which the
          narrowed `SyncOutcomeSchema` accepts.
        - `unit/git/pushability.test.ts`'s shared cases, the happy path and rebase detection, move to the worktree
          target; its other cases for the `notes` and `both` targets go, the notes-target alignment cases among them,
          with the `CONFIG_GET_ORIGIN_URL` constant only one of them uses; and its worktree cases stay as they are. The
          release suites' valid audit outcomes (`unit/release/schema.test.ts`, `unit/release/audit-log.test.ts`) carry
          no `notes` token. `unit/validation-surfaces/projection-fidelity.test.ts`'s sync audit parity cases accept the
          worktree-only outcome in place of the notes-only one.

    - `[ ]` **4.1.b Remove the notes leg from `handlers/sync.ts`**
        - The matrix's notes action (`decideNotes`) and the notes half of every cell; the paired push
          (`executePaired`, `pairedNotesAdapter`, `publishMarkerAdapter`) with `publishSyncStateMarker`'s import and the
          pushability matrix's `notes` and `both` targets (`PushabilityTarget`, `lib/git/pushability.ts`).
        - The notes save and push wherever the worktree paths call them (`performSave`, `completeNotesLeg`,
          `pushNotesLeg`, `pushBranchBoundedNotesExport`, `pushNotesWithReconcile`) and the notes push question
          (`syncNotesPushPromptSite`, `askSyncNotesPush`, `resolveSyncNotesPushQuestion`).
        - The outcome's `save` and `notes` leg records and `retryOffer` (`SyncOutcome`), the notes parts of the dry run
          (`dryRunNotesAction`, `describeNotesAction`) and rendering (`renderPairedNotesOutcome`,
          `partialPublishRecoveryLine`, and the notes records of the blocked, rebase, and inbound paths).
        - The worktree inspection failure's skipped `notes` record (`handlers/sync-worktree-inspection.ts`), and the
          audit's `notes` token: `SyncOutcomeSchema`'s `notes` variant (`lib/release/schema.ts`) becomes one carrying
          the worktree leg alone, and its encoding in `handlers/sync-audit.ts` goes. The store arm's skipped `state`
          records stay; the audit schema narrows in place at version 2.

    - `[ ]` **4.1.c Remove the Errand leg's partial-push marker**
        - `recordErrandPartialPushMarker` and `clearErrandPartialPushMarker` (`lib/user-sync/sync-state.ts`) with their
          barrel exports (`lib/user-sync/index.ts`), and their wrappers in `handlers/sync.ts`; the failure detail's
          `:marker-not-recorded` suffix (`errandPartialPushDetail`) and the success record's `marker-clear-failed`
          detail (`reconcileErrandSuccessRecord`).
        - `integration/errand-partial-push-marker.test.ts` goes with its subject; the Errand leg's remaining cases stay.
          The cases that call the two helpers go from `unit/save-load.test.ts` and
          `integration/local-sync-state.test.ts`, the latter's concurrent recorders case among them. Their re-exports
          leave `commands/user.ts` too, and their mocks leave `unit/sync-orchestrator.test.ts`, with its
          `marker-clear-failed` and `marker-not-recorded` expectations, and `unit/handlers/errand-check.test.ts`; the
          orchestrator's reconcile-result and collision cases stay. The marker's field in
          `PersistedLocalSyncStateSchema` stays with the local sync-state file until Task 6.2.
        - In `integration/multi-clone.test.ts`'s Errand describe, the multiple-merge-base and no-remote cases stop
          reading `partialPushErrand` from the local sync-state file and keep their collision, repair, outage, and
          reconcile assertions.

    - `commands/user/paired-push.ts`, `handlers/push-recovery.ts`, `commands/user/notes-push-retry.ts`,
      `commands/user/push-fetch.ts`, and `lib/user-sync/branch-bounded-notes-export.ts` go once nothing else calls them,
      with the notes result types in `commands/user/types.ts` that import from them, `unit/paired-push.test.ts`,
      `unit/push-recovery.test.ts`, `unit/notes-push-retry.test.ts`, `unit/push-fetch.test.ts`,
      `unit/notes-reconcile-push.test.ts`, and `integration/branch-bounded-notes-export.test.ts`.
    - Among what else still reaches them, in the same commit: `integration/user-notes-interleaving.test.ts` whole, which
      drives `reconcileNotesPush`; `integration/multi-clone.test.ts`'s two user-notes describes, whose harness and
      Errand describes stay; `integration/user.test.ts`'s `pushNotesWithReconcile` cases; the `runUserFetch`,
      `runUserPull`, and `runUserPush` cases in `integration/notes-writer-refusal.test.ts` and
      `integration/store-imported-seal.test.ts`; and the `handlers/push-recovery.ts` mocks in
      `unit/sync-orchestrator.test.ts`, `unit/user-handlers.test.ts`, and `unit/sync-store-leg.test.ts`, with the
      assertions they feed. `e2e/sync-state-producer.e2e.test.ts` goes whole, with the paired push whose marker it
      produces.
    - `e2e/sync-purity.e2e.test.ts`'s "notes cells over the in-repo store" describe goes, and its store-arm purity cases
      stay, with `PureEnvelope` losing its `notes` field (`SyncOutcome["notes"]`) and the file both its `SyncOutcome`
      import and the `useInRepoStoreForEach` import only that describe calls, which `lint:ts` would otherwise fail as
      unused; `e2e/user.e2e.test.ts`'s "sync orchestrator" describe, which checks the note `arc sync` saves, goes; and
      the isolated-tier list (`helpers/isolated-unit-mock-files.ts`) drops the four module-mocking unit suites this task
      removes (`unit/paired-push.test.ts`, `unit/push-recovery.test.ts`, `unit/push-fetch.test.ts`, and
      `unit/notes-reconcile-push.test.ts`).
    - Task 4.1's removed-surface search (`notes-cutover-notes-removal.md` § Removed-surface search) passes.
    - Prune what this task left unused in the size gate's record: `lint:ts` names it, `lint:ts --prune-suppressions`
      removes it, and the shrunk `eslint-suppressions.json` lands in the task's commit.

### `[ ]` **4.2 `arc sync`'s `-y` and `notesPush` — § 2.4, D5**

- _Goal:_ On both arms `arc sync` takes no `-y` (`--yes`), which `--no-input` replaces, and its JSON interlock state and
  the audit entry's snapshot carry no `notesPush`.

    - Build `test-first` (one behavior at a time):
        - `arc sync --help` shows no `-y`, and `arc sync -y` and `arc sync --yes` are refused as unknown options.
        - `arc sync --json`'s interlock state has no `notesPush`.
    - The `-y, --yes` option on `sync`'s registration (`cli.ts`), with `yes: "authority"` in its interaction binding
      (`withInteractionContext`) and `SyncOptions.yes`; `-y`'s option site in `syncCommandInputPolicyDeclarations`
      and its echo in the inspection failure path's JSON remedy argv (`handlers/sync-worktree-inspection.ts`);
      `--no-input` already makes the run non-interactive (`resolveInteractionContext`).
    - `notesPush` in `InterlockState` (`handlers/sync.ts`) and `SyncInterlockStateSchema` (`lib/release/schema.ts`). The
      audit schema narrows in place at version 2.
    - The fixtures and expectations that carry `notesPush` in an interlock state drop it: the sync interlock states
      `unit/sync-orchestrator.test.ts` expects, and the audit fixtures in `unit/release/audit-log.test.ts`,
      `unit/release/schema.test.ts`, and `unit/validation-surfaces/projection-fidelity.test.ts`. The resolved setting of
      the same name stays until Task 4.4. `e2e/materializing-fetch.e2e.test.ts` runs `sync --json --dry-run` without
      `--yes`, so the expected retry argv it derives from those args drops it too.
    - The direct `handleSync` calls that pass `yes: true` drop it and keep their non-interactive interaction contexts:
      the four in `integration/multi-clone.test.ts`'s Errand describe ("errand-ref cross-clone sync regression") that
      Task 4.1 leaves, in its reconcile, remote-only record, ambiguous-history, and unavailable-remote cases.
    - Task 4.2's removed-surface search (`notes-cutover-notes-removal.md` § Removed-surface search) passes.
    - Prune what this task left unused in the size gate's record: `lint:ts` names it, `lint:ts --prune-suppressions`
      removes it, and the shrunk `eslint-suppressions.json` lands in the task's commit.

### `[ ]` **4.3 The sync-state ref, the partial-push markers, and the machine-ID wrappers — § 2.7, D4**

- _Goal:_ Nothing reads or writes `refs/arc/user/<id>/sync-state`, nothing records a partial-push marker and no
  helper exists to clear one, and the machine ID has one source, `lib/store/machine-id.ts`, which adopts no legacy ID.

- _Note:_ The local sync-state file stays until Task 6.2: `runUserSave` and `runUserLoad` read and write it
  (`readLocalSyncState`, `writeLocalSyncState`), so it is notes code they reach (§ 4). Its marker fields go with it;
  until then a held save or load still drops a stale notes marker when it rewrites the file.

    - `[ ]` **4.3.a Remove the sync-state ref**
        - `syncStateRef` and the rest of `lib/user-sync/sync-state-ref.ts`, `sync-state-marker.ts`,
          `sync-state-merge.ts`, and `sync-state-publish.ts`, with `lib/user-sync/compaction-marker.ts` whole, whose
          writer and publisher write the ref, and their barrel exports. Their writers left in Tasks 3.1 and 4.1, and
          their one reader in Task 2.1.
        - `integration/sync-state-ref.test.ts`, `integration/sync-state-ref-reconcile.test.ts`,
          `integration/sync-state-marker-publish.test.ts`, `unit/sync-state-marker.test.ts`,
          `unit/sync-state-merge.test.ts`, and `unit/user-sync-compaction-marker.test.ts`.
        - `e2e/race-worker.ts` retires its `sync-state` arm, with `e2e/state-ref-race.e2e.test.ts`'s sync-state case.

    - `[ ]` **4.3.b Remove the partial-push markers and the wrappers**
        - `recordPartialPushMarker` and `clearPartialPushMarker` (`lib/user-sync/sync-state.ts`), whose callers left
          with the paired push, and `getOrCreateMachineId` and `getOrCreateMachineIdAtCommonDir`, whose callers are gone
          once Task 1.2 has moved the production actors, 4.3.a has removed the publisher (`sync-state-publish.ts`), and
          the race worker's `machine-id` arm has moved below, with the legacy readers they adopt from and their barrel
          exports (`lib/user-sync/index.ts`). The cases that call the two marker helpers go from
          `unit/save-load.test.ts` and `integration/local-sync-state.test.ts`. Their re-exports leave `commands/user.ts`
          too.
        - `MachineIdOptions.candidate` (`lib/store/machine-id.ts`), which only the wrappers set, with its cases in
          `unit/lib/store/machine-id.test.ts`; that suite's shared-ID case that goes through a wrapper calls the store
          module instead.
        - `e2e/race-worker.ts`'s `machine-id` arm calls `getOrCreateMachineId` in `lib/store/machine-id.ts`, so
          `e2e/state-ref-race.e2e.test.ts` keeps its first-writer and sibling-worktree convergence cases; the wrapper
          cases in `unit/save-load.test.ts` and `unit/user-sync/sync-state-read.test.ts` go.
        - Task 4.3's removed-surface search (`notes-cutover-notes-removal.md` § Removed-surface search) passes.
        - Prune what this task left unused in the size gate's record: `lint:ts` names it,
          `lint:ts --prune-suppressions` removes it, and the shrunk `eslint-suppressions.json` lands in the task's
          commit.

### `[ ]` **4.4 The three notes keys, `arc.notesPush`, and the update migrator — § 2.9, D5**

- _Goal:_ No configuration surface carries or reads `user.notes_push`, `session.init_pull.notes`, or
  `session.init_load.notes`, nothing reads `arc.notesPush`, and a configuration that still sets a key loads with
  `arc config validate` warning that it is unknown.

    - `[ ]` **4.4.a Pin the retired keys' absence**
        - `arc config status`, `arc config status --session-init --json`, the `config` slot of the session-init and
          session-recover envelopes, and `arc agenda session-init`'s `residual.config` carry none of the three keys; the
          wire-compatibility goldens (`e2e/session-envelope-compat.e2e.test.ts`, the recovery-audit goldens among them)
          change with them.
        - A configuration setting each of the three keys still loads, and `arc config validate` warns "Unknown key:
          '<key>' (possible typo?)" for each.

    - `[ ]` **4.4.b Remove the keys and their readers**
        - Their schema entries (`lib/config/schema.ts`); `ConfigSessionInitSettingsSchema` (`commands/config/status.ts`)
          and what it types, in place.
        - `resolveNotesPushPolicy` and `NOTES_PUSH_GIT_CONFIG_KEY` (`lib/config/resolved-settings.ts`), with the
          notes-push policy `resolveAllSettings` returns to every caller, and every other reader: `handlers/sync.ts`,
          `lib/config/index.ts`, `lib/config/status-reader.ts` (`TOLERANT_POLICY_KEYS`), `commands/config/status.ts`,
          `commands/config/types.ts`, `commands/config/validate.ts`, `commands/status/run.ts`, and
          `commands/status/types.ts`.
        - The writer, `buildConfigKeyOverrides` (`lib/config/index.ts`), loses `user.notes_push`'s solo and team
          default, so `arc init`, `arc update`, `arc reconfigure`, and the Markdown template-format plan
          (`lib/markdown/format-plan.ts`) write no notes key; their cases change with it.
        - Every test and fixture that names a retired key or the resolved policy drops it, or loses the case that pins
          it: a search of `__tests__/` for `notes_push`, `init_pull.notes`, `init_load.notes`, and `notesPush` finds
          nothing outside 4.4.a's unknown-key cases, the migrator's cases Task 4.4.c removes, and assertions that a
          surface carries none of them, such as Task 4.2's `notesPush` check. Among them are the shared configuration
          cases (`fixtures/config/cases.ts`) and their readers, the session-envelope goldens, the resolved settings the
          release handler and release suites build, the `arc.notesPush` override cases, and
          `e2e/config-validate.e2e.test.ts`'s `user.notes_push` line.

    - `[ ]` **4.4.c Remove the migrator and the configuration entries**
        - `migrateUserSyncPush` and `translateLegacyNotesPushValue` (`commands/update.ts`) with their cases.
        - The keys' entries and comments, the solo/team default note for `user.notes_push` among them, in the shipped
          template (`packages/arc-framework/arc/system/arc-config.yml`) and this repository's
          `.arc/system/arc-config.yml`. `session.remote_sync`, `push.interlock`, `session.init_pull.worktree`, and
          `session.init_pull.base` stay.
        - Prune what this task left unused in the size gate's record: `lint:ts` names it,
          `lint:ts --prune-suppressions` removes it, and the shrunk `eslint-suppressions.json` lands in the task's
          commit.

## **Phase 5:** The notes machinery left without a caller, the strategy cut, the references, and the notice

_Purpose:_ Sweep the notes code nothing outside the deletion set reaches any longer, cut the notes-concurrency strategy
to the lock, remove every remaining reference to a removed surface, and add the changelog notice, so the segment closes
on a complete, mechanically checked removal short of the held pieces.

_Exit criterion:_ The build, both type checks, the unit, integration, and E2E tiers, and the link audit pass at the
phase's head; a reference search outside `docs/` finds a removed surface only where § 1 exempts it or § 4 holds it; and
every module left in `lib/user-sync/` and `commands/user/` is a survivor (§ 3) or a held piece (§ 4).

### `[ ]` **5.1 The notes machinery no caller outside the deletion set reaches — § 2.1, § 2.10**

- _Goal:_ What remains of `lib/user-sync/` and `commands/user/` is a survivor (§ 3), a piece held for the tracked-state
  removal (§ 4), or a piece the in-repo implementation's removal deletes (§ 4), and nothing else in `src/` exists only
  for the notes code.

- _Note:_ Held until Task 6.2: `runUserSave`, `runUserLoad`, and the notes code they reach, which includes
  `lib/user-sync/notes-ref.ts` with `compaction-manifest.ts`, `merge.ts`, `projection.ts`, `orphan-classification.ts`,
  `retired-subdir.ts`, `materialized-baseline.ts`, `current-wu.ts`, `classifier.ts`, the local sync-state file in
  `sync-state.ts`, `commands/user/shared.ts` (`notesRef`), and `lib/git/user-sync.ts`'s manifest code; `compaction.ts`,
  whose snapshot compactor the import suites call to build their histories; `arc user save`, with the save summary it
  prints (`buildSaveSummary`, `hasSaveWarnings`, `commands/user/format.ts`); and `UserIOContext`'s note writer and
  reader. Kept for the in-repo removal: what `lib/user-surface-migration.ts` imports,
  the sealing guard, and the Errand helpers (§ 4).

- _Context:_ Surviving suites that call notes-module helpers keep them, and the helpers stay:
  `parseCrossWuEntries` (`unit/lib/store/concurrency/entries.test.ts`, `integration/store-personal-read.test.ts`) and
  `CrossWuShape` (`unit/user-sync/schema.test.ts`) for `mergeCrossWuFile`; `isCasRejectionError`
  (`integration/ref-tree-cas.test.ts`) for the Errand identity transaction; and the inbox writer's title-keyed
  `removeInboxEntry` (`integration/store-personal-write.test.ts`), which those suites keep (§ 4). The `refs/notes/`
  fixtures in `integration/check-source-git.test.ts` and `integration/decompose-v3-preflight-read-only.test.ts` test
  generic Git administration, not notes sync, and stay. `unit/user-sync/schema.test.ts` loses only its local
  sync-state cases, in Task 6.2.

    - `[ ]` **5.1.a Sweep the modules and exports**
        - Every module and export in the deletion set that the census at this head finds no caller for outside it and
          that the held pieces do not reach: among them `lib/user-sync/compaction-advisory.ts`,
          `compaction-retention.ts`, `inference.ts`, `note-set-relation.ts`, `notes-merge.ts`,
          `notes-publication-proof.ts`, and `cas-retry.ts`; `appendRemovalTombstones`, which has no production caller;
          `lib/user-sync/parser.ts`'s uncalled `matchInboxEntryTitle`; and `commands/user/format.ts` short of the held
          save summary, `ancestry-message.ts`, and `relative-time.ts`, with the notes result types in
          `commands/user/types.ts` that import from removed modules.
        - The `commands/user.ts` and `lib/user-sync/index.ts` barrels and the `lib/git/index.ts` re-exports keep only
          what survives or is held. `lib/git/user-sync.ts` keeps `DirEntry` for good, and its I/O function types
          (`ReadDirFn`, `ReadFileFn`, `WriteFileFn`) for the serializer until Task 6.2.
        - Constants, fields, types, branches, and detail strings only removed code reached go too (§ 1), among them the
          sealing guard's `sync` and `compact` guidance (`NOTES_GUIDANCE`, `lib/store/store-imported.ts`).

    - `[ ]` **5.1.b Remove the suites whose subject went**
        - Each test whose subject this phase or an earlier one removed: among them the publication suites
          (`integration/notes-publication-proof.test.ts`, `integration/notes-publication-history.test.ts`),
          `integration/ref-tree-cas-retry.test.ts`, `unit/relative-time.test.ts`, what remains of
          `unit/user-format.test.ts`, and the `unit/user-sync-*.test.ts` files of removed modules.
          `integration/user.test.ts` loses its `buildLoadSummary` import and assertion and keeps its restore assertions
          until Task 6.2, and `unit/user-sync-merge.test.ts` loses its `appendRemovalTombstones` cases. Survivors'
          suites keep their surviving cases.
        - Task 5.1's removed-surface search (`notes-cutover-notes-removal.md` § Removed-surface search) passes.

    - `[ ]` **5.1.c Prune the size gate's record for the sweep**
        - Run `lint:ts`, which names each suppression whose file or violation went, then `lint:ts --prune-suppressions`,
          and commit the shrunk `eslint-suppressions.json`.

### `[ ]` **5.2 `strategy-user-notes-concurrency.md` cut to the notes lock — § 2.12, D6**

- _Goal:_ The strategy governs only the notes lock: when a mutator takes it, how a stale holder is broken, and that
  break's residual, naming no surface this change removed, and its `STRATEGY-INDEX.md` entry names only the lock.

- **Additional Context:** `notes-cutover-notes-removal.md` § A1 — the notes-concurrency strategy cut.

    - Keep the lock-serialized discipline as it applies to the lock's surviving holders (the reference reconcile's two
      arms, `arc rename`'s in-repo workspace move, and the `locks.notes` port), the stale-lock break through
      `lib/advisory-lock.ts`'s break-lock, the break-lock residual, and a review checklist for the lock.
    - The CAS-guarded and lock-free disciplines, the temporary-ref rules, the operating boundaries, and the other
      residuals go: every mutator they govern is gone. A head note the documentation rewrite added goes with them.
    - The `STRATEGY-INDEX.md` entry consults the strategy before adding or changing a holder of the notes lock.

### `[ ]` **5.3 The references to the removed surfaces — § 2.11**

- _Goal:_ No tracked file outside `docs/` names a removed command, option, key, slot, or module, except the records § 1
  exempts, and the link audit passes.

    - The census's reference sweep at this head, over source, tests, the shipped `arc/` tree, the package's
      configuration, this repository's `.arc/` and `.github/`, and the root `scripts/`: remedy and log text naming
      `arc user push` and its siblings, help, prose mentions, examples, and links.
    - `.arc/reference/TECHNICAL-OVERVIEW.md`: § Customization Surfaces' "user-notes push behavior" and the sentence in
      § Cross-Machine User State that has the `arc user` group handle push, pull, and load and `arc sync` orchestrate
      user-notes sync. The rest of that section is the documentation rewrite's.
    - Exempt: point-in-time records, tests asserting a surface is absent, the dormant code § Non-Goals keeps, and
      doctrine the documentation rewrite owns, where only the reference goes.
    - Run `lint:arc:links` and the integration content tier (`arc check run test:integration:content --range`), since
      this task edits shipped ARC Markdown the integration tests read.

### `[ ]` **5.4 The changelog notice — D5**

- _Goal:_ `arc update` shows a breaking-change notice for this removal to a project moving past it, with no
  compatibility alias.

    - An entry in `packages/arc-framework/changelog/versions.json`, keyed by the version `package.json` names when this
      change lands, or added to that version's entry when one exists. It names the nine removed `arc user`
      subcommands, with `arc inbox` replacing `inbox-list`; the three retired keys, among them in `arc config status`,
      the session envelopes' `config` slot, and the agenda document's `residual.config`; `arc sync`'s `-y`, with
      `--no-input` replacing it, and its output's `notesPush`; `arc status`'s user section; and the session-init
      envelope's removed slots and `recommendedCombinedPrompt`.
    - Re-key the entry at landing if `package.json`'s version has moved (`filterChangelogRange`).

### `[ ]` **5.5 The removal short of the held pieces** — validate exit criterion at segment scope

- _Goal:_ Phase 5's exit criterion holds at the phase's head, with the scenario run and its result recorded.

    - Request `arc check segment` and `arc check run build`; push the phase head and dispatch hosted CI on it
      (`gh workflow run ci.yml --ref <branch>`) for the integration and E2E tiers, recording the run id.
    - Run the reference search and list what remains in `lib/user-sync/` and `commands/user/` against § 3 and § 4.

## **Phase 6:** The deletions held for the tracked-state removal, and the owner's clones cleaned

_Purpose:_ Once `main` carries the tracked-state removal, merge it, re-run the census, delete the notes code its callers
held, and remove the notes residue from the owner's clones, so Goals 2 and 4 hold and verification can run.

_Mode:_ `replication` — closes on no notes-era code, ref, file, or setting left.

_Exit criterion:_ With `main` merged in after the tracked-state removal landed, a search of `src/` finds no read or
write of a `refs/notes/` ref or the sync-state ref, `UserIOContext` has no note writer or reader, the census finds no
caller outside § 1's classes, and no clone of the owner's or `origin` holds a notes-era ref, file, or setting.

### `[ ]` **6.1 `main` merged with the tracked-state removal, and the census re-run — § 6, § 7**

- _Goal:_ The work branch carries the tracked-state removal from `main`, and the census at the merged head shows which
  of § 4's held pieces have lost their last caller outside the deletion set.

    - Wait for `cutover-tracked-state-removal` to land; run `arc save`, then merge `main` (never rebase the pushed
      branch), resolving overlaps with this change's earlier removals, unless Phase 3 already merged it. Regenerate
      the session-envelope goldens once after the merge (`UPDATE_SESSION_ENVELOPE_GOLDENS=1`) rather than resolving
      them by hand, and reconcile `HELP_GROUPS` (`lib/cli-help-content.ts`) with the merged command tree.
    - Re-run the census: the import (`lib/store/ref/import/`), the window's tooling, their suites, and `arc user open`'s
      reconcile are gone, so their calls leave § 1's classes. A held piece something else still reaches stops for the
      spec. The run also records the callers of `removeStaleUserWuSubdir` (`commands/user/open.ts`), which the held
      retired-subdirectory reconcile calls and the tracked-state removal keeps. Record the run in the notes.

### `[ ]` **6.2 The notes save/load core and `UserIOContext`'s note fields — § 4, D2**

- _Goal:_ No code reads or writes a notes ref or the local sync-state file, its partial-push markers among them:
  `arc user save`, `runUserSave`, `runUserLoad`, and what only they reached are gone, and `UserIOContext` has no note
  writer or reader.

    - `[ ]` **6.2.a The save/load core**
        - `arc user save`: its registration, input declaration, help, and `handleUserSave`, with its cases in
          `unit/user-handlers.test.ts` and `e2e/user.e2e.test.ts` and its place in
          `unit/lib/cli-help-coverage.test.ts`'s `user` groups; `arc user --help` then lists none of the nine, and
          running `arc user save` fails with `unknown command 'save'`, as `e2e/cli-help.e2e.test.ts` pins for a removed
          command. The save summary it prints goes with it (`buildSaveSummary`, `hasSaveWarnings`), and with them what
          remains of `commands/user/format.ts` and its barrel entries.
        - `commands/user/save-load.ts` whole, with the sealing guard's calls in `runUserSave` and `runUserLoad`, and the
          notes code only they reach, which Task 5.1's note lists: the notes-ref readers with the compaction manifest,
          `projectManifest`, orphan classification, the retired-subdirectory reconcile, the materialized-baseline stamp,
          `resolveCurrentWuName`, the tombstone writers, `notesRef` (`commands/user/shared.ts`), and
          `lib/git/user-sync.ts`'s manifest, allowlist, size cap, secret exclusions, and I/O function types
          (`isAllowedFile`, `MAX_FILE_SIZE`, `isSafeManifestPath`, `serialize`, `deserialize`, `ReadDirFn`,
          `ReadFileFn`, `WriteFileFn`), with their re-exports in `lib/git/index.ts` and the `lib/user-sync/index.ts`
          exports of what goes; `lib/user-sync/compaction.ts`; `removeStaleUserWuSubdir` (`commands/user/open.ts`), with
          its direct case in `integration/user.test.ts` and its `commands/user.ts` re-export, when Task 6.1's census
          found the reconcile its last production caller; and the sealing guard's `save` guidance. What
          `lib/user-surface-migration.ts` imports stays for the in-repo removal, and so does the guard's
          `projected-files` guidance, which `arc rename`'s moved workspace move passes.
        - The suites whose subject goes: `unit/save-load.test.ts`; the held modules' unit suites
          (`unit/user-sync-notes-ref.test.ts`, `unit/user-sync-compaction-manifest.test.ts`,
          `unit/user-sync-orphan-classification.test.ts`, `unit/user-sync-retired-subdir.test.ts`,
          `unit/user-sync-current-wu.test.ts`, `unit/user-sync-compaction.test.ts`) and
          `unit/user-sync-projection.test.ts`'s `projectManifest` cases, since `projection.ts` stays for
          `stripTombstoneSections`; `unit/git/user-sync.test.ts`, the serializer's suite;
          `integration/notes-writer-refusal.test.ts`; the cases left that drive the writers'
          own seal (`integration/store-imported-seal.test.ts`, `e2e/user.e2e.test.ts`); and
          `integration/user.test.ts`'s remaining notes cases, the manifest helpers' (`hashSyncManifest`,
          `serializeSplitUserManifest`) and the retired-subdirectory reconcile's among them.
        - `e2e/race-worker.ts`'s `notes` arm and its `notesRef` import, with `e2e/state-ref-race.e2e.test.ts`'s two
          notes-write cases; the notes lock keeps its own suite (`unit/user-sync-notes-lock.test.ts`).
        - `e2e/wu-reconcile.e2e.test.ts`'s case "reconciles managed user targets without advancing notes or the
          materialized baseline" drops its `arc user save` setup, its comparisons of the notes ref and the
          materialized-baseline stamp, and the clause of its title that names them, and keeps its session
          recommendation, inspect and apply, inbox edit, and working-memory and session-notes assertions.
        - `unit/locus/user-sync-exclusion.test.ts` goes whole, since it tests the serializer, and leaves the portability
          suite list (`PORTABILITY_SUITES`, `lib/local-vitest-runner.ts`), whose entries
          `unit/vitest-controller-logic.test.ts` requires to name existing files;
          `integration/store/projection/command-hooks.test.ts`'s case for both saves keeps its root `arc save` half; and
          the agenda's husk-cleanup guidance (`manualHuskCleanup`, `commands/agenda/cleanup.ts`) names `arc save`
          whatever the backend: `saveCommand` loses its `arc user save` arm, and the two cases in
          `unit/agenda/cleanup.test.ts` that expect `arc user save` where no store is passed ("keeps manual-only cleanup
          subject to inspection and saving personal state" and "quotes manual husk commands and keeps them
          non-executable") expect `arc save`. The in-repo store's refusal of `arc save` and its hand-written handoff
          stop naming `arc user save`: `projectionSaveStep` and `handoffWriteStep` (`lib/store/pre-flip-steps.ts`) lose
          that clause, so the refusal names only the commit of edited tracked files, and the two cases in
          `unit/lib/store/pre-flip-steps.test.ts` that expect it expect it absent.
        - Task 5.3's reference sweep, re-run for what this task removes: among them `strategy-session-operations.md`'s
          two mentions of `arc user save`, in both copies, where only the reference goes.

    - `[ ]` **6.2.b The local sync-state file**
        - What remains of `lib/user-sync/sync-state.ts`: `LOCAL_SYNC_STATE_FILENAME`, `readLocalSyncState`,
          `writeLocalSyncState`, `getUserInternalDir`, and `NO_COMPARABLE_SOURCE_COMMIT`;
          `PersistedLocalSyncStateSchema` with its marker fields (`partialPush`, `partialPushErrand`) and its
          `local-sync-state` registration (`lib/validation-surfaces/registry.ts`), and their barrel exports.
        - `integration/local-sync-state.test.ts`, `unit/user-sync/sync-state-read.test.ts`,
          `unit/user-sync/sync-state-write-validation.test.ts`, and `unit/user-sync/schema.test.ts`'s local sync-state
          cases (`PersistedLocalSyncStateSchema`, `LocalSyncStateSchema`, `normalizeLocalSyncState`), whose
          entry-contract cases stay. `unit/validation-surfaces/registry.test.ts` loses its local-state import, the
          binding assertion, and `local-sync-state` in both of its schema inventories; its audit and configuration cases
          stay. `unit/validation-surfaces/projection-fidelity.test.ts` loses its `PersistedLocalSyncStateSchema` import
          and the "matches persisted sync-state runtime acceptance" case.

    - `[ ]` **6.2.c `UserIOContext`'s note writer and reader**
        - `writeNote` and `readNote` (`commands/user/types.ts`) and `createUserIOContext`'s `writeGitNote` and
          `readGitNote` (`lib/io-context.ts`); `makeUserIO` (`__tests__/helpers/integration.ts`) stops building them;
          the `readNote` case in `integration/git-executor.test.ts` goes. The notes result and error types in
          `commands/user/types.ts` go with them, `UserSaveError` and `UserSaveVerificationError` among them, with their
          barrel exports and `isHandledError`'s `UserSaveError` branch (`handlers/shared.ts`); its `UserFacingError`
          branch stays for its callers.
        - The typed `UserIOContext` literals that set `readNote` and `writeNote` change with the interface:
          `helpers/agenda-fixtures.ts`, `integration/user-inbox-remove.test.ts`, `unit/identity-setup-store.test.ts`,
          `unit/status/run.test.ts`, `unit/user-inbox-store.test.ts`, `unit/work-unit/executor-context.test.ts`,
          `unit/work-unit/store-withdrawal-recovery.test.ts`, and `unit/work-unit/verbs/promote-demote-store.test.ts`.
        - Task 6.2's removed-surface search (`notes-cutover-notes-removal.md` § Removed-surface search) passes.
        - Prune the size gate's record as in Task 5.1.c.

### `[ ]` **6.3 The notes residue on the owner's clones and `origin` — § 5, D8**

- _Goal:_ No clone of the owner's holds a notes-era ref in any namespace, a notes-era machine-local file, or the
  `arc.notesPush` setting, and `origin` holds no notes-era ref.

- _Note:_ A step run by hand with the owner present, after the window has closed and after Task 6.2; no shipped code.
  Deleting refs is irreversible, so each clone's list is shown to the owner before anything is removed. The owner is
  keeping the moved-aside notes ref (`refs/retired-notes/arc/user/<id>`) until they say it is no longer needed, so
  6.3.b removes it only on that word.

    - `[ ]` **6.3.a List the residue on each clone**
        - The notes namespaces, which only the notes code wrote, for any identity: every ref under
          `refs/notes/arc/user/` or `refs/arc-sync-temp/`; every ref beginning `refs/arc/user/<id>/sync-state`; and
          every ref directly under `refs/backup/` whose name, with no further `/`, begins `arc-user-<id>-compaction-g`,
          the pattern the compaction's own pruner lists its backups by (`pruneExpiredBackupRefs`,
          `commands/user/compact.ts`). They hold every temporary ref § 5 lists, in its current shape and its earlier
          ones. Any other ref, a copy the store leaves under `refs/arc/tmp/` among them, is notes-era only by its tip,
          as below.
        - Run the walk that builds the list, the check, and the listing below in the clone and in every Git directory
          under its `<common Git directory>/arc/` (`git --git-dir=<it> …`): the store kept in a Git directory of its
          own, `arc/store` (`readRefRepository`, `lib/store/ref/repository.ts`), and the build and set-aside copies an
          unfinished layout move leaves beside it, `arc/store-migrate-build` and `arc/store-migrate-old`
          (`moveHeldLayout`, `lib/store/ref/migrate-layout.ts`). The store's refs live there, and before `2b6645b2c7` a
          store layout move (`layoutRefs`, `lib/store/ref/migrate-layout-build.ts`) could carry the sync-state ref
          there. The `origin` listing and fetches run in the clone itself. Run every git command in the step with
          replacement objects disabled (`git --no-replace-objects …`), as `readImportNotesTip` does
          (`lib/store/ref/import/personal-recent-notes.ts`), so a replacement ref cannot change a ref's object or what
          it peels to.
        - Before anything else, stop and show the owner any Git directory the step walks below, a clone's own or one
          under its `<common Git directory>/arc/`, that is shallow or has grafts
          (`git rev-parse --is-shallow-repository`, its `info/grafts`); any linked worktree holding a private ref
          (`refs/worktree/`, `refs/bisect/`, or `refs/rewritten/`, listed in each worktree that `git worktree list`
          names); and an `origin` whose push URLs (`git remote get-url --push --all origin`) are anything but its one
          fetch URL. When it lists `origin` below, stop too on any ref it selects that `git ls-remote --symref origin`
          shows as a symbolic ref. The step is written for clones and an `origin` with none of these.
        - First list every ref `origin` advertises, with its tip (`git ls-remote origin`), tags peeled, and select by
          name those in the notes namespaces.
        - Then, before any clone is listed, build the list of notes-era commits: `git rev-list` in each of the owner's
          clones over every ref there in the notes namespaces and over the moved-aside ref, the residue refs, and the
          hand-made backups § 5 names, every one of them, since a compaction starts a parentless lineage that no single
          history covers and a leftover temporary ref can be the only ref in a clone that still reaches an old lineage;
          and over the tip of each `origin` ref selected by name, fetched into one of the clones without making a ref
          there (`git fetch --refmap= --no-tags --no-prune --no-prune-tags origin <ref>`, which writes only
          `FETCH_HEAD`), each fetched tip compared with the one `origin` listed; a ref that changed stops the step,
          which shows the owner its listed and current IDs. A compaction pushes its backup of the old tip to `origin`
          alone, so a clone can hold a ref at that tip, or at a commit before it, without the backup.
        - Check the list before using it. No commit in it may be reachable, in any clone, from a branch, a
          remote-tracking branch, a tag whose tip, peeled to a commit, is not itself in the list, a ref under
          `refs/arc-remotes/`, or a ref under `refs/arc/` outside `refs/arc/tmp/` and the notes namespaces, and none may
          be the tip of such a branch or ref that `origin` advertises; a tag at a notes-era commit is residue, listed by
          its tip. Notes history shares no commit with them, so a hit means a ref was taken as notes-era that is not:
          stop, and show the owner the ref whose walk reached it before anything is listed. The check cannot see a ref
          wrongly taken as notes-era when nothing it protects shares that ref's history, so the listing shows what
          selected each ref, and the owner's approval of each list decides. A ref the owner rejects as not notes-era is
          not notes-era, whatever its name. The rejection names the Git directory (a clone's own, one under its
          `<common Git directory>/arc/`, or `origin`), the ref, and its raw object ID as listed, and covers that ref at
          that value alone: it no longer seeds the list and is selected neither by name nor by tip, and the list is
          rebuilt without it, checked again, and every clone and `origin` listed again. Keep the list the approved
          listings were built from, with the rejected refs, as a file outside the clones until verification has checked
          the Success Criterion on the owner's clones and `origin`; the listing, its re-run, Task 6.4, and that check
          all test against both, since the list's refs are gone by then.
        - Then list each clone's residue by § 5's rules, not its counts: every ref whose tip, peeled to a commit as
          `origin`'s listing peels its tags (`git --no-replace-objects rev-parse <ref>^{commit}`), is in that list, less
          any the owner rejected, the refs walked among them, each with its raw object ID and what selected it: its
          namespace, its name in § 5, or the walked refs whose history holds its tip; every notes-era machine-local file
          (`.sync-state.json`, its lock `.sync-state.lock` and that lock's `.sync-state.lock.break`, the staging files
          the atomic writes leave beside `.sync-state.json` and `materialized-baseline.json` (`.<name>.<hex>.tmp`), the
          notes-load backups, the compaction nudge marker, the legacy checkout-local `.machine-id`, and
          `materialized-baseline.json`); and the clone's `arc.notesPush`. The notes lock's `.notes.lock` and its
          `.break` stay, since the lock survives.
        - On `origin`, the notes-era refs are those selected by name and every other ref whose peeled tip is in the
          list, less any the owner rejected, each shown with what selected it as on the clones. No other ref on `origin`
          is notes-era, another tool's notes or backups among them.

    - `[ ]` **6.3.b Remove it, with the owner's approval**
        - Delete each clone's listed refs, each only at the raw object ID the owner approved
          (`git update-ref --no-deref -d <ref> <ID>` in its Git directory), and its listed files and setting; delete any
          notes-era ref on `origin` only with the owner approving that push, and only at its approved ID
          (`git push --force-with-lease=<ref>:<ID> origin :<ref>`). A deletion refused because its ref changed since its
          listing stops the step: show the owner the ref, its listed and current IDs, and what has been deleted so far.
          Re-run the listing against the kept commit list and rejected refs, and record both runs in the notes.

### `[ ]` **6.4 Nothing notes-era left** — validate exit criterion at segment scope

- _Goal:_ Phase 6's exit criterion holds at the phase's head, with the scenario run and its result recorded.

    - Request `arc check segment`; run the `src/` search for `refs/notes/` and sync-state ref reads and writes, the
      census, and Task 6.3's listing against the kept commit list and rejected refs.

## **Phase 7:** Verification

### `[ ]` **7.1 Complete verification** — load and follow `verify-work-unit.md`

---

## Success Criteria

- `[ ]` The census, redone at the verified head with `main` merged in, places every caller into the deletion set in a
  class of § 1 and finds no member no rule covers.

- `[ ]` `arc user --help` lists none of `save`, `load`, `push`, `fetch`, `pull`, `compact`, `status`, `sync`, or
  `inbox-list`; `arc status` and `arc status --json` carry no user section; `arc sync --help` shows no `-y`; and
  `arc sync --json` carries no `notesPush` in its interlock state.

- `[ ]` `arc status --session-init --json` carries no `partialPushMarker`, `compactionAdvisory`, `retiredSubdirs`, or
  `recommendedCombinedPrompt`, and its `user` slot is the store's value or `null`; its `config` slot, the
  session-recover envelope's, `arc agenda session-init`'s `residual.config`, and `arc config status` carry none of the
  three retired keys.

- `[ ]` `arc config validate` warns that a set retired key is unknown, nothing in source reads any of the three keys or
  `arc.notesPush`, and neither the shipped template nor this repository's configuration carries them.

- `[ ]` A search of `packages/arc-framework/src/` finds no read or write of a `refs/notes/` ref or of the sync-state
  ref.

- `[ ]` The store's default ports and the projection's engine ports take the machine ID from `lib/store/machine-id.ts`,
  and no source reads a legacy machine ID from a checkout-local `.machine-id` or from `.sync-state.json`.

- `[ ]` `arc rename`'s in-repo workspace move still refuses once the store is imported, still takes the notes lock, and
  still moves the directory, with no notes save.

- `[ ]` The survivors' suites pass unchanged: inbox state and reminders, `arc inbox`, the Errand execution offers, the
  reference reconcile, and the inbox writer.

- `[ ]` A search of the repository's tracked files outside `docs/` finds a removed command, option, key, slot, exported
  symbol, or file path only in the changelog entry, the point-in-time records § 1 exempts, tests that assert a removed
  surface is absent, the dormant code § Non-Goals keeps, and the shared pieces § 4 keeps for their last caller.

- `[ ]` Once Task 6.3 has run, no clone of the owner's holds a notes-era ref in any namespace, a notes-era machine-local
  file, or the `arc.notesPush` setting, and `git ls-remote origin` lists no notes-era ref.

- `[ ]` `strategy-user-notes-concurrency.md` and its `STRATEGY-INDEX.md` entry govern only the notes lock, and the
  strategy names no surface this change removes.

- `[ ]` All quality gates pass: the build, both type checks, the unit, integration, and E2E tiers, and the link audit.

- `[ ]` Ready for integration
