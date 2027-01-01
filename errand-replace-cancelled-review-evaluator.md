## Description

### `[ ]` **Let a fresh approval replace a cancelled review with a different evaluator**

- _Kind:_ `Fix`
- _Area:_ `Review`
- _Created:_ `2026-12-31`
- _Captured by:_ `andrew`
- _Reviewed:_ `2026-12-31`
- _Id:_ `34873c22`

A session that cancels an extra complete review the person chose can't have a different evaluator run it, even with
their fresh approval, although ARC's instructions say that it can.

- _Observation:_ `code-review` § Local operation gives a cancelled pass one replacement by the same evaluator on the
  same terms, and says "Another evaluator for it needs fresh approval." Read in the code at `be87eef158`, not run:
  recording that approval returns the pass already held, because `recordInvocationHeldPass`
  (`runtime/native-extra-pass.ts`) finds one outstanding or on the same basis. `requireCancelledApprovalRetry`
  (`runtime/local-launch-admission.ts`) then refuses the launch and asks for a fresh approval again. What should get
  through is an accepted stop that names the held pass, then a new pass based on that stop, so it takes two more
  decisions. Met when a review was prepared under the wrong evaluator.
- _Approach:_ first reproduce it with a test. Then let the fresh approval replace the held pass whose launch was
  cancelled, or have the refusal name the stop-and-new-pass route and correct the method's sentence.
- _Captured during:_ `saved-state-archive-reads`.
