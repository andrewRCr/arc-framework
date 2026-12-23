# Inbound

## Inbound

### `[ ]` **Settle whether method overrides need a workflow-pointer variant**
- _Created:_ `2026-07-19`
- _Id:_ `a6da22cc`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: customization-arch-realign`), housekeep drain
  (2026-07-19); captured during `review-architecture` draft reconciliation.
- _Concern:_ the former review-method-family design assumed a populated method override could point to a project
  workflow and left inline-content versus pointer precedence open. Review no longer needs that mechanism because
  lifecycle extensions invoke its project workflow directly; the remaining question is generic customization
  architecture, not review-specific behavior.
- _Approach:_ decide whether the method model needs a workflow-pointer override at all. If it does, specify the
  schema and inline-content precedence with `composable-workflows`' deterministic resolver.

### `[ ]` **Evaluate bounded execution for configured commit regexes**
- _Created:_ `2026-07-15`
- _Id:_ `54071959`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-07-15); captured during
  `commit-message-submission` CodeRabbit review triage.
- _Concern:_ `commit.custom_pattern` and `commit.context_pattern` intentionally accept arbitrary ECMAScript
  pattern source from trusted repository configuration. A length cap would break that contract without preventing
  short catastrophic expressions, while a pathological pattern can hang local commit validation.
- _Approach:_ compare static safety analysis, isolated or time-bounded evaluation, a restricted dialect, and
  explicit risk acceptance; settle the compatibility policy before adding enforcement or diagnostics.

### `[ ]` **Extension firing-proportionality — a context/scope gate, not just enable/disable**
- _Created:_ `2026-06-01`
- _Id:_ `60bbf3a5`

- _Routed from:_ follow-up housekeep drain (2026-06-01), surfaced running this session's errands.
- _Concern:_ active extensions fire indiscriminately regardless of the work's weight — `pre-pr-review`
  (CodeRabbit) firing a full AI-review pass + its own interlock stop on a one-line docs errand is the live
  example. This WU's current axis is enable/disable _activation_; firing-proportionality is a **new axis**: when
  an active extension should fire, downgrade, or skip based on work context (trivial single-increment errand vs.
  standard-tier WU).
- _Shape (provisional):_ a proportionality/scope gate — universal across extensions, or per-extension via a
  frontmatter field (e.g. a minimum-tier or applies-to-context declaration). Composes with this WU's
  method/extension `active`-flag architecture (same frontmatter + loading surface). Cross-ref
  `review-architecture` (the trigger was a review extension).

### `[ ]` **`branch-format`'s overridable type set needs a code-readable projection (first method→code consumer)**
- _Created:_ `2026-06-21`
- _Id:_ `5327c63d`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: customization-arch-realign`), housekeep drain (2026-06-21);
  captured during errand-lattice Task 3.1 design (`arc errand open` surface, 2026-06-19).
- _Merge, don't duplicate:_ enrich the existing `branch-format` → "Type list override" inventory row (§ Current
  State Inventory) **and** the `worktree.location_template` code-consumed worked example (§ Cross-Plan Coordination
  → `plan-worktree-foundation`) — this is their mirror case, not a new concern.
- _Concern:_ errand-lattice's `arc errand open --type` is the first code consumer of a method's override-defined
  value: it validates `--type` against the errand branch-nature set (the `branch-format` type set minus `feat`,
  since a feature is spec-worthy → a WU, not an errand). `branch-format` is agent-read markdown today with no
  code-readable projection, so the CLI hardcodes the default set (`fix|chore|refactor|hotfix`) and silently ignores
  a project's `branch-format.override`. This is the **mirror** of the `worktree.location_template` case the draft
  already records: there a value provisionally placed in a method moved to code-consumed config; here an existing
  **method** gains a **code** consumer — sharpening the same method-vs-config boundary the decision tree owns.
- _Scope/question:_ does a method's override surface need a code-readable projection (a resolver exposing
  `branch-format`'s type list to the CLI), or does the errand type set migrate to a config key (per the "values code
  reads → Config" row)? Either resolution adopts the errand type-set hardcode as its worked example; coordinate with
  `config-storage-architecture` (resolver substrate, already cross-referenced from this draft) for the projection
  mechanism.
