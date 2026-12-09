## Description

### `[ ]` **Let the recovery audit accept a task-cursor advance that its committed progress explains**
- _WU_Target:_ `TBD`
- _Created:_ `2026-12-01`
- _Id:_ `600914fa`

- _Observation:_ After a compaction whose seed predated a task's commit, `arc recover audit` returned `stop` with
  `task-cursor-mismatch` (seed leaf 3.R.h, fresh leaf 3.R.i), although the same report already explained the head
  advance and the dirty-path drift as committed progress (`explainedByCommittedProgress`), and the only checkbox the
  intervening commit changed was the seed's leaf going `[x]`. `session-recover.md` makes any cursor mismatch an
  unconditional stop, so the session waited on an Owner acknowledgement for drift the audit's own evidence accounted
  for. It recurs whenever a compaction seed predates the commit that closes the task in hand.

- _Approach:_ Treat a cursor advance as explained progression when the seed's leaf has closed since the seed, the
  fresh cursor is the next open leaf after it, and no other task-list checkbox moved, as dirty-path drift is already
  explained; keep the stop for every other mismatch. After the flip tasks close through `arc task close` and the store
  rather than a commit, so the evidence there is the store's history since the seed's state version.

- _Captured during:_ `cutover-flip`, recovering after a compaction between Tasks 3.R.h and 3.R.i.
