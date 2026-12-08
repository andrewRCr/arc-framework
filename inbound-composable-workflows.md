# Inbound

## Inbound

### `[ ]` **Absorb the Errand lane's post-approval merge span into a typed procedure**
- _Created:_ `2026-08-20`
- _Id:_ `11229c1e`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-08-20).
- _Concern:_ the Errand lane still narrates a stopless derive/re-read/lock-release/auto-merge/re-lock span in prose,
  including the failure-prone try/finally invariant that integration composition was intended to absorb.
- _Fold-in:_ parameterize the existing merge procedure by vehicle or expose an Errand merge verb over the shared
  facts; if the asymmetry is retained, record its substantive rationale rather than treating absence as design.

### `[ ]` **Type the integration resume point**
- _Created:_ `2026-08-20`
- _Id:_ `fd7d8210`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-08-20).
- _Concern:_ integration resume remains a six-row prose join over lifecycle state, change-request state, worktree
  and branch reads, and lifecycle artifact facts already available to CLI composition.
- _Fold-in:_ compile those facts into one typed resume slot and next action so the workflow dispatches a result
  instead of reimplementing the join.

- _Folded in:_ "Own the durable integration-resume directive", routed from `USER-INBOX § Work Unit`, housekeep drain
  (2026-10-09); it restates this item from the directive side.

    - _Observation:_ integration resume rides transient caller prose, such as "open the PR", rather than a code-owned
      directive, so a resumed session reconstructs where integration stopped.

    - _Approach:_ make the directive code-owned and storage-agnostic rather than arbitrary caller prose, derive precise
      continuation from live PR and worktree state, and keep `PR URL` and `Completed` as archive-time durable facts.
      Coordinate agenda-derived precision with the session-init agenda; do not mint a second PR-open lifecycle verb by
      default.

    - _Interim:_ a standalone workflow Errand was proposed to replace the transient prose with a stable "resume from the
      first incomplete observable integration step" pointer; no such pointer is in the shipped workflows (checked
      2026-10-05).

    - _Captured during:_ PR #217 review, 2026-07-10; routed to `operational-state-docs`, then to `storage-seam`
      (2026-09-30); re-routed out of `storage-seam` at its draft consolidation, 2026-10-05, as procedure composition
      rather than storage.

### `[ ]` **Dispatch published remedy actions instead of reducing them to prompt text**
- _Created:_ `2026-08-10`
- _Id:_ `62fab4aa`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: composable-workflows`), housekeep drain (2026-08-10).
- _Concern:_ session-init publishes structured remedies such as `argv: ["arc", "base", "sync", "--json"]`, but
  `ChannelRecommendation` drops the executable half and workflow prose hardcodes a different command. Carry an
  optional typed action through the recommendation/envelope contract and dispatch it as a compiled step instance.
- _Boundary:_ the unsafe base-sync substitution was already removed; this entry owns the general typed-dispatch
  precedent and should compose with the session-agenda design rather than mint a one-channel exception.

### `[ ]` **Make focused start recon consume the concrete start preflight**
- _Created:_ `2026-08-10`
- _Id:_ `ea583ce8`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: composable-workflows`), housekeep drain (2026-08-10).
- _Concern:_ `arc-session --start <slug>` can report ready while `arc start <slug>` refuses, because recon does not
  consume the mutation path's source, artifact-tuple, destination, branch, and worktree preflight.
- _Approach:_ compile `start=<slug>` from the same pinned, presentation-free preflight used by the concrete command;
  consume `stub-mint-to-launch`'s shared start core if it lands first and keep judgmental capacity advice in prose.

