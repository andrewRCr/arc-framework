## Description

### `[ ]` **Keep `arc repoint-design spec-finalized` from removing a draft edited after create-spec's audit**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `d86ae879`

- _Observation:_ `arc repoint-design spec-finalized` removes whatever draft version is current, so a draft edited
  between create-spec's audit and its removal is deleted unaudited. The store keeps the removed draft's history.

- _Approach:_ a new option carrying the audited version; the verb refuses when the current version differs.

- _Scope:_ after `cutover-flip` lands. Evidence: the flip's review record, `S5__audited-draft-version`.

- _Captured during:_ `cutover-flip`'s review sweep (Owner, disposition set, 2:17 pm CT 2026-11-25); placed by
  `project-manager.ARC`.

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).
