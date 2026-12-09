## Description

### `[ ]` **Report a class change only when apply records it**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `7777b14c`

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).

- _Observation:_ `runUpdate` returns the plan's `reclassified` list and `buildUpdateSummary` prints it as "File
  classification changed" (`commands/update.ts`), but on a merge conflict `applyChangePlan` keeps the old manifest entry
  (`lib/manifest/apply.ts`). A file lowered from Framework to Configurable whose merge conflicts is reported as
  reclassified while the manifest keeps Framework.

- _Approach:_ Print the class changes apply records, not the plan's list.

- _Captured during:_ `adopter-install-authority` task-list review, fix check round 3.
