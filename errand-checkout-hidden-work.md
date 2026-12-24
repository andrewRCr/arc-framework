## Description

### `[ ]` **Never remove a checkout that holds work Git's status doesn't show**

- _Created:_ `2026-12-23`
- _Id:_ `447a4baf`

- _Kind:_ Fix
- _Area:_ Design-unit lifecycle

- _Observation:_ `checkWorktreeRemoval` and `readCheckoutChanges` (`lib/git/worktree-removal.ts`) and
  `isWorktreeClean` (`lib/git/worktree-cleanup.ts`) run a plain `git status --porcelain`, and the removal counts on
  `git worktree remove` to refuse whatever that misses. It doesn't. Reproduced with Git 2.55 in a throwaway repository
  on 2026-12-23: in each case below, status was empty, Git exited 0 and the folder was gone.

- _Case 1, a nested worktree with uncommitted changes,_ inside an ignored folder of the checkout being removed. This
  is ordinary use: Claude Code puts its agents' worktrees in `.claude/worktrees/`, and this repository ignores
  `.claude/`. Commits on the nested branch survive; uncommitted files don't.

- _Case 2, untracked files,_ where the person has `status.showUntrackedFiles=no`.

- _Case 3, edits to files marked `skip-worktree` or `assume-unchanged`._

- _Approach:_ pass `--untracked-files=all` in the three calls, as `provisioning-runtime.ts` and `uncommitted.ts`
  already do. Refuse while another registered worktree lies inside the checkout, naming it and what to do;
  `worktreesBelow` in `source-sweep.ts` finds them for review copies. Read the index flags as
  `lib/manifest/uncommitted.ts` does. Test each case through the real removal, and that a checkout with nothing hidden
  is still removed. The check runs at session start too, so it must add no work that grows with history.

- _Captured during:_ a read-through of checkout removal on 2026-12-23.
