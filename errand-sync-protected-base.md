## Description

### `[ ]` **Keep `arc sync` from pushing a protected base branch**

- _Created:_ `2026-12-23`
- _Id:_ `b22996cc`

- _Kind:_ Fix
- _Area:_ Checks and hooks
- _Observation:_ under `branch.protection: full`, with `arc.pushInterlock` at `on-sync` or `on-workflow`, `arc sync` run
  on the base branch pushes it. `decideWorktree` (`src/handlers/sync.ts`) never reads the protection setting, and the
  pre-push hook doesn't treat the base specially. `arc release push` does refuse (`checkBranchProtection` in
  `lib/release/interlock-validation.ts`), as ADR-017 requires whatever the interlock. The pre-commit hook stops an
  ordinary commit on the base, but a fast-forward or a clean merge gets past it, so only the host's own protection is
  left, and a project may not have any. Read in the code, not reproduced; no test covers it.
- _Approach:_ reproduce it first. Then have the worktree leg decline to push a branch `isProtectedBranch` names, report
  why with the pull-request route, and still sync state. Under `partial` or no protection the base is pushed as today.
- _Sequencing:_ before the prerelease.
- _Captured during:_ a read-through of the push paths.
