# Metadata: workflow-eval-harness

| **State**  | **Owner** | **Branch** | **Class** | **Priority** |
| ---------- | --------- | ---------- | --------- | ------------ |
| `Planning` | `andrew`  | [none]     | `Light`   | `P2`         |

- **Cohort:** [none]
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `draft-workflow-eval-harness.md`
- **Task List:** [none]

- **Current Workflow:** `draft-design`
- **Last Completed:** Planned stub created from the release-gates behavioral-evaluation capture.
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** draft-design § Draft in the resolved level — compose the Owner's ask for a plain-agent screen of six to eight
  loaded instructions, with pass marks and cost

- **State at Handoff:** `8d2307de7136ac5c95e3ea8fdb0f584ff3196791`
- **Commit at Handoff:** `03ae737e69882b749e931cf0ef2151d8a86cfe8c`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

No task list yet. Before the draft can close:

1. Put a list of six to eight loaded instructions to the Owner, each with a planted situation where a plain agent is likely
   to go wrong, with pass marks, the cost, and whether the unit would pass 20 Owner hours. `project-manager.ARC` asked
   for this screen, and wants an answer either way before `loadset-composition` starts.
2. After approval: build the jobs, screen them on a plain agent at three trials each, then compare the full text with
   the instruction removed, only for those the plain agent gets wrong.
3. Bring the first batch's results and the method lessons into the draft, settle its § Open, drain the inbound record,
   and continue `draft-design` through readiness and approval.

### Blockers

No trial may start until the Owner approves that list, its pass marks and its cost. Composing the ask is not blocked.

### Additional Context

- Read `context/README.md`, § Resume here, in this unit's run folder first. The folder is outside the repository, at
  `runs/workflow-eval-harness/` in the host's agent-files area for this project. It holds the exact approvals, usage
  limits, other sessions' requests and the results; none of that is in the draft.
- Two comparisons have failed to register a loss, so the method is not yet proven. A plain agent avoided the planted
  failing test and the planted bug unprompted, and removing the task-stop text did not make the agent run on, probably
  because it still stopped to have each commit approved. Neither result supports cutting any text.
- The three-step plan for testing the task stop ended at its first step. Its approval is used up and covers no other
  run.

---
