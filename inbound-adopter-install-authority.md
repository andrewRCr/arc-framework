## Inbound

### `[ ]` **Let a fresh install's first commit pass its own pre-commit link check**
- _Shapes:_ `§ 3.1 The closure rule and § 2.5 The initial claim set`
- _Created:_ `2026-12-03`
- _Id:_ `68a0714a`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ on `37a9701d4f`'s build, `arc --no-input init --tools ""` in a new repository installs pages whose
  links the installed pre-commit hook's link check (`validate-links.sh --staged`) refuses, so the install's first commit
  fails. Sixteen installed pages link to eight files the install leaves out (`strategy-team-coordination.md`,
  `strategy-planning-module.md`, `template-workflow.md`, `branch-format.md`, `setup-release-wrapper.md`,
  `promote-work-unit.md`, `reopen-work-unit.md`, `park-work-unit.md`), all present in `packages/arc-framework/arc/`, and
  `AGENT-BRIEF.CONTRIBUTOR.md` links to the ignored `user/README.md`. Every new project meets it, and so does the hand
  migration the tracked-state refusal names, which commits a fresh install.

- _Approach:_ give each linked file a recipe disposition, or drop the link where the install omits its target by
  configuration (team mode, `arc-in-git`). A test committing a fresh install through its installed hooks is a separate §
  Errand capture, outside this unit's boundary.

- _Captured during:_ `cutover-tracked-state-removal` task generation, a runtime check of the hand migration on a scratch
  project (2026-12-02); split at the 2026-12-02 drain.

