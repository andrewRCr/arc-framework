## Inbound

### `[ ]` **Let a review's trend be counted by cause from its records**
- _Shapes:_ `Asks carried from the origin's draft: counting causes in design and planning reviews`
- _Created:_ `2026-12-09`
- _Id:_ `fc2a1377`

- _Observation:_ split from personal capture `a6c357f3` (the counting half). On 2026-12-08 four design sessions kept
  finding 13 to 28 material findings per fresh complete pass while their fix rounds converged, and about half named a
  wrong or incomplete claim about today's code. The Owner's interim rules (2026-12-08, 7:21 pm CT): a claim about
  current code is material only where a decision would change, otherwise a correction not counted in the round's trend;
  and the trend counts distinct causes. Today the count is rebuilt by hand from notes.

- _Approach:_ the records hold what a count of causes needs (each finding's cause, origin, grade, and whether it is a
  correction no decision rests on), so a review's trend is read from its records under the reading
  `review-orchestration-right-sizing` states in `review-model` (its D2.13). Read with `a7c8e31a` (one finding per
  cause). The grading half, the review rubric's bar for a code claim, stays a personal capture.

- _Captured during:_ `review-orchestration-right-sizing` `create-spec`, at its split (the Owner, 2026-12-09, 7:10 and
  7:42 am CT).

### `[ ]` **Record planning looks as a new kind on distinct paths, with older passes readable**
- _Created:_ `2026-12-10`
- _Id:_ `29865b12`

- _Observation:_ On 2026-12-10, 8:13 am CT, the Owner changed `frontline-lane-removal`'s charter: no version boundary, no reset and no
  `store-format-boundary` unit. A change to a stored machine record keeps reading what older builds wrote and tells shapes
  apart by content. What it cannot keep reading becomes a new kind, on paths no existing kind matches, and the old kind
  stays registered with no readers. In-flight records never move or change kind. This unit was
  to replace `review/adversarial-pass` behind that boundary, and depends on `frontline-lane-removal` for it.
- _Approach:_ add the new kind on paths the old one cannot match, and keep older passes readable and counted, so the next
  pass number stays right (`nextPassNumber`). At planning, check whether anything else still needs the dependency on
  `frontline-lane-removal`; if not, drop it.
- _Captured during:_ project-manager.ARC's follow-through on that decision

### `[ ]` **State what the new planning-pass kind costs a checkout that cannot read it yet**
- _Shapes:_ `the new kind for planning passes, and pass numbering`
- _Created:_ `2026-12-10`
- _Id:_ `e5511629`

- _Observation:_ This adds to `29865b12`. A stored path no kind admits keeps `refreshProjectionRoot` on its old index,
  so an older checkout's files go stale for every owner, not only this unit's, until it merges a `main` that admits the
  path. If the branch that first writes the new kind is abandoned, that never comes, and removing the record does not
  help, because `changeWindowReferences` still reads the trees in between. The rule for the old kind is also clearer
  now: nothing resumes work from it, but its passes are still read and still count, so the next pass number is above the
  highest one stored in either kind (`nextPassNumber`).
- _Approach:_ State the limit in this unit's draft with its loss, frequency and route to closing. Consider landing the
  kind's registration on `main` ahead of its first write, which avoids it.
- _Captured during:_ `frontline-lane-removal`'s fourth design review (findings F9 and F11)
