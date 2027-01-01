## Description

### `[ ]` **Decide in one place which criteria reads an accepted stop ends**

- _Kind:_ `Fix`
- _Area:_ `Review`
- _Created:_ `2026-12-31`
- _Captured by:_ `andrew`
- _Reviewed:_ `2026-12-31`
- _Id:_ `84b00854`

An accepted stop can still leave a read owed that the person declined, or let a changed design go out that no
independent reader saw, depending on what happened first.

- _Observation:_ where a stop names a fix, several checks each decide whether a criteria read is still owed, and they
  disagree. Each case was run end to end on a published singleton design unit.
    - A stop accepted after a criteria finding's fix was launched is recorded as `owner-accepted`, but
      `arc review pre-publication` keeps the `criteria-read-unfinished` and `criteria-fix-read-owed` blockers.
      Accepted before the launch, the same stop ends the read.
    - The design changed after publication, and the author marked it again alone, because the head had moved. A stop
      that names a finding's fix then ends the read the design owes, and the push is allowed. A check added at the
      launch misses the case where no launch follows the stop: `criteriaMarksBlockers` in `review-closure.ts` counts
      the author's own marks as covering the design. Without that marking, the read stays owed.
    - Two stops at one head each name a different fix. A later launch for the first asks for its read again, since it
      looks only at the newest stop, and accepting the first stop again changes nothing. One stop that names both
      clears it.
- _Rule:_ a stop ends a criteria read only where the fixes it names are the only reason for it. The answer is the same
  whichever came first, and for every stop still standing. A changed design or criterion keeps its read until an
  independent reader has covered it, or its skip is recorded, whatever the author marked alone. A read that has
  returned findings still needs its answers.
- _Approach:_ let one function in `scripts/review-gate/runtime/` answer this for the launch and for the closure, in
  place of the separate tests in `review-launch-marks.ts`, `review-launch-criteria-fixes.ts` and `review-closure.ts`.
  Once `stop-covers-unasked-fix-read` lands, `walkedUnchanged` and `isCriteriaReadStopped` in
  `review-launch-amendment.ts` hold most of it. Test each case in both orders, with and without a launch after the
  stop.
- _Captured during:_ `stop-covers-unasked-fix-read`.
