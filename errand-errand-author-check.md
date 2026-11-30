## Description

### `[ ]` **Run an Errand's author check when its review routing marks it required**
- _Created:_ `2026-11-19`
- _Id:_ `96e0490f`

- _Observation:_ `resolveReviewRouting` returns `authorSelfReview: "required"` for a sensitive Errand change (seen on
  `finalize-pass-unpushed-head`, PR #1382: code-bearing, sensitive, atomic, self-owned), but `run-errand.md` has no
  step that fires `code-review` § Author check. Only `prepare-work-unit.md` reaches it, through the pre-publication
  driver's `run-self-review` action. An Errand's required author self-review therefore never runs, and nothing
  reports it missing.

- _Approach:_ make routing and the Errand workflow agree: either fire the author check in `run-errand`'s Ship step
  before frontline (its fixes under the same complete-set approval, `standalone (code review)` context), or have
  routing exempt or soften `authorSelfReview` for the Errand vehicle. `cutover-flip` rewrites most of `run-errand.md`:
  land the edit against the text that will ship.

- _Captured during:_ `finalize-pass-unpushed-head`, 2026-11-19, disclosed at its integration interlock; approved
  into `primary.ARC`'s queue.
