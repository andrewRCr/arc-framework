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

### `[ ]` **Reconcile the commit-footer meta-category set across method, hook, and test**
- _Created:_ `2026-12-01`
- _Id:_ `c91aa93f`
- _Routed from:_ 7aac8ba0-bfb2-4124-a5ba-7b9981c8597f § Inbound

  captured decomposing `concurrent-work-conventions` (the `decompose-work-unit` ceremony commit).
- _Concern:_ the allowed `(category)` tokens for `Context: meta-*.md (...)` footers are out of sync across their
  three homes. `decompose-work-unit.md` prescribes `(decomposition)`, but that token is in neither the
  `commit-footer.md` method's enumerated meta categories nor the commit-msg hook regex — verified live: the hook
  set is `(handoff|activation|integration|archival|deactivation|maintenance|incidental during …)`, so every
  decomposition ceremony commit fails validation (worked around with `(maintenance)`). The method also lists
  `(graduation)` (provisional→planned promotion), which the hook omits too.
- _Approach:_ add `decomposition` and reconcile `graduation` into the allowed set in **all three homes** — the
  `commit-footer.md` method doc, the commit-msg hook regex + its example/error text, and
  `commit-msg-footer.test.ts` — across **both** the package source and the `.arc/` instance copies. Design fork: is
  `decomposition` its own category (lean: yes — `decompose-work-unit` frames it as a genuine lifecycle transition)
  or does it fold into an existing token?
- _Overlap:_ subsumes the narrower "Add `(graduation)` as a commit-footer context category" capture drained
  2026-06-11 — reconcile both tokens in one pass; don't double-build.
- _Home note:_ routed here as the commit-msg-hook / convention owner (pairs with this WU's commit-msg scope/type
  adherence hook); `quality-gate-hooks` is the alternative generic-hook home if the method/test split lands better
  there.

### `[ ]` **Lifecycle-ceremony footer markers + `(activation)` init/activate split**
- _Created:_ `2026-12-01`
- _Id:_ `e3fb85ac`
- _Routed from:_ 7aac8ba0-bfb2-4124-a5ba-7b9981c8597f § Inbound

  Enriches the existing "Reconcile the commit-footer meta-category set across method, hook, and test" concern
  (this WU owns the commit-msg hook + conventions; already subsumes the `(graduation)` capture). Two threads:
- _Marker legibility (promote / park / resume):_ the footer parenthetical must read without ARC knowledge
  (DEV-RULES.ARC § Commit and PR surface language). activation / integration / archival / promotion / demotion are
  legible action-nouns; `(park)` / `(resume)` don't nominalize (`parking` / `resumption` read wrong) and the verbs
  may yet rename (park → pause — owner unresolved; the cohort doc / closeout spec mis-attribute it to
  `idiomatic-alignment`, which excludes internal-vocab renaming). So a uniform own-marker-per-ceremony isn't right:
  `(promotion)` stands alone, but park / resume likely fold to `(maintenance)`. Pairs with the existing
  `decomposition`-category fork.
- _`(activation)` init/activate split (carried from rules-restructure's buffer):_ `init-work-unit` creates at
  State Planning yet shares the single `(activation)` footer with the Planning→Active `activate` transition — same
  meta-category-reconciliation domain; carries a fork (add a distinct init context, rename `activation`, or
  clarify its scope — touches `commit-footer.md` both copies, the commit-msg validator's allowed-contexts list,
  and `init-work-unit.md` commit guidance).
- _lifecycle-closeout's stance:_ it did the bounded **consistency fix** only — folded promote / park / resume
  ceremony footers to `(maintenance)` (legible, already hook-accepted) and dropped the orphaned `(graduation)`
  bullet from `commit-footer.md`. This WU owns the **enhancement**: whether promote earns `(promotion)`, the
  `decomposition` / `(activation)` forks, and the method + hook + test sync.

### `[ ]` **Add a `cohort-[name].md` form to the commit `Context:` footer vocabulary**
- _Created:_ `2026-12-01`
- _Id:_ `38089718`
- _Routed from:_ 7aac8ba0-bfb2-4124-a5ba-7b9981c8597f § Inbound

  live committing `cohort-cross-machine-coherence.md`.
- _Concern:_ the `commit-footer` method and the `commit-msg` validator hook enumerate artifact forms for
  `tasks-` / `draft-` / `spec-` / `meta-` (plus `standalone` / `integration` anchors) but carry **no
  `cohort-[name].md` form** — though a cohort doc is a movable spec-shaped artifact that relocates with the WU
  group. Committing cohort-doc grooming has no specific footer and falls back to `standalone (planning)`, losing
  the artifact pointer.
- _Proposed:_ add `Context: cohort-[name].md (planning)` (plus any other parentheticals cohort grooming warrants
  — `(maintenance)`, `(code review)`) to `commit-footer.md` and the `commit-msg` hook validator; mirror to
  package source (two-copy). Small form-set design call: which parentheticals cohort supports.
- _Coordination:_ composes with the commit-msg adherence hook this WU already builds. Sibling of the
  cohort-scoped-grooming-entry capture (`WU_Target: planning-iteration-mechanics`) — same work surfaced both,
  different domain (footer grammar vs. grooming entry).

### `[ ]` **Reconcile the `Context:` footer method with its validator**
- _Created:_ `2026-12-01`
- _Id:_ `b1830542`
- _Routed from:_ 7aac8ba0-bfb2-4124-a5ba-7b9981c8597f § Inbound

  `decompose-base-mobility` planning.
- _Concern:_ the prescribed `notes-*` companion family has no valid in-chain footer: the method and validator
  recognize only task, design, and meta anchors. The validator also rejects `(incidental during …)` on a
  `spec-*` anchor even though the method and its discreteness test present that parenthetical as anchor-neutral.
- _Fold-in:_ decide the contract before changing either surface. Give notes companions a chain position with the
  appropriate parentheticals, or explicitly route them through the meta maintenance rung and make diagnostics
  say so. Either admit incidental parentheticals on every in-chain anchor or scope the method per anchor. Update
  the method, validator tables, and refusal suggestions together.

