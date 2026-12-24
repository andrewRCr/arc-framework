## Description

### `[ ]` **Prefer a stop and a fresh read to an exact carry rule where ARC cannot witness the history**

- _Created:_ `2026-12-22`
- _Id:_ `f9d3cb45`

- _Kind:_ Improve
- _Area:_ Guidance and skills
- _In the personal inbox since:_ `2026-12-15`

- _Observation:_ `review-orchestration-right-sizing`'s moved-head rule took four fix rounds in which each sentence
  written for base moving during a hosted read or a stop's fix response drew a critical, since nothing ARC observes
  witnesses a hosted provider's diff base. `review-evaluator-isolation`'s stored stop (Owner, 6:47 pm CT 2026-12-08)
  drew 5 of 15 findings in its first look. An exact rule over a race ARC cannot observe gives a reviewer an unbounded
  supply of counterexamples.

- _Interim rule:_ a line in `project-manager.ARC`'s in-force list (Owner, 7:21 pm CT 2026-12-08): where a rule must hold
  across in-flight races or Git histories ARC cannot witness, the design stops and re-reads (fails closed) instead of
  writing an exact carry rule, and states each such stop's expected frequency and cost. It is not a cut: the capability
  stays, and a rare case costs a re-read.

- _Approach:_ write it into the design method's doctrine (`draft-design`, or the review strategy it loads) beside the
  strong-default rule, so readiness and design review check it: a needed witness ARC lacks is a reason to stop, not to
  write a carry rule.

- _Captured during:_ `project-manager.ARC`, answering the Owner's question about sustained non-convergence, 2026-12-08.
