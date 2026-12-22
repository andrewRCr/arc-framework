## Description

### `[ ]` **Let the committed park-transition validator reuse the diff reader's blob reads**

- _Hold:_ `true`
- _Created:_ `2026-12-15`
- _Id:_ `6f96ca17`

- _Hold rationale:_ deferred at the 2026-12-15 drain (Owner, 7:49 am CT): a homeless atomic waiting for a queue;
  `project-manager.ARC` ranks the held pool (Owner, 2026-12-02).

- _Observation:_ `validateCommittedParkPlanningTransitionStrict`'s final loop rereads each planned artifact from the
  same commit after the diff reader fetched it, two Git calls per file (`park-planning-landing.ts:130`, `:75`, `:217`):
  three meta and two draft reads for one relocation. Teardown still reaches the validator. The rereads predate the
  cutover follow-ons.
- _Approach:_ pass the diff reader's blobs to the final validation, with a read-count assertion beside the validator's
  malformed-transition cases in `park-planning-landing.test.ts`.
- _Captured during:_ `cutover-tracked-state-removal`'s pre-publication review (finding L1/l1-retirement-blob-reread,
  deferred 2026-12-07).
