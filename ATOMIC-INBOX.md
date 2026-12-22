# Project Inbox

> _Interim no-use posture: do not add, promote, or route entries into this tracked shared file. Keep homeless atomics
> explicitly held in the identity-global `USER-INBOX` until the project-inbox model provides a concurrency-safe,
> non-hotspot home. This surface remains empty so parallel work does not churn on shared operational state._

## Inbox

### `[ ]` **Stop `headingAnchors` from counting anchor markup inside HTML comments**

- _Created:_ `2026-12-22`
- _Id:_ `76cb27f6`

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).

- _Observation:_ `headingAnchors` (`src/scripts/audit-links.ts`) matches `<a id>` and `<a name>` markup in every mdast
  `html` node, comments included, so a link whose only matching anchor is markup quoted in a comment passes the anchor
  check. `auditLinks` uses the helper for every anchor check, and `adopter-install-authority`'s same-file anchor check
  will too. No package Markdown carries an HTML anchor today.

- _Approach:_ skip comment nodes when collecting anchors; test a link whose only matching anchor is quoted in a comment,
  beside one with a live anchor.

- _Captured during:_ `adopter-install-authority` task-list review, pass 2.

### `[ ]` **Adopt TypeScript 7 and remove the TS6 deprecation bridge when the ecosystem is ready**

- _Created:_ `2026-12-22`
- _Id:_ `eddaafd0`

- _Awaiting:_ all of: a stable TypeScript 7.1-era programmatic API; typescript-eslint TypeScript 7 support or an
  explicit lint-stack replacement; tsup declaration emit against TypeScript 7; and the decision to adopt.
- _Hold rationale:_ retained at the 2026-09-07 housekeep drain; keep actionable until every adoption trigger is met.

- _Observation:_ TypeScript 7.0 is substantially faster but does not yet support the two zero-tolerance gates that
  embed the programmatic API: typescript-eslint's type-aware lint and tsup declaration emit. The TS6 dependency update
  also added `ignoreDeprecations: "6.0"` because the declaration-build path injects or depends on deprecated
  `baseUrl`; that bridge will not carry into TypeScript 7.

- _Approach:_ when the ecosystem triggers are met, upgrade or replace the declaration-build path, adopt TypeScript 7,
  remove `ignoreDeprecations: "6.0"`, and verify the documented quality-gate configuration. Avoid a dual-compiler
  stack unless typecheck cost becomes material before then.

- _Interim:_ type-check cost became material: `test-typecheck-heap` (spec committed 2026-11-06) runs `typecheck` and
  `typecheck:test` on TypeScript 7 beside TypeScript 6. This item keeps typed linting, the declaration build and the
  `ignoreDeprecations` bridge.

  removal entries.
