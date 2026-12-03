## Description

### `[ ]` **Wrap a created cohort's Purpose to the project's line width**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `a0ced5da`

- _Observation:_ `arc decompose --execute` writes a new cohort record's `**Purpose:**` on one line from the cut map's
  `placement.purpose` (`writeCohortDocument`, `lib/store/kinds/cohort/creation-writer.ts`), which the map's schema only
  requires to be non-empty (`cut-map-authoring.ts`). On a flipped rehearsal copy a 153-character purpose failed MD013
  (120) on line 7 of `cohort-<name>.md` at the next `arc check increment`, so the author had to wrap a file the cut had
  just written. The same writer serves every cohort creation.

- _Approach:_ wrap the text at the writer rather than bounding the field, since a bound only moves the failure to the
  map. First check that the field's readers parse a wrapped value, the store's Purpose decode among them, which the
  flip parses only as far as the field (`2ffd4c69f3`).

- _Sequencing:_ after `cutover-flip` lands, since the store version of `arc decompose` runs from there
  (`project-manager.ARC`, 2026-11-25).

- _Captured during:_ `cutover-flip`'s Stage 2 rehearsal (Owner, 2026-11-25, 7:11 am, "yes to all as recommended, capture
  those").

- _Hold rationale:_ on the Codex Errand runner's queue of 2026-12-02, item 4; it opens as `--from-inbox
  personal:a0ced5da`.
