## Description

### `[ ]` **Stop update from writing over a Configurable file it cannot read**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `544966ad`

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).

- _Observation:_ the Configurable branch of `applyChangePlan` (`lib/manifest/apply.ts`) treats any error reading the
  current copy as a missing file and writes the new render, and `resolveMissingBaselines` (`lib/manifest/baseline.ts`)
  skips such a file. An installed Configurable file that exists but cannot be read is written over rather than reported.
  `adopter-install-authority` makes a read failure stop the command for the reads it adds (the package walk and raised
  files' copies) and leaves these two reads as they are.

- _Approach:_ treat only `ENOENT` as absence in both reads; stop with the path and a remedy before any write; test the
  refusal and a successful retry once the file is readable.

- _Captured during:_ `adopter-install-authority` task-list review, pass 2.
