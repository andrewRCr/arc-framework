# Inbound

## Inbound

### `[ ]` **Replace rule 10's version boundary with the rule that older stored records stay readable**
- _Shapes:_ `rule 10, Stored formats`
- _Created:_ `2026-12-10`
- _Id:_ `de9de66c`

- _Observation:_ `frontline-lane-removal` no longer builds a version boundary (the Owner, 2026-12-10, 8:13 am CT). Rule
  10, the landing case listed for each stored format, and the Coordination line still cite it. What replaced it is in
  the `state-storage` register's row on record formats across CLI builds: a change keeps reading what older builds
  wrote, tells shapes apart by content, and raises no format number. The receipt member and the finding fields are
  additions under it. The series is a new kind, which brings two limits this unit states and owns. An older build stops
  on a shape it cannot parse, and that reaches another unit's local review when the record belongs to a pinned one
  (`createNativeLocalSourceSweepRecords`). A path no kind admits keeps `refreshProjectionRoot` on its old index, so that
  checkout's files go stale for every owner until it merges a `main` that admits the path. If the writer is abandoned,
  that never comes, and removing the record does not help, because `changeWindowReferences` still reads the trees in
  between.
- _Approach:_ Restate rule 10 against the register's row. Choose series paths that no existing kind's pattern matches.
  Consider landing the kind's registration on `main` ahead of its first write, which avoids the second limit.
- _Captured during:_ `frontline-lane-removal`'s fourth design review (findings F9 and F10)
