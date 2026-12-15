# Metadata: review-evaluator-isolation

| **State**     | **Owner** | **Branch**                        | **Class** | **Priority** |
| ------------- | --------- | --------------------------------- | --------- | ------------ |
| `Integrating` | `andrew`  | `feat/review-evaluator-isolation` | `Heavy`   | `P1`         |

- **Cohort:** `review-right-sizing`
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-review-evaluator-isolation.md`
- **Task List:** `tasks-review-evaluator-isolation.md`
- **Review Rubric:** [none]

- **Current Workflow:** `integrate-work-unit`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** Resume publication at the idempotent push, then resolve or open the change request.

- **State at Handoff:** `15cff87533c2ba06d8b4dc3f9f9932c209b33cde`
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
