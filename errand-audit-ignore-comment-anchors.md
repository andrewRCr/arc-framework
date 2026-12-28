## Description

### `[ ]` **Stop `headingAnchors` from counting anchor markup inside HTML comments**

- _Created:_ `2026-12-22`
- _Id:_ `76cb27f6`

- _Kind:_ Fix
- _Area:_ Checks and hooks
- _In the personal inbox since:_ `2026-12-02`

- _Observation:_ `headingAnchors` (`src/scripts/audit-links.ts`) matches `<a id>` and `<a name>` markup in every mdast
  `html` node, comments included, so a link whose only matching anchor is markup quoted in a comment passes the anchor
  check. `auditLinks` uses the helper for every anchor check, and `adopter-install-authority`'s same-file anchor check
  will too. No package Markdown carries an HTML anchor today.

- _Approach:_ skip comment nodes when collecting anchors; test a link whose only matching anchor is quoted in a comment,
  beside one with a live anchor.

- _Captured during:_ `adopter-install-authority` task-list review, pass 2.
