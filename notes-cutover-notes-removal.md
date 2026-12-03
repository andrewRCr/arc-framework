# Notes: Cutover Notes Removal

## A1 — the notes-concurrency strategy cut

The Owner decided on 2026-12-01 (1:13 pm CT) that this change takes the cut of `strategy-user-notes-concurrency.md` and
its `STRATEGY-INDEX.md` entry. Its deletion of notes sync is what makes the cut possible, and `cutover-documentation`'s
specification (§ 5) leaves the cut to this change. The approach follows the inbound capture that carried the work: cut
the strategy to the notes lock's disciplines, and retire it only once the lock leaves.

Superseded text of § Non-Goals ¶4:

> **Strategy and ADR rewrites** stay with the change that rewrites ARC's documentation to the store model,
> `cutover-documentation`. That covers the notes prose in the shipped strategies and the ADRs, `arc join`'s notes
> message, `strategy-user-notes-concurrency.md`, and `TECHNICAL-OVERVIEW.md` § Cross-Machine User State. This change
> removes only the references to the surfaces it removes (§ 1).

Superseded text of D6:

> **D6. References follow § 1's rule.** The strategy that governs user-notes concurrency
> (`strategy-user-notes-concurrency.md`) is project-internal. It still governs the notes lock D3 keeps, through its lock
> and stale-break disciplines, so it stays live doctrine. This change edits only the references in it to the surfaces
> it removes, and leaves its rewrite to the documentation rewrite (§ Non-Goals). _ADR:_ `none`, tactical.

`cutover-documentation` adds a note at the strategy's head saying that notes writes, loads, and publication refuse once
the store is imported, and that the lock's disciplines still hold. If that change lands first, the cut takes the note
with the rest: Success Criterion 11 leaves nothing in the strategy that names a removed writer.

## Inbound dispositions

At the owner's pass on 2026-12-02 (4:13 pm CT), both pending inbound entries folded into this change by own-work
coverage: the specification and the task list already carried them, and neither changed.

| Entry                            | Outcome | Fold location            | Reason            |
| -------------------------------- | ------- | ------------------------ | ----------------- |
| `790237ed`, the strategy cut     | fold    | § 2.12, D6, A1; Task 5.2 | own-work coverage |
| `a14a10de`, the Owner's decision | fold    | § 2.12, D6, A1; Task 5.2 | own-work coverage |

## Delegated implementation

On 2026-12-01 (3:35 pm CT) the Owner approved a project-wide execution relaxation under `DEV-RULES.ARC` § Sub-agent
scope: the implementation work of a work unit's or Errand's task list (code, tests, and the documentation that lands
with them) may be built by a delegated agent of another model. Planning artifacts (drafts, specs, task lists) and every
judgment step stay with the primary. It ends at the prerelease, when the Owner re-reads it, or sooner if the Owner
revokes it. Errand `aa0b9e4e` writes it into `DEV-RULES.PROJECT.md`; until that lands, this note carries it for this
unit.

Under it, the host's build selection (`agent-run --which build`) picks the model. The primary reviews each diff against
its task and the spec, runs the checks itself, and keeps the gates and the commit.

## Census at task generation

