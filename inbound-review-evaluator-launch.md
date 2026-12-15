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

### `[ ]` **Have ARC hand a launched evaluator its inputs, a successor's prior findings among them**
- _Shapes:_ `Scope boundary — In: the inputs ARC hands a launched evaluator, a successor's prior findings among them`
- _Created:_ `2026-12-09`
- _Id:_ `ceddf895`

- _Observation:_ When a local carrier runs code review through `adversarial-review`, the authoring session composes
  the evaluator's brief, and from pass two onward that brief carries `prior-findings`: the earlier pass's findings as
  reported. `review-evaluator-isolation` counts those as assigned on the evaluator's statement and shows them in the
  disclosure line, and `arc review local attest` checks nothing about them. A lookup in the lane's history was designed
  and withdrawn (the Owner, 2026-12-08, 8:29 pm CT): it could check a name the caller supplies, not the text handed
  over, and a same-kind rerun shares its operation id with the run it replaced. So attest does not stop a later pass
  that was handed a report the lane never recorded.

- _Approach:_ When ARC launches the evaluator it can compose the inputs itself from its own records: the instruction
  text, and for a successor the earlier pass's recorded findings. What the evaluator was handed is then ARC's text, and
  nothing in that place is the caller's. A chunk's required prior findings stay with `chunk-scope-binding`'s driver
  (`84e06486`); this entry covers a whole pass's successor. Entry `2ab1e147` in this list names a sentence in
  `code-review.md` to remove; `review-evaluator-isolation` no longer writes that sentence (withdrawn at 8:29 pm CT), so
  that step falls away.

- _Captured during:_ `review-evaluator-isolation`'s draft design, 2026-12-08; route confirmed by the Owner at 8:29 pm CT.

### `[ ]` **Carry the review-risk fact on the evaluator launch command**
- _Created:_ `2026-12-09`
- _Id:_ `1203b403`

- _Observation:_ A host that routes delegated reviews to different models wants review depth to follow ARC's own risk
  call, not a host rule. ARC's call is the review-risk routing fact (`routine` or `sensitive`, method
  `classify-review-risk`), carried on the review request. Today the authoring session launches the evaluator, so only
  that session can pass the fact on; once this unit has ARC launch a configured evaluator command, nothing outside ARC
  can see the fact unless ARC hands it to the command.
- _Approach:_ When ARC launches the configured evaluator command, pass the request's `reviewRisk` in an argument or
  environment variable that ARC documents with the setting, so a host wrapper can map it to its own choices (a model
  level, say). Nothing in ARC depends on the host; whether any risk class skips review stays ARC's call at its gates.
  The Owner agreed on 2026-12-09, 8:43 am CT ("ok, that works", relayed by project-manager.HL).
- _Captured during:_ project-manager.HL's review-depth proposal for the host's delegated reviews, routed by
  project-manager.ARC, 2026-12-09.

### `[ ]` **Decide whether separation is a refusal or advisory when the caller relays only procedure-assigned prior findings**
- _Shapes:_ `the scope boundary (the disclosure's contract and attest's refusals) and what attest verifies once ARC launches`
- _Created:_ `2026-12-15`
- _Id:_ `86e0fa7b`

- _Observation:_ on 2026-12-15 a fix check in Errand `rename-move-settlement` (head `b0047e6d45`) stopped at
  `arc review local attest` as `separation-failure / accept-or-rerun`, "the caller's reasoning reached the evaluator".
  The fix check's instructions name the earlier findings only by id and locus, so the authoring session copied the
  three findings' text, as the earlier evaluator reported them, into the brief, and the evaluator honestly disclosed
  that earlier review with origins `assigned, caller`. Nothing of the author's own kinds was in `given`. The Owner
  accepted it at 3:19 pm CT and said at 3:18 pm: "accept - no separation failure here ... I agree, this should be more
  flexible and more 'advisory' even, probably; it's more about staying principled in how we set up independent
  reviewers than it is about accepting their results (in intent, I mean)". Since `review-evaluator-isolation` (#1534),
  every fix check launched by the authoring session whose evaluator needs the earlier findings' text stops for the
  Owner this way. That unit has shipped, so this list's boundary line placing the disclosure's contract and attest's
  refusals with it now points at no open work. Inbound `ceddf895` here covers the mechanical half.
- _Approach:_ take the disclosure's contract and attest's refusals into this unit's scope at its planning pass, or put
  the boundary to the Owner there. Decide, with the Owner's lean above, whether a separation finding stays a refusal or
  becomes an advisory record of how the evaluator was set up, and how a caller-relayed but procedure-assigned input
  counts once ARC composes the evaluator's inputs itself (`ceddf895`). Evidence: the fix check's report and disclosure,
  kept by `project-manager.ARC` until the Errand merges, then cited by its pull request.
- _Captured during:_ `primary.ARC`'s Errand `rename-move-settlement`; routed by `project-manager.ARC` at the Owner's ask
  (3:18 and 3:20 pm CT 12-15, "message the PM about the gap for it to route").

