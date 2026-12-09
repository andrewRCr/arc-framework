# Notes: Cutover Notes Removal

## Contents

- Design and decisions
    - [A1 — the notes-concurrency strategy cut](#a1--the-notes-concurrency-strategy-cut)
    - [Inbound dispositions](#inbound-dispositions)
- Execution
    - [Delegated implementation](#delegated-implementation)
    - [Hosted platform runs](#hosted-platform-runs)
    - [Notes residue removal](#notes-residue-removal)
- Planning evidence
    - [Census at task generation](#census-at-task-generation)
    - [The save/load core's hold](#the-saveload-cores-hold)
    - [Removed-surface search](#removed-surface-search)
    - [Spec grounding at task generation](#spec-grounding-at-task-generation)
    - [Task-list review](#task-list-review)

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
revokes it. Errand `aa0b9e4e` wrote it into `DEV-RULES.PROJECT.md` § Engineering Standards.

Under it, the host's build selection (`agent-run --which build`) picks the model. The primary reviews each diff against
its task and the spec, runs the checks itself, and keeps the gates and the commit.

**Deferred review, Tasks 3.1–6.4** (the Owner, 2026-12-08, 8:04 and 8:08 am CT). Every non-verification task is in
one deferred-review range. Each task's work gets its own commit as it completes, and that commit closes the task. The
branch is pushed at each phase close and at Task 5.5, and those runs' hosted CI is dispatched then. Task 6.3 still
stops for the Owner, as its note requires, so the batch is reported when it reaches that task.

## Hosted platform runs

Each phase close pushed the branch and dispatched the Windows and macOS pair:

- **Phase 3** (`3fb788d2ff..931443911b`): run `48094205842`, dispatched as the full pair (`run_portability_pair`). The
  import graph selected 555 test files, nearly the whole suite. A `portability_files` dispatch runs its list in one
  unsharded job per OS, while the full pair shards the same set seven ways. Two jobs failed:
    - Integration shard 1: `integration/command-surface-documentation.test.ts` › "registers emitted corrective
      commands". Three remedies in held or dormant code named removed commands; Task 4.1 added them to its dormant list.
    - Windows shard 7: `integration/store/projection/save-relock.test.ts` › "takes in saves between acceptance and
      replacement or retains an unsettled guard (ongoing=true)" timed out at 30 s in both attempts (32.1 s, 31.6 s).
      `main`'s nightly run `48028489830`, whose head is this branch's merge base, passed it on Windows in 16.5 s, so the
      verdict rule makes it this unit's. The only branch change on its path, the machine-ID resolver dropping its legacy
      lookup, does less work than before. The whole suite passed on the desktop's Windows side at `6004ab6cc3`
      (arc-offload run `9ecbf718`). Phase 4's run looked again.
- **Phase 4** (`931443911b..6004ab6cc3`): run `48127661782`, dispatched as the full pair for the same reason: the
  configuration and status readers it changed are imported across the suite. macOS and the unit, integration, and E2E
  tiers passed. Windows shard 7 failed only the same `save-relock.test.ts` case, timing out a third time (31.8 s). Like
  for like, `main`'s weekly targeted-pair run `47780256833` (at `0c18201c28`) passed it on that shard in 29.7 s, 0.3 s
  under its limit, so the case runs at its limit on hosted Windows in this layout. Under the Owner's rule for a
  time-limit case that fails twice, it was not rerun again and went to the Owner at the batch report.
- **Phase 5** (`6004ab6cc3..a0cc5e44d6`): run `48143726409`, dispatched as the full pair once Task 5.5's hosted run
  (`48135430759`) had finished, so neither cancelled the other. It queued for about 50 minutes and was cancelled just
  after it started by Phase 6's dispatch, whose full pair at the later head covers both phases.
- **Phases 5–6** (`6004ab6cc3..cd081f0043`): run `48148962340`, the full pair at Phase 6's head, which is also Task
  6.4's hosted run. It passed on its second attempt. The first attempt's only failure, Windows shard 5's
  `integration/git-executor-cancellation.test.ts` › "ends the plain HTTP transport with its hung fetch", timed out at
  103 s; the rerun passed it in 3.4 s, and `main`'s nightly `48028489830`, at this branch's merge base, in 2.4 s. The
  branch changes nothing on its path but two `change-facts.ts` list entries. The `save-relock` case passed on Windows
  shard 7 in both attempts.
- **The `save-relock` timeout's disposition** (Owner, 2026-12-08, 1:39 pm CT): a case running at its limit on hosted
  Windows, not a regression of this unit's; its evidence was added to `test-suite-contention-hardening`'s inbound
  `6bd28353`, and the limit stays unchanged.

## Notes residue removal

Run on 2026-12-08 with the Owner present, against the owner's one clone, the primary with its worktrees; the Owner
confirmed at 1:39 pm CT that no other clone counts. The listing script, both runs' output, and the kept commit list
(`listing-1/notes-era-commits.txt`, 11,687 commits) are in
`~/dev/agents/arc-framework/runs/cutover-notes-removal/task-6.3/`; they were kept for verification's check of the
Success Criterion.

- **Listing 1** (1:44 pm CT): one Git directory, the clone's own, with none under `.git/arc/`; not shallow, no grafts,
  and no private ref in any of its 19 worktrees. `origin` advertised 1,937 refs, none in a notes namespace or at a
  notes-era tip. Five seed refs gave 11,687 notes-era commits, the count § 5 recorded on 2026-12-02, and none was
  reachable from the 927 protected refs. Listed, each by its name: `refs/arc-backup/notes-pre-retirement`,
  `refs/arc-backup/sync-state-pre-retirement`, `refs/arc/user/andrew/sync-state`,
  `refs/backup/notes-arc-user-andrew-2026-07-06`, and the moved-aside `refs/retired-notes/arc/user/andrew`. No other
  ref was selected by its tip, and none of § 5's other named refs existed. Also listed: 14 files (four notes-load
  backups in the primary's `.internal/`, nine checkouts' `.sync-state.json`, and the materialized-baseline stamp) and
  `arc.notesPush = manual`.
- **Removal** (the Owner's approval, 1:46 pm CT, the moved-aside ref included): each ref was deleted at its listed ID
  with no refusal, the 14 files were removed, and the setting was unset. Working memory `d143f1fb` dropped its sentence
  naming the moved-aside ref.
- **Listing 2** (1:47 pm CT), against the kept list: no ref, file, or setting listed; `origin` unchanged and clean; no
  protected ref reaches a listed commit (924 refs and 18 worktrees by then, after another session removed a checkout of
  its own).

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

**At activation (2026-12-03).** Re-run at `166f589fb4`, the work branch with `main` merged in at `a7cda68d9a`. `main`
does not carry the tracked-state removal, which is active at its Task 4.1, so Phase 6's deletions stay held. The run
found no difference that changes the task list:

- **Import graph.** The same resolution over `src/`, `__tests__/`, and `scripts/` places every direct source importer
  of a deletion-set module in a class above, and none is new or gone. Callers through the barrels and the test
  importers rest on the search of the changes below.
- **Changes since the baseline.** Every task's removed-surface terms, run over the diff from `2cbfb446f3` to this head,
  hit only the agenda's husk-cleanup guidance: `saveCommand` (`commands/agenda/cleanup.ts`) now names `arc save` on
  the store and keeps `arc user save` with no store, with cases in `unit/agenda/cleanup.test.ts` on both. Task 6.2.a
  already names both files and both cases. Nothing in the diff adds a member, removes one, or leaves a member reached
  only by the deletion set: the imports it drops are store identity and review-loader imports, which the dormant
  in-repo store and survivors still take.
- **References.** The reference terms (the removed commands, keys, slots, `sync -y`, the notes refs, and the
  notes-concurrency strategy) hit nothing in the diff's tracked `.arc/`, `.github/`, shipped `arc/`, or size-gate
  record.
- **Machine ID (D4).** The owner's only clone, the primary with its worktrees, holds its ID under the common Git
  directory. No checkout-local `.machine-id` exists, and none of the twelve `.sync-state.json` files carries a
  `machineId`, so no clone mints a new ID or writes under a new actor after Task 1.2.

**After the tracked-state removal (2026-12-08).** Re-run on `main` at `3803f2b580` (#1461) merged into `873bfb3e3e`.
Each sweep was compared with the same sweep at `873bfb3e3e`:

- **Import graph.** No importer of a deletion-set module is new. The ones gone are the import's modules
  (`lib/store/ref/import/`), the window's `rehearse-prepare.ts`, and their suites. A few suites also no longer import
  the inbox writer, which survives. Every remaining importer sits in a class above.
- **Held pieces (§ 4).** Now that the import, the window's tooling, and `arc user open`'s reconcile are gone, every
  remaining outside caller of a held piece falls in one of § 1's classes. Those callers are `arc user save`'s
  registration (`cli.ts`), the barrels, `handlers/user.ts`, the dormant notes leg in `handlers/sync.ts` (Task 4.1), the
  note writer and reader in `lib/io-context.ts`, and the validation registry's local sync-state schema. Every test file
  that reaches a held piece is named by a task, from 3.1 to 6.2, so Task 6.2 proceeds as written.
- **`removeStaleUserWuSubdir`** (`commands/user/open.ts`). Its only production caller is the retired-subdirectory
  reconcile in `save-load.ts`, and its only other caller is its direct case in `integration/user.test.ts`, so Task 6.2.a
  removes it with that case. `main` already dropped the `commands/user.ts` re-export that 6.2.a names, along with
  `arc user open`. `open.ts` and `close.ts` survive, because `handlers/lifecycle.ts`, `lib/git/worktree-scaffold.ts`,
  and `lib/work-unit/executor-context.ts` still call `runUserOpen` and `runUserClose`.
- **Terms and references.** Each task's terms were run over both trees. Hits fell everywhere except two places:
    - The `session.remote_sync` comment in both `arc-config.yml` copies now names `arc user pull` and `arc user load`.
      Task 4.4.c removes only the three keys' blocks, so Task 5.3's reference sweep takes this line.
    - `cutover-documentation`'s dated amendments to ADR-012, ADR-016, and ADR-017 name `user.notes_push`,
      `arc.notesPush`, and the paired-push cells. These are point-in-time records, which § 1 exempts.

## The save/load core's hold

Spec § 4 held, until `main` carried the tracked-state removal, the notes code that the import, the window's tooling,
their suites, and `arc user open`'s reconcile reached (§ 7): `arc user save` with the save summary it printed,
`runUserSave`, `runUserLoad`, the notes code they reached, the snapshot compactor, and `UserIOContext`'s note writer and
reader. The hold covered the functions, types, and constants reached, not every export of the modules they lay in. At
task generation they lay in `lib/user-sync/notes-ref.ts` with `compaction-manifest.ts`, `merge.ts`, `projection.ts`,
`orphan-classification.ts`, `retired-subdir.ts`, `materialized-baseline.ts`, `current-wu.ts`, `classifier.ts`, the local
sync-state file in `sync-state.ts`, `commands/user/save-load.ts`, `commands/user/shared.ts` (`notesRef`),
`commands/user/format.ts` (`buildSaveSummary`, `hasSaveWarnings`), `commands/user/open.ts` (`removeStaleUserWuSubdir`),
`lib/git/user-sync.ts`'s manifest code, `lib/git/ancestry.ts` (`filterCommitsReachableFromHead`,
`reduceCommitsToCausallyMaximal`), and, for the note writer and reader, `commands/user/types.ts` (`writeNote`,
`readNote`) and `lib/io-context.ts` (`writeGitNote`, `readGitNote`). Two members were held whole: `arc user save`, which
the window's rehearsal ran through the built CLI, with its registration, input declaration, help, and handler; and
`lib/user-sync/compaction.ts`, whose snapshot compactor the import suites called, and whose adoption writer went with it
in one piece.

Phase 5's sweeps left the held code and both whole members intact, their branches and remedy text included, and Task
5.1.a's sweep removed what else in those modules it found no caller for, such as `appendRemovalTombstones` in
`merge.ts`. The hold ended once `main` carried the tracked-state removal (#1461, merged in at `3803f2b580` on
2026-12-08). Task 6.2 then removed the held code in `5cb4f04202`, apart from what § 4 keeps for the in-repo
implementation's removal, such as `mergeCrossWuFile` and `classifyUserSyncPath` with the code they reach.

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

## Task-list review

Planning review of `tasks-cutover-notes-removal.md` at generate-tasks' Finalize, with `spec-cutover-notes-removal.md`
and these notes as its upstream chain: `Class: Heavy` (cap 2), fold verification on, and the independent pass
recommended and accepted (Owner, 2026-12-01). Each look was one fresh whole-target reviewer, Codex gpt-6.2-astra in a
headless run against a disposable clone of the work branch, with the `task-audit` method at `full` depth as its rubric.
The runner was `independent` on every look but the one noted below. The author verified every finding at source before
its set went to the Owner, and the Owner approved every set as proposed. The two `task-generation` pass records carry
each finding's account and action, the author's corrections, and the hashes of the versions each look reviewed.

### Pass 1 of 2 (2026-12-01)

- **Returned:** 1 critical, 20 major, 1 minor (F1 to F22). Approved: 21 FIX, and F19 DEFER: no release step re-keys a
  changelog notice keyed at landing, a gap in the release procedure for every change that adds a notice, captured as
  personal-inbox entry `50977fd6`.
- **Fix-check rounds 1 to 15:** every finding FIX, except round 1's FC5, REJECTED because no head that ships carries the
  import's remedies or the held load message. Critical and major findings per look: 21 → 14 → 9 → 9 → 6 → 4 → 3 → 3 → 3
  → 3 → 2 → 3 → 3 → 3 → 2 → 1.
- **Round 8's runner** is `separation-failure`: its brief restated spec § 5's overlap measurement and its sentence on
  what notes-era means, both already in the text under review. The Owner accepted the round as counting (2026-12-02,
  12:07 pm CT).
- **Stop:** Owner-accepted after round 15 (2026-12-02, 3:26 pm CT), with round 16 declined. Residual: R1's repair (every
  Git command in Task 6.3's step runs with replacement objects disabled) had no fix-check round; pass 2 reviewed it. In
  the same turn the Owner settled that the primary clone, with its worktrees, is the owner's only clone, and that a
  finding about a Git state none of the owner's clones holds is answered by a run-time stop for the owner rather than by
  more written procedure.

### Pass 2 of 2 (2026-12-02, limit reached)

- **Prior findings supplied:** pass 1's and rounds 1 to 15's approved actions and the author's corrections, as context.
- **Returned:** 7 major, 4 minor (S1 to S11), all FIX; S4, S5, and S7 as run-time stops at the start of Task 6.3.a.
- **Fix-check rounds 1 to 8:**
    - Round 1, T1 to T6 (5 major, 1 minor): all FIX, T1 to T4 as run-time stops.
    - Round 2, U1 to U5 (4 major, 1 minor): the `origin` deletion leg had drawn four majors in each of three looks, so
      the Owner decided (V1) that the step deletes nothing on `origin` and stops for the owner on any notes-era ref
      there, which removes the loci of U1 to U4. U5 FIX: a removing task also removes what its removals leave unused
      (§ Removed-surface search). Round 3 was the first look at § Inbound dispositions, which the Owner approved during
      round 2.
    - Round 3, W1 to W3 (2 major, 1 minor): W1 REJECTED, since it needs a notes-era ref on `origin`, the state the step
      stops on, and `origin` holds none; W2 and W3 FIX.
    - Round 4, X1 to X4 (3 major, 1 minor): all against W2's interim scope for the strategy cut, fixed by replacing that
      scope with a corrected claim in Task 5.2.
    - Round 5, Z1 and Z2 (2 major): FIX; Task 5.2 cites the hold, and Phase 5's sweeps leave it intact.
    - Round 6, AA1 to AA3 (2 major, 1 minor): FIX; § The save/load core's hold replaces Task 5.1's note as the hold's
      record, and Phase 5 exempts the code § Non-Goals leaves to the tracked-state removal.
    - Round 7, AB1 and AB2 (2 major as reported, AB2 verified minor): the hold's boundary had drawn findings in five
      looks running, so under the review method's rule for sustained non-convergence the Owner chose to state the hold
      by spec § 4's rule, with the file list kept as locations (option 1), and asked for the advisor's read, which
      shaped the wording. AB2's module clause cites spec § 2.1's keepers rather than § Non-Goals, a change from the
      approved wording disclosed to the Owner.
    - Round 8, AC1 and AC2 (1 major, 1 minor): FIX; Task 6.2.a deletes `lib/git/ancestry.ts` with its suite and search
      terms and takes what else Task 6.1's census finds only the save/load core reaches, and § The save/load core's hold
      names the remaining locations.
- **Critical and major findings per look:** 7 → 5 → 4 → 2 → 3 → 2 → 2 → 2 → 1, round 7's as reported.
- **Stop:** Owner-accepted after round 8 (2026-12-03, 8:52 am CT), with no round 9. Residual: round 8's edits had no
  fix-check round, and a held piece that both § The save/load core's hold and Task 6.1's census miss would survive as
  dead code. The post-settle reread covers the edits.

### Kept looks

Each look's prompt and report are kept in `adversarial-review/` under the unit's scratch folder, named by content hash.
Pass 2's prompt has two files: the brief and the prior-findings account it supplied.

- Pass 1: prompt `c29abfeba5951974e391aca6a434f11a5ffb30dc2c68d847cfa8a847e6cb26bc.md`; report
  `d4745e478ef9288a2c58ef4aa0d7664513ad7c01a6670cbeaebda768c889bfba.md`.
- Pass 1, round 1: prompt `660ffbd35e5837ea62121265b9fe8d9a7eb49d4268c882f6ae9ce7f1fe247502.md`; report
  `15985c224efcc32b250b1c37193c9b27c5960a99c032022eca62250b2d818d77.md`.
- Pass 1, round 2: prompt `9ae6cd57e06d36600f36af1bb84a76b24851471e31b205a6dbb023f03be17d14.md`; report
  `3ed6d7da3772adf8fcec3fdae10fc32041d0808571102187df2b6b5115717b89.md`.
- Pass 1, round 3: prompt `e80f3849da30217398d8f74997dc1987e18c551f007e2feab4483da7e85cea99.md`; report
  `7593d6472c234731af52b46e2584b7b24d682bc3f1aa30e364d8c2f326de9a9a.md`.
- Pass 1, round 4: prompt `bd39876185c234867c1f8ef6ab5e3f093ae4cafa3b95f80eab165dfd78830f55.md`; report
  `90b7266f2b29b0ac0d3edff1cec5ca0e5952c719876aa5842441282dc67e63f6.md`.
- Pass 1, round 5: prompt `f647e3c552f278174df40f4913edc1398acd6022b757874505348cddbea95275.md`; report
  `705b9dfa18bcce39e690e44fbea2280aeccbc0ac4b6a834c8338c079db470ae9.md`.
- Pass 1, round 6: prompt `74831159abe4fc40a06ffb655f838560646cfb5cc59b3670e67fc8923ad0c0d6.md`; report
  `ba5756a36cc95f8c8bc298abf2d97fcf18076d3d6fec14072405ca93edb6fdb9.md`.
- Pass 1, round 7: prompt `c8b3fc7d11edceb9306e3d46b4a4a93cf6201063405c7eb7a3a0c4d071f9710a.md`; report
  `6e3df3c1ee574a2acef18eb6f353ac865e62cb198b9ce149f1001ab9c3a6413d.md`.
- Pass 1, round 8: prompt `bc151fb91aecfe1d7e03d6a8c6e270edabf6fe406a966a27fe11b637cb2a3148.md`; report
  `09cb990890951663fcb4b57ca8cd9c6d0ef4bba979077a88949971c3317a1c54.md`.
- Pass 1, round 9: prompt `18adbc7e7bdb89eeff94cd8760d7fbb88aa853d6ff6422bc7435c6f9d18622ad.md`; report
  `3cbc4a9be4e53f2ce2c1aa107889e077fc3cef73827185940f651201c60e9dff.md`.
- Pass 1, round 10: prompt `4c1351e14276fd2e86cbf4e354fbd6b9c824395bf2fcd6d9e57628aaa9457d79.md`; report
  `d2488ffe274b6ded6bf2592eb15768241ea279aad35d39db9ed48c41e05c679b.md`.
- Pass 1, round 11: prompt `31e21b8a066bf5ba782645b774435e931aac503b4a1782df4311c51923a674f1.md`; report
  `41028cac80fa5f4238b215c9334578641748c8b77ebb80dd7dc3ba1b80841569.md`.
- Pass 1, round 12: prompt `afcf391a08e6a80d14882525d50a31e778e72f22053f92760298684afcff7aad.md`; report
  `fbb9dd58533d40daff1db20a0b6fe47a6c097483c64d2942845c8adcf2bd000d.md`.
- Pass 1, round 13: prompt `2a105e79c477d38cd0967a4a0ee03139bd650f7d09d5e497ad4ad26473960c6d.md`; report
  `dd0e4ec823909e2f7f188347b342a82196482bd71b31370440729f81735c5bd2.md`.
- Pass 1, round 14: prompt `cb53ef7bf9674ae320a0d142b5fc0c27e98358e450d19f1d982dc0534c802793.md`; report
  `7e48ed16584262bab48a65e64ab7c94d1b8f120a84f597535af8b7fb01c16d54.md`.
- Pass 1, round 15: prompt `98fe1c7658d5662bc0c115cb30989116c353330042e4b25fa47fa19715f72777.md`; report
  `39828e9ca97461efd75f1e4ae105e3ff804fca45c88076fd62c5781d99d30390.md`.
- Pass 2: prompt `f20162e7cfb4981d51cbec66b821a94770ca5d00eecdc5986d7099075dc6bc02.md`; prompt
  `a25d895160ac2963a179455fcb57db10d75eb8accefd89a53a1f4d899241343b.md`; report
  `cae9853e242ddc7438e843ee26a0589d05e98fa211c3fd1514fec99eec11a3f3.md`.
- Pass 2, round 1: prompt `508e637ed94659801dd5cd105b9782f0f9c9f8a8ccff9b119ecb22c8b73a016e.md`; report
  `cb0ed5a17eceb960ad99464994560cda539e400d5437330dba27ead6ef80955f.md`.
- Pass 2, round 2: prompt `7577ea9c391a73fbe20d8d18edd782fa18797fdcb31e3cf6344d0bff57e63074.md`; report
  `a54d4ee9cf54701cf4fc971a84add00aaa9539ffdaad69947e222d799ee6f6fa.md`.
- Pass 2, round 3: prompt `758230484b9420eebe78fe89fe9c7871ac734f7e6ba18f6267e3fc6cd339b1c7.md`; report
  `0c02c8261ce55f05cd38f2c43e852a10261d97dfd28c1bbf0baf1c2ac13e1ea2.md`.
- Pass 2, round 4: prompt `2722ee91e8fb362522a0100464b3ddf0e699772841ef4fa272e4cff684651bba.md`; report
  `a7d4ff3db68ac60f5ec78b08696f88b98e9ebe827b0174f82b9c86e12115f1e4.md`.
- Pass 2, round 5: prompt `334762d88a1b3c3d0ac474310cbc7506dad761eafff35c8b1e82200f856a0066.md`; report
  `b99ef3e492747e8a46557b1b5a99b9834672df1c07935e22632982c5a746213a.md`.
- Pass 2, round 6: prompt `7c931c410348134fd36e68ce73ddbbcbecc5dbbf03920378e9e93ec55284ec6a.md`; report
  `1e446c0eb44fa79b78c4b388caf515005fd1d057a27267b98e77c47083c2cbf2.md`.
- Pass 2, round 7: prompt `04be35d97a782f9cfd47aa2809337684139251553e28f61cc55f4d71a1068a1f.md`; report
  `75503031c07c3a499d6385ced06852fc9c5100eec329c8982fb272b054520544.md`.
- Pass 2, round 8: prompt `3f95d1bba94ab9ecfebe7b3c23a30ce41cd1582d67bccb7a2e0a6cbf1955434e.md`; report
  `6500b2fa2791d3d07616872e0a63b731e37dee17f92bd53ae8917da19390876e.md`.

---
