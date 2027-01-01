## Description

### `[ ]` **List submodule changes in every changed-file read, whatever the Git settings**

- _Created:_ `2026-12-22`
- _Id:_ `ef31148a`

- _Kind:_ `Fix`
- _Area:_ `Review`

When Git is configured to ignore submodules, reviewers can miss a changed submodule and integrators can miss that the
base changed the same submodule.

- _Observation:_ `git diff --name-only` between two commits leaves out a changed submodule when `diff.ignoreSubmodules`
  is `all`, or when `.gitmodules` sets `ignore = all` for it. #1580 made one reader list submodules always
  (`lib/delivery/git-contribution-proof.ts`, with `--ignore-submodules=none`). The others still follow the setting, so a
  submodule update can go missing from what a review covers and from the check for files changed on both sides.

- _Approach:_ pass `--ignore-submodules=none` wherever a changed-file list decides what was reviewed, what overlaps the
  base or what a check selects, preferably through one shared reader. Start with the two whose loss matters most. Test
  each with a submodule update and `diff.ignoreSubmodules=all`.

- _Files:_ `lib/work-unit/git-candidate-subject.ts`, `lib/git/base-overlap.ts`, then
  `scripts/integration/checkpoint-composition.ts`, `scripts/base/merge-composition.ts`,
  `scripts/review-gate/runtime/candidate-response-head-continuation.ts`, `lib/reach-check.ts`.

- _Captured during:_ Errand `settled-local-pass-discharge` (#1580), from its first complete review pass.