Run on 2026-12-01 at `2cbfb446f3`, the planning branch with `main` merged in after the flip (#1410), the projection
change (#1413), and seven later fixes. The flip had landed before the task list was generated, so this run takes the
place of both the run against the flip's branch head and the settling run the spec places at the flip's landing; Task
1.1 repeats it at activation against whatever has merged since. The import-graph sweep resolves every relative
`import`, `export … from`, dynamic `import()`, and `vi.mock()` in `src/`, `__tests__/`, and `scripts/`.

**Size.** `lib/user-sync/`, `commands/user/`, `handlers/user-sync.ts`, `handlers/push-recovery.ts`,
`handlers/user-inbox-list.ts`, and `lib/git/user-sync.ts` hold 13,762 lines, survivors included.

**Conditional members the spec leaves to the census.**

- The agenda's notes channel (§ 2.5): the flip removed all of it. `commands/agenda/combine.ts`, `notes.ts`, and
  `legacy-materialize.ts` are gone (`091f72c039`), `SyncChannels` is `"all" | "none"`, and `CHANNEL_POLICIES` holds no
  `notes:pull` or `notes:load` entry. No agenda task remains.
- `lib/git/user-sync.ts` keeps what code outside the notes code uses: `DirEntry`, read by `UserIOContext.readDir`,
  `lib/io-context.ts` (`readUserDir`), the handoff session-notes path resolver (`lib/handoff/session-notes-path.ts`),
  and `commands/user/open.ts`. Its own I/O function types (`ReadDirFn`, `ReadFileFn`, `WriteFileFn`) serve only the
  serializer and the retired-subdirectory detection; every other module takes those types from `lib/template/`. The
  notes manifest, allowlist, size cap, secret exclusions, and function types go (§ 2.1, § 4).
- `MachineIdOptions.candidate` (`lib/store/machine-id.ts`) has one caller, the legacy adoption in the machine-ID
  wrappers, so it goes with them (§ 1, Task 4.3).

- The in-repo-targeting suites: the flip kept them under an explicit in-repo override (`ARC_IN_REPO_STORE`), among them
  the notes-writer refusal suites and the reconcile E2E's in-repo group, so they stay here under § 1's test rule.

**Outside callers by class (source).**

- **Survivors (§ 3):** `handlers/errand.ts` and `commands/errand-next.ts` (inbox writer, execution offers,
  `withLockedUserInbox`); `lib/inbox/listing.ts` (`listInboxEntriesNamingTarget`); inbox state and reminders and
  `lib/store/kinds/personal-inbox.ts` (`EntryParse`); `lib/store/legacy-inbox-origin.ts` and
  `lib/store/session-notes-fields.ts` (entry helpers); the notes lock's callers (D3); every `UserIOContext` taker.
- **Deleted by the tracked-state removal first:** `lib/store/ref/import/` (`personal.ts`, `personal-notes.ts`,
  `personal-recent-notes.ts`, `personal-disk.ts`, `personal-note-manifest.ts`, `inbound-entries.ts`,
  `pending-entries.ts`, `transient.ts`, `session-context.ts`), `scripts/cutover-window/` (`rehearse-prepare.ts` reads
  `listInboxEntryTitles`), `arc user open` and `close`, and `arc user inbox-mark-execute-bound`.
- **Dormant hosts losing a notes leg (D1):** `lib/store/in-repo/pull.ts`, `sync.ts`, `sync-outcomes.ts`, and
  `sync-io.ts`; `handlers/sync.ts`'s capability-false arm; `handlers/status.ts`'s capability-false `user` slot;
  `createHandoffProbes`; `commands/rename.ts`'s workspace port.
- **Kept for the in-repo implementation's removal (§ 4):** `lib/user-surface-migration.ts` (`classifyUserSyncPath`,
  `mergeCrossWuFile`, `shapeForFile`) and the sealing guard.
- **Live hosts whose notes part goes (§ 2):** `cli.ts`, `command-input-registrations.ts`, `handlers/user.ts`,
  `handlers/shared.ts`, the `commands/user.ts` and `lib/user-sync/index.ts` barrels, `commands/status/` (`run.ts`,
  `format.ts`, `schema.ts`, `types.ts`), `handlers/status.ts`, `handlers/status/session.ts`,
  `lib/session-init/recommended-action.ts`, `lib/session-envelope/registry.ts`, `lib/validation-surfaces/registry.ts`,
  `lib/store/default-ports.ts` and `lib/store/projection/engine-ports.ts` (D4), `handlers/sync.ts`,
  `lib/release/schema.ts`, `lib/config/`, `commands/config/`, `commands/update.ts`, `lib/io-context.ts`, and the
  `lib/git/index.ts` barrel.

**Tests.** 234 test files import the notes code, a barrel, or `lib/io-context.ts`; most take only `createGitExec` or
`UserIOContext` and are unaffected. The suites whose subject goes are named under the task that removes the subject.
`UserIOContext.readNote` has a case in `integration/git-executor.test.ts`, and `makeUserIO`
(`__tests__/helpers/integration.ts`) builds the note writer and reader both; they change with Task 6.2.

## Held until Task 6.2

Spec § 4 holds, until `main` carries the tracked-state removal, the notes code that the import, the window's tooling,
their suites, and `arc user open`'s reconcile reach (§ 7): `arc user save` with the save summary it prints,
`runUserSave`, `runUserLoad`, the notes code they reach, the snapshot compactor, and `UserIOContext`'s note writer and
reader. The hold covers the functions, types, and constants reached, not every export of the modules they lie in. At
task generation they lay in `lib/user-sync/notes-ref.ts` with `compaction-manifest.ts`, `merge.ts`, `projection.ts`,
`orphan-classification.ts`, `retired-subdir.ts`, `materialized-baseline.ts`, `current-wu.ts`, `classifier.ts`, the local
sync-state file in `sync-state.ts`, `commands/user/save-load.ts`, `commands/user/shared.ts` (`notesRef`),
`commands/user/format.ts` (`buildSaveSummary`, `hasSaveWarnings`), `commands/user/open.ts` (`removeStaleUserWuSubdir`),
`lib/git/user-sync.ts`'s manifest code, `lib/git/ancestry.ts` (`filterCommitsReachableFromHead`,
`reduceCommitsToCausallyMaximal`), and, for the note writer and reader, `commands/user/types.ts` (`writeNote`,
`readNote`) and `lib/io-context.ts` (`writeGitNote`, `readGitNote`). Two members are held whole: `arc user save`, which
the window's rehearsal runs through the built CLI, with its registration, input declaration, help, and handler; and
`lib/user-sync/compaction.ts`, whose snapshot compactor the import suites call, and whose adoption writer goes with it
in one piece.

