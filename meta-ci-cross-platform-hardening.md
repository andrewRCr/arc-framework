# Metadata: ci-cross-platform-hardening

| **State**     | **Owner** | **Branch**                        | **Class** | **Priority** |
| ------------- | --------- | --------------------------------- | --------- | ------------ |
| `Integrating` | `andrew`  | `fix/ci-cross-platform-hardening` | `Heavy`   | `P3`         |

- **Cohort:** `architecture-remediation`
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-ci-cross-platform-hardening.md`
- **Task List:** `tasks-ci-cross-platform-hardening.md`

- **Current Workflow:** `integrate-work-unit`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** Resume publication at the idempotent push, then resolve or open the change request.

- **State at Handoff:** `a9ece0c52fa7c58c0fb7f380bc7e5566502d0ff9`
- **Commit at Handoff:** `a0b00e0cd52fcc6d8db31fc16a96d522c9eb2b0c`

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

- The task-list review stopped at its cap (Owner, 2026-12-15, 1:37 pm CT) on the author's answer that the build can
  meet what remains, with one safeguard: run `arc-task-audit` at `full` depth at the start of Phase 3 and of Phase 5,
  against the code and ARC's verify and integrate workflows as they are then (`notes-ci-cross-platform-hardening.md`
  § Task-list review). A sequencing defect in the Phase 3 wiring or the Phase 5–6 landing chain would cost most.
- The Owner's rules for planning reviews in this repository (cuts, how findings are answered, the grading bar, and the
  per-file Errand routing D8 names) are in the agents directory's `arc-framework/IN-FORCE.md`; Task 3.4.a also names
  its rule-file owner there. No file the workflows load carries them.

---
