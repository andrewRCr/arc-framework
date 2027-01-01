## Description

### `[ ]` **Let an accepted stop cover the criteria read of a fix no finding asked for**

- _Created:_ `2026-12-31`
- _Kind:_ `Fix`
- _Area:_ `Review`
- _Id:_ `e9c270a0`

When the Owner declines any read of a small fix made after publication, ARC still won't let the design unit push it.

- _Observation:_ a published design unit took a fix that no finding asked for, two longer test time limits. The Owner
  accepted it without a read. `integrate-design-unit.md` § Step 2 has such a fix's two answers sent as
  `postPublicationFixes` on a follow-up launch, and that launch also asked for an independent criteria read. The
  accepted stop settled the code read and left that one, so `arc review pre-publication` stayed at
  `criteria-read-unfinished`. The ways out were to run the read, or to say falsely that no reader is available.
- _Cause, read in the code:_ `unfinishedCriteriaReads` in `review-closure.ts` drops a read only once it is recorded or a
  later launch replaces it, and never looks at an accepted stop. The launch leaves the read out when an accepted stop
  holds, but only one that lists a fix (`hasAcceptedFixMarks` in `review-launch-marks.ts`). A stop lists fixes for
  findings alone, and here it listed none. So recording the stop before the launch should not help either, and a
  sentence about the order would not fix this. Not run.
- _Approach:_ reproduce it both ways round first. Then let the stop's offer name the unread fix, say that its criteria
  read goes too, and take the two answers, as a stop already does for a finding's fix. A criteria read already asked for
  at that head and never run then ends as skipped, `owner-accepted`. A read that has returned findings still needs its
  answers. A stop given for something else must not clear it.
- _Files:_ `review-closure.ts`, `review-launch-marks.ts`, `review-stop-command.ts` and the accepted stop's schema. Any
  change to the workflow's text also touches `manifest.json`, and `host-policy-evidence` changes the same workflow.
- _Until then:_ ask for the short criteria read in the same question as the fix.
- _Captured during:_ `shared-inbox-model`'s integration (#1691).
