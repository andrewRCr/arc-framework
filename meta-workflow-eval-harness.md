# Metadata: workflow-eval-harness

| **State**  | **Owner** | **Branch** | **Class** | **Priority** |
| ---------- | --------- | ---------- | --------- | ------------ |
| `Planning` | `andrew`  | [none]     | `Heavy`   | `P2`         |

- **Cohort:** [none]
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-workflow-eval-harness.md`
- **Task List:** [none]

- **Current Workflow:** `generate-tasks`
- **Last Completed:** Planned stub created from the release-gates behavioral-evaluation capture.
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** Run generate-tasks from its first step, § Inbound entry check, over `spec-workflow-eval-harness.md`.

- **State at Handoff:** `e02ad1dc9569e078a2fdacdb1c1a1c46e21e791e`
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

- Writing the task list is not blocked, but no trial may start without a new approval from the Owner. Every approval
  given so far is used up (D6.6).
- A token made for trials (D3.5) exists on this machine, in a private file outside the repository, and stays until the
  unit's trials end. Never print it, and never put it in a shell profile or a settings file: it outranks the saved
  sign-in, so set there it would switch every session on the machine. Check a file for it by counting matches only.
- The first trials' scripts, prepared repositories, answer keys and coverage map are not in the repository. They are in
  the runs folder kept for this unit outside it, and the build starts from them.
- `zz-lint-probe.md`, beside the spec, is a stray old copy of the retired draft. It is no input to the task list. The
  Owner approved deleting it, and no command does that yet (capture `500576ea`).

---
