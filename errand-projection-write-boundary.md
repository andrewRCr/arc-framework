## Description

### `[ ]` **Keep projection folder creation and rename within the no-follow boundary**

- _Hold:_ `true`
- _Created:_ `2026-12-21`
- _Id:_ `acaa85a8`

- _Hold rationale:_ retained at the 2026-12-21 drain: waits for a queue; `project-manager.ARC` ranks the held pool.

- _Observation:_ Main's ordinary lay, ownership preparation, and batch replacement rename can act on a path observation that became stale while the operation waited. The shared recovery link in PR #1555 covers its own checkpoints; these older sibling paths remain.
- _Approach:_ Address the shared mutation boundary for ordinary layout, handoff, and replacement. Preserve recovery copies when a path is opaque and verify the contract with mocked filesystem observations.
- _Files:_ `materialization-file.ts`, `ownership-install.ts`, `swap.ts`, and the projection move and folder helpers under `lib/store/projection/`.
- _Captured during:_ PR #1555, local fix check pass 7.
