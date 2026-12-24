# Metadata: autonomy-levels

| **State**  | **Owner** | **Branch** | **Class** | **Priority** |
| ---------- | --------- | ---------- | --------- | ------------ |
| `Planning` | `andrew`  | [none]     | `Novel`   | `P1`         |

- **Cohort:** `approval-flow-refinement`
- **Depends On:** [none]

- **Origin:** `[internal] — autonomy-levels design discussion (2026-10-13)`
- **Design:** `spec-autonomy-levels.md`
- **Task List:** [none]
- **Review Rubric:** [none]

- **Current Workflow:** `generate-tasks`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** Wait for `review-orchestration-right-sizing` to land, then check the spec against its code and amend it (`amend-design`)

- **State at Handoff:** `9add5fe5ffc587ed7109694b17a5f19b23f79cb6`
- **Commit at Handoff:** `35d17768d74533e383ace1f0b49f7ec2ad1c8269`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

No task list exists yet. In order, once the blocker clears:

1. Check `spec-autonomy-levels.md` against `review-orchestration-right-sizing`'s landed code, its § Prerequisites first,
   and amend it through `amend-design`.
2. Run a complete review pass over the amended spec, which was agreed as a condition of ending its first review.
3. Run `generate-tasks`.

### Blockers

- `review-orchestration-right-sizing` has not landed. The stage reads `generate-tasks`, and no task is written before it
  lands and the steps above are done.

### Additional Context

- An ask that cuts, defers or narrows this unit's scope opens with its aim and counts every cut since the start. The aim
  and the 28 so far are in `notes-autonomy-levels.md`, § What was cut from the first aim.
- The spec's review records end before its last text. Six short additions, in D1.6, D2.7, D3.3, D3.9 (two) and D4.4,
  came from comparing it with the retired draft, and no independent reader has read them. Name them to the reviewer of
  the amended spec.
- Check whether the spec's other prerequisites have landed at the same time: the entries are listed at the end of the
  notes.

---
