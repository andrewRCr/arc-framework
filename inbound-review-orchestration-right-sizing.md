# Inbound

## Inbound

### `[ ]` **Clear the in-flight review records of units that closed before D1.19 lands**
- _Shapes:_ `D1.19, In-flight review state ends with the unit`
- _Created:_ `2026-12-10`
- _Id:_ `921a3d52`

- _Observation:_ D1.19 removes a unit's in-flight review state at `arc teardown`, or at an Errand's close or abandon,
  from its landing on. Nothing in the spec clears what units that closed earlier left behind. On 2026-12-10 one clone
  held 228 in-flight records (1.8 MB) from 88 owners, as `frontline-lane-removal`'s session counted them; how many of
  those owners are closed was not counted. The leftovers are small and pin no review source. The known harm is the one
  D1.19 cites: landed residue once blocked an unrelated unit.
- _Approach:_ Settle it inside D1.19 with the smallest step that works, such as the same removal also taking the records
  of owners the store shows as closed, which would cover a removal a crash skipped too. Saying the leftovers stay, and
  why that is harmless, is also an answer. Records of a live unit, or of an owner the store cannot read, are never taken.
- _Captured during:_ `frontline-lane-removal`'s design, after the Owner asked whether never deleting these records is a
  problem

### `[ ]` **Keep older review records readable in place of the version boundary**
- _Shapes:_ `Prerequisites, D1.17 and D1.20`
- _Created:_ `2026-12-10`
- _Id:_ `32ad6597`

- _Observation:_ On 2026-12-10, 8:13 am CT, the Owner changed `frontline-lane-removal`'s charter: no version boundary, no reset and no
  `store-format-boundary` unit. A change to a stored machine record keeps reading what older builds wrote and tells shapes
  apart by content. What it cannot keep reading becomes a new kind, on paths no existing kind matches, and the old kind
  stays registered with no readers. In-flight records never move or change kind. This spec's
  Prerequisites, D1.17 and D1.20 still rest on the boundary: raised formats, older records read as absent, and a landing
  that waits for the boundary in `main`. This unit still lands after `frontline-lane-removal`. It was not asked before the
  decision, since no session was running.
- _Approach:_ go through D1.17's table row by row: an added variant of the same kind, or a new kind. Two rows relied on
  absence and need their own answer. Approved records written with no Errand are recognized by content and skipped. A unit
  partway through its review redoes it with the old records still in place: show that an old pass, stop or approval never
  counts toward the new subject, and what happens to a pending one. A stack member's records stay readable, as D1.17
  already requires. If any row cannot be done this way, return it to the Owner with its cost.
- _Captured during:_ project-manager.ARC's follow-through on that decision

