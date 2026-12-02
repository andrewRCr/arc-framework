## Description

### `[ ]` **Keep `eslint-architecture-config.test.ts` under the unit time limit on hosted Linux**
- _Created:_ `2026-12-02`
- _Id:_ `5e07a13f`

- _Observation:_ The case hit Vitest's 10 s time limit on hosted CI twice on 2026-12-01, each time in Unit Tests (Node
  lts, shard 2), each passing its one rerun under the standing rule (working memory `2789f9f4`): run 46793260705 (#1424,
  attempt 1) and run 46812536295 (#1427, attempt 1). Two in one evening on unrelated changes makes it a recurring cost:
  every hit adds a rerun and a note to a landing.

- _Approach:_ Time the case on hosted Linux and locally; then either make it cheaper (lint fewer fixture files, or share
  one ESLint instance across its cases) or give it an explicit, justified per-test timeout. Prefer the first; a raised
  limit names the measured cost it covers.

- _Files:_ `packages/arc-framework/__tests__/unit/eslint-architecture-config.test.ts`.

- _Captured during:_ `primary.ARC`'s report of #1427's landing, 2026-12-01 11:30 pm CT; captured by
  `project-manager.ARC`.
