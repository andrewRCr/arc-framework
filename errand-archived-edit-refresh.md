## Description

### `[ ]` **Decide whether a refresh may save an unopened archived file's edit when its own record did not change**

- _Created:_ `2026-12-22`
- _Id:_ `c4c25b80`

- _Kind:_ Fix
- _Area:_ Storage and sync
- _In the personal inbox since:_ `2026-12-15`
- _Decided:_ leave the unopened archived file alone and report the `arc edit` remedy; archived files are read-only by
  rule.

- _Observation:_ Archived files are laid read-only, and `arc edit` opens one for correction. A refresh still saves an
  edit made without it whenever it visits the file. A change to an archived item's main record makes an ordinary command
  visit every file of that item, so an unopened edit to a companion whose own record did not change is saved, with no
  message. With the archive's ignore rule missing, the file is left pending and the next command saves it. History keeps
  the earlier text.

- _Also after a sync:_ when a missing or emptied archived file is recreated with an edit just as `arc sync` restores
  it, sync refuses the edit, reports the `arc edit` remedy and leaves the file pending. The next ordinary command
  retries the file and saves the edit. Reproduced on `1c28661657`. `sync-materialization.test.ts` relies on the same
  pending mark to land such an edit when a checkout is removed, so the answer has to tell the two apart.

- _Evidence:_ Reproduced on `1c28661657` with an edited attachment and with a hand-edited conflicted notes file, each
  with and without the ignore rule. The visit comes from `refresh-owners.ts`, and the save from the replace guard's
  take-in (`replace-guard.ts`, `engine-binding.ts`).

- _Approach:_ Either leave such a file alone and report it with the `arc edit` remedy, as sync's restoration does
  (`restoreWithoutArchiveTakeIn` in `sync-materialization.ts`), or state that a refresh saves it. A file whose own
  record changed must still reconcile with the local edit. From `9ee3ebe0c3` on the `projection-rebuild` branch, a
  rebuild already leaves the file alone in the main-record case, but it retries a pending one as a replay does.

- _Files:_ `packages/arc-framework/src/lib/store/projection/` (`refresh-owners.ts`, `materialization-file.ts`,
  `replace-guard.ts`, `refresh-plan.ts`, `refresh-rebuild.ts`, `sync-materialization.ts`)

- _Captured during:_ the `projection-rebuild` Errand's review.
