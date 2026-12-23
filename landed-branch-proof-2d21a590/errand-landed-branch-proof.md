## Description

### `[ ]` **Decide correctly whether a branch has landed: after a squash, and when a merge holds unlanded work**

- _Created:_ `2026-12-22`
- _Id:_ `72a08fd6`

- _Kind:_ Fix
- _Area:_ Design-unit lifecycle

- _Observation:_ ARC decides whether a branch has landed with `git cherry` (`lib/git/branch-containment.ts`), which is
  wrong in both directions.
    - **Unlanded work read as landed, under any merge method.** `git cherry` never lists merge commits. A finished
      branch whose later local merge adds a file that never reached base is reported safe to delete, and teardown then
      deletes the only branch that names it. Tested with an ordinary merge commit and with a squash. Only the orphan
      sweep guards against this (`orphanWorkLanded`).
    - **Landed work read as unlanded, after a squash of several commits.** Teardown keeps the branch and says it "is
      unmerged … and unpushed — push or merge it first", which is false. Session start calls the checkout unmerged and a
      landed Errand in progress until it closes. This happens on every such unit when the host deletes merged branches.
      A one-commit squash can fail too, when nearby lines changed on base.
- _Approach:_ where the record holds `links.landingCommit`, which both design units and Errands have, prove the landing
  from it: the commit is on base, and `git merge-tree --write-tree <landing>^1 <branch>` gives exactly the landing's
  tree. In a trial that was right for a three-commit squash, the same with base merged in, a later unlanded commit, and
  a merge holding an unlanded file. Where there is no landing commit, keep `git cherry`, and also refuse when a merge
  commit on the branch is not on base, as the orphan sweep does. Use one shared check in teardown, session start, the
  checkout sweep and the branch-gone recovery. Say "could not confirm that this landed" where it is unproven, instead of
  telling the person to push or merge.
- _Tests:_ each case above under merge, squash and rebase, with the host's branch kept and deleted.
- _Files:_ `lib/git/branch-containment.ts`, `lib/work-unit/verbs/teardown-store.ts`, `lib/session-init/errand-state.ts`,
  `stale-worktree-sweep.ts`, `branch-gone-recovery.ts` and `orphan-branch-sweep.ts`. `review-orchestration-right-sizing`
  changes a few lines of `teardown-store.ts`; recheck before opening.
- _Captured during:_ project planning, from an audit of ARC on a repository that allows only squash merges.
