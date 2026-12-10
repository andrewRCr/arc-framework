# Metadata: ci-cross-platform-hardening

| **State**  | **Owner** | **Branch** | **Class** | **Priority** |
| ---------- | --------- | ---------- | --------- | ------------ |
| `Planning` | `andrew`  | [none]     | `Heavy`   | `P3`         |

- **Cohort:** `architecture-remediation`
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `draft-ci-cross-platform-hardening.md`
- **Task List:** [none]

- **Current Workflow:** `create-spec`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** create-spec — write the spec, starting with which failing cases each shared fix reaches

- **State at Handoff:** `8d325e43c51c132cf4e632ba97908df068d025d0`
- **Commit at Handoff:** `6ba21605e7cc2e2952509c14d545f2544f6cf7c3`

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

- The Owner's rules for design and spec reviews in this repository (cuts, splits, how findings are answered, the
  grading bar) are in the agents directory's `arc-framework/IN-FORCE.md`. They bind the spec's review asks and
  reviewer briefs, and no file this workflow loads carries them.
- The measurement evidence is in the unit's run folder, `arc-framework/runs/ci-cross-platform-hardening/` in the
  agents directory. Build the first list from the `reports-*.tar.gz` archives, not the `*.cases.json` extracts, which
  hold only each test's first error. Treating a first error that matches `STACK_TRACE_ERROR`, `timed out` or `Writer
  exceeded` as a time limit reproduces the draft's 213, 1,064 and 16. That pattern sizes the work; it is not the
  check's rule.
- The last design review ended on the Owner's stop, so the spec's first review pass is the first independent look at
  the final D1, D3 and D9 text.

---
