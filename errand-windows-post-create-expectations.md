## Description

### `[ ]` **Expect the quoted post-create script in four Windows tests, and drop the known failures that now pass**

- _Created:_ `2026-12-28`
- _Id:_ `b6b98879`

- _Kind:_ Fix
- _Area:_ Tests and CI

- _Observation:_ `main`'s nightly has failed the same four Windows cases twice, in runs 52086982440 and 52265229629,
  both at `037c6ebed5`. One is in `start.test.ts` ("runs configured worktree.post_create after create-new spawns the
  worktree") and three are in `reconcile-work-unit-worktree.test.ts` ("runs a configured post-create script after
  worktree add and before returning", "fails loud and writes no marker when the configured post-create script fails",
  "copies registered primary harness dirs after post-create provisioning"). None of them failed in the nightly of
  2026-12-26, which ran before `dd3720c3cb` (#1646).

- _Cause:_ #1646 wraps the script in quotes for `cmd.exe`, so that the script's own quotes survive. These tests still
  expect it without them. The product is right and the tests are out of date.

- _Also keeping the nightly red:_ run 52265229629 reports four listed cases that have passed three scheduled nightlies
  in a row, three in `publication-spine.e2e.test.ts` and one in `candidate-lineage.test.ts`. It stays red until their
  entries leave `portability-known-failures.json`.

- _Approach:_ expect the quoted script on Windows in both unit test files, and leave the other platforms' expectation as
  it is. Then remove the entries that the newest nightly's check names (`npm run -s portability:check -- <run-id>`),
  which may differ from the four above by then. No source change.

- _Proof:_ a hosted Windows run of the two unit test files (`portability_files`) passes all four cases.

- _Files:_ `packages/arc-framework/__tests__/unit/commands/start.test.ts`,
  `packages/arc-framework/__tests__/unit/work-unit/mutators/reconcile-work-unit-worktree.test.ts`,
  `packages/arc-framework/portability-known-failures.json`

- _Captured during:_ reading `main`'s nightlies of 2026-12-27 and 2026-12-28.
