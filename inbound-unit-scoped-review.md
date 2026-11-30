# Inbound

## Inbound

### `[ ]` **Consume the delegation-relaxation socket from `adversarial-review`**
- _Created:_ `2026-07-03`
- _Id:_ `859136fd`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: unit-scoped-review`), housekeep drain (2026-07-03);
  captured during `adversarial-review` planning.
- _Concern:_ `adversarial-review` sharpens DEV-RULES § Sub-agent scope by function: derivation delegable,
  execution held by the primary unless an explicit user-approved relaxation applies, judgment never delegated.
  This WU's orchestration mode is the intended consumer of that execution-relaxation socket.
- _Fold-in:_ coordinate final wording at activation so USR plugs into the constitutional rule rather than
  restating or weakening it. Keep the ADR-002 / P5 review-frequency reckoning here as USR's own deliverable.

### `[ ]` **`execution-delegation-doctrine` extracted upstream — re-scope reckoning + carve-out; grow pre-flight**
- _Created:_ `2026-07-02`
- _Id:_ `674ca693`

- _Routed from:_ `--plan` grooming session (2026-07-02) that minted `execution-delegation-doctrine`
  (standalone planned stub).
- _Re-scope:_ the doctrine WU now owns the constitutional layer this draft carried provisionally — the
  DEV-RULES.ARC § Sub-agent scope rewrite (prohibition → conditions), the ADR-002 two-axis reframe (execution
  locus × gate presence), and the four-flow delegability rubric (judgment-in / context-in / verification-out /
  learning-out). This WU's "ADR-002 / P5 reckoning" shrinks to _applying the doctrine at WU scope_; the
  orchestration architecture becomes an instance of the doctrine's model rather than where the model is invented;
  the eligibility predicate should be re-expressed as the WU-grain reading of the four-flow rubric. New
  dependency edge: `execution-delegation-doctrine` lands before this WU's planning iteration.
- _Default posture confirmed:_ the doctrine settles "does widening become the default?" — no. Default scope stays
  leaf; the eligibility read surfaces as an **advisory fork at activation** (offered with a recommendation, never
  silent, never auto). The default _experience_ lightens (decision-bearing stops); the default _posture_ doesn't
  move.
- _Pre-flight gate grows into the capability envelope:_ at batch entry, compute-request-verify the run's needed
  capability set (edit surface from the spec's file scope, quality-gate commands from DEV-RULES.PROJECT, wrapper
  commands) as **one deliberate grant moment** — batch mode front-loads judgment, so it front-loads trust
  decisions the same way. ARC reads (partially), requests, advises — never sets; the user stays the grantor.
  Covers the orchestrator _and_ its subagents (subagent tool calls flow through the same harness permission
  system).
- _Stall taxonomy:_ a mid-run harness permission prompt is a **stall** (capability gap → grant-and-resume), not a
  break-out trigger (premise failure) — it never collapses the batch. Add an end-of-run stall report ("N prompts
  encountered: … — add to envelope?") so runs converge toward prompt-free.

