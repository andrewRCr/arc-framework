## Description

### `[ ]` **Clear a store-read refusal mark once a lay installs at the path**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `5e7a615a`

- _Observation:_ A store-read refusal that a refresh (`refresh.ts`) writes onto a record entry is not cleared when a
  later lay installs: `renderedEntry` (`swap.ts`) carries `refused` through the lay, and the replace guard clears only a
  not-a-file hold. After the repair the entry stays unsettled until an `arc save` clears it; nothing is lost. The
  change-time path-check refusal the review first reported this for was withdrawn by `projection-team-scale`'s amendment
  A17.

- _Approach:_ First confirm on `main` that a refresh still writes the refusal and a lay carries it through. Then clear a
  store-read refusal once a lay at that path installs, in the shared projection code.

- _Findings:_ `projection-team-scale` review, deferred under the Owner's scope cut (2026-11-20 10:51 am):
  `path-refusal-mark-survives-repaired-lay` (complete pass 2).

- _Captured during:_ `projection-team-scale`'s prepublication review, at its handoff to the final complete pass.

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).
