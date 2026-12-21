## Inbound

### `[ ]` **Cut the three things that make almost every change reach almost every store suite**

- _Shapes:_ `Purpose; "Selection precision" and "Store coupling" under 0a5cd175`
- _Created:_ `2026-12-21`
- _Id:_ `605f07bf`

- _Observation:_ measured 2026-12-21 at `main` `90c0efa2ec`. Of the last 25 pull-request runs, 23 selected about 97% of
  the store suites (444 of 460, later 465 of 481), a review report's text among the changes. Replayed through the reach
  code, the last 80 merges split 10 selecting none, 18 under a fifth, 3 between and 49 over 90%; in October 41 of 80
  selected none. Three causes, each hidden by the others:
  - the declaration's `widening` takes the closures of `global-setup.ts`, `local-vitest-runner.ts` and `reach-check.ts`,
    which import `lib/io-context.ts`, which imports `commands/init.ts`: 1,274 of 2,323 source files reach every suite;
  - `lib/store` imports out of itself 254 times, mostly record kinds' checks into `scripts/review-gate`,
    `lib/decompose`, `lib/work-unit` and `lib/errand`;
  - shared test fixtures import errand, manifest and review code directly.
  Trimming the first alone leaves 48 of 80 over 90%; the first two, 45, of which 16 change `lib/store` itself and 27
  come in through the third.
- _Approach:_ treat the three together, and state the target as a share of replayed merges. The gain is the store
  tier's cost, about 50 of a pull request's 150 runner minutes and 5 to 7 minutes of each local merge gate. It isn't
  the pull request's wall time, since the integration and end-to-end tiers run whole beside it at about 12 minutes.
- _Evidence:_ `~/dev/agents/arc-framework/runs/shared/reach-selection-2026-12-21/`.
- _Captured during:_ `project-manager.ARC`, the Owner's question on CI time and selection, 2026-12-21.