- _Second consumer routed 2026-07-10:_ the session-init orphan-branch sweep currently treats every slash-carrying
  branch as type-prefixed because the same projected type set is unavailable. Keep that intentionally-wide,
  advisory-only gate until this WU resolves the projection; then consume the resolved `branch-format` set plus
  invariant `plan/` there as well. The wide gate's current failure is a visible, `git branch -d`-only false
  offer, not a destructive action.

### `[ ]` **New method override disposition: `override-mode: replace | extend` (compose, not just substitute)**
- _Created:_ `2026-06-22`
- _Id:_ `9ba67c6b`

- _Routed from:_ `testing-guidance-apparatus` planning init (2026-06-22); sharpened at its create-spec (2026-06-22).
- _Concern:_ this draft already records that "methods have an override axis but no clean enable/disable axis."
  `testing-guidance-apparatus` adds a _third_ disposition to the override axis itself — `override-mode: replace |
  extend` in method frontmatter, where `extend` applies the default _then_ appends the override (the
  `super()`-calling analogue) vs `replace` (today's behavior: the override substitutes the default).
- _Shipped by `testing-guidance-apparatus` (minimal):_ an **optional** field, **absent ⇒ `replace`**, validated by
  an optional enum in `method.ts` (mirrors the existing `related?` field); only `testing-standards`'s `.arc/` copy
  carries `override-mode: extend`, package source omits it (neutral by omission). It deliberately did **not** make
  the field symmetric with `override-active`, to hold blast radius to the one consuming method — leaving the
  holistic treatment here. (Consumer tolerance was verified there: all method-frontmatter consumers are permissive
  / presence-only, so the new field is accepted.)
- _Fold-in (this WU owns):_ (1) the principled model + which-mechanism decision tree should treat method override
  as _replace vs. extend_ (alongside the enable/disable axis this draft already owns), not a single binary —
  `strategy-configurability-architecture § Method Overrides` is the shared home (it currently reads "follow the
  override _instead of_ the default," which `extend` revises); (2) make `override-mode` a present-everywhere field
  aligned with `override-active`, riding this WU's per-method frontmatter pass (the new `active:` axis) at
  near-zero marginal cost; (3) add the package-neutrality gate barring `override-mode: extend` from package source
  (mirroring the `override-active: true` / `active: true` gate); (4) settle the body-section **ordering
  convention** for `extend` methods — place `.override` _after_ `.default` so reading order matches application
  order (default applies first, then the override appends), clearer than the uniform override-first layout every
  method uses today. Safe against today's only mechanical consumer (`validate-package-neutrality.ts`'s
  `extractSectionBody` is heading-keyed, not positional); keep any future resolver heading-keyed too. (Routed from
  `USER-INBOX § Work Unit`, housekeep drain 2026-06-22; captured during `testing-guidance-apparatus` authoring
  `testing-standards`, the first extend-mode method.)

### `[ ]` **Drop the customization surfaces the storage cutover retires**
- _Created:_ `2026-09-30`
- _Id:_ `761a45e9`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: customization-arch-realign`), housekeep drain (2026-09-30);
  captured during `storage-contract` draft close, 2026-09-30.
- _Observation:_ The plan realigns four surfaces the storage program changes: the `session-state` method (its
  document set moves behind the contract and projection), the `plan/` prefix (retired by branchless planning,
  `storage-contract` C12), `archive.cadence` (removed at the cutover), and `user.notes_push` (retired, C5).
- _Approach:_ At next planning, drop or re-scope each against the post-cutover design rather than realigning it.

### `[ ]` **Audit whether the `session-state` method still earns its place or should be deprecated**
- _Created:_ `2026-06-30`
- _Id:_ `80804726`

- _Redistributed:_ moved from `operational-state-docs` under `storage-contract` C2, the record-aware seam (2026-09-30);
  the method is already in this work unit's storage route.
- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: operational-state-docs`), housekeep drain (2026-06-30);
  captured during `compaction-recovery` generate-tasks grounding audit.
