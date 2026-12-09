## Description

### `[ ]` **Commit the hand-migration walkthrough's install with the installed hooks**
- _Created:_ `2026-12-07`
- _Id:_ `f1002422`

- _Observation:_ The tracked-state refusal's walkthrough test redirects `core.hooksPath` before committing the fresh
  install, because a fresh install fails its own staged link check until `adopter-install-authority` lands
  (`cutover-tracked-state-removal` spec § 2.7 ¶4, A3). Until the redirect goes, nothing verifies the refusal's base
  route, its install commit and publication, with the installed hooks.

- _Approach:_ Once `cutover-tracked-state-removal` and `adopter-install-authority` are both on main, drop the redirect
  so the walkthrough commits its install through the installed hooks with the CLI on their path, and confirm it passes.

- _Files:_ `packages/arc-framework/__tests__/integration/store-selection-tracked-state.test.ts`

- _Captured during:_ cutover-tracked-state-removal integration, the first fix check's deferred finding
  `fc1-install-hooks`.
