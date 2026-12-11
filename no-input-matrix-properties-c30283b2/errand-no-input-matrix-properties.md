## Description

### `[ ]` **Stop hand-pinning the no-input invocation counts beside the matrix**
- _Created:_ `2026-12-03`
- _Id:_ `48d0f944`

- _Observation:_ `no-input-invocations.test.ts` pins the total invocation count and the per-length tallies
  (`toHaveLength(101)`, `toEqual([59, 6, 36, 179])`) that follow directly from `NO_INPUT_MATRIX`, so every command
  added or removed edits both files; three command removals in one unit each had to update the pins.

- _Approach:_ Assert the properties the pins stand for (each row yields its signals, every Linux row carries
  `--no-input`) and drop the literal counts, or derive them from the matrix.

- _Files:_ `packages/arc-framework/__tests__/unit/no-input-invocations.test.ts`.

- _Captured during:_ `cutover-tracked-state-removal` Phases 1–3.