Phase 5's sweeps leave the held code and both whole members intact, their branches and remedy text included. Task
5.1.a's sweep removes what else in those modules it finds no caller for, such as `appendRemovalTombstones` in
`merge.ts`. Task 6.2 removes the held code, apart from what § 4 keeps for the in-repo implementation's removal, such as
`mergeCrossWuFile` and `classifyUserSyncPath` with the code they reach.

## Removed-surface search

Each task that removes code changes, in the same commit, every test, helper, fixture, golden, and inventory under
`packages/arc-framework/__tests__/` that reaches what it removes, and keeps their assertions on what survives. A file
reaches a removed surface through an import, a mock, or a dynamic import; a typed literal of a removed field or option;
a built-CLI run of a removed command or option; a trace, help, or output string only removed code produces; an exact
inventory of modules, files, or commands; or a disk or ref state only removed code writes. The type checks catch an
import, a dynamic import, and a typed literal at a task's end, but not a mock, which names its module by a string. The
test checks a task runs at its end select tests from what the task changed, not from what still reaches what it removed,
so the rest are found by searching for what the task removes.

A task's search passes when every hit it finds, counted one by one rather than by file, is in a change that task or an
earlier one names; is in a change the later task that removes the code it reaches names, and stays until then; asserts
the surface absent; or holds the term as data no removed code reads or produces: a foreign-ref fixture, a path a
classifier sorts, or an argv the agenda schema checks. A task that deletes a test file also searches outside
`__tests__/` for that file's path, since a source list, such as a portability selector, can name it. A removing task
also removes what its removals leave unused in source and tests, such as an import, a local helper, or a fixture
constant, which the source type check and lint report at its end, and lint alone for tests, whose type check leaves
unused declarations unreported: Task 3.2's schema removal leaves `commands/user/types.ts`'s `z` type import and
`commands/user/session-init-schema.ts`'s local `freshness` and `drift` schemas unused, and may leave that file's own `z`
import unused too. Task 1.1 re-runs every search at activation and amends the files each task names; each task re-runs
its own before its commit. The terms, as regular expressions over file contents:

- **Task 2.1:** `partialPushMarker`, `compactionAdvisory`, `retiredSubdirs`, `recommendedCombinedPrompt`,
  `notes-compaction-advisory`, `partial-push-marker-surface`, `retired-subdir-detection`,
  `NOTES_COMPACTION_NUDGE_MARKER`, `inferRetiredSubdirs`, `composeNotesPromptText`, `composeCombinedPrompt`,
  `resolveCleanArmNotesVerdict`, `NotesSessionInitUserValueSchema`, `isNotesSessionUser`, `userSessionInit\(`, and
  `ls-remote origin refs/notes`.
- **Task 2.2:** `pullPersonal`, `notesPublish`, `sync-io`, `notesIO`, `publishes\[1\]`, `toHaveLength\(2\)`,
  `"pushed", "pushed"`, `syncNotesRef`, and `\.push\(\)` in a suite that selects the in-repo store.
- **Task 3.1:** `handleUser(Load|Push|Fetch|Pull|Compact|Sync)`, `decideSyncAction`, `handlers/user-sync`,
  `UserSyncOptions`, `userPullOverwritePromptSite`, `userSyncCommandInputPolicyDeclarations`, `runUserCompact`,
  `commands/user/compact`, `UserCompactResult`, `buildUserCompactSummary`, `isUserFetch(Outcome|Success)`,
  `reportUserFetchOutcome`, `"user",\s*"(load|push|fetch|pull|compact|sync)"`,
  `user (load|push|fetch|pull|compact|sync)\b`, `local-notes`, and `unit/sync\.test`.
- **Task 3.2:** `handleUserStatus` imported from `handlers/user.js`, `runUserStatus`, `buildUserStatusSummary`,
  `runUserSessionInitStatus`, `buildUserSessionInitStatusSummary`, `UserSessionInitStatusResult`, `user/sync-status`,
  `user/drift`, `inspectUserSyncRefs`, `"user",\s*"status"`, `user status\b`, `ls-remote origin refs/notes`, and
  `bare status[^.]*notes ref`.
