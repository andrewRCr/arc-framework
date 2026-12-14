## Description

### `[ ]` **State the 160-character finding-title limit where findings are written**
- _Hold:_ `true`
- _Created:_ `2026-11-16`
- _Id:_ `01c17a69`

- _Hold rationale:_ waits for `cutover-flip` to land: its diff edits `code-review.md` (2026-11-16 drain).

- _Observation:_ `DispositionTitleSchema` (`scripts/review-gate/core/disposition-records.ts:16`) caps a finding title
  at 160 characters, and `arc review respond -` refuses a longer one. No reviewer brief or findings-round instruction
  states the limit, so reviewers write longer titles and the author rewords the evaluator's text while composing
  dispositions.

- _Approach:_ state the limit in the report format the findings round gives reviewers, or carry a long title whole
  beside a derived short label.

- _Captured during:_ `projection-worktrees` standard review pass 2, where three titles ran over.
