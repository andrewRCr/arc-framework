## Description

### `[ ]` **Stop `arc status <slug>` repeating location warnings for unrelated transients on every call**

- _Hold:_ `true`
- _Created:_ `2026-12-15`
- _Id:_ `ab1ce199`

- _Hold rationale:_ deferred at the 2026-12-15 drain (Owner, 7:49 am CT): a homeless atomic waiting for a queue;
  `project-manager.ARC` ranks the held pool (Owner, 2026-12-02).

- _Observation:_ every `arc status <slug>` run in the `store-cross-call-sharing` checkout at `a6cb1bece0` printed
  the same four warnings, whatever work unit was queried (`store-cross-call-sharing`, `git-read-reuse`,
  `session-init-performance`, `query-cache`, `storage-ref-hardening`): "Location for transient '<name>' is
  unavailable: the checkout roster was not available. Inspect arc locus --json, repair its checkout evidence, then
  retry." They named `store-replay-linear`, `write-fan-out-attribution`, `routed-source-copy-concurrency` and
  `recover-audit-page`, none of them the queried unit. `arc locus` listed the registered checkouts in the same
  session, so the roster was readable there. The warnings fill a single-unit answer with four unrelated lines and
  train the reader to skip warnings.

- _Update (2026-12-21):_ the cause: `defaultWarnings` in `src/handlers/status/store-locus.ts` calls
  `deriveStoreInFlight` without a `roster`, and `unknownCheckoutEvidence` in `src/lib/git/in-flight-store.ts` reports a
  missing roster as unavailable. So the warning shows for every live Errand, whatever the checkouts' state. Still
  reproduces on `main` at `8c3ab53733`, and the same code is there at `90c0efa2ec`.

- _Approach:_ find why the per-slug status reads the roster as unavailable where `arc locus` reads it, and report a
  transient's location only when the query concerns it.

- _Captured during:_ `store-cross-call-sharing` draft-design, 2026-12-08.
