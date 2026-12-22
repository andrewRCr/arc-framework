## Description

### `[ ]` **Keep the self-hosting manifest's pristine hashes current, and check them**

- _Hold:_ `true`
- _Created:_ `2026-12-15`
- _Id:_ `6069191c`

- _Hold rationale:_ deferred at the 2026-12-15 drain (Owner, 7:49 am CT): a homeless atomic waiting for a queue;
  `project-manager.ARC` ranks the held pool (Owner, 2026-12-02).

- _Observation:_ In `.arc/system/.internal/manifest.json`, 78 of `main`'s 115 Framework entries at `173f876809` record a
  `pristine_hash` that is not the SHA-256 of their installed copy, though each copy matches its package source.
  Editing a package file and its `.arc/` mirror leaves its hash behind, and `framework-sync.test.ts` checks membership,
  classification and copy contents but not the hash. In this repository, `arc health` then reports those files as
  modified, and `arc diff` can report a missing baseline.

- _Approach:_ Recompute every Framework entry's hash from its rendered package source, and add a check that fails when
  one drifts, or have the sync step that renders the mirror write the hash with it.

- _Captured during:_ `cutover-tracked-state-removal` integration, PR #1461, 2026-12-07: the base merge's movement check
  found five hashes the merge left stale (fixed in `1f6187639c`). The Owner approved the capture at 10:02 pm CT.

- _Folded in:_ at the 2026-12-15 drain, `0bba96d7` (at `6ba21605e7`, 100 of 155 Framework and Configurable entries
  record a `pristine_hash` that differs from the installation's own render, which `arc update` reads as each file's
  unmodified default) and `0f6626f7` (`npm run render:framework` writes the `.arc/` copy but leaves its `pristine_hash`
  at the old content's hash; only a few pinned tests in `framework-sync.test.ts` compare one).

- _Folded in:_ `135a2ca4` (2026-12-21 drain): at `45bf8f9f3a`, 27 of 149 entries record a `pristine_hash` that is not
  the plain SHA-256 of their package copy (20 Framework, 7 Configurable, which may be hashed by another rule), and 8
  more entries have no package copy. Cause seen: when a base merge merges `manifest.json` automatically, the hashes of
  files changed on either side go stale, and no check reports it. `review-evaluator-isolation` recomputed its own six
  by hand in its base merge (`6069b0e109`). Compute and check the hash on every commit, and refresh the stale entries
  once.
