## Description

### `[ ]` **Require an eligible planning generation before draft-design continues on a resolved slug**

- _Created:_ `2026-12-22`
- _Id:_ `2d1601ee`

- _Kind:_ Fix
- _Area:_ Design-unit lifecycle
- _In the personal inbox since:_ `2026-12-15`

- _Observation:_ `draft-design.md`, in both copies, treats any unit `arc status <slug>` resolves as existing, so a new
  idea that reuses a shipped unit's slug continues into its archived generation without the developer's routing
  decision. Creation admission (`checkCreationAdmission`) already reports a shipped unit's slug free for a new unit, so
  the correct route exists and the workflow skips it. Reproduced at `0c18201c28` and `2987aa91d3`.
- _Approach:_ continue only on an eligible planning generation; otherwise offer the new-unit route. At the drain, check
  whether the open Errand `completed-slug-reuse` is its home.
- _Captured during:_ `cutover-tracked-state-removal`'s pre-publication review (finding N/n-001, deferred 2026-12-07).
