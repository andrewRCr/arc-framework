## Inbound

### `[ ]` **Decide whether a direction entry may name a cohort**

- _Shapes:_ `§ The goal source: what a goal names.`
- _Created:_ `2026-12-28`
- _Id:_ `fca2f91f`

- _Observation:_ `goal-aware-direction` cut cohort names from an entry's `Work`: an entry names design units only.
  This unit's draft still reads a goal as "a label plus the work units and cohorts that realize it" (§ The goal
  source).
- _Why it was cut:_ outcomes already group work, and no plan in use named a cohort: none of the 33 entries in the mock
  of this repository's plan did. Keeping cohort names costs an archive lookup on `arc status --project` for a closed
  cohort, or five more rules: how nested members count, which entry covers a unit named both directly and through a
  cohort, what session start lists for a cohort entry, what a cohort with no open member prints, and when a cohort
  counts as shipped.
- _What is lost meanwhile:_ one line cannot stand for a cohort. An entry that lists a cohort's members by name is
  removed as delivered when those ship, even if a unit that joined later is still open; an outcome heading does not
  leave by itself, so that is where such work belongs. A typed cohort name is flagged, and the flag's command lists
  the cohort's open units.
- _Approach:_ decide at this unit's planning pass, from the direction document in use, whether an entry may name a
  cohort, and correct § The goal source either way. The cohort-completion pull does not depend on the answer, since it
  reads each unit's own cohort.
- _Captured during:_ `goal-aware-direction`'s draft review.
