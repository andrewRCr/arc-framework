## Description

### `[ ]` **Read staged files in batches in the pre-commit hook, so a large commit is fast on Windows**

- _Hold:_ `true`
- _Created:_ `2026-12-21`
- _Id:_ `30b51f86`

- _Hold rationale:_ retained at the 2026-12-21 drain: waits for a queue; `project-manager.ARC` ranks the held pool.

- _Observation:_ ARC's pre-commit hook starts several processes for every staged file: the `large-files` and
  `merge-conflict-markers` checks run a `git show` pipeline per file, the debug-statement and planning-reference checks
  a `git diff` pipeline per file, and `validate-links.sh` a `git show` and several `sed` and `grep` calls per link. On
  Windows, where starting a process is slow, the commit right after `arc init`, which stages every installed ARC file,
  took 299 s on the Owner's desktop, against about 5 s for each `arc` command around it. Every project that installs ARC
  on Windows makes that commit first, so it reaches users.
- _Approach:_ Read sizes and contents in one pass (`git cat-file --batch-check` and `--batch`, or one `git grep --cached`
  per pattern), take added lines from one `git diff --cached -U0`, and give the link check its files' contents from one
  process. Measure the commit after `arc init` on Windows before and after.
- _Files:_ `packages/arc-framework/arc/system/.internal/githooks/pre-commit`,
  `packages/arc-framework/arc/system/.internal/scripts/validate-links.sh` and their `.arc/` copies.
- _Captured during:_ `ci-cross-platform-hardening`, Task 5.7.b
