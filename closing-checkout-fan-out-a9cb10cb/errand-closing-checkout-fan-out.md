## Description

### `[ ]` **Let a closing checkout's fan-out skip its own removed Git directory**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `2598ebf7`

- _Hold rationale:_ on the Codex Errand runner's queue of 2026-12-02, item 7; it opens as `--from-inbox
  personal:2598ebf7`.

- _Observation:_ When `arc errand close` removed the `delivery-rename-store` checkout (2026-12-01, #1417), the
  projection fan-out that followed failed once for every sibling with `ENOENT: no such file or directory, realpath`
  of the closed checkout's own `.git/worktrees/<name>` directory. `observeSiblings`
  (`packages/arc-framework/src/lib/store/projection/fan-out.ts`) resolves the writer's Git directory with
  `realpath` to compare each sibling against it, after the close has already removed it, so each sibling's
  observation throws and reports "Other worktrees refresh at their next command". Nothing is lost, since each
  sibling refreshes at its next command, but every close prints a failure per checkout.

- _Approach:_ compare against the writer's Git directory without resolving a path the close removed (resolve it
  before removal, or treat a missing writer directory as matching no sibling), and test a close followed by the
  fan-out it triggers, with siblings present.

- _Captured during:_ the Errand `delivery-rename-store`'s close (Owner approved capturing it, 2026-12-01).