- **Task 3.3:** `handleUserInboxList` and `inbox-list`.
- **Task 4.1:** `decideNotes\b`, `executePaired`, `pairedNotesAdapter`, `publishMarkerAdapter`,
  `publishSyncStateMarker`, `performSave`, `completeNotesLeg`, `pushNotesLeg`, `pushBranchBoundedNotesExport`,
  `pushNotesWithReconcile`, `[Ss]yncNotesPush`, `retryOffer`, `dryRunNotesAction`, `describeNotesAction`,
  `renderPairedNotesOutcome`, `partialPublishRecoveryLine`, `paired-push`, `push-recovery`, `notes-push-retry`,
  `push-fetch`, `branch-bounded-notes-export`, `reconcileNotesPush`, `runUser(Fetch|Pull|Push)`,
  `(record|clear)ErrandPartialPushMarker`, `partialPushErrand`, `marker-not-recorded`, `marker-clear-failed`,
  `save-only`, `notes-prompt`, `notes-only`, `save\+push`, `envelope\.notes`, and `SyncOutcome\[`.
- **Task 4.2:** `handleSync\([^)]*yes`, `"sync"[^\n]*"(--yes|-y)"`, `SyncOptions`, and `notesPush` in an interlock
  state.
- **Task 4.3:** `syncStateRef`, `sync-state-(ref|marker|merge|publish)`, `compaction-marker`,
  `(record|clear)PartialPushMarker`, `getOrCreateMachineIdAtCommonDir`, `getOrCreateMachineId` imported from
  `user-sync`, and `refs/arc/user/[^/]+/sync-state`.
- **Task 4.4:** `notes_push`, `init_pull\.notes`, `init_load\.notes`, `notesPush`, `migrateUserSyncPush`,
  `translateLegacyNotesPushValue`, `resolveNotesPushPolicy`, and `NOTES_PUSH_GIT_CONFIG_KEY`.
- **Task 5.1:** the paths of the modules it removes, among them `compaction-advisory`, `compaction-retention`,
  `user-sync/inference`, `note-set-relation`, `notes-merge`, `notes-publication-proof`, `cas-retry`,
  `ancestry-message`, `relative-time`, and `user/format`; `appendRemovalTombstones`, `matchInboxEntryTitle`,
  `NOTES_GUIDANCE`, `buildLoadSummary`; and each other export the sweep removes.
- **Task 6.2:** `save-load`, `runUser(Save|Load)`, `handleUserSave`,
  `user-sync/(notes-ref|compaction-manifest|orphan-classification|retired-subdir)\b`,
  `user-sync/(materialized-baseline|current-wu|compaction)\b`, `projectManifest`, `resolveCurrentWuName`,
  `\bnotesRef\b`, `isAllowedFile`, `MAX_FILE_SIZE`, `isSafeManifestPath`, `git/user-sync`, `git/ancestry`,
  `filterCommitsReachableFromHead`, `reduceCommitsToCausallyMaximal`, `removeStaleUserWuSubdir`,
  `(read|write)LocalSyncState`, `LOCAL_SYNC_STATE_FILENAME`, `PersistedLocalSyncStateSchema`, `local-sync-state`,
  `localSyncState`, `(read|write)(Git)?Note`, `UserSave(Verification)?Error`, `hashSyncManifest`,
  `serializeSplitUserManifest`, `"user",\s*"save"`, and `user save\b`.

## Spec grounding at task generation

An independent source-grounding run over the whole spec, at `2cbfb446f3` against the flip's `8dcf8562e3`, found no
claim a settled decision depends on to be false. Its corrections went into the spec in place:

- the sealing guard refuses guarded notes operations at once by default (`store.notes-retired`), and on import only
  under the in-repo override (§ Introduction, § 2.3);
- `push-fetch.ts` calls the guard directly, and `handleUserPull` has its own call (§ 2.2);
- the audit schema requires one of the `notes` and `state` tokens, so the capability-false arm's inspection failure
  records the worktree leg alone (§ 2.4);
- the agenda's notes channel was gone already (§ 2.5), and only `arc status`'s long help still names the notes ref
  (§ 2.6);
- `buildConfigKeyOverrides` writes `user.notes_push` for init, update, reconfigure, and the template-format plan, and
  `resolveAllSettings` returns the policy to every caller (§ 2.9);
- `DirEntry` survives in `lib/git/user-sync.ts` (§ 3); the held save/load core reaches more notes code than listed
  (§ 4); the surviving suites' notes helpers stay with their production callers (§ 4);
- the native ref actor suite asserts the legacy machine-ID adoption D4 removes (D4); `--all` is `arc user status`'s
  alone (D9); `runStoreActivate` refuses on more than a reconcile conflict, never on a live edge (D2).

---
