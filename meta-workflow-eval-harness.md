# Metadata: workflow-eval-harness

| **State** | **Owner** | **Branch**                   | **Class** | **Priority** |
| --------- | --------- | ---------------------------- | --------- | ------------ |
| `Active`  | `andrew`  | `feat/workflow-eval-harness` | `Heavy`   | `P2`         |

- **Cohort:** [none]
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-workflow-eval-harness.md`
- **Task List:** `tasks-workflow-eval-harness.md`

- **Current Workflow:** `process-task-loop`
- **Last Completed:** Planned stub created from the release-gates behavioral-evaluation capture.
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** process-task-loop — Task 1.1, lay out `evals/` and lock the runner's whole tool set

- **State at Handoff:** `4fe4c5ce63120b4b73b1f633f4eba58cd78fd433`
- **Commit at Handoff:** `74a6dc28ca56d37767edc65d5f633bb6552bbf4e`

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

- Approving the task list approved no activation, commit or trial. Each needs its own yes from the Owner, and every
  trial approval given so far is used up (D6.6).
- A token made for trials (D3.5) exists on this machine, in a private file outside the repository, and stays until the
  unit's trials end. Never print it, and never put it in a shell profile or a settings file: it outranks the saved
  sign-in, so set there it would switch every session on the machine. Check a file for it by counting matches only.
- The first trials' scripts, prepared repositories, answer keys and coverage map are not in the repository. They are in
  the runs folder kept for this unit outside it, and the build starts from them.
- `zz-lint-probe.md`, beside the spec, is a stray old copy of the retired draft. It is no input to the build. The Owner
  approved deleting it, and no command does that yet (capture `500576ea`).

---