### `[ ]` **Bound session-init read groups by aggregate tool-output budget**
- _Created:_ `2026-07-27`
- _Id:_ `d0dd680d`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: composable-workflows`), housekeep drain
  (2026-07-27); captured during `review-checkout-lifecycle` planning while running `arc-session`.
- _Concern:_ session-init's prescriptive parallel context load issued nine required reads in one tool message;
  the combined result (~21,400 tokens) exceeded the harness result cap, so required rule content was silently
  truncated even though every individual read succeeded. A second cap surface beside the draft's existing
  observation that `session-init.md` itself exceeds common single-read limits.
- _Fold-in:_ make bounded aggregate output part of D3's `read` / `parallel-group` contract. The compiler should
  partition required reads into ordered parallel groups whose estimated or declared aggregate size stays below
  the execution surface's result budget, and define a deterministic continuation when a result reports
  truncation. Keep membership and document depth orthogonal (`analysis-load-set-scoping`,
  `strategy-knowledge-evolution` Principle 8, `strategy-procedure-evolution` Principle 1). Fold into existing
  session-init growth evidence and the worked agenda's planned `parallel-group` data rather than opening another
  mechanism. `instruction-optimization` consumes the D3 mechanism; `loadset-composition` owns membership, not
  batching.

### `[ ]` **Replace residual activation cleanup mechanics with an owning lifecycle verb**
- _Created:_ `2026-07-21`
- _Id:_ `d2c519c5`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-07-21); captured during the
  `cli-layout-resolver` audit-packet reconciliation.
- _Concern:_ activation still narrates a guarded `git rm` for residual draft cleanup, with matching strategy prose.
  This is deterministic lifecycle behavior, while a layout-specific Git adapter would duplicate the existing
  executor contract without owning the operation.
- _Approach:_ select or add the code-tier lifecycle verb that owns residual draft retirement, replace the workflow
  mechanic with that verb, and update the strategy in the same change. Preserve the guarded no-op and keep Git
  execution behind the established executor seam.

### `[ ]` **Split session-adjacent supplemental workflows from installation operations**
- _Created:_ `2026-07-20`
- _Id:_ `29af090a`

- _Routed from:_ evacuated `ATOMIC-INBOX`, housekeep drain (2026-07-20).
- _Concern:_ `system/workflows/arc/supplemental/` mixes session-adjacent helpers with framework installation and
  maintenance operations. The draft already owns the concrete workflow-directory and compiled-procedure model, so
  moving files independently would pre-empt its taxonomy.
- _Approach:_ settle the session-adjacent versus installation-level boundary here, including `add-agent`,
  `integrate-external-content`, `verify-arc-integrity`, and any future mode-switch operation; then carry the chosen
  directory move and reference cascade as implementation of that model.

### `[ ]` **Record the engine-owned control-flow asymptote — as orientation, not intent**
- _Created:_ `2026-07-18`
- _Id:_ `a0f059e1`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: composable-workflows`), housekeep drain (2026-07-18);
  captured during the architecture-direction discussion (2026-07-16); framing sharpened at drain.
- _Concern:_ D3's agenda compiler still leaves the _agent_ executing control flow — the CLI emits a step list, the
  agent self-drives. The logical conclusion of the model, if ever taken that far, is engine-owned control flow: a
  resident `arc` process (realistically an MCP server exposing `next_step()` / `report_result()`) owning
  sequencing, state, and interlock enforcement, delegating only judgment leaves to the agent — fully typed inside,
  interlocks mechanically unbypassable. Costs: harness MCP dependence, a resident process, partial loss of the
  transparent-markdown customization property. The agenda compiler is ~80% of the way there.
- _Framing (explicit, per the drain):_ this is an **academic** asymptote, not a plan — record it in § Open
  questions as the model's logical endpoint for orientation, **not** as roadmap intent: unscheduled, unplanned,
  and quite possibly never pursued. Its practical content is the guard it implies, worth stating outright: markup
  the agent interprets never grows control flow — deterministic semantics belong in the engine (the step
  vocabulary staying small and closed is this discipline holding).

### `[ ]` **Update the session-init growth evidence and consume the interim schema extraction**
- _Created:_ `2026-07-15`
- _Id:_ `f7bf2aed`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-07-15); captured during FP wave-3 session-init.
- _Evidence:_ `session-init.md` has grown to roughly 1,023 lines and 29.5k metered tokens, up 113 lines in 13 days,
  and now exceeds common single-read caps. The dense Step 1 slot table remains the clearest early extraction seam.
- _Fold-in:_ update D3's growth-rate motivation with the measurement. The companion schema-table extraction
  errand executes ahead of this WU; consume its out-of-band reference as the seed for D1's eventual
  generated-from-types envelope schema rather than reconstructing the table.

### `[ ]` **Consume `adversarial-review`'s method invocation-contract prototype**
- _Created:_ `2026-07-03`
- _Id:_ `b6c6d455`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: composable-workflows`), housekeep drain (2026-07-03);
  captured during `adversarial-review` design.
- _Concern:_ `adversarial-review` has produced the first rich method-as-function prototype: valid-YAML contract
  blocks, callsite YAML whose single top-level key is the method name, return-schema fields, and a rendered
  control-point grammar that keeps alert type separate from method identity.
- _Fold-in:_ use the prototype as evidence for D1/D2's resolver and visibility model. Decide which parts belong
  in `strategy-workflow-authoring`'s marker inventory, and keep the extension fire-point `#name` marker reserved
  for extensions rather than generic callsites.

