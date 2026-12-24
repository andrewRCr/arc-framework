## Description

### `[ ]` **Offer the exact retry for a husk whose projection release did not finish**

- _Created:_ `2026-12-02`
- _Id:_ `a2387e0e`

- _Observation:_ When a teardown stamps a checkout as a husk and then fails to release its projection, a later
  `arc teardown <uid>` passes over the husk and reports `torn-down`. Session start withholds the husk's exact
  `arc teardown <uid> --husk <path>` retry whenever remote evidence is unavailable (session sync off), reporting
  `evidence-unavailable`, although the local base suffices for that retry. A landed decomposition's recovery
  (`arc decompose <origin> --finish` returning `landed`) inherits the gap: the workflow text cannot tell this husk
  from one a finished teardown kept on purpose, so it leaves both to session start.

- _Approach:_ Let session start offer the exact `--husk` retry on local base evidence for a husk whose projection is
  still held, and consider having `--finish`'s `landed` result name a husk of the origin with unfinished release.
  Recorded state distinguishes the two husks; the workflow should not have to.

- _Files:_ `src/lib/session-init/stale-worktree-sweep.ts` (`withHuskActions`), `src/lib/decompose/finish.ts`.

- _Captured during:_ the decomposition-corrections Errand's third local fix check (finding local-4-F1, deferred).
