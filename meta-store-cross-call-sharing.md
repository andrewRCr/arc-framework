# Metadata: store-cross-call-sharing

| **State** | **Owner** | **Branch**                       | **Class** | **Priority** |
| --------- | --------- | -------------------------------- | --------- | ------------ |
| `Active`  | `andrew`  | `chore/store-cross-call-sharing` | `Heavy`   | `P2`         |

- **Cohort:** [none]
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-store-cross-call-sharing.md`
- **Task List:** `tasks-store-cross-call-sharing.md`
- **Review Rubric:** [none]

- **Current Workflow:** `process-task-loop`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** Start Task 7.1 — Complete verification (load and follow verify-design-unit.md)

- **State at Handoff:** `c27c04897e379c88a0b4f41c0c3a0a93cabefdd2`
- **Commit at Handoff:** `f3c90ab073cacd65b27f98f960bc7d6a4351b3c6`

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

- **SC6 is superseded by SC15 (A4)**, so 7.1 dispositions it `[~]`: on macOS the command time cases report each median
  beside its bound without failing. SC15's log clause has not been observed yet: run `49898105986` at `2e16e14b2d` put
  no macOS median over its bound, so the report-instead-of-fail path never ran (`notes-store-cross-call-sharing.md`
  § 6.6's closing dispatch). SC13 and SC14, from A1 and A2, were added to the task list's criteria with A4.
- **No CI run has attested the merged head yet.** `main` was merged after 6.6 (`a40457e66b`, four mechanical conflicts)
  and the ADRs renumbered to ADR-048 and ADR-049 (`f3c90ab073`). At that head the count check and the tests importing
  the conflicted files passed on the m4 mini's Linux runner (§ Merging `main` after Phase 6). Hosted Windows timing
  sat at 0.88 to 0.96 of its bounds in `49898105986`, so a first-attempt miss there is likely; the timing rerun rule
  in working memory (`b4c13c05`) applies.
- **Evidence for the build** is in this unit's `runs/store-cross-call-sharing/` folder beside the PM files: the planning
  measurements, the prototype patches and reports, each review look's prompt, report and probes, and the CI job logs.

---
