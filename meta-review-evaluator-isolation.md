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

- **Current Workflow:** `process-task-loop`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** Change Task 5.1's pointer to `verify-design-unit.md` and re-read Phase 4's renamed-method lines (Remaining Work), then Start Task 5.1 — Complete verification

- **State at Handoff:** `2218f6e616a810eecfb7b59d2ec6e3a994f9a045`
- **Commit at Handoff:** `703ca286ab73ba210854e8badc997b77692832e6`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

1. Change Task 5.1's pointer from `verify-work-unit.md` to `verify-design-unit.md` (the landing inventory's executable
   pointer for this unit; the project manager asked for it before verification attests).
2. Re-read the lines Phase 4 wrote in the methods the rename touched, including Task 4.3's line in `session-recover.md`
   (no longer cleared through `naming-conventions`' session; its hold ended with the landing), and
   `adversarial-review.md` against its read budget (49,037 of a recorded 49,041 bytes before the merge). `main`'s
   `d5d0ca6562` changed the Codex pre-compaction hook the 3.4 tests drive.
3. Start Task 5.1 — Complete verification.

### Blockers

[none]

### Additional Context

- At verification, hosted Windows fails this unit's own tests where they prepare a review with deep paths:
  `review-evaluator-disclosure.e2e` and `source-sweep.test.ts`'s worktree case, with Git's "Filename too long" (held
  Errand `8840001d`, on `main` too). They are tests this unit changed, so `f7fa88e1`'s rerun rule does not cover them:
  put them to the Owner, citing the notes' "Platform evidence for Task 3.5". `portability:verdict` labels them
  "branch's" only because the files are new (`cfe47a83`).
- CI's `lint:adr:status` fails on ADR-045 reading `Proposed` (both attempts of 48817072338); a new ADR merges
  `Accepted`. Setting it is the Owner's acceptance: ask at verification.
- A named-file portability dispatch of the whole Phase 2–3 selection ran one shard per platform and hit the 60-minute
  limit (48798968079); split a large selection by hand until `da75a6b7` lands.


---
