## Description

### `[ ]` **Make `arc errand queue set` refuse a stale write instead of dropping another session's append**
- _Created:_ `2026-11-26`
- _Id:_ `27c114bc`

- _Observation:_ the request carries no observed version, so a drain that read `[A]` and submits `[A, C]` drops a `B`
  appended meanwhile; `B`'s capture stays in the inbox.

- _Approach:_ the request carries the version it read and refuses on a mismatch, naming a re-read. This changes the
  request's contract.

- _Scope:_ after `cutover-flip` lands. Evidence: the flip's review record, `5.8__queue-append-lost-update`.

- _Captured during:_ `cutover-flip`'s review sweep (Owner, disposition set, 2:17 pm CT 2026-11-25); placed by
  `project-manager.ARC`.
