## Description

### `[ ]` **Give integration's persisted-archive recovery a route for an archive written before any pull request**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `a2ebacc0`

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).

- _Observation:_ `integrate-work-unit` Step 8's persisted-archive recovery returns an open pull request to Step 10 and a
  merged one to the merged-at-head tail, and Step 1's resolver table has a `shipped` row only for an open request. An
  archive written with no PR URL (`archive-work-unit` allows it offline, pre-PR, or standalone) leaves a `shipped` unit
  in `completed` with no pull request, which neither names.

- _Approach:_ add the no-pull-request case to Step 8's recovery and Step 1's table: push the branch and open the pull
  request, then record its URL on the archived meta as `archive-work-unit` describes, in both copies. Then point
  `session-handoff`'s archived-unit section at that route: for an archive made before any pull request, its Next
  session line now says none exists and the next session asks the Owner how to open one.

- _Captured during:_ Errand `handoff-awaiting-merge`, frontline pass 1 (approved disposition set
  `sha256:8100bb3ee572f4fe8ff14763845eff1968133f8b54da840e8bdf668e736428a2`), which fixed the handoff side of the
  same gap.
