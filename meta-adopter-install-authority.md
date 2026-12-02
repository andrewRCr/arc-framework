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

- **Next Action:** activate-work-unit Step 4 — Publish the work branch
  Complete activate-work-unit Step 4 for origin branch plan/adopter-install-authority at ad6ecfdfb8370954fd1ff409e6dc81bbeb06c366.

- **Commit at Handoff:** `7d9081ffb`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

[none]

### Additional Context

- Run generate-tasks now, before the storage cutover lands: the Owner's direction (2026-10-23, answering this work
  unit's sequencing) is to finish planning through the task list before the flip so implementation starts the day it
  lands. The meta's `Depends On: storage-cutover` holds implementation only, not task generation.
- The Origin's failure still reproduces on the 2026-11-01 base (`main` at `a0c89b59c9`). A fresh `arc init` in a
  disposable repository failed its first commit's link check, with hooks on, on 26 links to the same ten files (the
  rehearsal saw 28). It committed once those ten files were added from the package source. The E2E install fixtures
  commit with `core.hooksPath=/dev/null` (`sync-purity.e2e.test.ts`), so CI never meets it. The PM has it on Gate B's
  watch list: no fresh install falls before the cutover, so it stays here, and the claim is pulled forward only if a
  pre-flip install comes up. Found by `projection-substrate`'s worktree-lock check.
- Re-point this unit's `Depends On` off the retired `storage-cutover` (PM, 2026-11-05). The cut (#1256, `edab1210f0`,
  2026-11-03) retired that slug, moving the thirteen dependents on `main` to `cutover-flip`; this branch
  (`7d9081ffb9`, 2026-10-23) predates it, so the edge names a unit that will never land. Merge base first
  (session-init does), then re-point, proposed to `cutover-flip`, which carries #32 (removing the projected-root
  install entries, resting on this unit's D1, D2 and D6); confirm against the spec before writing it.

---
