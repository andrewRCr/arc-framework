## Description

### `[ ]` **Name `arc edit` in the PR URL backfill guidance over the read-only archive**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `49f0e76c`

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).

- _Observation:_ After an archive run with no PR, `archive-work-unit.md` (package source and its `.arc/` copy, the
  paragraph after `arc archive {name} --pr-url`) and `arc archive`'s warning (`archivePrUrlWarnings` in
  `archive-finalize.ts`, given `SAVE_PR_URL` by `archive-store.ts`) tell the Owner to set `PR URL` in the archived
  meta, then run `arc save`. `projection-team-scale` lays the archive read-only, and `arc save` reads only archived
  files opened with `arc edit`, so the guidance omits that step. Harm is low: the file's notice and `arc sync`'s report
  name `arc edit` then `arc save`, and the workflow's saved-value check catches a missing URL.

- _Approach:_ Name `arc edit <path>` before the edit in both places; add a test pinning the warning text.

- _Files:_ `packages/arc-framework/arc/system/workflows/arc/work-unit-lifecycle/archive-work-unit.md` and its `.arc/`
  copy, `packages/arc-framework/src/lib/work-unit/verbs/archive-finalize.ts`,
  `packages/arc-framework/src/lib/work-unit/verbs/archive-store.ts`.

- _Captured during:_ `projection-team-scale`'s merge of the flipped `main` (`0c179de643`); the Owner deferred it to an
  Errand after that unit lands (2026-11-30, 2:46 pm CT: "2 b - agreed as recommended").