### `[ ]` **Review coupling-audit finding: procedure surface moves**
- _Created:_ `2026-07-18`
- _Id:_ `56a1ad4e`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: composable-workflows`), housekeep drain (2026-07-18);
  captured during `coupling-blast-radius-audit` Task 6.2, 2026-07-18.
- _Concern:_ the compiled-procedure target moves eight workflow, method, extension, load-set, and binding-time
  surfaces spanning both abstraction quadrants.
- _Approach:_ at grooming, use the per-class ranks to separate substrate-owned abstractions from low-fan-out
  changes that should move with the workflow compiler.
- _Packet:_ `packet-3806e82ced300db6ee9c2ba6`; content digest
  `9c95faa81302723b83d2ad81fb0347ddeca5b04bc42f0c7a2e3352cee472f64e`.
- _Evidence:_ `arc-extensions-key`, `arc-methods-key`, `extension-root`, `load-set-name`, `method-root`,
  `recommended-text-family`, `template-suffix`, and `workflow-root`; corresponding `scan-result.json#class-*`
  anchors.

### `[ ]` **Demote frontmatter-declared methods from eager preload to validated fire-site triggers**
- _Created:_ `2026-07-26`
- _Id:_ `1da2c0d5`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-07-26).

- _Observation:_ `strategy-workflow-authoring.md` § Author-side Declaration Rule makes the frontmatter declaration
  the load contract — agents load every declared method when they read the workflow, and body-level "see X"
  pointers explicitly "do not constitute the trigger". The eager fan-out is large and mostly unfired: `create-spec`
  pulls 8,036 words of method against a 2,659-word body (3.0×), `draft-design` 7,486 against 2,197 (3.4×),
  `generate-tasks` 6,301 against 4,100, `integrate-work-unit` 5,779 against 4,068. The method corpus is 17,121
  words across 25 files, so a single planning session traversing draft → spec → tasks preloads roughly 22k words
  of it.

- _Approach:_ the rule was chosen for **enforceability**, not recognition reliability — frontmatter is
  mechanically validated (pre-commit resolves declared names; framework CI audits corpus coverage) while a prose
  pointer is not. That gap is already closed for extensions: the `· #name` fire-point marker is validated by
  `point-scanner.ts` CHECK 16 against `system/extensions/<name>.md`. Extending the same marker to methods turns
  `arc.methods` from a preload list into a manifest of what a workflow _may_ load, each fire-site a validated
  trigger — the L4 "gated fragment pointers" shape. Cross-check against `loadset-composition`'s
  recognition-reliability data: explicit in-workflow triggers fire at 85–95%, near-T1.

- _Scope:_ corpus-wide — every workflow carrying declared methods, plus the authoring strategy, the hook, and the
  coverage audit's contract. Deliberately held back from the `recovery-read-contract` errand, which scoped its
  override to the recovery load only rather than touching the general rule.

- _Captured during:_ the `recovery-read-contract` errand (2026-07-23), grooming `recovery-load-scoping`.

### `[ ]` **Stable anchors have a second consumer: runtime range addressing, which needs spans not points**
- _Created:_ `2026-07-26`
- _Id:_ `21b0c5e2`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-07-26).

- _Observation:_ D2 § Stable anchors currently justifies the anchor system on cross-file-citation hygiene alone
  (~23 `Step N` refs in `session-init`, ~19 in `generate-tasks`, stale extension-doc refs) and leaves the form
  open between the freed `#name`, a new sigil, and the `§ SectionName` convention. `recovery-load-scoping`'s
  depth axis is an independent second consumer — reading a workflow from its resumed position forward — and it
  adds a requirement citation does not imply: **an anchor must delimit a span (this anchor to the next), not
  merely mark a point.** Two unrelated consumers is a materially stronger justification for the deliverable than
  one.

- _Approach:_ recorded lean from the 2026-07-23 grooming — `§ SectionName` (which D2 already calls "likely
  lowest-friction") paired with **authoring guardrails**, not convention alone: once a heading is addressable at
  runtime it is load-bearing, and nothing tells an author that today. `recovery-load-scoping` ships an interim
  point-scanner resolves-check over a CLI-side mapping, which is the guardrail shape in miniature and retargets
  when structural anchors land.

- _Scope note:_ that WU deliberately does **not** mint a frontmatter section-declaration or edit
  `strategy-workflow-authoring.md`, to avoid setting a declaration-family precedent D1 is chartered to unify — a
  read-mode is an enum CW expects to grow, the declaration family is a schema CW expects to unify. It will hand
  back the concrete shape its CLI-side mapping would have needed, as D1 input.

- _Captured during:_ `recovery-load-scoping` grooming (2026-07-23).

### `[ ]` **Read `analysis-load-set-scoping` before settling fragment granularity and the session-init rewire**
- _Created:_ `2026-07-26`
- _Id:_ `577d020f`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-07-26).

