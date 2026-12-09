# Metadata: git-read-reuse

| **State**     | **Owner** | **Branch**             | **Class** | **Priority** |
| ------------- | --------- | ---------------------- | --------- | ------------ |
| `Integrating` | `andrew`  | `chore/git-read-reuse` | `Heavy`   | `P1`         |

- **Cohort:** [none]
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-git-read-reuse.md`
- **Task List:** `tasks-git-read-reuse.md`
- **Review Rubric:** [none]

- **Current Workflow:** `integrate-work-unit`
- **Last Completed:** [none]
- **Next Task:** 1.1 - `tasks-git-read-reuse.md`
- **Blockers:** [none]

- **Next Action:** Resume publication at the idempotent push, then resolve or open the change request.

- **State at Handoff:** `14468c32f3e351671f56b7d59cce4d555c85d0ce`
- **Commit at Handoff:** `a6cb1bece0c1d6c702062d3c6ce1fe3e86d283e0`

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

- Run evidence is in `~/dev/agents/arc-framework/runs/git-read-reuse/`. `counter/` holds the counter § 5 defines:
  `count-v7.mjs`, `spawn-hook.mjs`, `grr-plugin.mjs`, `grr-runtime.mjs`, `run.sh` and
  `grr-vitest.config.template.mts` (rendered per checkout), with earlier runs under `runs/` and `summaries-v7/`.
  Task 1.1's baselines are taken with it at the work branch's base (`main` `a6cb1bec`), not at `00c64171`.
- Owner direction for this unit's planning (2026-12-07, held through generate-tasks): direction and scope changes went
  past `project-manager.ARC` first, its view carried as one line in each ask, and every finding-disposition set went
  to the Owner as a structured ask. A scope change during execution still goes to the PM.
- `arc check increment` reports `lint:md:selection` red when a projected inbound list is in its selection: `arc route`
  writes entries without the blank lines markdownlint requires (captured as `7dba4ddf`, `e0ea651b`, `0f164190`). It is
  not this unit's failure.

---
