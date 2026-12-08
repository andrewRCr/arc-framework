## Inbound

### `[ ]` **Record the frontline lane's removal in this unit's own ADR disposition**
- _Shapes:_ `` `draft-frontline-lane-removal.md` § Coordination, the last bullet ("`local-review-default`'s ADR records the lane's removal as decided"). ``
- _Created:_ `2026-12-08`
- _Id:_ `d8f2bc80`

- _Observation:_ `local-review-default`'s spec settles its new ADR as recording only the local default, the hosted opt-in, the no-session-skip rule and the off value. It does not record the frontline lane's removal. That decision is recorded with this unit's own work, at its readiness's ADR dispositions, since an ADR is accepted when its own work merges and the removal is built here (the Owner, 2026-12-08, 4:57 pm CT, in `local-review-default`'s spec review).

- _Approach:_ Correct the Coordination bullet and carry an ADR disposition for the removal decision at this unit's readiness.

- _Captured during:_ `local-review-default` create-spec, spec review pass 1.