- _Observation:_ A retired planning investigation (`recovery-load-scoping`, 2026-07-24) grounded the depth axis
  against real workflow source and left its evidence in
  `.arc/reference/supplemental/analysis/analysis-load-set-scoping.md`. Three things in it bear directly on CW:

    1. **The granularity question resolves toward fragments.** CW frames per-arm files vs anchored sections
       loaded by range as open alternatives. Making range addressing safe on a monolith requires a per-position
       always-read table **plus** a backward-reference checker — machinery whose only job is recovering
       structure the source never declared. Grounded in four findings against `integrate-work-unit.md`
       (§ 13 back-references Phase 1; the mandatory re-entry guard is filed under Phase 1 Step 1; the
       "everything above the first phase heading" rule misses both) and `process-task-loop.md` (no positional
       structure at all, so the depth axis never applied to it). Measured yield if built anyway: 9% at the
       position that motivated the work, 35% at best.
    2. **Runtime addressing adds a requirement citation does not imply.** CW D2 justifies anchors on
       cross-file-citation hygiene. Any runtime read needs an anchor to delimit a **span** (this anchor to the
       next), not merely mark a point.
    3. **The `partial-strategic` precedent is routinely miscited.** It is not "ranges work on monoliths" — task
       lists were built to a structural contract (`strategy-task-list-formatting.md`, `template-tasks.md`, a
       pre-save checklist), and ranges work on them because of that.

- _Second, separable item — the Step 3 rewire has an unowned interaction._ CW records the `session-init` Step 3
  rewire (replacing the inline enumeration with a loop over `loadSet` entries) as its own first-consumer
  deliverable. Today init reads a hand-written enumeration, which is what makes init and recovery structurally
  different consumers; the rewire removes that difference. Any per-position read policy that lands at recovery
  first is silently upgraded when it does — at recovery a demotion means _do not re-read_, at init it means
  _this session never reads this at all_, a strictly stronger claim. If a policy of that shape exists when the
  rewire lands, it needs either an explicit init-side carve-out or a re-derived basis. The analysis doc's
  § Recovery is a second consumer, and it is not init has the three verified differences.

- _Captured during:_ `recovery-load-scoping` retirement (2026-07-24). The analysis doc is the record-of-record;
  this capture is the pointer.

### `[ ]` **Widen the procedural-prose problem statement to the second cost function**
- _Created:_ `2026-07-26`
- _Id:_ `972d7be4`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-07-26).

- _Observation:_ the draft frames the disease exclusively as always-read cost — carry-and-skip conditionals,
  "a typical session acts on a small fraction of what it reads," growth-rate O(1) per new surface, session-init's
  31k tokens. That is one cost function. `integrate-work-unit` Step 13 exhibits a second one with the same root
  (prose doing machine work) and a different economics: ~125 lines of machine-decidable sequencing over typed CLI
  output, where nothing is carried-and-skipped — the workflow loads only when integrating, and every line applies
  when it does. Its cost is reliability under a stochastic interpreter, paid _only_ by the sessions that run it,
  and it worsens as prose accretes because prose constraints do not compose. Framed only in load terms, this
  instance scores as healthy.

- _Approach:_ generalize the problem statement to two cost functions over one root — load cost (paid by
  non-firing sessions, the current framing) and execution-fidelity cost (paid by firing sessions). They imply
  different remedies: load cost wants the fragment/agenda mechanism (D2/D3), fidelity cost wants relocation to a
  CLI verb under `procedure-evolution` P1. The § Open questions **structural budget** item is the concrete place
  this bites: framed as "line cap vs token-estimate cap," it measures only load and would rate Step 13 fine.
  A fidelity-sensitive budget wants a different metric — imperative or branch density per step, not size.

- _Related:_ D2 already names the remedy shape for the fidelity case — `lifecycle-state-machine`'s relocation
  mutator bundle as "implemented code-tier — mechanics → CLI is literally a fixed public method in code," and the
  buffer table's thin CLI post-merge teardown. The taxonomy cell exists; the problem statement does not yet
  motivate reaching for it.

- _Captured during:_ `review-protocol-alignment` grooming, 2026-07-26 — surfaced while scoping its concern 9
  (interlock surface proportionality), which takes `integrate-work-unit` as an integration-only P1 dogfood.
  That concern deliberately stays inside the extract-determinism boundary and does not restructure the workflow,
  so it does not trip this WU's "before any at-scale touch of the inline-gated lifecycle workflows" graduation
  trigger.

