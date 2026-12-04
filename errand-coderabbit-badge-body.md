## Description

### `[ ]` **Read CodeRabbit's badge-labeled review-body sections**
- _Created:_ `2026-12-03`
- _Id:_ `a5ec0ee1`

- _Observation:_ CodeRabbit's `actionable-findings-layout:v1` review body labels a section with a badge image
  (`alt="Outside diff"`) and a bare count (`<summary><sub>…</sub> 1</summary>`). `supplementalHeader` and
  `headerCount` in `src/scripts/review-gate/hosted/coderabbit-body.ts` expect a text label ending `(n)` or `: n`, so
  the section's `cr-comment` marker goes unattributed and hosted await stops `terminal-failure`
  (`provider-supplemental-marker-unattributed`). Any CodeRabbit review with such a section stops the same way, and
  adopters keep `coderabbit-pr` as a built-in.

- _Approach:_ read a section's label from its badge `alt` text and accept a bare trailing count; add PR #1433's review
  6163888795 body as a `coderabbit-body.test.ts` fixture.

- _Captured during:_ cutover-documentation's integration, CodeRabbit's second pass on PR #1433 (2026-12-03).
