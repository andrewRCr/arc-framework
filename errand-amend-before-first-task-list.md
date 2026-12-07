## Description

### `[ ]` **Give amend-design's log row a form for an amendment made before the first task list**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `f1135c3b`

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).

- _Observation:_ `amend-design.md` § The log defines a closed row grammar that assumes a task list already exists.
  `_Work:_` takes a corrective parent's id, `review-fix`, or `none`, and `none` is defined as "only removes or relaxes
  obligations"; `_Revalidated:_`'s `pending → X.Z` needs a task id. An amendment that adds an obligation before the work
  unit's first generate-tasks run fits none of these. `cutover-notes-removal`'s A1 (2026-12-01, design arm through the
  ad-hoc door) recorded `_Work:_ none` and `_Revalidated:_ pending → verify-work-unit`, stretching both values.

- _Approach:_ name the pre-derivation case in § The log and § Placement of revision work: the next generate-tasks run
  realizes the work as ordinary planned tasks, and revalidation falls to the terminal verification. Update the grammar's
  echoes in the spec templates (`template-spec-*.md`) and `validate-criteria.md` to match. No code parses the grammar.

- _Captured during:_ `cutover-notes-removal`'s amendment A1, before its generate-tasks run (Owner-approved capture).
