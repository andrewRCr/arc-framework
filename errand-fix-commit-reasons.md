## Description

### `[ ]` **Stop a review-fix commit's required reasons from marking the next fix check a separation failure**

- _Created:_ `2026-12-24`
- _Id:_ `3c24e9b9`

- _Observation:_ the findings round in `code-review.md` has the fix commit's body give each finding's disposition and
  rationale. The next local fix check reads that commit as part of its range, and an evaluator that discloses the
  message as `author-conclusions` makes `arc review local attest` answer `separation-failure`, so the result counts only
  once the approver accepts it. On #1615 all four fix-check ranges held such a commit, two evaluators disclosed it, and
  each time the approver had to answer before the findings could be proposed.
- _Approach:_ settle one of these: keep only the disposition set's identity in the commit body, since the durable
  record holds the reasons; have the evaluator's instructions leave commit messages unread; or have the disclosure rules
  treat a commit message inside the reviewed range as reviewed source.
- _Files:_ `code-review.md` § Findings round, `review-triage.md`,
  `src/scripts/review-gate/policy/local-evaluator-instructions.ts`, `src/scripts/review-gate/core/evaluator-disclosure.ts`
- _Captured during:_ Errand `status-uid-operand`