### `[ ]` **Load release-wrapper mechanics from a conditional fragment**
- _Created:_ `2026-07-30`
- _Id:_ `b06d4c95`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: composable-workflows`), housekeep drain
  (2026-07-30); captured during `judgment-authority-model` Task 3.6.e.
- _Concern:_ always-loaded commit-control rules carry the wrapper gate/release model and class-tag routing even
  when `arc.releaseOptedIn` is false, the project default. The release-wrapper strategy cannot own the runtime
  mechanics because its trigger fires on the adoption decision rather than at workflow fire sites.
- _Fold-in:_ use a fragment selected by the enabling config so wrapper mechanics are present when enabled and
  absent otherwise. Treat this as a binding-time example for the conditional-fragment substrate, not a strategy
  demotion.

### `[ ]` **Re-run rule classification when the agenda compiler mechanizes a guarantee**
- _Created:_ `2026-07-30`
- _Id:_ `0ff828b3`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: composable-workflows`), housekeep drain
  (2026-07-30); captured during `judgment-authority-model` Task 4.6.d.
- _Concern:_ typed `offer` and `render` steps can mechanically guarantee behavior currently protected by
  `[invariant]` prose. Carrying the marker forward after compilation would be wrong: the mechanism supplies the
  discharging fact and changes the rule to a default.
- _Fold-in:_ when a step guarantee replaces procedural enforcement, re-run classification rather than migrating
  the marker. Use `session-init/probe-envelope.md`'s force sentences as the concrete D3 case, then decide whether
  the compiler needs a standing reclassification obligation for any prose-to-mechanism transition.

### `[ ]` **Lift the envelope-schema reference onto `arc schema get`**
- _Shapes:_ `` its "Envelope schema generation" lean (pilot the shape here, lift to `schema-introspection-layer`). ``
- _Created:_ `2026-10-09`
- _Id:_ `732f7153`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-09).


- _Observation:_ `schema-introspection-layer` ships `arc schema get <id>`: JSON Schema projected from the registered
  Zod schema, one self-contained document per contract, with its registry version and posture. A schema registered in
  `createProductionSchemaRegistry()` publishes with no further mechanism, so the generated-from-types reference this
  draft wants needs only the registration and a pointer to `arc schema get`.

- _Captured during:_ `schema-introspection-layer` draft close, 2026-10-07.

### `[ ]` **Co-design D3's `render` and `offer` step arguments with `cli-output-contract`'s result types**
- _Shapes:_ `D3, the session-agenda compiler — § Open questions, "Agenda schema residuals": the remaining per-step`
- _Created:_ `2026-10-24`
- _Id:_ `85c63a55`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-24).

  argument schemas (`render` / `note` surfaces, `offer`).

- _Observation:_ `cli-output-contract` (draft at `maturing`, commit `87ed54c11`) settled that every command's
  machine-mode result carries an Owner-facing part: a precomposed `report` and an optional `offer` — text plus a choice
  set marked enforced or anticipated — designed to lift into D3's `render` and `offer` steps without translation, with
  the recommendation left to the agent. The schemas are D3's own open residual, so neither work unit settles them alone.

- _Approach:_ co-design the `report` and `offer` schemas and D3's `render` and `offer` arguments as one type set in the
  shared schema kernel after the storage cutover, with `loadset-composition` for where the relay rule lives.
  `cli-output-contract` is held in place for it (`RELEASE-GATES` § Holds). A shared seam, not types to adopt.

- _Captured during:_ `cli-output-contract` draft-design, 2026-10-20.

### `[ ]` **Keep install class in the claims table when methods gain an override policy**
- _Shapes:_ `` D2's `override-policy: overridable | fixed` method property. ``
- _Created:_ `2026-10-24`
- _Id:_ `c92d2d63`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-24).


- _Observation:_ `adopter-install-authority` makes one claims table in `init-recipe.json` the authority for each shipped
  file's install class (`draft-adopter-install-authority.md` D1). An overridable method installs Configurable, so a
  project's override survives `arc update`; a Framework file is overwritten wholesale. Its coverage check refuses a file
  that declares an override contract (`override-active`) under a claim other than Configurable, and checks nothing in
  the other direction.

- _Approach:_ a fixed method lands with its own Framework claim and without its override contract; `override-policy`
  must not become a second class authority. On `arc update`, that unit's reclassification guard (D8) holds the method as
  Configurable in any project that edited its override, and taking it over needs an install migration. If class should
  derive from `override-policy` instead, move that derivation into the claims resolver, so one place still answers.

- _Captured during:_ `adopter-install-authority` draft-design close, 2026-10-23.

### `[ ]` **Fire the execution-entry delivery inspection on the state it reads, not once per leaf task**
- _WU_Target:_ `composable-workflows`
- _Created:_ `2026-09-19`
- _Id:_ `a6d417c0`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-09-19).


