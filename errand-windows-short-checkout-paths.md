## Description

### `[ ]` **Compare checkout paths by filesystem identity, so a short-name working folder matches Git's listing**

- _Hold:_ `true`
- _Created:_ `2026-11-16`
- _Id:_ `99102b00`

- _Hold rationale:_ waits for `cutover-flip` to land (Owner, 2026-11-16 drain, as `project-manager.ARC` proposed); no
  file overlap with the flip either way.

- _Observation:_ about ten sites compare a checkout path lexically, `resolve(x) === resolve(y)`, against Git's
  worktree listing, among them `lib/locus/release.ts:48`, `terminal-occupancy.ts:86`, `worktree-removal.ts:189,227`,
  `teardown-selection.ts:125,147` and `rename-worktree-transaction.ts:341,349`. When the working folder is spelled
  through a Windows 8.3 short name (`C:\Users\RUNNER~1\…`, hosted Windows' temp root) and Git reports the long
  name, they never match: `arc locus release` refuses "The target or primary checkout is absent from the
  registered-worktree listing" (hosted runs 43930805505 and 43935941063).

- _Approach:_ compare with `localPathsEqual` (filesystem identity) at each site, and add a test that deliberately
  builds a short-name fixture, since the shared fixtures now resolve their temp roots to long names on Windows and
  no suite would otherwise exercise short names.

- _Related:_ #1356 fixed `main`'s teardown, park and abandon failures test-side without this.

- _Captured during:_ the Errand `windows-locus-path-spelling` (Owner-approved capture, 2026-11-16).
