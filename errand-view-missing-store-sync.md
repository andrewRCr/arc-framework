## Description

### `[ ]` **Name `arc sync` when a work-unit read finds no store in the clone**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `d875f932`

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).

- _Observation:_ In a clone with no `refs/arc/*`, before any `arc sync` or session start, `arc view meta --for <slug>`
  refuses with only `Work unit "<slug>" is unavailable in this checkout.` (`unavailableTarget`, `lib/view-artifact.ts`)
  and names no remedy, though `arc sync` fetches the store and the same read then succeeds. A recoverable refusal with
  no remedy falls short of the recovery-complete refusal rule.

- _Approach:_ Where the checkout holds no project state, name `arc sync` in the refusal; check the other work-unit
  readers for the same gap.

- _Captured during:_ `cutover-tracked-state-removal` task generation, probing the tracked-state refusal's recovery in
  a disposable clone (2026-12-01).
