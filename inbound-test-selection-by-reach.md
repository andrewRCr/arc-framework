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
- _Approach:_ treat the three together, and state the target as a share of replayed merges. The gain is
  at most about 12 of a pull request's 135 runner minutes, and about 3 if imports from `lib/git` and `lib/*.ts` stay as
  they are; 50 is the store tier's whole cost. It takes nothing off the wait, and the local merge gate no longer runs the
  store suites. The draft's "Measured savings" has the figures.
- _Evidence:_ `~/dev/agents/arc-framework/runs/shared/reach-selection-2026-12-21/`.
- _Captured during:_ `project-manager.ARC`, the Owner's question on CI time and selection, 2026-12-21.

### `[ ]` **Guard the store selection's breadth, which nothing has checked since it landed**

- _Shapes:_ `"Selection precision" in the draft; adds a success signal and a guard to 605f07bf`
- _Created:_ `2026-12-21`
- _Id:_ `f25f91e2`

- _Observation:_ `605f07bf` reads as a regression since October, and it isn't one. Replayed against each period's own
  code, the merges that touch CLI source selected nearly every store suite 66% of the time from 10-28 to 11-06, 70% to
  11-30, 69% to 12-11 and 90% (35 of 39) since. The files that reach every suite went from 50% to 56%. The October
  replay's 41 merges selecting none were mostly planning-only changes, which left Git at the 11-30 cutover. The
  selection's tests prove that it misses no suite; none proves that it leaves enough out.
- _Approach:_ two guards, landing with the three cuts:
  - an import rule in the lint, for the boundaries the design settles (test runner and shared fixtures into the CLI's
    commands; `lib/store` into review, errand, work-unit and decompose code), with today's violations recorded in the
    existing suppressions file, so a new one fails at commit and names its line;
  - a test on the share of source files outside `lib/store` that reach nearly every suite, which may only fall. It
    takes about a second.
  Neither fits before the design, since live units are adding record kinds in the present shape.
- _Until then:_ `project-manager.ARC` replays the week's merges each Thursday and reports a rise.
- _Captured during:_ `project-manager.ARC`, the Owner's question on how selection regressed, 2026-12-21.

### `[ ]` **Select the source-inventory unit tests when a change adds what they inventory**

- _Shapes:_ `Test selection by reach`
- _Created:_ `2026-12-21`
- _Id:_ `4aac5d71`
- _Routed from:_ personal (andrew) § Errand

- _Observation:_ `cli-loading-boundary.test.ts` and `canonical-caller-inventory.test.ts` read source files as text
  (the CLI entry's lazy imports; the review gate's direct kernel `canonicalize` callers), so `test:changed` never
  selects them for the change that adds an entry. In `review-orchestration-right-sizing` each failed on the branch
  for several commits (from `e1ba1de334` and `cd53b26441`) with every increment check green, and only a full
  `test:unit` run found them (fixed in `f466e15a05` and `5232b8b212`).
- _Approach:_ select those tests when a changed file matches what they scan (`src/cli.ts`, `src/scripts/review-gate/**`),
  or move the inventories into a check the selection already runs for source changes.
- _Files:_ `packages/arc-framework/__tests__/unit/cli-loading-boundary.test.ts`,
  `packages/arc-framework/__tests__/unit/scripts/review-gate/core/canonical-caller-inventory.test.ts`,
  `.arc/system/arc-checks.yml`.
- _Captured during:_ `review-orchestration-right-sizing`'s deferred-review batch (Phase 2's close, 2026-12-17).

### `[ ]` **Select the unit tests that read shipped Markdown when only that Markdown changes**

- _Shapes:_ `Test selection by reach`
- _Created:_ `2026-12-21`
- _Id:_ `90b30429`
- _Routed from:_ personal (andrew) § Errand

- _Hold rationale:_ deferred at the 2026-12-15 drain (Owner, 7:49 am CT): a homeless atomic waiting for a queue;
  `project-manager.ARC` ranks the held pool (Owner, 2026-12-02).

- _Observation:_ `decompose-command-mode.test.ts:19` checks the documented `arc decompose --revise` form against the
  command schema by reading the Quick Reference template, and `stub.test.ts:279` reads that template and
  `draft-design.md`, but a change to only those files selects no unit test (the unit exclusion at
  `.arc/system/arc-checks.yml:427`), so an edit that makes the map look optional passes the local checks. Reproduced
  with the selectors at both `0c18201c28` and `2987aa91d3`: both select `test:arc-contracts` and
  `test:integration:content` and skip both unit checks for a one-line edit.
- _Approach:_ select the unit tests that read a shipped Markdown file when that file changes, or move those reads into a
  tier the selection already runs for Markdown.
- _Captured during:_ `cutover-tracked-state-removal`'s pre-publication review (finding
  CODE3/code3-decompose-doc-selection, deferred 2026-12-07).
