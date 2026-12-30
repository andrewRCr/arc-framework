## Description

### `[ ]` **Let a verified amendment be closed without asking for every criterion mark again**

- _Created:_ `2026-12-29`
- _Id:_ `28a8851d`

- _Kind:_ `Fix`
- _Area:_ `Review`

When a session closes a verified amendment after the review records its criteria marks, publication is blocked until
someone marks every criterion again.

- _Observation:_ `amend-design` § Closure closes an amendment row by changing its `_Revalidated:_` from
  `pending → <task>` once the named check passes. On a design unit landed as one pull request, that check passes after
  the review launch has recorded the criteria marks against the design. The edit then counts as a design change, and
  `arc review pre-publication` refuses with `criteria-launch-required` (`review-closure.ts`, line 418) until every
  criterion is marked again. Under an accepted stop the marks are meant to stand, so no step fits. Seen on
  `review-orchestration-right-sizing`: three rows and 34 criteria. The rows were closed after the merge instead.
- _Approach:_ Three options: close the rows before the launch is sized, close them after the merge, or leave the
  amendment log out of what the comparison treats as the design. The first two change only workflow text, in
  `amend-design` and `verify-design-unit`.
- _When:_ before the next design unit with an open amendment row reaches verification. Four in progress have such rows:
  `test-suite-contention-hardening`, `shared-inbox-model`, `autonomy-levels` and `host-policy-evidence`.
- _Captured during:_ `review-orchestration-right-sizing`, verification and landing
