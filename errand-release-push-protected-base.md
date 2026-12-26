## Description

### `[ ]` **Keep `arc release push` from reaching a protected base through a tag or a Git push setting**

- _Created:_ `2026-12-26`
- _Id:_ `31adfc7e`

- _Kind:_ Fix
- _Area:_ Checks and hooks

- _Observation:_ under `branch.protection: full`, `arc release push` checks the local branch's name, not where the push
  goes. It pushes the base when a tag shares the base's name, when `push.default` is `upstream` and the branch tracks
  the base, and when a push mapping names the base. Reproduced with the built CLI in scratch repositories: all three
  moved origin's `main`.

- _Approach:_ reuse the check `arc sync` has for this, `readPushTarget` in `lib/git/push-worktree.ts` with
  `isProtectedBranch`. See whether `arc release commit` misses the tag case too, since it also compares the branch's
  name.

- _Captured during:_ the change that stopped `arc sync` from pushing a protected base.
