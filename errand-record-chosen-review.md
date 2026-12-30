## Description

### `[ ]` **Record a complete review chosen in the findings question**

- _Created:_ `2026-12-28`
- _Id:_ `05e567de`

- _Observation:_ The findings question offers "Run another complete review". Where that review is within the limit, the
  recorded reply has no field for the choice: its `supply` asks only for the groups and the approval, and
  `conditionalNextPassAuthorization` is accepted only past the ceiling. The choice then lives in the session's memory. The
  next `arc review local prepare` defaults to a read of the fixes unless it carries
  `coverageAdmission: { requestedCoverage: "complete" }`, so a session that forgets runs the wrong review. That happened on
  2026-12-28 and cost about 50 minutes. Nothing unreviewed can land, since the lane still waits for the complete pass or an
  accepted stop.
- _Observation, second part:_ `arc review pre-publication` with `standard.additionalPassAuthorization` in its lane file,
  while approved fixes are still unmade, refuses over the fixes and never says that the choice was not saved. `arc review
  status` had the same silence and was fixed in `review-orchestration-right-sizing`.
- _Approach:_ Let the reply carry the choice at any pass count, stored as the held additional pass is, so the step printed
  after the fixes is the complete review. Have the pre-publication refusal say the choice was not saved and when to give it
  again. Check whether the held-pass record can serve within the limit without counting as a pass past it.
- _Files:_ `runtime/approval-policy-request.ts` (`offeredCeiling`), `runtime/approved-held-pass.ts`,
  `runtime/respond-command.ts`, `policy/local-review-coverage-selection.ts`, `handlers/review-pre-publication-singleton.ts`
- _Waits on:_ `review-orchestration-right-sizing` landing, since it owns this code.
- _Captured during:_ `review-orchestration-right-sizing`'s verification
