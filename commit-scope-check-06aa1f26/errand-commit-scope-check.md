## Description

### `[ ]` **Check the `(arc)` commit scope in the commit-message hook**
- _Created:_ `2026-12-08`
- _Id:_ `02faf57b`

- _Observation:_ `DEV-RULES.PROJECT` § Commit Conventions (self-hosting), L273–282 at `2318da7624` (691 bytes, always
  loaded), says `(arc)` is not the default scope in this repository: use the narrowest descriptive scope or none, and
  keep `(arc)` for lifecycle-ceremony commits. Nothing checks it; `judgment-authority-model`'s D5.1 names it as the
  convention that fails quietly. No hook script mentions the scope today.
- _Approach:_ have this repository's commit-message check refuse `(arc)` unless the subject is a ceremony commit
  (`chore(arc): verify`, `integrate`, `archive`, `handoff` and the like), with a message naming the narrower scopes.
  Then cut the section to one line. Project-only: it changes nothing shipped.
- _Captured during:_ the guidance audit (`audit.ARC`, 2026-12-08), at the Owner's direction to route check candidates.
