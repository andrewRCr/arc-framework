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

- **Next Action:** Once the prerequisites land, check the spec and the task list against `main`, then run pass 3 of the list's review

- **State at Handoff:** `6ce99ca2247bfcfb82f889d0f84d05fe050bfdd1`
- **Commit at Handoff:** `35d17768d74533e383ace1f0b49f7ec2ad1c8269`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

The spec and the task list follow `errand-merge-release`'s approved draft since A19 and A20, and the inbound list is
empty. No independent reader has read those two amendments. In order from here:

1. Once the prerequisites under Blockers have landed, take in `main` and check the spec and the list against its code.
   A19 and A20 were checked against `48bd7cc3fc`, and the rest against `c8cdf18f03`.
2. Run pass 3 of the task list's review, a complete pass and the last under the limit, on a fresh clone of that `main`.
   The notes, § The task list's review, while it runs, name pass 2's prompt, which its own can start from.
3. Bring the final list to the Owner, then run `arc finalize generate-tasks --class Novel`.
4. Activate with Task 1.1 next. Before the first build task, ask the Owner how the build runs (the notes, § Conditions
   still in force).

### Blockers

- The prerequisites hold pass 3 and the build. On 2026-12-30 three waited in an inbox: `eaf24b5e` (the overlap read),
  `f9354e0e` (the saved-state reads, which hold only the merge and any grant outside a test store) and `f25f79ad` (a
  sync that pushes a reopened unit's branch early). Two were being worked: `05e567de` as #1687, and `725e88ea` as the
  Errand `kind-listing-archive-reads`. `5b2f45db` landed as #1678.

### Additional Context

- `errand-merge-release`'s session was asked to say if its spec departs from § Prerequisites here. Such a message means
  another amendment, best made before pass 3. The notes, § What this unit and `errand-merge-release` still owe each
  other, say what this unit owes back.
- An ask that cuts, defers or narrows this unit's scope opens with its aim and the count of cuts so far, now 35 (the
  notes, § What was cut from the first aim).

---
