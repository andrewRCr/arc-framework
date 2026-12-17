## Description

### `[ ]` **Tell a failed store-registry inspection apart from a missing registry**
- _Hold:_ `true`
- _Created:_ `2026-12-15`
- _Id:_ `953e5e5c`

- _Hold rationale:_ deferred at the 2026-12-15 drain (Owner, 7:49 am CT): a homeless atomic waiting for a queue;
  `project-manager.ARC` ranks the held pool (Owner, 2026-12-02).

- _Observation:_ `storeImportedHere` (`lib/store/store-imported.ts`) returns false on any exception, and
  `registryRefExists` falls back to the code repository on any filesystem error reading the separate store. The
  tracked-state refusal then opens "This repository does not hold a store", so a permission or Git error can send an
  operator into the hand migration or a pull instead of reporting the failed inspection.

- _Approach:_ return a three-way result (present, absent, inspection failed) and have the refusal report a failed
  inspection with its observed condition and a retry, per the recovery-complete refusal rule; keep a missing registry
  as absence.

- _Captured during:_ `cutover-tracked-state-removal`'s author check at verification (2026-12-04); the catch-all
  predates that change.
