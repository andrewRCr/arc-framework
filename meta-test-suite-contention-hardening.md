# Metadata: test-suite-contention-hardening

| **State** | **Owner** | **Branch**                              | **Class** | **Priority** |
| --------- | --------- | --------------------------------------- | --------- | ------------ |
| `Active`  | `andrew`  | `chore/test-suite-contention-hardening` | `Heavy`   | `P2`         |

- **Cohort:** `test-suite-health`
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-test-suite-contention-hardening.md`
- **Task List:** `tasks-test-suite-contention-hardening.md`
- **Review Rubric:** [none]

- **Current Workflow:** `process-task-loop`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** Start Task 1.1 — Add the Linux leg to the nightly's shard matrix

- **State at Handoff:** `136d09221d383e3418884b2d7aedb717af15264d`
- **Commit at Handoff:** `9882ddf83e91e4a062a3d5f392d01f78f1adde66`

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

- `store-cross-call-sharing` (Active, unmerged) changes about 98 test-side files, among them new store helpers under
  `__tests__/helpers/store/` such as `measure-cli.ts` and `cli-invocations.ts`. The base merge that brings it converts
  its limits in that merge: its bare limits fail lint once the rule holds their files, and its helpers' limit
  parameters take `TimeLimit`, which lint does not see and the type check enforces only after Task 3.8.

---
