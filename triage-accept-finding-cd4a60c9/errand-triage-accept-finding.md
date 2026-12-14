## Description

### `[ ]` **Give review triage a way to accept a real finding that is not worth fixing**
- _Created:_ `2026-12-10`
- _Id:_ `2e7dcf30`

- _Observation:_ `review-triage` lets a session reject a finding only as invalid, against standards or outside the change,
  so a real but not worthwhile finding is fixed, or rejected on a ground that does not fit. An audit of 488 findings
  (2026-12-01 to 12-10) graded 21 not worth fixing and 190 worth only a small fix. Of 115 fixes that added machinery, 64
  led to later findings, against 40 of 124 corrections in place. In 27 of 80 sampled planning fixes a builder would have
  settled the point in passing. The grades are a model's, spot-checked.
- _Approach:_ put the in-force Findings rule (the Owner, 2026-12-10, 8:39 am CT) into the methods. `review-triage`: weigh
  likelihood, harm where it would really land, whether it is worse than before the change, and what the fix adds; then
  fix, fix smaller, accept or defer. A finding worth doing is never rejected for being outside the change. The planning
  side (`adversarial-review`, `planning-review`): settle a finding now if it is hard to undo, builders would diverge, the
  approach fails if it is wrong, or the build would miss it; otherwise leave it to the build. Text only: `reject` carries
  both, with the reason first in the action. Say whether a stored value of its own is worth a later change. Every finding
  still goes to the approver. Land it after `naming-conventions`' sweep.
- _Captured during:_ project-manager.ARC's findings audit with the Owner, 2026-12-10
