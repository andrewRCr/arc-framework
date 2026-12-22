## Description

### `[ ]` **Stop describing `backlog/` and `completed/` as present only under `pm.mode: arc-in-git`**

- _Hold:_ `true`
- _Created:_ `2026-12-15`
- _Id:_ `cdcd6010`

- _Hold rationale:_ deferred at the 2026-12-15 drain (Owner, 7:49 am CT): a homeless atomic waiting for a queue;
  `project-manager.ARC` ranks the held pool (Owner, 2026-12-02).

- _Observation:_ the package README's tree (`backlog/` "arc-in-git pm.mode only", `completed/` likewise),
  `AGENT-BRIEF.ARC.md`'s directory tree, `initial-setup/01_verify-and-configure.md`'s `backlog/` bullet, and
  `promote-work-unit.md`'s "arc-in-git only" note say these directories exist only in that mode. Since the storage
  cutover they are projected from the store, and the projection code has no mode gate; the planning-module strategy
  says the store can represent backlog records in every mode. The text dates from when the arc-in-git recipe arm
  installed them.

- _Approach:_ confirm when each directory projects in `none` and `external` mode, then describe it as it is, keeping
  the planning conventions scoped to arc-in-git; edit the package sources and render the `.arc/` copies.

- _Captured during:_ `adopter-install-authority` Task 3.2 (2026-12-03), sweeping mode-only install text.
