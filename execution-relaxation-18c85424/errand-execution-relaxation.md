## Description

### `[ ]` **Write the Owner's project-wide execution relaxation into `DEV-RULES.PROJECT.md`**
- _Created:_ `2026-12-01`
- _Id:_ `aa0b9e4e`

- _Observation:_ `DEV-RULES.ARC` § Sub-agent scope (as #1419 left it) lets an execution relaxation cover the whole
  project when it names the kinds of work it covers and when it ends, written in `DEV-RULES.PROJECT`. The Owner approved
  this wording at 3:35 pm CT 2026-12-01 ("yes", on `project-manager.ARC`'s 3:34 pm proposal):

  > **Execution relaxation** (project-wide; the Owner, 2026-12-01): the implementation work of a work unit's or Errand's
  task list — code, tests, and the documentation that lands with them — may be built by a delegated agent of another
  model. Planning artifacts (drafts, specs, task lists) and every judgment step stay with the primary. Ends at the
  prerelease, when the Owner re-reads it, or sooner if the Owner revokes it.

- _Approach:_ add it to `.arc/system/rules/DEV-RULES.PROJECT.md` (this repository's internal-dev-facing copy; never the
  package template), beside § Sub-agent scope's pointer or under § Engineering Standards, verbatim, with a link to
  `DEV-RULES.ARC` § Sub-agent scope for what the primary still does. Name no local tool or model.

- _Sequencing:_ the next free slot in `primary.ARC`'s batch; small.

- _Captured during:_ the Owner's approval to `project-manager.ARC`, 2026-12-01 3:35 pm CT.
