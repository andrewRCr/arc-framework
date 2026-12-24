## Description

### `[ ]` **Select the unit tests that read source or shipped Markdown as text when those files change**

- _Created:_ `2026-12-23`
- _Id:_ `cb7c413f`

- _Kind:_ Fix
- _Area:_ Tests and CI
- _Combines:_ `4aac5d71` and `90b30429`, from `test-selection-by-reach`'s inbound list.

- _Observation:_ `test:changed` follows imports through `vitest related`, so a unit test that reads a file as text is
  not selected when that file changes. Two forms have each let a real break through with every increment check green:
    - Tests that read source: `cli-loading-boundary.test.ts` reads `src/cli.ts` and other source files, and
      `canonical-caller-inventory.test.ts` lists and reads `src/scripts/review-gate/`. In
      `review-orchestration-right-sizing` each failed on the branch for several commits until a full `test:unit` run
      (fixed in `f466e15a05` and `5232b8b212`).
    - Tests that read shipped Markdown: `decompose-command-mode.test.ts` reads the Quick Reference template, and
      `stub.test.ts` reads that template and `draft-design.md`. A change to only those files selects no unit test,
      since `test:changed` declares no Markdown input and `test:unit` excludes ARC Markdown.

- _Approach:_ keep a small declared list that maps each such test to the files it reads, and add a test to the
  `test:changed` selection when a changed file matches. No such list exists yet; `unitChangeGuard` in
  `src/lib/local-vitest-runner.ts` already adds one fixed guard test the same way. The check's `inputs` in
  `.arc/system/arc-checks.yml` need the declared Markdown too. This needs no selection by reach.

- _Size:_ start with the four tests above, then check the rest: a rough search finds about 65 unit test files that call
  `readFile` or `readFileSync` and name ARC Markdown. A guard that fails when such a test is missing from the list keeps
  it from going stale.

- _Files:_ `packages/arc-framework/src/lib/local-vitest-runner.ts`, `.arc/system/arc-checks.yml`, and the four tests.

- _Captured during:_ `test-selection-by-reach`'s draft-design, when the unit was set aside.
