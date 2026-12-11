## Description

### `[ ]` **Refuse at write admission a work-item create or rename over conflicted completed history or a completed cohort's name**
- _Created:_ `2026-12-02`
- _Id:_ `53043086`

- _Observation:_ `arc errand open` now checks every completed generation under a reused slug and fences them in its
  create batch, but only the generations its read found. A completed generation that first arrives by pull after the
  read goes unchecked, so its open conflict stays open while the new Errand takes the slug. At store write admission,
  the `former-slug` rule's lookup-success branch also lets any work-item create or rename take a lone completed
  cohort's name (a mixed completed tie already refuses). Both hold on `main` for every work-item create and rename.

- _Approach:_ one write rule at admission for work-item primary creates and renames
  (`lib/store/kinds/work-item/former-slug.ts` or a sibling): when the acquired name has completed history, list the
  completed holders under it from the `before` view, refuse while any carries open conflicts, and refuse a completed
  cohort's name. Decide whether work units share the cohort reservation; the Errand path's read-time check
  (`lib/store/slug-history.ts`) can then lean on it.

- _Captured during:_ `completed-slug-reuse`'s review, Sol fix check 2, findings F1 and F2 (Owner, 2:28 pm CT
  2026-12-02, "Defer both, Astra pass 2").
