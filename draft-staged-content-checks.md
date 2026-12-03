# Draft: staged-content-checks

- **Origin:** [internal]: minted at the 2026-12-02 inbox drain from `647e148c`.
- **Purpose:** Run the native pre-commit checks over a partly staged file's staged content, so a partial stage no longer
  refuses the commit.

- **State:** fresh. The captured concerns below are its whole content; nothing is derived yet.
- **Class:** `[TBD]`.

---

## Concerns

### Run native pre-commit checks over a partly staged file's staged content

Captured as `647e148c`.

- _Observation:_ after the pre-commit gate's partly-staged refusal narrows to native checks that read worktree files
  (`format:tables`, `lint:ts:file`, `lint:arc:*`, `lint:adr:*`, `lint:sh`, `lint:workflows`), those checks still
  refuse a commit that stages part of a file they select. Removing that refusal means giving them the staged content.

- _Approach:_ a mechanism choice that needs its alternatives recorded: a scratch checkout of the index (dependency
  resolution there, and a fixer's rewrites carried back to the index), or hiding unstaged hunks in the worktree during
  the hook with their content saved first. A fixer on a partly staged file needs its own answer either way.

- _Captured during:_ scoping "Let the pre-commit gate check a partly staged file's staged content", 2026-11-19 (Owner
  approved capturing it separately).