- _Concern:_ `system/methods/session-state.md` is a thin read/write contract over `meta-*`, `SESSION-NOTES`, and
  git notes, carrying `[No override configured]`. Its override seam may be illusory because ARC hard-assumes those
  managed-record shapes across `session-init` and `session-handoff`, so an override that changes the shape is not
  actually viable.
- _Approach:_ while formalizing managed records, decide whether `session-state` remains useful as a stable method
  contract, gets narrowed to non-shape guidance, or is deprecated entirely in favor of this WU's managed-record
  documentation.

### `[ ]` **Consider folding `worktree.harness_dirs` into `.worktreeinclude`**

- _Shapes:_ `` § Proposed Principle's decision tree (§ Decision tree update) — whether a value a tool reads is a config key or a convention file the tool ecosystem reads; the mirror of the `worktree.location_template` worked example. ``
- _Created:_ `2026-10-11`
- _Id:_ `9336ef64`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: config-storage-architecture`), housekeep drain (2026-10-11);
  re-targeted here, as its approach names, since it shapes no storage decision.

- _Observation:_ two mechanisms copy gitignored local files from the primary checkout into ARC-created worktrees,
  both through the shared linked-worktree setup: the `worktree.harness_dirs` config key (default
  `.claude,.codex,.gemini,.opencode`, whole top-level directories) and, once its pending Errand lands, a root
  `.worktreeinclude` file (the cross-tool convention, gitignore-syntax patterns, gitignored matches only). The
  Errand keeps both, additively.

- _Approach:_ decide whether the config key retires in favor of the convention file, with `arc init` writing the
  harness directories into `.worktreeinclude` instead. That trades a config key for a tracked file every supporting
  tool reads, at the cost of config schema, init recipe, docs, and test changes. Consider only if two mechanisms
  prove confusing in practice. If it reads as a config-versus-convention boundary call rather than a storage one,
  re-route to `customization-arch-realign`.

- _Drain note (2026-10-11):_ the `.worktreeinclude` Errand has landed (PR #864), so both mechanisms ship.

- _Captured during:_ `.worktreeinclude` Errand scoping, 2026-10-09.

### `[ ]` **Replace agent-fired extension markers with CLI-fired lifecycle events**

- _Shapes:_ `§ Proposed Principle ("Extensions = hook slots with no ARC opinion"; "Extensions stay as-is"), and the inbound entry "Extension firing-proportionality — a context/scope gate, not just enable/disable".`
- _Created:_ `2026-10-13`
- _Id:_ `a4080b65`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: TBD`), housekeep drain (2026-10-13).

- _Observation:_ extensions fire through agent instructions at every workflow site — check the active list, run
  `.actions`, halt on fail, otherwise skip — and a corpus audit (`audit-method-triggers`) requires the instruction at
  every tagged push site. `pre-push-review`'s own contract names the push wrapper as its fire point, an event the CLI
  already owns, yet it ships inactive with empty `.actions`: each site checks an empty list, and pushes outside
  workflows are never covered. This runs against `strategy-knowledge-evolution.md` Principle 3 (anchor triggers to
  operations, not workflows) and `strategy-procedure-evolution.md` Principles 1 and 2 (the CLI computes what it can;
  agent-interpreted markup grows no control flow).

- _Approach:_ fire lifecycle events from the CLI verbs that drive each advance. Deterministic hooks run there, mostly
  as checks the declaration already supports at its commit, push, and merge deadlines; hooks needing agent judgment
  (an external tracker update after a task) return in the verb's result as precomposed directives, so the agent acts
  when told rather than remembering at every site.

