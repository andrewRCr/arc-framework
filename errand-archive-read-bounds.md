## Description

### `[ ]` **Read only what a history merge needs from the archive, not every quarter's files**

- _Created:_ `2026-12-23`
- _Id:_ `baaa3168`

- _Kind:_ Improve
- _Area:_ Storage and sync

- _Observation:_ when a sync or a status that fetches brings in a moved `refs/arc/history/*` ref,
  `readSyncHistoryQuarters` (`lib/store/ref/sync-history.ts`) loads every blob in every archive quarter before it picks
  out the one work item's folders. `mergeRefSets` does this for each moved ref, before it tests whether the merge is
  only a fast-forward. On 2026-12-23 that was 2,418 blobs and 64.4 MB in this repository, 46.7 MB of them from the
  current quarter, and it grows with every finished work item. `DEV-RULES.PROJECT` § Cost at scale rules out work that
  grows with a project's history in `status` and `sync`.
- _Approach:_ read each folder's metadata first, then only the folders of the work item being merged. Keep the refusal
  for a quarter whose tree or whose own folder can't be read. Confirm what `firstOwnedArchiveDiagnostic` and
  `decodeArchiveMembers` need beyond metadata, and whether the ancestor test can come first. Test that the blobs read
  stay the same as unrelated finished items are added. The store's rules on concurrent writes don't change.
- _Related:_ `autonomy-levels` part 1 would archive two more records for each finished work item, so it relies on this.
- _Captured during:_ `autonomy-levels` draft-readiness review.
