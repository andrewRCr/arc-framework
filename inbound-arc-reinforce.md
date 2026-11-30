# Inbound

## Inbound

### `[ ]` **Codify the dev-internal friction and idiom-divergence feedback loop**
- _Created:_ `2026-07-14`
- _Id:_ `84d5f173`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-07-14); trialled as a standing
  `WORKING-MEMORY` instruction during FP wave-2 planning.
- _Concern:_ agents routinely route around methodology friction and design-idiom divergence in their reasoning,
  leaving the operator blind unless they watch tool traces. The capture loop needs two distinct thresholds:
  factual, systemic friction; and opinion-marked idiom divergence only when it has an observable cost and engages
  existing rationale.
- _Approach:_ batch proposed observations at natural report boundaries, capture through `arc-inbox` after
  confirmation, and capture directly during unattended deferred review so the thought is not lost. Put the
  dev-internal standing rule in `DEV-RULES.PROJECT`; keep the shipped `arc-reinforce` variant limited to
  user/team-configurable ARC surfaces that projects can actually change.
- _Coordination:_ `frictionless-capture` owns out-of-session CLI capture, not the in-session feedback trigger.

### `[ ]` **Remove retired extension activation from guidance-routing destinations**
- _Shapes:_ `§ Routing Model — Axis 2; § Skill Shape path branching; § Workflow Shape activation scaffolding.`
- _Created:_ `2026-10-15`
- _Id:_ `aeeca8f5`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: arc-reinforce`), housekeep drain (2026-10-15).


- _Observation:_ The design routes guidance to extension activation, treats extension introduction as a complex-path
  signal, and promises .actions/activation scaffolding. Retirement removes that destination.

- _Approach:_ Retain supported guidance homes and method overrides; remove the retired activation route and
  scaffolding. Let any future lifecycle customization contract supply its own supported destination.

- _Captured during:_ `retire-extension-points` draft close, 2026-10-13.

### `[ ]` **Compose deterministic lint and AST rules with ARC's prose rules, starting from prior art**
- _Shapes:_ `§ Routing Model › Axis 2 — Form: a deterministic check as a form beside rule, procedure, reference and`
- _Created:_ `2026-11-10`
- _Id:_ `84f26da2`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).

  trigger.

- _Observation:_ Owner interest (2026-11-08) as a potential ARC product feature, not only for this repository and
  CineXplorer. Many prose rules in `DEV-RULES` files are syntactically detectable, and this repository already
  enforces some by check (the size and complexity baseline, TSDoc on the exported surface, `lint:arc:section-refs`
  against planning references in code, Markdown lint); others are judgment, such as a shared helper never baking in
  one consumer's default. A prose rule an agent must remember can be forgotten, while a check cannot and costs nothing
  at review.

- _Approach:_ research prior art first, then design. To survey: ESLint custom rules and plugins
  (`eslint-plugin-boundaries`); Semgrep and ast-grep, whose YAML pattern rules an agent can also author; CodeQL;
  architecture rules as tests (ArchUnit, dependency-cruiser) for seams; Danger for pull-request rules. ARC composes
  rather than owns: the project brings its linters, in any language. ARC's possible contributions: binding a prose
  rule to the check that enforces it, so the rule cites its check and the check's failure cites the rule; proposing a
  deterministic rule when a review finding class recurs, the code-side corollary of review-model's rule of three; and
  declaring such checks at gate deadlines through `arc check`, as now. Prose keeps the judgment rules. Architecture
  rules can also enforce the seams that the code-map entry routed to `comprehension-preservation` would describe.

- _Captured during:_ `project-manager.ARC`, at the Owner's request to track it for when there is time, 2026-11-08
  (Owner-requested capture).

