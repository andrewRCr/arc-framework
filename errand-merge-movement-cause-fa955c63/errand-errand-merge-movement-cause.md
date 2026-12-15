## Description

### `[ ]` **Carry the base-movement cause into the Errand merge planner, as design units do**
- _Created:_ `2026-12-14`
- _Id:_ `1ef342fc`

- _Observation:_ checked on `main` at `2e79aaaa37` (2026-12-14, host-strictness audit): the Errand's planner observation
  (`errand-merge-composition.ts`) carries no movement cause, so an ambiguous merge base reaches the generic
  unsafe-reconcile stop in `errand-merge.ts`, where a design unit's checkpoint offers a typed reconcile when the
  evidence
  suffices.
- _Approach:_ the Owner (2026-12-14, 11:44 am CT): carry the cause into the Errand observation and keep the unrelated
  history and unavailable-evidence stops.
