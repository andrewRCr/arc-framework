## Description

### `[ ]` **Revalidate a rename move's settlement against its stamped branch and HEAD**
- _Created:_ `2026-12-02`
- _Id:_ `345ecbea`

- _Observation:_ Session start offers a rename's settling `arc rename` on its own once the checkout already moved. The
  store settlement (`--settle-move`) checks only the marker generation and passes the checkout's current HEAD to the
  transaction, so a commit or branch switch between the offer and its acceptance still settles; the in-repo replay
  does the same. A first attempt to check HEAD and branch in the handler raced the transaction, misread a branch-probe
  failure as detachment, was confused by a tag with the branch's name (`symbolic-ref --short` gave `heads/<branch>`),
  dropped the generation-change diagnostic a concurrent reverse rename should report, and left a refused settlement
  without recovery once the refreshed sweep dropped the move.

- _Approach:_ Validate the stamped branch (by full ref) and HEAD inside the transaction's own checkout validation on
  both replay paths, keep `renameMovePending` when evidence is unavailable, and give each refusal a recovery path that
  a fresh session start still offers.

- _Files:_ `src/commands/rename-store.ts`, `src/lib/work-unit/rename-worktree-transaction.ts`,
  `src/lib/session-init/lifecycle-residue-sweep.ts`.

- _Captured during:_ the session-start-corrections Errand's local fix check (findings local-1-F6 and two it raised).

### `[ ]` **Settle a stamped rename move at its destination without deriving the move again**
- _Created:_ `2026-12-02`
- _Id:_ `fbf4bdf4`

- _Observation:_ When a rename's checkout already moved, session start offers only the settling `arc rename <old>
  <new>` at the stamped destination. That command derives the move again from the checkout folder's basename
  (`reconcile-work-unit-worktree.ts`, the `lastIndexOf` slug match), so a project prefix that contains the old slug,
  such as `old-project.new` after renaming `old` to `new`, yields another `deferred-self-move` to `new-project.new`,
  and `rename.ts` writes it back into `renameMovePending`, replacing the original stamp. This happens with the stamped
  branch and HEAD intact.

- _Approach:_ At the stamped destination, clear the recorded move without deriving a new path from the basename; test
  a checkout whose project prefix contains the old slug. Companion to Errand capture `345ecbea` (revalidate the
  settlement inside the rename transaction); the two can run as one Errand.

- _Captured during:_ the session-start-corrections Errand's advisory complete pass (2026-12-01, F2).

