## Description

### `[ ]` **Remove the worktree marker's unwritten `decompositionCandidate` field**
- _Hold:_ `true`
- _Created:_ `2026-12-15`
- _Id:_ `594d7afb`

- _Hold rationale:_ deferred at the 2026-12-15 drain (Owner, 7:49 am CT): a homeless atomic waiting for a queue;
  `project-manager.ARC` ranks the held pool (Owner, 2026-12-02).

- _Observation:_ `worktree-marker.ts` still declares, validates and can write `decompositionCandidate`, the claim
  generation an occupied decomposition-candidate worktree carried. No production code has written it since the sealed
  decomposition apparatus retired (2026-08-07), and the repository-backed decomposition machine that occupied candidate
  worktrees is being deleted; only `unit/git/worktree-marker.test.ts` writes it.

- _Approach:_ drop the field from the marker type, its validation and its writer option, with the test case that writes
  it, once `cutover-decompose-removal` has landed. Pre-release posture needs no reader for old markers.

- _Files:_ `packages/arc-framework/src/lib/git/worktree-marker.ts`,
  `packages/arc-framework/__tests__/unit/git/worktree-marker.test.ts`.

- _Captured during:_ `cutover-decompose-removal` Task 1.1's inventory re-check; outside that change's closed list of
  removals, so it stays there.
