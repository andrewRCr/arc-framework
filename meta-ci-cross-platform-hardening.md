# Metadata: ci-cross-platform-hardening

| **State**  | **Owner** | **Branch** | **Class** | **Priority** |
| ---------- | --------- | ---------- | --------- | ------------ |
| `Planning` | `andrew`  | [none]     | `Heavy`   | `P3`         |

- **Cohort:** `architecture-remediation`
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-ci-cross-platform-hardening.md`
- **Task List:** [none]

- **Current Workflow:** `generate-tasks`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** generate-tasks — build the task list from `spec-ci-cross-platform-hardening.md`, once this checkout is on `main`

- **State at Handoff:** `e664c7d1b801bf3b47d4c7db98927fdf75ccfc68`
- **Commit at Handoff:** `5e2698accd5e4647dd33fa36e5be0c8ec685b400`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

1. Update this checkout to `main` before generating tasks. It is detached at `5e2698accd`, and `main` has since taken
   `naming-conventions` (#1511, `a66eed069b`: the briefs under `.arc/reference/agent-briefs/`, "work unit" renamed
   "design unit") and later merges, so the task list cites paths and symbols at current `main`. `project-manager.ARC`
   asked for the update at this boundary.
2. Run generate-tasks over `spec-ci-cross-platform-hardening.md`.

### Blockers

[none]

### Additional Context

- The Owner's rules for planning reviews in this repository (cuts, splits, how findings are answered, the grading bar)
  are in the agents directory's `arc-framework/IN-FORCE.md`. They bind the task-list review's asks and reviewer briefs,
  and no file the workflow loads carries them.
- The spec review ended as an Owner-accepted stop after pass 3, over the cap (2026-12-14). Its last six fixes had no fix
  check, so the task-list review is their first independent look: § 1's teardown-hook landing condition, § 5's record
  without a report, § 6's split of the review "unexpected-failure" cases, § 8's rerun attempt, § 9's lifted-limit
  exception, and the empty-hook stated limit's route.
- The measurement evidence (the three nights' full reports, the Windows prototype and its logs) is in the agents
  directory's `arc-framework/runs/ci-cross-platform-hardening/`. § 7's first list reads the `reports-*.tar.gz` archives,
  not the `*.cases.json` extracts, which hold only each test's first error.

---
