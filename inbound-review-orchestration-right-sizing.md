# Inbound

## Inbound

### `[ ]` **Keep the Owner's request for an additional pass when it is made at a findings ask**
- _Shapes:_ `§ Design, Looks, findings and the ask`
- _Created:_ `2026-12-08`
- _Id:_ `8a9f78da`

- _Observation:_ Beside `5d49a058` and `9021e687`, a third limit of the Owner-directed additional complete pass
  (`code-review.md` § Convergence), found in `review-evaluator-isolation`'s design review. When the Owner asks for
  that pass in a findings ask, nothing stores the request until the fixes land. `reaches` selects an additional-pass
  decision only at its own head and count of completed passes, and the fixes move both, so the decision cannot be
  recorded at the ask. `review-triage.md` keeps disposition approval apart from authorizing the next activity, so the
  approved disposition set does not carry it either. A session that resumes after the response is recorded cannot
  tell that the pass was asked for, and under the `incremental` policy a proved chain can then close the lane. Where
  the Owner approves no fixes there is no fix check to wait for, and the decision binds to the findings run itself.

- _Approach:_ The ask that takes the Owner's choice of another complete pass stores it where a resumed session and
  the closure rule both read it.

- _Captured during:_ `review-evaluator-isolation`'s draft design, 2026-12-08; route confirmed by the Owner at 4:49 pm CT.
