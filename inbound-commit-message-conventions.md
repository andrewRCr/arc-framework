## Inbound

### `[ ]` **Conform the enforced conventional-commit policy to its named standard**
- _Created:_ `2026-12-01`
- _Id:_ `6550fe72`
- _Routed from:_ 7aac8ba0-bfb2-4124-a5ba-7b9981c8597f § Inbound

  `commit-message-submission` design review.
- _Concern:_ ARC's enforced `conventional` grammar makes scope mandatory, rejects the standard `!` breaking-change
  marker, and omits common `build` / `ci` / `style` types. Projects using commitlint, semantic-release, or
  conventional-changelog therefore face policy conflicts, and ARC cannot emit a standard semver signal.
- _Approach:_ decide each divergence deliberately—accept `!`, settle optional versus intentionally strict scope,
  extend or configure the type set, and consider a scope vocabulary axis. This WU owns commit-message policy and
  the commit-msg convention surface; `commit-message-submission` owns the canonical parser/transport mechanism,
  so policy decisions become fixture and configuration deltas rather than a parser rewrite.

### `[ ]` **Include `arc start` ceremony commits in the init/activate footer split**
- _Created:_ `2026-12-01`
- _Id:_ `7a936105`
- _Routed from:_ 7aac8ba0-bfb2-4124-a5ba-7b9981c8597f § Inbound

  captured during `finalize-parallelism` Task 2.4.a (`arc start` substrate), 2026-07-04.
- _Concern:_ This WU already carries the `(activation)` init/activate split: `init-work-unit` creates a
  Planning-state WU, while `activate-work-unit` advances Planning → Active. FP Task 2.4.a adds a formulaic shell
  `arc start` ceremony commit path that currently stamps `Context: meta-<slug>.md (activation)` for the init/start
  ceremony, so the split is no longer only workflow prose and hook documentation; it is becoming encoded in CLI
  helper output and its tests.
- _Approach:_ when reconciling the footer meta-category set, update the `arc start` ceremony message builders /
  tests in parity with the chosen decision: distinct init context, renamed `activation`, or clarified activation
  scope. Treat create-new start and graduation/start paths together so the CLI, method docs, commit-msg hook,
  workflow guidance, and tests stay aligned.

### `[ ]` **Commit-message discipline (self-hosting): `(arc)` scope overuse + `docs` type misuse — adherence gap**
- _Created:_ `2026-12-01`
- _Id:_ `fbbf8b83`
- _Routed from:_ 7aac8ba0-bfb2-4124-a5ba-7b9981c8597f § Inbound

- _Concern:_ `commit-format` § Type selection + § Subject scope already codify both rules clearly — `docs` is
  "external-facing prose only (`README.md`, docs-site, onboarding)"; `(arc)` is reserved for cross-cutting
  concerns, "not a default-when-uncertain catch-all" — yet both are widely under-adhered in the self-hosting
  repo (five PRs in one session all used `docs`/`chore(arc)` for bounded methodology-artifact edits that should
  have been `fix(brief)` / `fix(hook)` / `fix(strategy)` / `chore(backlog)`). The rules are excellent; the gap
  is **adherence, not authoring.**
- _Shape:_ enforcement + salience, not new guidance. (1) A `commit-msg` hook check — `docs` misuse is
  mechanically catchable (flag `type: docs` when no staged path is under an external-facing surface like
  `README.md` / docs-site); `(arc)` scope can warn-to-confirm (a hook can't fully judge "cross-cutting"). (2)
  Reinforcement/salience via `arc-reinforce`. Cross-ref `commit-format` § Type selection + § Subject scope.

