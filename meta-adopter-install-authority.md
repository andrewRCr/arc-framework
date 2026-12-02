# Metadata: adopter-install-authority

| **State** | **Owner** | **Branch**                       | **Class** | **Priority** |
| --------- | --------- | -------------------------------- | --------- | ------------ |
| `Active`  | `andrew`  | `plan/adopter-install-authority` | `Heavy`   | `P1`         |

- **Cohort:** [none]
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-adopter-install-authority.md`
- **Task List:** `tasks-adopter-install-authority.md`
- **Review Rubric:** [none]

- **Current Workflow:** `process-task-loop`
- **Blockers:** [none]

- **Next Action:** Start Task 1.1 — One evaluator for `arc:if` predicates and claim conditions

- **State at Handoff:** `0bb4f01060f8dc0e7e73b659081a2a609cebb1ab`
- **Commit at Handoff:** `ad454f95b3cb02c83942576669e7c87b3cfe2f62`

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

- **Build order (project-manager.ARC, 2026-12-02 3:59 pm CT, answering this unit's activation):** build Phase 1 now;
  it shares nothing with `cutover-documentation`. Merge `main` after `cutover-documentation` lands and before Tasks 2.1
  and 2.4 and Phase 3: that unit edits the same strategies (work-planning, work-organization,
  configurability-architecture, planning-module, file-classification, package-project-sync, both copies),
  `STRATEGY-INDEX.md`, `.arc/system/.internal/manifest.json` and `init-recipe.json`. Merge `main` before Task 2.5 if
  Errand `0d976dd5` (`join` first) has landed, since it may edit `handlers/join.ts`.
- **Beside `cutover-tracked-state-removal`, no hold:** whichever lands second re-derives. Shared files (this unit's
  task against that unit's): `init-recipe.json` and `manifest.json` (1.3, 2.1, 2.4, 4.7 against 5.2, 6.1),
  `lib/template/files.ts` (4.1 against 4.3), `commands/init.ts` (2.4 against 4.3), `commands/update.ts` (5.3 against
  4.3), `lib/setup.ts` (3.2 against 3.2, 4.3, 5.6), `init.test.ts` (several against 4.3), `arc-config.yml` (3.2 against
  4.2), `strategy-file-classification.md` (3.4 against 3.2), `strategy-work-organization.md` (3.2 against 4.1, 5.2),
  `DEV-RULES.PROJECT.md` (3.4 against 5.3), `production-schema-ids.ts` (1.2 against 5.1). That unit removes inert verbs,
  options and the merge-gate recipe entries, so keep Task 2.4.a's derivation and scratch comparison re-runnable over a
  changed recipe. `cutover-notes-removal` (not yet active) overlaps lightly under the same rule (`format-plan.ts`,
  `config/index.ts`, `commands/update.ts`, `arc-config.yml`, `STRATEGY-INDEX.md`, `production-schema-ids.ts`), and
  `naming-conventions` renames the `park`, `promote` and `reopen` workflows that Task 2.4.a claims.
- **Meta Branch cell:** it still reads `plan/adopter-install-authority`; the stored branch link is
  `feat/adopter-install-authority`. This branch's build activated it without `016baac994` (on `main`, "keep the meta's
  Branch cell on the work branch"), so no capture; session-init does not read the cell.

---
