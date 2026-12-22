# Inbound

## Inbound

### `[ ]` **Ground delegation choices in verification-cost economics**
- _Created:_ `2026-07-19`
- _Id:_ `133b876c`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: execution-delegation-doctrine`), housekeep drain
  (2026-07-19); captured from the `commit-message-ergonomics` delegation field test.
- _Concern:_ worker token savings are structural only when checking the result is cheaper than producing it.
  Full re-derivation makes small, settled, verification-symmetric work a wash; delegation still earns its keep
  there for context conservation or fresh-context independence, not cost.
- _Approach:_ distinguish verification-asymmetric, beyond-one-context, and parallel wall-clock regimes; make the
  primary-owned-test / worker-implements-to-green split the main cost lever; graduate verification from gates +
  primary-owned tests + skim up to full hand-trace only when no cheap checkable contract exists; and separate
  cost-motivated delegation from context-conservation. Integrate beside the model-tier-routing and field-evidence
  entries rather than treating it as a separate doctrine axis.

### `[ ]` **Fold delegation-log field findings into the doctrine**
- _Created:_ `2026-07-18`
- _Id:_ `025cbcf3`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: execution-delegation-doctrine`), housekeep drain
  (2026-07-18); captured at the delegation-log evidence review (2026-07-16). Raw evidence:
  `.claude/agents/delegation-log.md` (gitignored pointer).
- _Concern:_ five logged runs (2026-07-16) validate the core split — stop-and-report worked end-to-end on the
  `harden-concurrent-init` dispatch (pre-edit stop on a structural conflict the dispatch missed, one round trip,
  clean second run, exemplary boundary behavior) — and sharpen the design six ways: (1) **bilateral
  fit-checking** — the worker-side dispatch-completeness gate caught what the primary's rubric read missed;
  promote it from profile prose into the doctrine (primary asserts the four-flow rubric at dispatch; worker
  verifies completeness before editing). (2) **The per-dispatch contract is a first-class deliverable** beside the
  profile slice: exact current loci (81k-token clean run with them, 527k package-wide search without), how the
  affected test harness exercises the touched surface (virtual vs. real fs), non-goals, gates, stop conditions,
  and an output-brevity expectation for read work. (3) **Role taxonomy keys on contract shape, not capability** —
  two runs were read-only consult/derivation work executed through the worker's zero-design contract at high tier;
  the shape set is edit-bearing zero-judgment worker / read-only consult / parity peer, and the open-set-of-
  profiles extension should name it. (4) **The explicit-activation invariant needs a per-harness carrier** — both
  consult reaches were _unprompted_ on Codex (profiles carry no instructions; a subprocess call has no spawn
  salience); prose discipline without a generated carrier does not bind, and profile-set completeness is a
  steering surface — a missing right-shaped profile produces off-label reaching, not abstinence. Interim
  WORKING-MEMORY carrier in place. (5) **Floors must not assume per-spawn harness sandboxing** — three Codex runs
  resolved `disabled`/`danger-full-access` despite requesting `workspace-write`; the behavioral contract plus
  primary diff-verification is the effective boundary, and adapters should verify and log resolved sandbox per
  spawn. (6) **Economics remain open pending normalization** — raw token counts are not cost; the log now records
  a cost basis. Qualitative shape: margin lives in bulk-mechanical work with precise dispatches; verification was
  real-review in all five first-instance runs, consistent with delegate-the-Nth-never-the-1st.
- _Fold-in:_ integrate at the same grooming pass as the model-tier-routing entry below; the log carries the raw
  evidence.

