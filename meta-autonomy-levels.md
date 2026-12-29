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

- **Next Action:** Wait for `errand-merge-release`'s draft to be approved, then fit D3.11 and Task 5.5 to it

- **State at Handoff:** `1002d7bf0164d6179a979856ce7fac4dd9342577`
- **Commit at Handoff:** `35d17768d74533e383ace1f0b49f7ec2ad1c8269`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

The task list is written and approved as it stands. In order from here:

1. Once `errand-merge-release`'s draft is approved, fit the spec and the list to it as one amendment. The notes, § What
   the merge given ahead's first step asks of this unit, name each decision and task it changes. Put the three questions
   under Additional Context to the Owner first.
2. Once the prerequisites at the end of `notes-autonomy-levels.md` have landed, take in `main` and check the spec and
   the list against its code.
3. Run pass 3 of the task list's review. The notes, § The task list's review, while it runs, say what it waits for, and
   name pass 2's prompt, which its own can start from.
4. Bring the final list to the Owner, run `arc finalize generate-tasks --class Novel`, and activate with Task 1.1 next.

### Blockers

- `errand-merge-release`'s draft is not approved yet. Its session asked this one to leave the text on the merge given
  ahead alone until it is.
- The prerequisites hold the build and pass 3, not step 1. Still open on 2026-12-29: `eaf24b5e`, `5b2f45db`, `725e88ea`,
  `f9354e0e`, `05e567de` and `f25f79ad`.

### Additional Context

- **What `errand-merge-release`'s draft asks of this unit** is in the notes, § What the merge given ahead's first step
  asks of this unit. It replaces what the two units had agreed about a retry.
- **Three questions for the Owner there.** Whether the log takes a new entry type for a word given ahead and its ending.
  Whether D2.8's confirmation also shows the host's merge policy. And whether a queue's approval offers no merge where
  the base branch requires no check, which is a cut.
- An ask that cuts, defers or narrows this unit's scope opens with its aim and the count of cuts so far, both in the
  notes, § What was cut from the first aim. A18 loosens a rule and is no cut.

---
