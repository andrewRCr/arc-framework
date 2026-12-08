# Metadata: git-read-reuse

| **State**  | **Owner** | **Branch** | **Class** | **Priority** |
| ---------- | --------- | ---------- | --------- | ------------ |
| `Planning` | `andrew`  | [none]     | `Heavy`   | `P1`         |

- **Cohort:** [none]
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-git-read-reuse.md`
- **Task List:** [none]
- **Review Rubric:** [none]

- **Current Workflow:** `generate-tasks`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** generate-tasks Step 1 — inbound entry check, then re-read review-orchestration-right-sizing's design against spec § 3.1 (§ 6)

- **State at Handoff:** `d85adaa83421e62fa33d8467c87791e223106268`
- **Commit at Handoff:** `00c64171c004a79b2418f2aff49d3708f7fcfe61`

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

- Owner direction for this unit's planning (2026-12-07, given at create-spec and still in force for generate-tasks):
  run direction and scope changes past `project-manager.ARC` before committing to them, and carry its view in each ask
  as one line. Its brief for this unit is `~/dev/agents/arc-framework/pm/pm-briefs/git-read-reuse.md`. Every
  finding-disposition set goes to the Owner as a structured ask.
- Run evidence is in `~/dev/agents/arc-framework/runs/git-read-reuse/`. `counter/` holds the counter the spec's § 5
  defines: `count-v7.mjs` (current), `spawn-hook.mjs`, `grr-plugin.mjs`, `grr-runtime.mjs`, `run.sh` and
  `grr-vitest.config.template.mts` (rendered per checkout), every run under `runs/`, and `summaries-v7/`. `review/`
  holds the spec review's reports and probes. The `review-fan-out-lifecycle` run needs more than 1 GB, so a full count
  waits for `memcap_policy` to allow it or routes elsewhere.
- Spec review loop 1 ended at an Owner-accepted stop (recorded as `spec-finalization` pass 2). Its last fix check's
  folds were read only by the post-settle reread; the counter's definitions carry as residual risk (see the notes'
  "Loop stop" entry).

---