- _Captured during:_ Errand `disposition-approval-release` (PR #955), whose review fix extended `run-errand`'s
  push-extension contract, 2026-10-13.

- _Drain note:_ `retire-extension-points` removes today's mechanism first, as this decision's separable part.
  Consumers of the outcome: `composable-workflows` D1's `extensions` declaration family, and the fire points
  `release-lifecycle` and `session-retitle` propose.

### `[ ]` **Hold a head-moving push while a hosted review of that head is still pending**

- _Shapes:_ `its inbound entry "Replace agent-fired extension markers with CLI-fired lifecycle events", as a deterministic pre-push check the CLI fires.`
- _Created:_ `2026-10-15`
- _Id:_ `5836fe80`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: customization-arch-realign`), housekeep drain (2026-10-15).

- _Observation:_ a push that moves a pull request's head while a hosted review of it is pending throws that review's
  result away: `arc review hosted await` reads the head first and returns `stale-target` without looking for the
  review (`observeHostedReview` in `scripts/review-gate/hosted/await.ts`). On PR #928 a clean Codex result posted
  as a CI fix was pushed. The `collect-review-before-push` Errand covers it in prose: `run-errand`,
  `integrate-work-unit`, and `deliver-stack` collect a pending action before any head-moving push, but nothing
  enforces that.

- _Approach:_ a pre-push lifecycle check in the CLI that finds a pending hosted request whose target is the branch's
  current remote head, and refuses with a typed remedy: collect it through `arc review hosted await -`, or push
  anyway on explicit direction, giving the result up. Considered for the Errand and declined there, since an interim
  guard in `arc release push` would be the redesign's job done early, and raw pushes would pass it.

- _Captured during:_ the `collect-review-before-push` Errand, 2026-10-13.

### `[ ]` **Design lifecycle customization from the extension retirement boundary**

- _Shapes:_ `§ Proposed Principle; § Decision tree update; inbound lifecycle-event, firing-proportionality, and workflow-pointer entries.`
- _Created:_ `2026-10-15`
- _Id:_ `0cdd0912`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: customization-arch-realign`), housekeep drain (2026-10-15).

- _Observation:_ Retirement removes all eleven files, active flags, agent fire points, scanners, and the CLI/probe
  surfaces. The old “Extensions stay as-is” premise and “adds workflow steps → extension” row cease to describe
  supported behavior.

- _Approach:_ Design the CLI-fired replacement from the retirement ADR’s event inventory and pre-removal revision.
  Preserve ordered halt-on-fail, event frequency, opaque PR payloads, retry-safe pre-create, idempotent open-PR
  re-entry, and no mutation after readiness as inputs to that decision. Re-scope proportionality to the replacement
  and reconsider the workflow-pointer entry’s assertion that lifecycle extensions already invoke project workflows.

- _Captured during:_ `retire-extension-points` draft close, 2026-10-13.

### `[ ]` **Keep install class in the claims table when methods gain activation and override-mode axes**

- _Shapes:_ `` § Proposed Principle (methods carry `active` and `override-active`), Open Question (a)'s `core: true` flag, and the inbound `override-mode` entry. ``
- _Created:_ `2026-10-24`
- _Id:_ `0f50db0f`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-24).

- _Observation:_ `adopter-install-authority` makes one claims table in `init-recipe.json` the authority for each shipped
  file's install class (`draft-adopter-install-authority.md` D1), and its coverage check refuses a file that declares an
  override contract (`override-active`) under a claim other than Configurable. A method frontmatter axis that implies a
  different install class — a `core` method projects must not redefine, say — would contradict the table silently unless
  it lands with its own claim.

- _Approach:_ land any class-changing method axis together with its claim edit, and keep the table as the one class
  authority. A move toward Framework is held on `arc update` wherever a project edited the file (that unit's D8).

- _Captured during:_ `adopter-install-authority` draft-design close, 2026-10-23.

### `[ ]` **Correct the push setting's values in open question (e)**

- _Shapes:_ `Open question (e), commit and push interlock enum granularity: the values it starts from`
- _Created:_ `2026-12-23`
- _Id:_ `55ecad2b`

- _Observation:_ this draft's open question (e) gives the push setting's three values as `manual`, `on-handoff` and
  `on-workflow`. In the code the middle value is `on-sync` (`PushInterlock`); `on-handoff` is the sync setting's middle
  value (`SyncInterlock`). ADR-018 gives the three interlocks one ladder of trigger sets, each value widening the one
  before it, so the question of how many values each setting needs, and what they are called, starts from that ladder.
- _Approach:_ correct the values where the question lists them, and read the question against ADR-018 when this unit's
  planning takes it up.
- _Captured during:_ `autonomy-levels` draft-design, placing `interlock-release-refinement`'s old draft.
