# Metadata: Cutover Decompose Removal

| **State**  | **Owner** | **Branch**                       | **Class** | **Priority** |
| ---------- | --------- | -------------------------------- | --------- | ------------ |
| `Planning` | `andrew`  | `plan/cutover-decompose-removal` | `Heavy`   | `P1`         |

- **Cohort:** `state-storage/storage-cutover`
- **Depends On:** `cutover-flip`, `cutover-tracked-state-removal`

- **Origin:** [internal] — the `storage-cutover` cut (2026-11-03)
- **Design:** `spec-cutover-decompose-removal.md`
- **Task List:** `tasks-cutover-decompose-removal.md`
- **Review Rubric:** [none]

- **Current Workflow:** `generate-tasks`
- **Blockers:** Activation waits for `cutover-tracked-state-removal` to land; the task list builds on it.

- **Next Action:** After `cutover-tracked-state-removal` lands: activate-work-unit Step 1 — pre-condition gate

- **State at Handoff:** `662c51d8eb29390e253b69377054317849efe535`
- **Commit at Handoff:** `57499d2bea4bc50dddf09a2ddddc376b5983824a`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

[none]

### Blockers

- Activation waits for `cutover-tracked-state-removal` to land: it was integrating at this handoff, its publication
  still pending. The task list builds on it (notes § Build order).

### Additional Context

- The task-list review is finished: passes 1 to 3 are recorded under `task-generation`, the third run over the cap and
  ended `owner-accepted` with no further pass approved (notes § Task-list review).

---
