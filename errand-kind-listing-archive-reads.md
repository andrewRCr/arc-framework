## Description

### `[ ]` **Load only what a listing by kind needs from the archive**

- _Created:_ `2026-12-28`
- _Id:_ `725e88ea`

- _Kind:_ `Improve`
- _Area:_ `Storage and sync`

When someone lists work by kind, even for active items only, ARC loads every finished item's files, so the listing does
more work as the archive grows.

- _Observation:_ listing work items or cohorts by kind loads every file of every finished item, even when the filter
  asks for active items alone. `listCapturedRecords` (`lib/store/ref/read.ts`) loads every object of every archive
  quarter, then decodes the kind and location asked for. `resolveCurrentWorkUnit` lists this way, and so do other
  callers that list `work-item/meta`. On 2026-12-28 this repository's archive held 2,704 files and 65.7 MB; the metadata
  files and the design units' meta files among them came to 584 files and 3.0 MB. In a fixture, listing the active
  metas loaded 6 files of 2 unrelated finished items and 18 of 6. It grows with every finished item, in commands that
  `DEV-RULES.PROJECT` § Cost at scale names.
- _Approach:_ read the folders' metadata first, then only the paths that can hold the listed kind, in the folders the
  location filter admits. Check first which diagnostics a listing reports for files of other kinds, and decide whether
  a listing by kind keeps them. A listing by owner already loads only the owner's folders once `archive-read-bounds`
  lands. Test that the files loaded stay the same as unrelated finished items are added, as
  `store-ref-archive-read-bounds.test.ts` does.
- _Captured during:_ the code review of `archive-read-bounds`.
