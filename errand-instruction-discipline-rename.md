## Description

### `[ ]` **Rename the `agent-context-optimization` cohort to `instruction-discipline` after the flip**
- _Hold:_ `true`
- _Created:_ `2026-10-31`
- _Id:_ `ed1e9f51`

- _Hold rationale:_ held until the storage flip lands with `cohort-identity-verbs`' cohort arm of `arc rename`, which
  makes the rename one store write. Before the flip it is a hand edit of tracked files (the cohort directory and
  document, and every member's `Cohort` path) that every open member branch would then have to merge.

- _Observation:_ `cohort-agent-context-optimization.md` § Rename decision renames the cohort at its first member's
  planning kickoff. `session-init-agenda` entered planning on 2026-10-31 (`9eea962ce5`), so that trigger has fired.
  The decision is restated in sibling drafts and metas under `.arc/backlog/` (search `instruction-discipline`),
  including one outside the cohort (`draft-interlock-release-refinement.md`).

- _Approach:_ after the flip, run `arc rename agent-context-optimization instruction-discipline`, then update the
  restatements; or record the rename superseded if the post-cutover product renames take it.

- _Captured during:_ `session-init-agenda` planning review, 2026-10-31.