### `[ ]` **Errand-runner delegation profile — preconditions from the FP batch-shape decision**
- _Created:_ `2026-07-18`
- _Id:_ `57ef1eed`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: execution-delegation-doctrine`), housekeep drain
  (2026-07-18); captured at FP Task 5.3 weigh-in (2026-07-17). Decision record: `notes-finalize-parallelism.md`
  § Wave-3 seam-audit decisions.
- _Concern:_ FP demoted the orchestrated errand drain (primary dispatches errand executions to subagents on
  isolated branches) to a preconditioned escalation rather than building it: feasibility is demonstrated
  (delegated errand PR #275) but the fit is structurally poor today. Three preconditions are this WU's to own:
  (1) **eligibility** — much errand work fails arc-worker's fully-specified / zero-design bar by design (errands
  sit below spec-worthiness, not below judgment), so a distinct errand-scoped runner profile with its own
  governing contract is required, not the worker profile off-label; (2) **non-interactive gate handling** — a
  dispatched errand increment must surface its approval gate without an interactive session; (3) **observability
  parity** — an errand's deliverable ≈ the subagent's scope, so all feedback crosses the primary as a relay hop,
  and subagent interaction affordances are harness-variant (cf. the Codex carrier gap in the sibling entry above).
- _Fold-in:_ same grooming pass as the delegation-log entry — the errand-runner profile joins the role-taxonomy
  shape set (edit-bearing worker / read-only consult / parity peer) as the errand-scoped contract.

### `[ ]` **Extend the delegation doctrine with model-tier routing under parallelism**
- _Created:_ `2026-07-16`
- _Id:_ `ff29ddbe`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: execution-delegation-doctrine`), housekeep drain
  (2026-07-16); captured in the post-compaction model-routing discussion during FP wave 3. Companion pieces: the
  inert-profile field-experiment errand (same date) and the housekeep-orchestrator capture below.
- _Concern:_ live wave-3 parallelism sharpened the doctrine's economics from attention to **token spend**: running
  primary-tier models through judgment-drained impl loops is what makes parallel WUs expensive, and the draft's v1
  capability (per-task propose, primary executes by default) doesn't capture the target operating posture — a
  high-capability primary as orchestrator/verifier/discussant while worker models run the task-loop impl.
- _Approach — five extensions to fold into the draft:_ (1) **Default inversion as per-WU metadata, not project
  config** — an impl-mode field on the WU meta (`Class`-like, `[TBD]` until resolved, stamped at planning
  close/activation when judgment density is knowable; FP itself is the counterexample: observational verification
  work is never worker-safe regardless of spec quality). Session-init surfaces it for free. (2) **Explicit-
  activation invariant** — spawns happen only at declared workflow fire-points under an explicitly stamped mode;
  no ambient "subagents allowed" state anywhere (no standing WORKING-MEMORY-style relaxations); a spawn-count
  legibility line in completion reports. Same philosophy as interlocks: configurable, never implicit.
  (3) **Taxonomy refinement** — `worker` becomes a role with an **open set of user-named conforming profiles**
  (per-WU impl mode names the default; primary may propose per-task deviation) rather than one bucket that
  flattens real tier choices; `peer`'s model resolution is inherit-by-semantics (no mapping needed — profile
  optional, earning its keep only via fresh context, tool scoping, and role instructions), with the recorded
  caveat that peer means parity with the _judgment tier_, which equals the primary only while the primary is the
  judgment tier. (4) **Loadset slicing lands in the profile contract** — the worker profile's system prompt _is_
  the worker-facing context contract (task body, spec slices, quality-gate commands, testing standards in; session
  lifecycle, commit discipline, strategies, WORKING-MEMORY stay with the primary), and the slice must be
  **derived/inherited from canonical ARC sources through the same deterministic generation pipeline as the harness
  layer — never a hand-copied fork that drifts as ARC evolves**. Likely needs a worker-facing task-loop variant.
  (5) **Planning-stage tiering** — draft-design and spec creation at top tier; generate-tasks plausibly mid-tier,
  with the caution that its failures are _latent_ (a subtly wrong decomposition surfaces mid-impl, expensively)
  and spotting unsettled design is judgment-detection work — a step-down there likely wants a top-tier or peer
  review pass. Also record a **sequencing re-cut note**: the 2026-07-02 sequencing (after
  `interlock-release-refinement`, before `unit-scoped-review` planning) was cut on attention grounds; the
  token-economics forcing function argues for re-weighing at the FP GA-closeout posture re-cut.

