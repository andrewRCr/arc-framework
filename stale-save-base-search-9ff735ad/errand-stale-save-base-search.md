## Description

### `[ ]` **Bound a stale save's base search to the versions it needs**

- _Created:_ `2026-12-28`
- _Id:_ `e2ed1249`

- _Kind:_ Fix
- _Area:_ Storage and sync

- _Observation:_ a save or projection refresh from a stale copy of an entry list reads every stored version of that
  record to find the copy's base. `mergeRefMutation` calls `readRefHistoryDetails`, which runs `git rev-list
  --full-history` over the record's path and reads a snapshot for every revision (`readHistorySnapshots`), and
  `readHistoricalBaseContent` reads the same history at a refresh. The cost grows with the record's version count, and
  so with a project's history, on `save` and on a refresh, where the cost rule bars such growth. It is small today:
  this repository's project inbox list held 318 versions after four weeks, and reading every one took 0.07 s.
- _Why now:_ `goal-aware-direction` adds a document that gains a version at each landing, so its stale saves would
  cost more as finished units add up. Its draft lists this fix as a prerequisite of that unit landing.
- _Approach:_ stop at the base. Walk the record's history newest first and read snapshots only until the stale copy's
  base is found, so a stale save costs what the copy is behind and not the record's whole history. Add a count test
  that the reads do not grow with the record's versions.
- _Captured during:_ `goal-aware-direction`'s draft review.
