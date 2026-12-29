## Description

### `[ ]` **Unit reconcile misses a unit name written between underscores**

- _Created:_ `2026-12-22`
- _Id:_ `2ded3220`

- _Kind:_ Fix
- _Area:_ Design-unit lifecycle
- _In the personal inbox since:_ `2026-12-15`

- _Observation:_ `artifactAliasCandidates` (`lib/work-unit/store-reconcile-context.ts`) finds candidate names with a
  pattern anchored on word boundaries, and an underscore is a word character, so a name written in italics with
  underscores is never looked up. `arc wu reconcile` then reports no stale reference for it, in any record it scans.
  The user-reference scan (`slugOffsets`) accepts an underscore on either side. Found by the third draft review of
  `store-cross-call-sharing` (2026-12-08).

- _Approach:_ match candidates by the boundary rule `slugOffsets` uses, with a test for an underscore-wrapped name.

- _Captured during:_ `store-cross-call-sharing` draft-design.
