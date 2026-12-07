# Metadata: adopter-install-authority

| **State**     | **Owner** | **Branch**                       | **Class** | **Priority** |
| ------------- | --------- | -------------------------------- | --------- | ------------ |
| `Integrating` | `andrew`  | `plan/adopter-install-authority` | `Heavy`   | `P1`         |

- **Cohort:** [none]
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-adopter-install-authority.md`
- **Task List:** `tasks-adopter-install-authority.md`
- **Review Rubric:** [none]

- **Current Workflow:** `integrate-work-unit`
- **Blockers:** [none]

- **Next Action:** Resume publication at the idempotent push, then resolve or open the change request.

- **State at Handoff:** `f1a7f88255443f2e2a72627052532bd5e1c9beb7`
- **Commit at Handoff:** `e5a2bf37f1d3b2cebdbad949df7d07ba0322deec`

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

- **Beside `cutover-tracked-state-removal`, no hold:** whichever lands second re-derives. Shared files include
  `init-recipe.json`, `manifest.json`, `lib/template/files.ts`, `commands/init.ts`, `commands/update.ts`,
  `lib/setup.ts`, `init.test.ts`, `arc-config.yml`, `strategy-file-classification.md`,
  `strategy-work-organization.md`, `DEV-RULES.PROJECT.md` and `production-schema-ids.ts`; keep the claims table's
  derivation re-runnable over a changed recipe.
- **Meta Branch cell:** it still reads `plan/adopter-install-authority`; the stored branch link is
  `feat/adopter-install-authority`. This branch's build activated it without `016baac994` (on `main`, "keep the meta's
  Branch cell on the work branch"), so no capture; session-init does not read the cell.

---
