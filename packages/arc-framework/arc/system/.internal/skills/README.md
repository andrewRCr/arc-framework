# Skills

SKILL.md definitions for ARC workflow triggers.

Skills are thin dispatchers — they contain invocation instructions pointing to ARC workflows, not the workflows
themselves. Tool-discoverable copies (`.claude/skills/`, `.agents/skills/`, etc.) are generated from the package's
skill sources during `arc init`, `arc update`, `arc init --reconfigure`, and `arc join`, based on the selected tooling.

**Naming convention:** Framework skills use the `arc-` prefix for namespace separation. Project
and personal skills use no prefix.

**Default skill set:**

- `arc-setup` — Post-install setup: verify, configure, define project (one-time)
- `arc-verify` — Installation health check: config, files, references, hooks, session state
- `arc-session` — Session initialization (start of session)
- `arc-recover` — Restore operating context after harness compaction (manual fallback)
- `arc-design-audit` — Re-validate a finished draft or spec when the user requests an ad-hoc efficacy, fit, and
  proportionality audit; do not use on unfinished drafts or mutate the design
- `arc-amend-design` — Amend a settled design when execution surfaces a specific finding: a task that cannot
  complete as written, a stated outcome nothing produces, a decision that looks falsified (on-demand)
- `arc-task-audit` — Pre-implementation task audit: assumptions, drift, scope, dependencies (on-demand)
- `arc-task-review` — Post-implementation review: spec deviations, judgment calls, unaddressed observations (on-demand)
- `arc-plan` — Collaborative exploration setup: context gathering, framing questions, freeform (on-demand)
- `arc-commit` — Atomic commit, triaging one commit or a split (during session)
- `arc-inbox` — Route a discovered concern now when committed, or capture it for later with a candidate home
- `arc-errand` — Run an errand now, outside the current design unit, from the current session, dispatching into
  run-errand (during session)
- `arc-handoff` — Session handoff (end of session)
- `arc-housekeep` — Drain the personal inbox between design units, routing each entry to its home, then review the
  project inbox and check the order of work (between sessions)
