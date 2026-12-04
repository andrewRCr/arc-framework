## Description

### `[ ]` **Give a store write without a Git author identity an ARC refusal and remedy**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `0c6f945a`

- _Observation:_ on the ref store, `arc wu reconcile dependent --apply --json` in a repository with no `user.name`, no
  `arc.identity`, and no global Git configuration exits 1 with a `conflict` whose reason is Git's raw output: "git var:
  nonzero-exit (exit 128): Author identity unknown *** Please tell me who you are. Run git config --global user.email
  ...". The store's record write needs a Git author, so other store writes likely fail the same way, but only this one
  was observed. Projection, in the same run, names its own remedy for the unset ARC identity.

- _Approach:_ find where the ref store resolves its commit author for a record write, and refuse there with a typed
  condition naming the missing Git identity and the `git config user.name` / `user.email` remedy, so every store
  write reports it the same way.

- _Captured during:_ `cutover-flip` Task 3.4.b.4, probing `e2e/wu-reconcile.e2e.test.ts`'s no-identity case on the
  store.

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).