- _Observation:_ `process-task-loop.md` § Task Implementation opens with an unconditional
  `arc delivery entry inspect`, worded "Before implementing the current task", so it fires once per leaf task for
  the whole life of a work unit. Its answer is a function of the delivery records bound to that work unit, and
  those move only at delivery-lifecycle boundaries — between two adjacent leaf tasks no operation can move them,
  so the re-read cannot return a different arm. The cost is not wall time (~0.54s per call) but a tool round-trip
  and an identical `not-applicable` payload per task in the transcript, plus the dense seven-arm dispatch
  paragraph an executing session re-reads at each task entry for a branch that never fires outside a delivery
  work unit.

- _Counter-weight to preserve:_ the check is fail-closed by design. Correction routing is exactly what an agent
  must not be the judge of skipping, so the answer is not to gate it on whether a plan looks present — a derived
  precondition goes stale precisely when correction matters. The open question is whether a firing condition
  exists that is both sound and not per-task: loop entry plus re-entry after any operation that could bind or
  advance delivery state, or a probe-carried fact resolved once per session with an explicit invalidation
  trigger.

- _Approach:_ treat it as a firing-condition question rather than frequency tuning — what state can change
  between two fires, and is that change observable more cheaply and more soundly than the check itself. If it is
  not, record that and keep the per-task cadence with its rationale stated, so the next reader does not reopen it.

- _Files:_ `.arc/system/workflows/arc/process-task-loop.md` § Task Implementation, and its package-source mirror.

- _Observation:_ load-bearing infra and a design fork, so it wants the reviewed lane rather than a sweep — which
  is also why it files as a work unit rather than an errand.

- _Captured during:_ `delivery-post-landing-conflict-recovery` Phase 7, where every task's inspection returns
  `not-applicable` because the work unit carries no Delivery Plan, 2026-09-18.

### `[ ]` **Re-plan composable-workflows' fixtures against the storage contract**
- _Created:_ `2026-09-30`
- _Id:_ `ba1caf95`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: composable-workflows`), housekeep drain (2026-09-30); captured
  during `storage-contract` draft close, 2026-09-30.
- _Observation:_ The plan's fixtures assume the notes channel — `arc user pull` and notes-only pull offers — and a
  grooming relocate for `--plan`. Under ADR-035 and `storage-contract`, notes retire at the cutover and user sync moves
  onto the store with explicit fetching (C5), and grooming writes the store rather than a committable grooming branch,
  since the planning-grooming lane is removed at the cutover.
- _Approach:_ At next planning, re-derive the fixtures from the post-cutover session-init envelope (the slots
  `storage-seam` rebuilds) rather than today's notes and relocate shapes.

### `[ ]` **Consider a uniform method interface for who runs a check and where it runs**
- _WU_Target:_ `composable-workflows`
- _Created:_ `2026-10-03`
- _Id:_ `3cc7cf9e`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-03).


- _Observation:_ ARC methods already split in two without saying so. **Procedures** are run by the primary:
  `adversarial-review` delegates to a fresh evaluator and holds primary-side inputs, such as `pass-cap`, that are
  never serialized to it. **Checks** are rubric content that runs either in the primary's own context or handed to
  a fresh evaluator as a procedure's rubric: `spec-review`, `task-audit`, `design-audit`,
  `assess-design-proportionality`, and `grounded-planning-review`'s new `source-grounding`. The method is never
  passed to the evaluator; the rubric is. So independence is a property of where a check runs, not of the check.
  `source-grounding`'s report carries a `runner` label (`author` / `independent`) in its verdict, set by the running
  agent — `independent` only when it was started without the author's context — rather than taken as an input.

- _Approach:_ not pre-decided. Consider whether the generalized method interface should name the
  procedure/check distinction and the primary-side versus serialized inputs, and whether every findings report
  should carry one standard execution-context label. Today only `source-grounding` needs the label, since it is the
  one report where an author run could be read as independent evidence.

- _Captured during:_ `grounded-planning-review` create-spec, 2026-10-02 (Owner question on the `runner` design).

### `[ ]` **Drop extension declarations and choose independent fire-point validation**
- _Shapes:_ `D1 declaration family; D2 private visibility and stable anchors; inbound method fire-site validation.`
- _Created:_ `2026-10-15`
- _Id:_ `c45189fe`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: composable-workflows`), housekeep drain (2026-10-15).


- _Observation:_ Retirement removes arc.extensions, point-scanner, orphan detection, and extension-point validation.
  The #name marker becomes unreserved. D1’s declared-and-validated extension entries and D2’s point-scanner-enforced
  visibility lose their substrate.

- _Approach:_ Choose the method/fragment/anchor grammar and validator independently. Recover the old scanner from the
  retirement ADR’s pre-removal revision only if useful; remove any assumption that extending it or preserving
  extension-reserved markers is required.

