# Metadata: review-orchestration-right-sizing

| **State**  | **Owner** | **Branch** | **Class** | **Priority** |
| ---------- | --------- | ---------- | --------- | ------------ |
| `Planning` | `andrew`  | [none]     | `Heavy`   | `P2`         |

- **Cohort:** `review-right-sizing`
- **Depends On:** `frontline-lane-removal`

- **Origin:** [internal]
- **Design:** `draft-review-orchestration-right-sizing.md`
- **Task List:** [none]
- **Review Rubric:** [none]

- **Current Workflow:** `create-spec`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** create-spec — begin at Resolve depth & Class; the first decision is the open question under After the head moves, made with the Owner

- **State at Handoff:** `1c14d4f809855cc8e24e8405841470dbf239b0aa`
- **Commit at Handoff:** `3803f2b580a03591c4f0d8625e683643edfdc5d4`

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

- `create-spec`'s entry readiness check will return the draft's one gap (`needs-design`, the open question under After
  the head moves), and its default route sends that back to drafting. The Owner's decision of 2026-12-08, 6:28 pm CT,
  for this draft only, makes the question that stage's first decision, made with the Owner, with its own narrow
  adversarial check before the rest of the spec leans on it and no task generation or build before that check.
- Before wording any answer to the open question, trace the two admission paths in source: a hosted read
  (`hosted/codex.ts` request and observe, `hosted/coderabbit.ts`, `HostedTargetSchema`) and a fix response under an
  accepted stop (`persistVerifiedReviewFix`, `confirmLocalReviewTarget`). Then walk the answer across both tables under
  What each decision covers. Four fix-check rounds each broke a sentence written without one of those two steps.
- Each look's prompt, report, change account and reviewer-built Git histories are kept in this unit's run folder under
  the host's agents directory (`fix-check-1` to `fix-check-4`, `look-files`, `grounding`); the notes cite them by
  look-file hash.
- Five friction observations were put to the Owner at this handoff and wait for a yes or no on capturing each: no verb
  moves a started unit's dependency edge; `markdownlint-cli2 <file>` lints the whole corpus; `arc route` writes an
  inbound entry whose heading fails lint; a create-only pass record cannot take a later stop reason; `arc set-class`,
  `arc repoint-design` and `arc set-stage` printed "Other worktrees refresh at their next command; repair the reported
  destination and retry" while succeeding here, cause unread.
- The cohort record's planning order still says `frontline-lane-removal` "has no place in it yet"; that line is the
  project manager's to settle.

---
