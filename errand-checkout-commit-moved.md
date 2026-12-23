## Description

### `[ ]` **Keep a checkout when its commit changes while ARC is removing it**

- _Created:_ `2026-12-23`
- _Id:_ `7a435e2d`

- _Observation:_ `arc teardown --branch` saves the checkout's ARC files before removing it and doesn't look at the
  checkout's commit again afterwards. If something takes the checkout off its branch and commits during that save, the
  commit goes with the checkout and nothing holds it. Reproduced with a real branch teardown; a commit made on the
  checkout's own branch is kept. The sweep of leftover checkouts reaches the same code for a recordless branch, by
  reading. Design-unit teardown, `arc locus release` and the Errand commands do check again after the save.
- _Approach:_ fix it once, in `removeWorktreeCheckout` (`src/lib/git/worktree-removal.ts`), which every checkout removal
  goes through. Read the checkout's commit before the save, compare it as the last step before `git worktree remove`,
  and refuse with a retry when it changed. That covers `removeCheckout` in `reconcile-work-unit-worktree.ts` and also
  narrows design-unit teardown's own gap, a commit made during its last check, to the removal command itself. See whether
  the second check in `teardown-store.ts` (`retireHolder`) is still needed after that. Test an ordinary teardown, a
  leftover checkout, and a commit made on the checkout's own branch.
- _Captured during:_ review of "Decide correctly whether a branch has landed" (Owner-approved deferral, to run next).