- _Captured during:_ `retire-extension-points` draft close, 2026-10-13.

### `[ ]` **Take review's operations as worked instances of the procedure library and the procedure/check split**
- _Shapes:_ `D2 procedure library and stable anchors: consume review methods as worked procedure/check instances`
- _Created:_ `2026-10-19`
- _Id:_ `51ba645d`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-19).

- _Observation:_ `review-coverage-cadence` D10 lands three review-type methods — `planning-review`, `code-review`,
  `verification-review` — that lifecycle workflows call in one line each, written in `adversarial-review`'s contract
  shape. It separates sites (lifecycle workflows), review-type methods (procedures the primary runs), and checks (rubric
  content that runs in the author's context or goes to an independent evaluator), and narrows `validate-criteria` to a
  check. It avoids "operation" for the layer, since the code sites already use it for stored CLI operations.
  `code-review` is shared procedures with a thin dispatch per site, because each site's CLI command owns the sequence.
  Sites cite its sections by a reference link carrying the heading's fragment, which `lint:arc:links` checks at commit,
  and each section opens with a one-line signature and reads on its own, so a section read as a span is complete.

- _Approach:_ when grooming D2 and the uniform-interface entry, consume these as the first worked instances rather than
  re-deriving review's split; check whether the procedure/check distinction they use generalizes as stated.

- _Captured during:_ `review-coverage-cadence` draft-design, 2026-10-16.

### `[ ]` **Record in `composable-workflows`' draft that the agenda compiler's session-init application moved to `session-init-agenda`**
- _Shapes:_ `` D3 (its first consumer, the `session-init` Step 3 rewire), § Worked example, § Scope Estimate, and ``
- _Created:_ `2026-10-31`
- _Id:_ `3ec9763c`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-31).

  `cohort-agent-context-optimization.md` § Sequencing.

- _Observation:_ the Owner moved the session-init overhaul into Gate B (`RELEASE-GATES.md`, 2026-10-30) and carved it
  as its own work unit, `session-init-agenda`, started 2026-10-31 with `arc start --new` and now in draft-design. It
  applies D3 to session-init with `loadset-composition`'s always-loaded trims, plus whatever minimum of D2's fragment
  resolver session-init's arms need; the general substrate (D1 and D2) stays here and follows the deadline. This draft
  still claims D3's first consumer and the session-init rewire as its own deliverable, and the cohort document names
  D3 as what the siblings consume, so two drafts hold one design.

- _Approach:_ record that D3's session-init application, its first consumer and the worked example's fixtures belong
  to `session-init-agenda`; keep D3's general compiler contract here, or move it too, by what that unit's spec
  settles; amend § Scope Estimate and the cohort's § Sequencing to match. Of the inbound items on session-init (the
  read-group budget, the growth evidence, `analysis-load-set-scoping`, the envelope-schema reference, the
  release-wrapper fragment, the `render` and `offer` co-design, fixtures against the storage contract), move those the
  new unit takes. Read `session-init-agenda`'s specification for what it took.

- _Captured during:_ PM sequencing of the session-init start, 2026-10-31.

### `[ ]` **Give the landing ceremony its steps as resolved invocations, not prose to rediscover**
- _Shapes:_ `§ D3 "The session-agenda compiler".`
- _Created:_ `2026-11-10`
- _Id:_ `5d2a8965`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).


- _Observation:_ from the Owner's accepted stop to an open pull request, `seam-delivery-review`'s landing (2026-11-02,
  Codex, 45 minutes) ran 12 distinct ARC verbs and about 40 tool calls whose commands took under a minute in total;
  the rest was reasoning between steps. It made six `--help` calls and read about 700 lines of
  `integrate-work-unit.md` and `pull-request-format` in chunks, rediscovering invocations after its 18th compaction.

- _Approach:_ have each step's typed result name the next step as an exact invocation with its input, so the agent
  supplies only judgment content and approvals; fold deterministic chains into one verb where nothing between them
  needs a judgment. Measure a landing's calls and wall time before and after.

- _Evidence:_ the timeline of `seam-delivery-review`'s 2026-11-02 landing, kept outside the repository.

- _Captured during:_ `project-manager.ARC`, a process review of `seam-delivery-review`'s landing, 2026-11-02.

### `[ ]` **Let commands carry the task close and the session-start steps (guidance audit)**
- _Created:_ `2026-12-08`
- _Id:_ `053c1963`

