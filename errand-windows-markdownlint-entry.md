## Description

### `[ ]` **Launch `markdownlint-cli2` on Windows from the repository's lint script**
- _Created:_ `2026-12-10`
- _Id:_ `0b1516d6`

- _Observation:_ `executeLinter` (`src/scripts/lint-markdown-worktree.ts`) starts `markdownlint-cli2.cmd` with Node's
  `spawn` and no shell, which Node refuses on Windows with `spawn EINVAL`, so the Markdown lint never runs there.
  `markdown-selection-recipes.test.ts` runs the repository's real check declaration and fails on it at nightly run
  `48270535003` (2026-12-09): `lint:md:selection … expected '✖ spawn EINVAL'`. No fixture change clears that
  check. `ci-cross-platform-hardening` splits the test by check and lists only its Markdown lint case under this capture
  until this is fixed; the underwrap and link cases stay that unit's.
- _Approach:_ start the linter through its JavaScript entry point with `process.execPath`, or through `execa`, which
  handles `.cmd` files; keep paths with spaces and `#` intact. Confirm with a hosted Windows run of
  `markdown-selection-recipes.test.ts`.
- _Files:_ `packages/arc-framework/src/scripts/lint-markdown-worktree.ts`
- _Captured during:_ `ci-cross-platform-hardening` draft-design, the design review's fix check, 2026-12-10.