### `[ ]` **Housekeep as dispatch orchestrator: worker-delegated errand execution**
- _Created:_ `2026-07-16`
- _Id:_ `556f77db`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: TBD`), housekeep drain (2026-07-16); captured in the
  post-compaction model-routing discussion during FP wave 3. Routed here as a named consumer of the worker role;
  the companion errand-sweep-loop capture routed to `session-locus-model`'s inbound buffer the same drain.
- _Concern:_ the delegation doctrine's economics apply cleanly to the errand drain: the judgment-dense part of a
  housekeep session is triage and fit decisions in the primary; a dispatched errand is _by definition_ determined
  and well-scoped/bounded — a near-perfect four-flow rubric pass. The draft does not currently carry this angle
  (its only errand-adjacent line is the separate research-delegation pointer): high-reasoning primary runs the
  drain triage, worker subagents execute dispatched errands.
- _Constraint:_ must respect FP Task 5.3's batch-errand shape decision (the recorded sequential-first leaning
  governs whether dispatch is serial or parallel). Field evidence for this posture accrues in the harness-local
  delegation log (`.claude/agents/delegation-log.md`, gitignored) from the 2026-07-16 field-experiment errand
  onward.

### `[ ]` **Extend, do not reverse, `adversarial-review`'s shipped § Sub-agent scope wording**
- _Created:_ `2026-07-26`
- _Id:_ `86f404fb`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-07-26).

- _Observation:_ `adversarial-review` has **shipped** its § Sub-agent scope edit, so EDD's rewrite now extends landed
  wording rather than coordinating with a pending one. Two cautions carry forward: (1) state the sharpened rule
  (derivation delegable / execution primary-held with an explicit relaxation socket / judgment never) on its own
  terms — do **not** re-anchor it on the "delegation bypasses the co-development loop" rationale, which is precisely
  the proxy argument EDD dismantles; (2) keep verification-subagent spawn language semantic ("same capability as the
  primary," "fresh context") — no model names or spawn mechanics — so a future `arc-peer` profile name retrofits as
  a one-line edit. AR's implicit spawn-at-parity is already EDD's inherit-by-default fallback; no functional change
  needed.

- _Captured during:_ `WORKING-MEMORY` prune, 2026-07-25 — demoted from per-session memory once AR shipped, since the
  surviving content is one instruction for one future grooming session.

### `[ ]` **Delegating for token economy needs verification cheaper than production — read the field note first**
- _Created:_ `2026-07-26`
- _Id:_ `a9c4282d`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-07-26).

- _Observation:_ before delegating to `arc-worker` for **token savings** (as distinct from context conservation),
  read `.claude/agents/delegation-log.md` § Field note (2026-07-18). Worker token-savings are real only in
  verification-asymmetric or scale-beyond-context regimes, never for small settled single-context work under
  full-rigor verify — three such runs in `commit-message-ergonomics` Phases 1–2 were a wash: useful for
  context-conservation, net-neutral on tokens. Primary lever: **split test-authorship** (primary owns the tests,
  worker implements to green), which collapses verification to "run my tests + skim." The `arc-worker.md` "Test
  authorship" clause operationalizes it.

- _Captured during:_ `WORKING-MEMORY` prune, 2026-07-25 — the entry was a pointer to a file that already holds the
  content, so it paid per-session rent for an indirection.

### `[ ]` **Fix the operational definitions in the brief when a fan-out applies one rule**
- _Shapes:_ `its derivation-delegation shape (read-only consult) and the brief that shape hands an agent.`
- _Created:_ `2026-10-24`
- _Id:_ `f0834ddc`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-24).


- _Observation:_ `storage-ref-backend` fanned one restart rule out to two read-only agents. Each defined its own
  counting vocabulary, so "strict" meant different things in the two reports: any leftover difference in one, leftovers
  the rerun reads in the other. Merged as written, the Owner would have approved two inconsistent readings; recounting
  both under one definition cost a pass. The primary's verification against source caught it, so the cost was a pass,
  not a defect.

- _Approach:_ when several agents apply one rule, the brief states the rule's operational terms (there: what counts as
  "read", whether configurations collapse) and each agent reports against them. Weigh the placement against the
  always-loaded cost: the case arises only at fan-out time.

- _Evidence:_ `restart-sets-*.md` § 0 and § 1.3 under `storage-ref-backend`'s review and measurement evidence (kept
  outside the repository), `verification/selection/`.

- _Captured during:_ `storage-ref-backend` verification (process lessons), 2026-10-22.

### `[ ]` **Move the delegation doctrine's Codex arm onto native custom roles, and fold in the economics research**

- _Shapes:_ `the draft's delegation-log entry, items (4) per-harness carrier, (5) and (6) economics; "Ground delegation choices in verification-cost economics".`
- _Created:_ `2026-11-16`
- _Id:_ `2bad7ebd`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-16).

