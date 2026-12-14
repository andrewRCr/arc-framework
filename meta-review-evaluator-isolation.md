# Metadata: review-evaluator-isolation

| **State** | **Owner** | **Branch**                        | **Class** | **Priority** |
| --------- | --------- | --------------------------------- | --------- | ------------ |
| `Active`  | `andrew`  | `feat/review-evaluator-isolation` | `Heavy`   | `P1`         |

- **Cohort:** `review-right-sizing`
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-review-evaluator-isolation.md`
- **Task List:** `tasks-review-evaluator-isolation.md`
- **Review Rubric:** [none]

- **Current Workflow:** `prepare-work-unit`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** prepare-design-unit Step 1 — resolve the Candidate preparation locus, then Step 2's pre-publication review

- **State at Handoff:** `f6164399de927f7ffa504e13199dc7cbec946d0a`
- **Commit at Handoff:** `c0d78097a4efba2b8ce5d04de863e628239bb196`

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

- CI run `49342583763` at `eac803011c` is the verification run that attests. The one later commit, `c0d78097a4`,
  exports the spec's review copy and changes no code, so it needs no new run.
- The next merge of `main` conflicts on `.arc/system/.internal/manifest.json`'s `pristine_hash` for `review-triage`
  and `adversarial-review` (#1521, `13866f85ab`). Recompute both from the merged package copies.

---
