# Metadata: Cutover Tracked-State Removal

| **State** | **Owner** | **Branch**                            | **Class** | **Priority** |
| --------- | --------- | ------------------------------------- | --------- | ------------ |
| `Active`  | `andrew`  | `chore/cutover-tracked-state-removal` | `Heavy`   | `P1`         |

- **Cohort:** `state-storage/storage-cutover`
- **Depends On:** [none]

- **Origin:** [internal] — the `storage-cutover` cut (2026-11-03)
- **Design:** `spec-cutover-tracked-state-removal.md`
- **Task List:** `tasks-cutover-tracked-state-removal.md`
- **Review Rubric:** [none]

- **Current Workflow:** `process-task-loop`
- **Blockers:** [none]

- **Next Action:** Start Task 6.1 — Complete verification (load and follow `verify-work-unit.md`)

- **State at Handoff:** `d47cbd82ad126373e0295940e781f1f1d3fb4656`
- **Commit at Handoff:** `d94fab23ffbd552c0b572b0404e30413345926ce`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

[none]

### Blockers

[none]

### Additional Context

- `adopter-install-authority` (Active; relayed by project-manager.ARC during Phase 3) builds beside this unit with no
  hold and expects this unit to land first; whichever lands second re-derives against the other. Shared files, its tasks
  against this unit's: `lib/template/files.ts` 4.1 against 4.3; `commands/init.ts` 2.4 against 4.3; `commands/update.ts`
  5.3 against 4.3; `lib/setup.ts` 3.2 against 3.2, 4.3 and 5.6; `init.test.ts` several against 4.3; `arc-config.yml` 3.2
  against 4.2; `strategy-file-classification.md` 3.4 against 3.2; `strategy-work-organization.md` 3.2 against 4.1 and
  5.2; `DEV-RULES.PROJECT.md` 3.4 against 5.3; and `production-schema-ids.ts` 1.2 against 5.1. Its task 2.4 rewrites
  `init-recipe.json` into a claims table and its task 2.1 drops `layer` from manifest entries, which reach task 6.1's
  census here.
- Inbound item `bcc95649` (split from capture `68a0714a`) bears on task 2.2's closed hand-migration remedy and Success
  Criterion 9, which task 6.1's criteria walk checks; the suite commits fixtures with hooks off, so the tests of tasks
  2.1.b and 2.2 do not show it.

---