- _Observation:_ the Codex worker path the draft and `.claude/agents/delegation-log.md` describe is stale.
    - On Codex 0.167.2, native `spawn_agent` with `agent_type: "worker"` resolved a custom role's pinned model and
      effort (gpt-6.1-terra, medium), checked in a session log on 2026-11-12. So the `codex exec --profile worker`
      subprocess path, kept only because native spawns inherited the parent's model, has lost its reason. The profile's
      configuration file also pins a superseded model, and its own comment says to migrate to a native
      role at this point. No host-wide `worker` role exists (one was installed and withdrawn on 2026-11-12), so a
      Codex primary asking for `worker` gets Codex's built-in role, which inherits the session's model: no step-down,
      no delegation-log duty, none of `arc-worker`'s gates. Moving ARC's Codex arm to a native role means ARC defines
      that role itself; whether Codex loads a project-level `.codex/agents/` is untested.
    - A native custom role carries a description and instructions, so it can be the Codex carrier item (4) lacks,
      as `arc-worker`'s description is on Claude. The draft's "interim WORKING-MEMORY carrier" is no longer in
      `WORKING-MEMORY`.
    - Effort differs by arm: `arc-worker` inherits the session's and the old Codex profile ran high. Log entries are
      not comparable unless each records it.

- _Evidence:_ external research for item (6), a medium-research pass with no adversarial verification, unverified
  figures marked (kept outside the repository: `runs/inbox/delegation-economics/research.md` under the agents folder):
    - No public eval measures strong primary, cheap worker, then verification, at equal quality.
    - The eval-backed savings come from a cheap model driving with brief strong-model consults (Anthropic's advisor
      strategy: +2.7 points at 11.9% lower cost on SWE-bench Multilingual, confounded) and from cutting accumulated
      context (masking old observations halved SWE-agent's cost at an equal solve rate).
    - Verification is cheap only against a correct oracle that already exists (TDFlow: human-written tests 94.3% at
      $1.01 an issue, LLM-written 68.0% at $4.12). "Primary writes the tests" has no external ablation.
    - Local speed (`dotfiles-ai-7e`, 1,604 Codex sessions since 2026-10-29, per model call): terra at high effort
      about 60 output tokens a second and 3.3 s a call, sol at high about 34 and 8.0 s; sol's rate does not change
      with effort. Calls per task, and the primary's brief and verification time, are unmeasured.

- _Captured during:_ `project-manager.ARC`, relayed from `dotfiles-ai-7e`, 2026-11-12 (corrected the same day).

### `[ ]` **Plan the delegation posture against the standing-relaxation rule now in DEV-RULES.ARC**
- _Shapes:_ `` § General-execution delegation: the posture knob (`off / propose / standing-consent-within-conditions`) ``
- _Created:_ `2026-12-01`
- _Id:_ `0cc1cb8e`

- _Concern:_ `DEV-RULES.ARC` § Sub-agent scope now states how an execution relaxation may stand. It may cover one
  change, a work unit or the whole project. One that outlasts a change names the kinds of work it covers and when it
  ends, and is written in the unit's notes or `DEV-RULES.PROJECT`; it is never assumed or self-granted. Under any
  relaxation the primary reviews the delegated diff against the task and spec, runs the checks and tests itself, and
  keeps the gates and the commit; the builder's report is never evidence. Its harness clause counts a harness
  subagent, a separate session of any harness, or a manual fresh-session pass as fresh context (ADR-036 carries a
  matching amendment).

  and the per-task grain should start from the standing relaxation the rule already allows, rather than from a rule
  that admits only per-change consent; any configuration, roles or profiles stay this unit's to design.

  answers of 2026-11-24 (1 to 3 at 11:02 am, 4 at 3:21 pm); routed 2026-12-01 with the Owner's approval.

### `[ ]` **Defer the delegation doctrine's model and profile work until the host's model registry is designed**
- _Shapes:_ `Agent-role taxonomy; its inbound entries on model-tier routing, Codex roles and the Errand runner`
- _Created:_ `2026-12-03`
- _Id:_ `969719db`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ The Owner put a work-type model registry in place on this host on 2026-11-21 (the host's decision 4):
  sessions ask a local dispatcher which model handles build, review, verify, research, lookup, write or sensitive work.
  It is personal tooling. ARC's own model and profile work is product work, so the two must compose: nothing in ARC
  reads the registry, and inside an ARC workflow ARC's instructions on subagents govern.

- _Approach:_ Hold the doctrine's model-routing and profile pieces until the registry's design settles; the Owner
  deferred them on 2026-11-21. Then design ARC's side as a public surface the registry can call, not a reader of it.

### `[ ]` **Let a session build independent tasks in parallel in isolated copies, keeping review, gates and commits in task order**
- _Shapes:_ `the parallel wall-clock regime and the general-execution delegation capability`
- _Created:_ `2026-12-15`
- _Id:_ `e4f905d3`

- _Observation:_ on 2026-12-15 `ci-cross-platform-hardening`'s build ran one delegated Codex build at a time, because
  two builds writing into one checkout break each other's whole-tree commit-gate typecheck. The Owner asked that
  parallel builds be supported (3:01 pm CT, "granted sometimes things need to be sequential, but it seems like
  something we should support"). Host tooling is taking the mechanics (`project-manager.HL`, agreed by the Owner at
  3:03 pm CT): each builder works in a disposable clone of the session's checkout at its current head and returns a
  diff; the session applies one diff at a time, runs that task's checks and approval gate, and commits before applying
  the next. Nothing in ARC blocks that under `DEV-RULES.PROJECT`'s execution relaxation, since only building overlaps.
- _Approach:_ state in the doctrine which tasks qualify (separate files, no dependence on another task's output);
  whether a builder may start task N+1 before task N's approval gate, and that a diff built on a base task N's review
  later changed is rebuilt, never applied stale; and that diffs are applied, gated and committed in task order, the
  review increment unchanged. Weigh the rework risk of building ahead against the wall-clock saved.
- _Captured during:_ `project-manager.ARC`, from `ci-cross-platform-hardening`'s build session's note; routed at the
  Owner's ask (3:03 pm CT 12-15, "yes, agreed").

### `[ ]` **Drop the ordering before `unit-scoped-review`, and take relays and orchestration**

- _Shapes:_ `the sequencing section's edge to unit-scoped-review, and the scope of executor assignment`
- _Created:_ `2026-12-22`
- _Id:_ `b1387b0d`

- _Observation:_ the `approval-flow-refinement` cohort is re-cut around `autonomy-levels`' model. `unit-scoped-review` is kept as that model's second part, the levels from `task` through `implementation` for design units, and no longer holds orchestration. This draft orders itself before that unit's planning for the orchestration it once held. Levels say when the person looks and this doctrine says who executes, so that unit now depends on `autonomy-levels` alone.
- _Approach:_ remove the "before `unit-scoped-review`'s planning iteration" edge and the references to that unit's orchestration and pre-flight gate. Take relays (a stage handed to a different executor), relay automation and assignment configuration from `autonomy-levels`' draft, § Executors: relays and independence; that content arrives as an allocation when that unit's extraction runs. `interlock-release-refinement` and `commit-increments` retire, so notes that name them point to `autonomy-levels` and `unit-scoped-review`.
- _Captured during:_ `autonomy-levels` draft design, at the cohort re-cut.

### `[ ]` **Carry a delegated executor's commit and push fires through validated envelopes**

- _Shapes:_ `the coverage boundary for delegated execution: what a delegated run may commit and push without a prompt`
- _Created:_ `2026-12-22`
- _Id:_ `6ec9f30e`

- _Observation:_ a delegated run stalls on permission prompts for commits and pushes that the person's declared grant already covers. `interlock-release-refinement` held this as a coverage boundary for the release wrappers and retires into `autonomy-levels`, which decides when the person is asked and leaves who executes to this doctrine.
- _Approach:_ delegated commit and push fires flow through narrow, allowlistable, validated and audited envelopes; merge and branch teardown stay with their lifecycle owners. This rests on an open question in `autonomy-levels`' draft, whether the release wrappers remain and what the commit boundary's command becomes, so settle it after that answer.
- _Captured during:_ the retirement of `interlock-release-refinement`; the third part of its entry `53761bc9`.
