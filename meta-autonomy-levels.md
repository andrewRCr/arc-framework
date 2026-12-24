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

- **Next Action:** [begin current workflow]

- **State at Handoff:** `849f9beb7e0e84461bb9dd159d5b3a6df7bbd061`
- **Commit at Handoff:** `a072d7b51f23f0b1c1939c504eff38c0633885e9`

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

- The draft was approved as ready with its review ended by decision and the bar not met, so the review of part 1's spec
  is the first independent read of the last round's repairs. `notes-autonomy-levels.md` lists them by reader under
  "Repairs no independent reader has read": give that list to the spec's reviewer.
- Decided with that approval, for this unit's create-spec: it covers part 1 only, starts now and stops when the spec is
  final. Task generation waits until `review-orchestration-right-sizing` has landed and the spec has been checked
  against that code, with one amendment pass expected then.
- Part 1 alone does not meet the first success signal in full. That also needs `errand-review-release` and the always-on
  commit command, so the spec states its own narrower criterion (`draft-autonomy-levels.md`, § Staging).
- Decided earlier, for the record that supersedes ADR-016: ask before writing it. It is written with part 1's build, so
  the spec carries dispositions only.
- A later ask that cuts, defers or narrows opens with the charter and counts every cut since the start. The charter is
  the draft's Purpose line. The cuts are recorded where each was placed: the cohort record's table for the parts other
  units deliver, `draft-interlock-release-refinement.md` § The earlier sections, placed, `draft-errand-merge-release.md`
  for one answer for a list of merges, and this draft's § Scope Boundary and § The commit boundary, which holds the
  interim cut and its condition.
- When the spec is final, give the project manager part 1's size from it: the plan is next reviewed on 2027-01-05.
- Four candidate rule changes against drafts that drift into spec-level detail are with the project manager to place,
  and where the line falls is still open. For this spec's split of the draft: state a rule once with code paths as its
  instances, and keep inventories of mechanics out of the notes companion the sibling drafts will read.

---
