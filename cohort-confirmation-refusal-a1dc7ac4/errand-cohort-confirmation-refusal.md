## Description

### `[ ]` **Give the cohort close and remove confirmation stop its own refusal code**
- _Created:_ `2026-12-08`
- _Id:_ `15e2a641`

- _Observation:_ `arc cohort close <cohort>` and `arc cohort remove <cohort>` without `--yes` preview the change and
  refuse with code `record-malformed` (rule `cohort.<operation>-confirmation`), though nothing is malformed. A caller
  that dispatches on the code reads a damaged record where the command only wants confirmation by the previewed ID.
  The Errand and teardown sweep commands use `confirmation-required` for the same stop.

- _Approach:_ refuse with `confirmation-required` in `src/commands/cohort.ts`, keeping the remedy's argv, and update
  the tests that assert the code.

- _Captured during:_ `cutover-decompose-removal` Tasks 4.1 and 4.2, closing the two decomposition cohorts.
