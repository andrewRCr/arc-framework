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

### `[ ]` **Bind an Errand open's description plan to the generation it observed**
- _Created:_ `2026-12-02`
- _Id:_ `14ea0441`

- _Observation:_ `arc errand open <slug> --intent …` plans no description when it finds a live Errand under the slug,
  because it will resume that Errand (`prepareTextDescription`, `lib/inbox/errand-adoption.ts`). If another session
  closes that Errand before the open's read, the read finds only completed history and the open creates a fresh
  generation with the empty write set, so the new Errand has no description record. On `main` this holds when that
  Errand is the slug's only holder; slug reuse over completed history widens it to a slug a shipped work unit also
  holds.

- _Approach:_ refuse a create whose companion writes carry no description for the new owner UID (the claim step in
  `lib/errand/open-runtime.ts`), so a retry plans a fresh description; or carry the observed generation in the
  adoption plan and refuse when the opening read no longer finds it. Cover the close-between-plan-and-read race.

- _Captured during:_ `completed-slug-reuse`'s review, Astra complete pass 2, finding F2 (Owner, 2:41 pm CT
  2026-12-02, "Defer both, PR + stop offer").

