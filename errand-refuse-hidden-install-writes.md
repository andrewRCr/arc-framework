## Description

### `[ ]` **Refuse install writes over changes hidden by Git index flags**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `de537d9c`

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).

- _Observation:_ `refuseUnsafePlanWrites` finds uncommitted changes through `findUncommittedPaths`, which reads
  `git status` (`lib/manifest/uncommitted.ts`), so an edit to a path whose index entry is marked `assume-unchanged` or
  `skip-worktree` passes the check and `arc update` or `arc reconfigure` overwrites it.

- _Approach:_ Refuse those flags on the paths a plan writes, as `lint-markdown-underwrap.ts` already does for the
  Markdown it reads.

- _Captured during:_ `adopter-install-authority` task-list review, fix check round 4.
