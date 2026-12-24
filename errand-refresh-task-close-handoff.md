## Description

### `[ ]` **Keep a unit's `Next Action` current as its tasks close, and date its session context**

- _Created:_ `2026-12-24`
- _Id:_ `66dca0eb`

- _Kind:_ Fix
- _Area:_ Design-unit lifecycle

- _Observation:_ during a build only a handoff refreshes a meta's `Next Action`, and a session that compacts and carries
  on writes none. On 2026-12-24 all three units being built still said "Start Task 1.1", with their task lists at 6.6,
  4.5 and 3.2. A session planning another unit took one of those records for the unit's real position. `arc status
  <slug>` was right for all three, since it reads the task list. The session context goes stale the same way: one still
  names a blocker that landed days ago, and nothing on the page says how old it is.

- _Approach, the pointer:_ in `runTaskClose` (`lib/work-unit/verbs/task-close.ts`), when `Next Action` has the handoff's
  own form, `Start Task X.Y — title`, and that task is closed in the list being saved, point it at the task
  `resolveTaskListCursor` finds in that list. Put it in the meta write the close already makes. Leave every other text
  as written, since the field is the author's prose (ADR-022). When no task is left open, say the task list is complete.

- _Approach, the date:_ have `arc handoff write` put the date it was written at the top of the session context. Add no
  meta field, so older builds still read the record (ADR-047).

- _Test:_ closing the named task moves the pointer; closing a different task, or closing with other text in the field,
  leaves it alone; `--state-only` and `arc release commit --close` behave the same; a close still makes one store write.

- _Not here:_ removing `Next Task` and `Last Completed`, which `handoff-optimization` holds.

- _Captured during:_ a read of the live units' records on 2026-12-24.
