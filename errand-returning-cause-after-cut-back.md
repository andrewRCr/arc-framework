## Description

### `[ ]` **Settle what a session recommends when cutting text back did not fix the cause**

- _Created:_ `2026-12-30`
- _Kind:_ `Improve`
- _Area:_ `Review`
- _Id:_ `5eadcec5`

A cut-back ends the repairs on one cause and the review goes on. What to recommend after a cut that didn't work, or after
a small one at the review limit, has no rule that fits the rules around it.

- _Observation:_ `review-model` lacks two rules the Owner wants. First, a cause that comes back after a cut-back goes to
  the Owner at its first return; today it stops only at three looks in a row, and the Owner's decision to cut restarts
  that count. Second, a minor-only cut made when no complete pass is left gets a recommended fix check; today the check
  is only offered, since minor-only fixes end fix checking and a planning review has no `full` verification scope.
  Sentences for both, added to § Successor passes, drew major findings in three complete reviews in a row, each time
  because they disagreed with a rule stated elsewhere: when a fix check is recommended (`review-model` § Passes and fix
  checks, `adversarial-review` § Rounds and recommendation), the re-inspection test, and minor-only convergence. They
  were taken out again.
- _Approach:_ Put each rule where its count or condition already lives, § Recurrence for the first and § Passes and fix
  checks for the second, and say which rule wins where two apply. Keep both off whether another complete pass follows,
  which § Successor passes already decides for a count that isn't falling.
- _Workaround until then:_ working memory `d7a97cf9` states both rules, so it stays until this lands.
- _Files:_ `packages/arc-framework/arc/system/methods/review-model.md`, `adversarial-review.md`, their `.arc/` copies and
  manifest lines.
- _Captured during:_ `cut-back-keeps-next-pass`
