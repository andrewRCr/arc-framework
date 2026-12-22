## Inbound

### `[ ]` **Refuse a partial open whose capture moved to another Errand during its planning reads**
- _Shapes:_ `§ Concerns, Enforce inbox and queue concurrency at publication`
- _Created:_ `2026-12-14`
- _Id:_ `61a66690`

- _Observation:_ A partial `arc errand open --from-inbox` reads the source inbox, then the entry's latest routing
  receipt. When another session moves the entry into its Errand and closes that Errand between the two reads, the
  receipt reports a completed home with no live holder, and the planner falls back to the earlier inbox row: the open
  applies and its marker binds the already consumed capture at the stale source version. A fresh plan at that point
  refuses `entry-gone`. Reproduced through the registered partial open in an advisory fix check of the
  `slug-reuse-admission` Errand; present on `main`. Nothing is lost; a second checkout is bound to finished work.

- _Approach:_ establish at partial-open admission that the routing and the source row still authorize the capture,
  keeping ADR-042's treatment of a concurrent inbox edit and an entry legitimately back in the inbox. The sibling
  entry for full opens and links (stale removal merged at the batch) shares the mechanism.


- _Captured during:_ the `slug-reuse-admission` Errand's advisory fix check after standard pass 3 (2026-12-14).
