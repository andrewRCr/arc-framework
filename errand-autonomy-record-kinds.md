## Description

### `[ ]` **Register the three autonomy record kinds before any build writes one**

- _Created:_ `2026-12-29`
- _Id:_ `844c59ff`

- _Kind:_ Improve
- _Area:_ Storage and sync

- _Observation:_ `autonomy-levels` stores a grant and a log with each Errand, and a grant for a queue entry with the
  person who gave it. A build that doesn't know these kinds reads the first two as the Errand's own companion files
  (`decodeCompanion`) and reports the third as a path it cannot place, so its views go stale until it updates. The spec
  therefore has them registered on `main` first, as a change of their own (`spec-autonomy-levels.md`, D2.1, D4.5).
- _Approach:_ add `work-item/autonomy-grant` (`autonomy-grant-<uid>.json`) and `personal/autonomy-grant`
  (`<person>/autonomy-grants/<entry>.json`) as single-writer kinds, and `work-item/autonomy-log` (`autonomy-log-<uid>.md`)
  as an entry list, in `catalog.ts` and `KIND_MECHANISMS`. Nothing writes them. `review/launch` was registered ahead of
  its first write in the same way (`87c62a53c2`). Give each a row in `cohort-state-storage.md`'s register that says what
  an older build meets.
- _Needed by:_ `autonomy-levels`' first build phase. It waits on nothing.
- _Captured during:_ `autonomy-levels`' task list.