- _Observation:_ The audit classed the five most-run workflows outside review by section (`session-init`,
  `session-recover`, `session-handoff`, `process-task-loop`, `run-errand`; 138.5 KB at `3803f2b580`). 63% is steps a
  session carries out by hand that a command could perform or print. Two parts belong here:
  - **Closing a task, `process-task-loop` item 5 and § Crash Recovery, 5.2 KB.** Deferrals, state-only closes, the
    commit that closes its tasks, capture of earlier commits, the save, and then a check that the save stored the edit
    ("A successful save can still leave a file's edit unstored"). In 56 transcripts `arc release commit` ran 1,671
    times in 38 sessions and `arc save` 594 times in 23.
  - **Starting a session, `session-init` L23–104, 6.7 KB.** The workflow is an interpreter for the compiled agenda:
    it builds the invocation, runs each `exec` step's fixed arguments, recompiles and carries answers.
    `arc agenda session-init` ran in 52 sessions.

- _Approach:_ one closing command that commits, closes the tasks it carries, saves and confirms the edit is stored,
  with a recovery scan as its own command. The agenda's `exec` steps are commands with fixed arguments, so the CLI can
  run them and return the next step that needs the session.

- _Captured during:_ the guidance audit (`audit.ARC`, 2026-12-08), an investigation that changes no file.

### `[ ]` **Recovery loads the current step of a workflow, not the whole file (guidance audit)**
- _Created:_ `2026-12-08`
- _Id:_ `94392eb4`

- _Observation:_ After a compaction, the recovery load set names the state-selected workflow with read mode `full`,
  so the session re-reads the whole file to resume one step. The files are large (at `2318da7624`):
  `integrate-work-unit` 51.6 KB, `run-errand` 44.9 KB, `generate-tasks` 43.2 KB, `process-task-loop` 33.3 KB. In 56
  Claude Code transcripts with 542 compactions, `process-task-loop` was read 129 times in 21 sessions (100 whole),
  `prepare-work-unit` 98 times in 18 (53 whole), `generate-tasks` 93 times in 18 (68 whole). `run-errand` was read
  410 times in 16 sessions and only 19 whole: sessions already work from it by line range. Beside the always-loaded
  rules (53 KB shipped) this is the other large part of each reload.
  - The load set already has a section read mode: `partial-section` reads one heading's section, and it is used for
    `QUICK-REFERENCE`.
  - Three of these files are also too large to arrive whole from one Codex read (about 39 KB).
- _Approach:_ where the CLI can derive the step (the task cursor for the task loop, the typed delivery or
  integration state for the later phases), the load set names that step's section instead of the file. That needs
  each step to stand alone under its own heading, with any shared rules in a short preamble the section read
  includes. Where the step cannot be derived, keep `full`.
- _Captured during:_ the guidance audit (`audit.ARC`, 2026-12-08), at the Owner's direction. Entry `82f78cd9` in
  `handoff-optimization`'s inbound list carries the reload measurements.

### `[ ]` **Sort workflow procedure by what each step is for before moving it to the CLI (guidance audit)**
- _Created:_ `2026-12-08`
- _Id:_ `b3b27247`

- _Observation:_ The guidance audit classed 87.1 KB of the five most-run workflows' 138 KB (63%) as procedure a
  command could own (entry `053c1963` in this list). That classing assumed every step is worth keeping in some form.
  Two later inputs say the steps are not all one kind:
  - Anthropic's post "Unhobbling agent harnesses" (2026-12-08, claude.dev/blog/unhobbling-agent-harnesses) and the
    audit guide shipped with it say to prescribe steps only where their order or completeness matters, to keep exact
    scripts for fragile operations, and otherwise to give the goal, the reasons and the completion criteria. Its
    evidence is a toy benchmark on one Claude model, with accuracy near 100% in every arm, so it shows what added
    structure costs and not that removing structure is safe. It does not cover other vendors' models.
  - The Owner's position (2026-12-08): fixed steps also make the process repeatable, something a person can audit,
    improve and hold as a mental map, and they pull different models toward the same behavior. The post's test
    leaves all of that out, and ARC ships to more than one model and harness.
- _Approach:_ before any step moves or goes, record which of these it is:
  - **State or check integrity:** its order or completeness matters to ARC state, to Git, or to a check's result.
    The CLI performs it or refuses when it is skipped.
  - **Process map:** a phase boundary, an artifact the step produces, an approval stop, or a point a person audits.
    It stays a named step, short, saying what it produces and why. This is the part a reader uses as the map.
  - **Technique:** how to do the work inside a step. Replace it with the goal, the reason and the completion
    criteria, and only on evidence from the evaluation harness.
  The audit did not make this split, so the three sizes are unknown. Whether fixed steps narrow the difference
  between models is a claim to measure (entry routed the same day to `workflow-eval-harness`), not to assume in
  either direction.
- _Captured during:_ the guidance audit (`audit.ARC`, 2026-12-08), at the Owner's direction.

