## Description

### `[ ]` **Carry Git's reason through the commands that summarize a caught worktree failure**

- _Created:_ `2026-12-21`
- _Id:_ `e1235bd6`

- _Kind:_ `Fix`
- _Area:_ `Design-unit lifecycle`

Windows users can lose Git's long-path hint when ARC summarizes a checkout operation failure, and the cleanup command
suggested by base sync can hit the same limit.

- _Observation:_ on Windows, ARC sets `core.longpaths` before a worktree change, and where a repository sets it
  false, a long-path failure carries a hint naming the key (Errand `windows-path-limit`). Commands that catch a
  worktree add, remove or move failure and print their own summary drop Git's reason, that hint included.
  `arc base sync` reports `update-failed` (`src/lib/git/base-sync.ts`, about line 217), and when its temporary
  worktree can't be removed it recommends `git worktree remove --force --force <path>`, which hits the same limit
  again (`src/handlers/base.ts`, about line 305). The review-fix Candidate gate's rollback
  (`src/lib/delivery/review-fix-candidate-gate.ts`, about 159), the delivery refresh
  (`src/scripts/delivery/hosts/github-refresh.ts`, about 324), `start` (`src/commands/start.ts`, about 939) and residue
  reaping (`src/lib/delivery/residue-reaping.ts`, about 181) catch the same way. Found by that Errand's review pass 1
  (finding F4, review run `8c224830`), deferred here.

- _Approach:_ carry the caught `GitProcessError`'s hint, or its message, into each typed refusal and the handler's
  text, and have base sync's cleanup remedy name the setting when the hint is present. Base sync's `--json` result
  gains a field.

- _Captured during:_ Errand `windows-path-limit`, review pass 1 (Owner, 7:44 am CT 2026-12-17).
