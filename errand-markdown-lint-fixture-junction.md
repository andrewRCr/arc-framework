## Description

### `[ ]` **Keep `markdown-file-lint.test.ts`'s setup out of the linked `node_modules` on Windows**

- _Created:_ `2026-12-22`
- _Id:_ `a105b969`

- _Kind:_ Fix
- _Area:_ Tests and CI
- _In the personal inbox since:_ `2026-12-21`

- _Observation:_ `__tests__/integration/markdown-file-lint.test.ts` times out in its `beforeAll`, at the 10 s hook limit,
  on every Windows night, so none of its cases run there and the known-failures check excuses the file as a time limit.
  The likely cause: the setup links the repository's `node_modules` into its fixture as a junction and then runs
  `git add .`. Git follows a junction on Windows, so it adds the whole tree. The same thing held
  `markdown-fix.e2e.test.ts` to its limit (130 s in `git add` alone, 16 s for the whole test once excluded).
- _Approach:_ Write `node_modules` to the fixture's `.git/info/exclude` before `git add .`, as `markdown-fix.e2e.test.ts`
  now does, then run the file on Windows: its cases have not run there before, so read what they show.
- _Files:_ `packages/arc-framework/__tests__/integration/markdown-file-lint.test.ts`.
- _Captured during:_ `ci-cross-platform-hardening`, Task 5.7.b
