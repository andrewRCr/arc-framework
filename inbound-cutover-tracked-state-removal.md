## Inbound

### `[ ]` **Record in ADR-021 that the recommended-recipe consequence is retired, with the recipe's removal**
- _Shapes:_ `its D10, its § Non-Goals bullet on strategy and ADR rewrites, and task 5.2.b.`
- _Created:_ `2026-12-01`
- _Id:_ `858fab9d`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ ADR-021 § Consequences says ARC owns "a recommended recipe" for host-side merge configuration. It
  stops being true when this unit removes the merge-gate recipe, not at the flip. D10 leaves ADR-021's recipe passage
  to the strategy and ADR rewrite, which now lands first among the follow-ons, so nothing would record it.

- _Approach:_ before activation, through the unit's own amendment gate: add a dated note against that consequence,
  citing ADR-035, to task 5.2.b, and narrow D10's last sentence and the Non-Goals bullet to match.
  `cutover-documentation` keeps ADR-021's lighter-merge-gate lane half and the 2026-05-31 amendment's clauses.

- _Captured during:_ `cutover-documentation` draft-design, 2026-11-24 (Owner, 10:34 am, agreed if this unit takes it;
  placed by `project-manager.ARC`).
