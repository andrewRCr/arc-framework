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

- **Next Action:** Start Task 5.1 — Complete verification (first read portability run 48817072338's rerun; see Remaining Work)

- **State at Handoff:** `42bbfe2a1e2c92ea3615c4684a15ebf19af8fcd8`
- **Commit at Handoff:** `aa3223e11c32122d58f7a792822164ff735bf194`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

1. Read attempt 2 of portability run 48817072338 (Phases 2 and 3's unreached targeted files; the failed Windows job
   rerun once for four time-limit cases in `review-member-full-final`, `review-fan-out-lifecycle` and
   `review-status-errand-correction`) with `npm run -s portability:verdict -- 48817072338`, and report it to the Owner
   at the next approval. Attempt 1's other 93 Windows failures match `main`'s nightly signatures (`GH_TOKEN` unset, a
   temp-file ENOENT, text matching 48514273673); macOS passed.
2. Do not dispatch verification's CI on this branch until that rerun has finished: a new dispatch on the ref cancels it.
3. Return to Task 5.1 — Complete verification.

### Blockers

[none]

### Additional Context

- Owner, 2026-12-11 8:06 am CT, for Phases 2 and 3's dispatches only: the two macOS `candidate-lineage-settlement.e2e`
  timeouts are `main`'s hosted timing (nightly 48753718503; home `6bd28353`) and did not stop the work. A recurrence in
  verification's runs falls under working memory `2789f9f4` again.
- At verification, hosted Windows fails this unit's own tests where they prepare a review with deep paths:
  `review-evaluator-disclosure.e2e` and `source-sweep.test.ts`'s worktree case, with Git's "Filename too long" (held
  Errand `8840001d`, on `main` too). They are tests this unit changed, so `f7fa88e1`'s rerun rule does not cover them:
  put them to the Owner, citing the notes' "Platform evidence for Task 3.5". `portability:verdict` labels them
  "branch's" only because the files are new (`cfe47a83`).
- `naming-conventions` (#1511, open) renames "work unit" in the methods Phase 4 edited; the new text uses no renamed
  term. After it lands and base is merged, re-read the new lines and `adversarial-review.md`'s read budget (49,037 of a
  recorded 49,041 bytes), and note that `main`'s `d5d0ca6562` changed the Codex pre-compaction hook the 3.4 tests drive.
- A named-file portability dispatch of the whole Phase 2–3 selection ran one shard per platform and hit the 60-minute
  limit (48798968079); split a large selection by hand until `da75a6b7` lands.

---
