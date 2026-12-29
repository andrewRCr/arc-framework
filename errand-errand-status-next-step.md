## Description

### `[ ]` **Have Errand status name the review step that is actually due**

- _Created:_ `2026-12-29`
- _Id:_ `1365b890`

- _Kind:_ Fix
- _Area:_ Review

- _Observation:_ `arc review status` on an Errand answers `review-required / run-review` in two cases where no new
  review is due: while a local review is still running, and when a finished review's findings are not answered yet. It also
  does so after the branch has moved, and there it doesn't name the earlier findings. In `status-errand.ts` every lane
  that isn't settled returns the same bare obligation, which `status.ts` prints as `run-review`. The merge itself is
  safe: it stops with `review-closure-open` and names the right step. Reproduced at `c8cdf18f03` with a test at three
  heads (same head, a new commit, a base merge).

- _Approach:_ carry the blocker the merge already computes (`review-closure.ts`) into Errand status, so it says to wait,
  to resume the local review, or to answer the findings with `arc review respond`. Cover a pending local review,
  unanswered findings at the same head, and unanswered findings after the head moved.

- _When:_ soon. Local review is the default, so every reviewed Errand passes through this answer.

- _Captured during:_ a recheck of earlier review findings after #1664.
