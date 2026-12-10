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

