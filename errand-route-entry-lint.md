## Description

### `[ ]` **Make `arc route` write inbound entries that pass the project's Markdown lint**
- _Hold:_ `true`
- _Created:_ `2026-12-15`
- _Id:_ `54f025e4`

- _Hold rationale:_ deferred at the 2026-12-15 drain (Owner, 7:49 am CT): a homeless atomic waiting for a queue;
  `project-manager.ARC` ranks the held pool (Owner, 2026-12-02).

- _Observation:_ an entry `arc route` adds to an inbound list has no blank line between its heading and the stamped
  field list, and leaves doubled blank lines inside the entry. `lint:md:selection` then fails on the list's file
  (MD022, MD032, MD012) in every checkout that projects it, including checkouts of other work units, whose sessions
  cannot edit the file. Seen on 2026-12-08: `arc check increment` in `local-review-default`'s checkout failed on
  `review-orchestration-right-sizing`'s inbound list (entry `ec5588f8`); `local-review-default`'s own inbound entry
  `2b684c4c` had the same shape.

- _Approach:_ have the verb render a blank line after the heading and collapse doubled blank lines when it stamps
  its fields; or leave inbound lists out of the Markdown selection, if they are meant as
  machine-shaped records.

- _Captured during:_ `local-review-default` draft-design, 2026-12-08.

- _Folded in:_ at the 2026-12-15 drain, the same concern from six captures: `f0a910d8`, `29505251`, `addb6241`,
  `adfb483f`, `e0ea651b` and `7dba4ddf`. Stored and projected inbound entries put the stamped fields directly under the
  `###` heading (MD022, MD032), and an emptied list keeps two trailing blank lines (MD012); seen in
  `inbound-chunk-scope-binding.md`, `inbound-query-cache.md`, `inbound-docs-content-sweep.md` and others, where `arc
  check increment` then fails on entries routed weeks earlier. Options named: emit the blank lines in the inbound writer
  and renderer, then re-project existing inbound records; or leave projected inbound files out of the Markdown checks.
