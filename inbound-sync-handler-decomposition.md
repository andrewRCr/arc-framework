# Inbound

## Inbound

### `[ ]` **Account for `stale-state-detect-and-pull`'s inbound `arc sync` leg in the decomposition**
- _Created:_ `2026-06-26`
- _Id:_ `57c35319`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-06-26); captured during
  `stale-state-detect-and-pull` planning forward-compat sanity check (2026-06-25).
- _Concern:_ `stale-state-detect-and-pull` (S6) makes `arc sync` bidirectional — a new inbound pull leg / matrix
  outcome (ff-pull on `remote-ahead`, block on `diverged`, refuse on dirty) in `handlers/sync.ts` / the matrix
  this WU extracts. Authoring it as a pure matrix-outcome + isolated execution lets the two compose regardless of
  land-order; the decomposition should expect the added cell.

### `[ ]` **Unify the two user-sync decision engines**
- _Created:_ `2026-07-10`
- _Id:_ `87698ec5`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: sync-handler-decomposition`), housekeep drain
  (2026-07-10); captured during the `user-notes-retention` audit.
- _Concern:_ `decideSyncAction` branches on presentation-flavored strings while
  `computeUserSyncSpine` / `determineUserStatusAction` encode overlapping policy over structured state. The
  notes-vs-worktree block matrix likewise lives in the handler, and save-with-spinner flows repeat across
  commands.
- _Fold-in:_ converge on one structured decision spine, derive display strings at render time, and weigh the
  audit's `sync-matrix` / `sync-render` / `sync-audit` cut while splitting the handler.

