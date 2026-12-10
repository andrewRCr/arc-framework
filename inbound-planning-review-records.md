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

