## Description

### `[ ]` **Let a cut-back end the repair rounds without replacing the next complete pass**

- _Created:_ `2026-12-30`
- _Id:_ `70ab9c05`

- _Kind:_ `Fix`
- _Area:_ `Review`

A session that cuts over-specified text back, as the review guidance tells it to, is also told to skip the next
complete pass, so nobody reads the text that the cut left behind.

- _Observation:_ `review-model` § Successor passes says a cut-back ends rounds "in place of another look", and a look
  is a complete pass or a fix check. The same section says another complete pass is the recommendation until one meets
  the bar. In `errand-merge-release`'s draft review, two complete passes had found 11 and 9 major findings and one pass
  was left under the cap. The session read the text as ruling that pass out. Cut text does carry defects: in
  `local-review-default` the look after a cut-back found five major findings, all in the cut text, and in
  `ci-cross-platform-hardening` a cut-back dropped a rule that the next look had to restore.
- _Approach:_ In § Successor passes, say that a cut-back ends the repair rounds on that cause, not the review. The next
  complete pass still runs while the last one found something critical or major and the cap allows another, and it reads
  the cut text. With no pass left, recommend one fix check of that text. If that next pass draws the same cause again,
  or finds as much as the pass before, stop and put the design to the Owner instead of recommending another pass. Say in
  § Recurrence that the stop there is on repairs of the cause, and point to that rule. Check that the bullet on a
  finding that only adds a list member still reads right beside it.
- _Files:_ `packages/arc-framework/arc/system/methods/review-model.md`, its `.arc/` copy and its manifest line.
