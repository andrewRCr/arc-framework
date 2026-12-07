## Description

### `[ ]` **Keep the Markdown fix test fixtures from committing `node_modules` on Windows**
- _Created:_ `2026-12-07`
- _Id:_ `e11055d8`

- _Observation:_ each `arc-markdown-fix-*` fixture repository in `markdown-fix.test.ts` links the workspace
  `node_modules` as a junction and then runs `git add --all`. On Linux Git stores the link as one symlink entry; on
  Windows the junction is committed as a real folder, so each fixture tracks about 17,640 files and its `.git` holds
  about 18,000. One run of the eight Markdown test files on desktop-windows left about 290,000 files behind, and
  arc-offload's cleanup of them held the runner for about 50 minutes (run `1b526a19`, 2026-12-07); it probably explains
  most of that run's 648 s too. arc-offload's side (return the result before cleanup, delete fast) is primary.AO's.

- _Approach:_ keep the link out of the fixture's commit (add `node_modules` to the fixture's `.git/info/exclude`, or
  stage only the corpus files), then confirm the eight files' Windows duration drops; until it lands, get Windows
  results for those files from hosted CI rather than desktop-windows.

- _Files:_ `packages/arc-framework/__tests__/integration/markdown-fix.test.ts`

- _Captured during:_ `adopter-install-authority`'s verification (2026-12-07), from primary.AO's diagnosis of the hung
  Windows run.
