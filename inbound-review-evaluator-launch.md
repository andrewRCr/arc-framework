## Inbound

### `[ ]` **Keep a stopped run's result and the Owner's pending accept-or-rerun question without the authoring session**
- _Shapes:_ `§ Open, how the result and the disclosure come back from the process`
- _Created:_ `2026-12-09`
- _Id:_ `2ab1e147`

- _Observation:_ `review-evaluator-isolation` has `arc review local attest` refuse to record a complete result when the
  evaluator's disclosure is missing, shows an author's run, or shows a separation failure the Owner has not accepted.
  The refusal writes nothing, so the stopped result and the Owner's unanswered choice live only in the authoring
  session. When that session loses them, the prepared review looks in flight: `arc review local resume` says to wait
  and `arc review local prepare`, called again, launches a replacement, so the Owner's choice becomes a rerun of one
  evaluator run. Storing the stop on the pending review was designed and withdrawn (the Owner, 2026-12-08, 7:26 pm CT):
  it had to be defined at attest, resume, a replaying prepare, cancel, stale retirement and the expiry sweep, for each
  review vehicle.

- _Approach:_ Once ARC takes the result from the evaluator's process it holds the report itself, so a stopped result
  can be kept, and the accept-or-rerun question asked again from it, without the session. With that in place, remove
  the sentence in `code-review.md` that has the session keep a stopped report as a file before asking the Owner; it is
  a workaround for this gap.

- _Captured during:_ `review-evaluator-isolation`'s draft design, 2026-12-08; route confirmed by the Owner at 7:26 pm CT.
