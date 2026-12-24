# Draft: Unit-Scoped Review (deferring the review increment to the whole work unit)

**Cohort:** `approval-flow-refinement`

**Purpose:** Deliver the levels `task` through `implementation` for a design unit, as the autonomy-levels model defines
them: the task loop consults the unit's level at each boundary, commits each task as it completes, and stops for the
person where the level says.

- **State:** Draft — captured 2026-06-15. Pre-PRD.
- **Created:** 2026-06-15
- **Origin:** Surfaced 2026-06-15 in an exploratory session-init discussion (intended as an errand; routed to a
  planned stub given the design density). The premise: the bulk of the industry has moved toward more autonomous
  execution, often bypassing review entirely; ARC won't cross the no-human-gate line, but a middle ground —
  rigorous planning + agent-side execution discipline preserved, with the _review increment_ widened on request —
  is far less out-of-step with ARC's principles than it first appears, given ARC's maturity (right-sized WUs,
  decomposition discipline, spec-directedness) and improved agent capability.

**Naming note.** `unit-scoped-review` is provisional. The term is coupled to `commit-increments`, which is
already reconsidering the "review increment" vocabulary; settle the two together (this WU introduces "review
increment = whole WU," the limit of that axis) rather than minting a canonical-but-inconsistent gap. Avoid
"skip review" / "autonomous execution" framings — the capability is scope-_widening_, not a bypass.

---

## Problem / Motivation

ARC's default review increment is one leaf task: the agent stops, reports, and waits at every checkbox. That
per-leaf co-development loop is the right default and stays the default. But two pressures make a wider option
worth making first-class:

**a) Genuine, principle-consistent use cases.** For a determinate, bounded WU — a `Light` WU, or a `Heavy` one
whose weight is _scale_ rather than _derivation_ — where the design is fully settled in the spec and the task
list is concrete (three phases, not seven; no investigation/spike tasks), it is reasonable to say: "unless
something unexpected comes up, implement this and let me review it in one pass." Crucially, the
review-increment invariant (DEV-RULES.ARC § Review-Increment Invariant) is **not** violated — it is applied at a
wider boundary; the spec-directed discipline is **unchanged** (and is the most important part); and ARC's agent-side
execution protocol (process-task-loop, quality gates, commit discipline) holds identically. ARC has also gotten much
better at keeping WUs right-sized and single-concern, so reviewing a whole WU at once — once near-absurd — is far less
so now.

**b) Realistic idiom.** Much of the industry has moved this way, to varying degrees of autonomy; many bypass
human review entirely (including the PR). ARC won't do that. But offering a _governed_ middle ground — the
rigorous planning stages, the agent-side discipline, and a preserved human gate at the WU boundary — lets ARC
stay meaningfully different from "full autonomy" while meeting practitioners where they are. ARC has enough
load-bearing process besides the per-leaf task interlock (spec-directed planning, quality gates, the
integration interlock) that relaxing review _frequency_ is not the same as relaxing review.

**Why this is net-new, not "users can already do this."** Today's deferred review is user-scoped to a _named
range_ ("proceed to 3.4") and explicitly "a bounded convenience, not an autonomy mode." Widening to the whole
WU changes the _character_: it pre-authorizes phases not yet examined and the validation phase itself, across a
stretch with no human checkpoint. The safety machinery has to _scale up_ accordingly (the break-out matrix
below). So this is a real design — and that scaling is also the answer to "an agent would comply with a wide
range anyway": compliance _without_ the matrix is the unsafe version this WU exists to replace.

## Proposed Shape

### The reframe: the review increment is a graduated scope

Model the review-increment boundary as a small enum — **leaf / phase / WU** — where the leaf is the default and
the WU is the maximum. Deferred review already widens leaf → a named range; this generalizes the axis and names
its endpoints. "Review increment = phase" is a lower-stakes intermediate setting (stop at each phase boundary
with the deviation ledger so far) and a natural stepping stone; "review increment = WU" runs the whole task list
through the validation phase and stops at the integration boundary. The task interlock is **not bypassed** — it
fires once, at the widened boundary; the increment still closes with a structured approval gate.

### What is preserved (the floors)

- **Spec-directed discipline — and it becomes _more_ load-bearing, not unchanged.** Per-leaf, a thin/wrong spec
  is caught at increment one. WU-scoped, a spec gap propagates through the whole implementation before any human
  sees it — blast radius = the whole WU. So spec completeness is now load-bearing in a way it wasn't, which is
  why eligibility keys on spec determinacy (below). The self-regulating consequence is the strongest safety
  argument: **a spec too thin to support batching forces break-outs that collapse the run back to per-leaf
  review** — the safe mode. The blast radius is bounded by the break-out discipline.
- **The integration interlock is untouched — the hard floor.** Even in full WU-scoped deferral, the agent runs
  to the validation phase and **stops at the integration boundary**; merge requires explicit human authorization
  (the always-stop integration interlock — never inferred from task approval, review completion, or passing
  checks). "lgtm, integrate" _is_ that authorization: an explicit, structured decision at exactly the gate ARC
  wants the human. ARC guarantees the _gate_, never _diligence_ — and never has, for any mode. So this weakens
  nothing. (You cannot force a human to read a diff; you can guarantee an explicit gate at the WU boundary, and
  this preserves it.)
- **Planning stages cannot be batched or routed autonomously.** Draft → spec → tasks stay human-gated; there is
  no autonomous path through them and there must not be. This floor needs no enforcement effort — ARC supports
  no other approach — but state it explicitly.
- **Quality gates and commit cadence are unchanged.** Per-task (T1) and per-phase (T2) gates still run during
  the run; a gate failure is a hard break (see below). Commits still land per-leaf during the run — this is
  exactly `commit-increments`' "deferred review releases commits at leaf boundaries; the scope declaration is
  the approval signal." That keeps a clean, bisectable, atomic commit history for the reviewer at the WU
  boundary (no entangled multi-task diff). Only the _human approval stop_ relocates; commit and quality-gate
  cadence do not.

### The break-out matrix (the safety mechanism — the crux)

In per-leaf mode the human is the safety valve every increment. In WU-scoped mode the human has delegated that,
so the **agent's pause-and-signal discipline becomes the substitute safety mechanism** — and the feature is
principle-consistent _only_ to the degree that discipline is rigorous and first-class.

The gate point does not disappear; it becomes a **conditional stop**. At each task completion the agent runs a
lightweight break-out check instead of a full stop-and-ask: did anything cross a hard trigger? If yes → stop,
surface, re-raise the human. If no → log any discretionary calls (ledger, below) and continue.

**Hard triggers (mandatory; the pre-authorization does not override them)** — note every one is _already_ a
mandatory stop in ARC, so this collects rather than invents:

- An emergent design question / spec gap. Spec-directedness already forbids resolving design autonomously, so
  "something unexpected" is precisely "an unsettled design question surfaced" — and stopping is already
  mandated. **The spec-directedness floor doubles as the pause trigger.**
- A quality-gate failure not trivially auto-fixable (already "never proceed until resolved or approved").
- The plan/spec turns out wrong against reality — the determinacy premise the run rests on has failed.
- Out-of-WU scope surfacing that would change the WU boundary (already routed — errand/capture).

**Soft deviations (resolve + log, do not stop):** a minor ambiguity resolved with a defensible reading, a
same-concern inline cleanup, a small assumption. The materiality line between "log" and "stop" _is_ the existing
design/implementation boundary ARC already draws: implementation-detail latitude → log; anything that forecloses
a design alternative or is hard to reverse → hard break.

**The decision / deviation ledger (net-new, load-bearing).** In per-leaf review the human sees every judgment
call. In a WU batch they do not — so the agent must _accumulate_ its discretionary calls and surface them at the
terminal validation gate: not just "here's the diff" but "here's every place I exercised latitude, and why."
The ledger is the co-development substitute for the suspended per-leaf stops; without it, "review the whole WU"
really is just "trust me."

**Pre-authorization does not survive a hard break.** A hard break is evidence the determinacy premise was
violated, so resuming the wide scope requires re-affirmation — the human resolves the issue and explicitly
chooses "keep deferring" or "go per-leaf from here." Silent resume would re-arm an assumption that just proved
false.

### The eligibility predicate (advisory)

Advisory, not a gate (the user owns their PR). The agent _asserts a read_ and the human overrides freely. Inputs,
sharpest first:

- **Derivation axis, not scale.** Eligibility is roughly inverse to the _derivation_ half of `Class`, not `Class`
  wholesale: a scale-`Heavy` WU (big but determinate) is fine to batch; an inventive small one is not. `Novel`
  → strong caution; low-derivation `Light`/`Heavy` → green.
- **Spec determinacy — _not_ spec length.** Completeness is relative to the work's actual derivation demand. A
  `Light` WU's appropriately-thin spec is _complete_ and _more_ batch-eligible, not less. The predicate is "the
  spec leaves no open design question for the work it covers," never "the spec is heavy."
- **Task-list shape — the mechanical signal.** A determinate task list has concrete, verb-bounded leaves with
  clear success criteria; the presence of _investigate / spike / "figure out" / "design"_ tasks is a near-objective
  batch-ineligibility flag. Cheap to check; the front-line gate.
- **Context budget (see Phasing).** Whether the WU plausibly completes within one context window on the target
  harness — correlated with the determinacy signals above (small, determinate, few-phase WUs both batch well and
  fit).

Advisory for judgment calls; a **structural hard-no** only when a floor is implicated (e.g., the task list still
has spike tasks — that is "not eligible, here's why," not a caution). Batch mode is **session state** (sticky,
like a deferred-review scope spanning the WU), surfaced at handoff so a resumed session continues in the right
mode.

### The pre-flight config gate

In batch mode commits release per-leaf, so if the harness throws an interactive permission prompt at the first
commit while the user has stepped away, the premise collapses (worse than per-leaf — they expected to be gone).
So batch mode has a hard precondition: **the agent's path through the run must be non-blocking.** A pre-flight
check verifies the _posture_ before entering batch mode:

- **Commit/push slice (ARC-owned):** the release wrappers (`arc release commit` / `arc release push`) — the
  recommended, audited, non-blocking path. **Bypass is not required.** "Normal harness config + release wrappers"
  is fully viable and is probably the _more_ common shape: a user who trusts ARC's workflow-emitted commits
  specifically (narrowly allowlist the wrapper commands) + `releaseOptedIn: true`, without granting broad
  autonomy. The probe already surfaces `commit.interlock` / `push.interlock` / `releaseRouting`; the gap is the
  harness allowlist (settings.json), which ARC sees only partially — so the gate is part config-verify, part
  confirm-with-user.
- **Edit/gate slice (harness-owned):** file edits and quality-gate commands (lint/test/build) must also not
  block — under a non-bypass config that means an edit-accepting posture + the usual dev commands allowlisted,
  which for an established ARC user is typically already true.

The requirement **self-selects the right audience**: anyone who'd _want_ batch mode already runs fairly
autonomously; a user on full interactive per-commit approval doesn't want batch mode anyway. The gate guards the
_mismatch_ case (wants batch, hasn't configured), not the feature's natural users. Ownership split: the
_precondition check_ is this WU's; the _friction fixes_ (no-active-WU wrapper refusals, prompt-prefix, etc.)
belong to `interlock-release-refinement`.

### Orchestration architecture (the reconciliation with the bounded-session model)

A WU-scoped run will tend to span more tasks than a bounded session comfortably holds — which collides head-on
with ARC's session model (see § ADR-002 / P5 reckoning). The resolution is architectural: in batch mode the
primary agent does **not** execute most tasks itself — it **delegates execution per phase to subagents**, then
validates the returned work _against the actual diff_ (Axis-1: trust git, not the subagent's prose), marks the
task list, runs the break-out check, updates the ledger, and writes completion notes itself. The primary takes
the human's vacated per-increment seat.

Why this is the _correct_ shape, not a hack:

- It keeps the **judgment/safety layer lean and in the primary** (spec + matrix + ledger + phase-summaries),
  while pushing **context-heavy mechanical execution to disposable, inherently-bounded subagents** (one phase,
  then discarded). So _every_ context stays bounded — which honors the session model's actual concern ("no single
  context holding too much"), rather than fighting it.
- It maps onto the cohort north star and ARC's delegation rule: **mechanics (execution) may delegate; judgment
  (break-out detection, validation, ledger, the terminal gate) may not.**
- It **sidesteps** the compaction problem rather than depending on solving it.

This requires a principled carve-out to DEV-RULES.ARC § Sub-agent scope, which today forbids delegating
task-list work because doing so "bypasses the co-development loop and the mandatory review stop." That rationale
is **already waived by the batch authorization** — the user consented to suspend per-leaf review and
co-development — so delegating execution in batch mode bypasses nothing still in force; it is the _implementation_
of what was opted into, _provided_ the primary retains the break-out matrix and validates against the real diff.
Caveats: **per-phase grain, not per-leaf** (per-leaf delegation is overhead-heavy); the **primary owns commits**
(so the config gate still applies, cleanly, to one orchestrator).

### Config gating (project-level governance)

A project-level config knob is a **team-governance** concern (a lead may deny WU-scoped deferral so all PRs get
incremental co-development), not a personal-preference one — user-level makes no sense (the user already chooses
per-invocation). Default should be permissive-on-request (solo adopters, the dominant early case, shouldn't flip
config to use a legitimate feature); a team can downgrade to denied. Genuinely arguable whether this is v1 or a
**forward-compat seam designed-toward and built when team mode matures** — the capability + matrices + methodology
framing are the irreducible core; the governance knob can follow. Decide at PRD.

## ADR-002 / P5 reckoning (named deliverable)

This WU pushes against ADR-002 P5 — bounded, human-controlled, transparent sessions whose per-leaf stops create
natural review points. The reckoning is owed directly (the `compaction-recovery` draft, the corpus's loudest
defender of the bounded-session stance, will object — see Composition). Prior assertions (ADR-002 is early;
`compaction-recovery` is recent but its anti-long-session framing is arguably overcautious) are evolving
best-thinking, not scripture; this is an evolution of ARC, and the move is to _align_ them, not work around them.

The defensible position, made tractable by orchestration: WU-scoped review is a **scoped, opt-in relaxation of
review _frequency_** that preserves the load-bearing properties — bounded _contexts_ (via orchestration),
human-controlled _gates_ (the terminal validation gate + the untouched integration interlock), and transparency
(the deviation ledger). It is not "long monolithic autonomous sessions are fine" (which P5 rightly rejects); it
is "bounded sub-sessions under a lean human-seat orchestrator, with the human's gate relocated to the WU
boundary." Likely warrants an ADR — an amendment to ADR-002 or a companion — appropriate weight for a `Novel` WU
touching the spine. Settle at PRD whether the ADR + the orchestration architecture land in this WU or split to a
follow-up.

## Phasing

- **v1 — primary-executes, within-context-window, small/determinate WUs.** No orchestration, no compaction
  dependence (it fits the window and finishes fast), barely stresses P5 (a small WU fits a bounded session
  anyway). Proves the matrices + eligibility + config gate + integration-interlock preservation + the ledger.
  Minimal, honest, shippable.
- **v2 — orchestration.** The real ceiling-raise _and_ the principled reconciliation with the bounded-session
  model. Where the full ADR-002 treatment + the § Sub-agent scope carve-out land.
- **`compaction-recovery` — backstop throughout, never the primary enabler.** Even orchestrated, the orchestrator
  reads each phase's diff to validate, so on a very large WU it can still compact; `session-recover` (the
  recovery-after-discontinuity half that draft endorses — _not_ the rejected routine `arc-refresh`) is the safety
  net, exactly as for any long session. Cross-cohort dependency edge, not a blocker.

## Composition / Dependencies

- **Depends On `commit-increments` (hard).** The per-leaf-commits-during-batch property _is_ that member's
  "deferred review releases commits at leaf boundaries" fix; without it a batch accumulates an entangled diff —
  the exact problem `commit-increments` solves. Also vocabulary-coupled (review-increment term).
- **Tight coordination with `interlock-release-refinement`.** The pre-flight config gate consumes its
  wrapper-routing and approval-provenance work. Its first-class approval-provenance state composes: a batch
  authorization is a provenance source with WU scope. This WU stops at validation; integration settlement and
  merge remain with their lifecycle owners.
- **`compaction-recovery` (`agent-context-optimization`) — backstop, cross-cohort.** See Phasing; also the
  two-way alignment note below.
- **Implies a methodology change to DEV-RULES.ARC § Sub-agent scope** if orchestration is adopted (the carve-out).
- **Forward-compat with `composable-workflows`.** Express process-task-loop _parametrically over increment scope_
  (the leaf/phase/WU enum) — the stop-and-gate is the fixed procedure; the boundary is the parameter. Do not
  rearchitect the loop into fragments here (that is CW's job) — define the parameter, coordinate the shape.
- **Coordinate with `out-of-wu-entry` (`agile-parallelism`) on the entry/activation signal.** Requesting batch
  mode at activation is an explicit-intent signal in the family `out-of-wu-entry` owns (`--errand` / `--housekeep`
  / `--new`, and a discussed `--plan`); sequence, don't duplicate.

**Two-way alignment with `compaction-recovery`.** Its current framing — "emergency bridge only," "disable
auto-compaction default unchanged," and the `arc-refresh` rejection rationale ("drift is from sessions running
too long / spanning too many tasks") — is in tension with a deliberately-long batch mode and is likely
overcautious. The resolution is alignment, not workaround: orchestration reconciles the bounded-_context_
concern (every context stays bounded), so `compaction-recovery`'s blanket anti-long-session stance should soften
from "no" to "a scoped, orchestrated exception exists, with `session-recover` as its backstop." Flagged into that
draft's coordination surface for reconciliation at its next planning iteration. Neither draft is more
authoritative than the other; align them.

**Resolved (2026-06-28) — `compaction-recovery` reframed.** That draft was holistically reworked: compaction is now
**first-class re-hydration** (the ARC session decoupled from the harness session), long sessions are **viable** (the
_correctness_ argument against them is removed; scope/review discipline remains as judgment, not a compaction
workaround), and `session-recover` is named the explicit backstop for an orchestrated batch. The anti-long-session
stance softened exactly as this item asked — the alignment closed in `unit-scoped-review`'s favor. Fold the closure
in at this WU's next iteration; no longer open.

## Alternatives

- **Full autonomy (auto-merge / skip the integration gate).** Rejected — crosses the no-human-gate line. The
  integration interlock is the hard floor that keeps this a middle ground, not "anything goes."
- **Primary-executes with `compaction-recovery` as the _primary_ enabler of long runs.** Rejected — it fights
  ADR-002/P5, misuses `compaction-recovery` against its own stated scope, and would require the very ADR-002
  amendment that draft is at pains to avoid. Orchestration is the right enabler; recovery stays a backstop.
- **Per-leaf delegation in orchestration.** Rejected for overhead — per-phase is the right grain.
- **"Just use deferred review with a wide range."** Insufficient — today's deferred review is a bounded
  convenience, not an autonomy mode; at WU scale the safety machinery (break-out matrix, ledger, eligibility,
  config gate) must scale up. The wide range without that machinery is the unsafe version.
- **Strictly all-or-nothing (no phase scope).** Rejected — the graduated leaf/phase/WU enum gives a lower-stakes
  intermediate and a place for marginal eligibility cases to land.

## Unknowns and Assumptions (for PRD)

- **Naming / vocabulary.** Settle "review increment = WU" jointly with `commit-increments`' term reconsideration.
- **Config: v1 or forward-compat seam?** Project-level governance knob now, or designed-toward and built at team
  maturity.
- **Ledger ownership.** Owned here (the review-axis artifact) but composes with `commit-increments`' approval-
  provenance state — confirm the boundary.
- **Break-out taxonomy calibration.** The hard/soft split is grounded in the design/implementation boundary;
  beta usage may reveal triggers that need adding or materiality thresholds that need tuning.
- **ADR + orchestration split.** Whether the ADR-002 reckoning and the orchestration architecture land in this
  WU or a follow-up.
- **Phase scope in v1?** Whether the intermediate phase-scope ships in v1 or arrives with orchestration.
- **Entry-signal home.** Where the "activate in batch mode" signal lives — coordinate with `out-of-wu-entry`.

## Provenance

Surfaced 2026-06-15 in an exploratory session-init discussion (invoked as `--errand`; the errand flow is not yet
supported from an active-WU primary worktree — `out-of-wu-entry` territory — so routed to a planned stub off a
short-lived branch). Captured as a plan doc directly (no inbox graduation) given the design density: the reframe
(scope-widening, not bypass), the break-out matrix + ledger, the eligibility predicate, the config gate, the
orchestration reconciliation, and the ADR-002 reckoning were all shaped in that conversation.

## Part 2 of the autonomy-levels model

Part 2 delivers `task` through `implementation` for design units: the task-loop changes, a task closing at its commit,
the `task` stop's content and its ask, which the CLI composes, bundling, temporary levels, named exceptions, parking the
work a break-out holds while the rest continues, and the `implementation` row as § The levels for a design unit reads
it, with the reads inside the span and their terms shown when the level is set. The commit command, which closes the
tasks it names, is where task and phase stops consult the level (`spec-autonomy-levels.md`, D1.1, for the stops;
`draft-interlock-release-refinement.md`, § The release wrappers, streamlined, for the command), so its authorization
should stay source-neutral (`spec-seam-lifecycle.md` § 9.3 and § 9.5).

It also builds the provisional decision above `task` (`spec-autonomy-levels.md`, D1.3). `commit-increments` retires into
this unit once part 1's spec exists (`cohort-approval-flow-refinement.md`). This unit depends on `autonomy-levels`.

The model is in `spec-autonomy-levels.md`, D1.1 to D2.11, and what it means for a design unit is in § The levels for a
design unit. Where a section above those two differs from them, they govern, and this unit's planning rewrites that
section around the levels.

## The levels for a design unit

Decided in `autonomy-levels`' draft-design and moved here when that draft was retired, since only this unit builds from
them. The model's own rules are in `spec-autonomy-levels.md` and are not repeated.

- **The rungs are the lifecycle's own boundaries,** each with an artifact to inspect, ordered by containment: task,
  phase, segment, implementation. A stop before verification would show unchecked work, so verification sits inside
  `implementation`, and so do review's two reads where `review-orchestration-right-sizing` runs them before publication
  (its D2.1 and D2.2). The line between `implementation` and `merge-ready` is who disposes of the look's findings and
  who approves publication.
- **`implementation` runs through the build, verification and both reads,** and stops at the first ask review leaves:
  the look's findings, or publication when the look is clean, and publication first where the code read can only run on
  the pull request. Its two reads run on review's terms (`review-orchestration-right-sizing`, D2.5), so those terms,
  what review will run and what it costs, are shown when the level is set, or at the unit's start when a default seeds
  it, and take no confirmation: no task approval is left to show them at. `review-orchestration-right-sizing` keeps one
  stop inside verification, for a commit of files that verification itself changed (its D2.1). From `phase` up that
  commit is released like any task's.
- **Segments are a rung only for a plan that has them.** Their mode (`slice`, `layer` or `replication`) informs the
  recommendation below: replication is the most determinate, and a layer is substrate others build on. It never becomes
  a second axis.
- **A delivery plan adds no rung.** It multiplies the top boundary: each deliverable has its own merge and integration
  interlock.
- **Commits.** From `phase` up the agent commits each task as it completes, so a stop shows clean commits for each task
  and not one entangled diff, and a correction lands as a new commit. Under an `arc.commitInterlock: manual` that
  someone chose, every commit waits for its own approval, so a span ends where its first commit is due (inbound entry
  `e965717d`, items 5 and 8).
- **A design unit's grant binds to its UID,** so a rename keeps it and a later unit that reuses the slug has none. Below
  the confirmed tier, a raise shows the level's terms and takes no confirmation. So does a resume where a coordinate has
  changed and stays changed: it is a new raise on the person's word, which names the change.
- **A personal default seeds new design units** at a level through `implementation`, and its floor is `task`. It never
  seeds the confirmed tier: above `implementation` it is a recommendation shown at the unit's start, and the person
  answers the confirmation for each unit. Where the default is stored is this unit's to settle.
- **The advice on which level to pick** draws on `Class`, derivation, the task list's shape (spike or investigate tasks)
  and the segment mode. It never sets a level by itself, and it never draws on how recent stops went.
- **A person may name exceptions inside a level:** tasks, or areas of the change, where the run stops, set when it
  starts or partway through. An exception is a task ID or a path pattern and nothing looser: "before anything touching
  stored formats" becomes patterns shown back to the person when it is set, and the commit boundary checks the paths a
  commit touches against them. Exceptions only tighten, so anyone may add one. They sit on the grant and end with its
  span, and they are a request for one run, not a configured list of protected paths. The grant holds no field for them
  yet: a newer build may add one (`spec-autonomy-levels.md`, D2.1). How a handoff's checkpoint commit honors a held path
  is inbound entry `e965717d`, item 6.
- **An undecided point** follows the model's three tests (`spec-autonomy-levels.md`, D1.3). At `task` it is asked before
  that part is built (`DEV-RULES.ARC` § Verify before assuming). Above `task`, one that fails a test stops, and the work
  that depends on it parks. Once the person confirms a provisional decision it is written into the spec as a forward
  amendment, so that verification and review no longer read a spec that is silent on it (the route for that write is
  this unit's to settle: entry `e965717d`, item 2).
- **A review finding's fix inside a span needs nothing new.** With the person away, the session's own review of
  unfinished work takes the in-scope path (`DEV-RULES.ARC` § Review finding mutation guard), and a formal look's ask is
  released only at `merge-ready`.
- **What each stop shows,** beside what every stop report shows (`spec-autonomy-levels.md`, D2.7):
    - a `task` stop: how the change works and why, and the next task's approach, open to discussion before it is built;
    - every stop at a span's end: provisional decisions first; changed behavior as the changed output itself; the span's
      range, each task's commits and the gate results; then break-outs and how each was resolved, and the deviations,
      ranked by consequence, with routine completions as a count;
    - a span of `implementation` or wider: also a reading guide, which says where to start, where the risk is and what
      changed shape. It follows `comprehension-preservation`'s split between orientation for the reader and the audit
      record: the record stays complete, and the report orients.
- **A lower boundary inside a span posts a summary and does not stop.**
- **Success signal.** A design unit at `phase` runs a whole phase with no stop unless a break-out fires. The stop at the
  phase's end shows each task's commits, the gate results and the logged deviations, and the CLI's boundary result, not
  the agent's judgment, decided every continue and stop along the way.
- **What the evals have shown.** `workflow-eval-harness`'s first batch read a two-task job. The stop between tasks
  caught a wrong first version of task 1 in all ten ARC trials and of task 2 in eight, each from a fact the plan left
  out. The rule that a stop which catches something is kept at every level was set aside as too coarse: a wider level
  trades some oversight for fewer stops, and the text shown at a raise says so. An agent without ARC passed the stop in
  three trials, and one look at the end caught both faults in one reply each time. The plan's success criteria named
  neither fact, so the agent's own verification would have passed both wrong versions: what caught them was a person's
  look at real output. In the same batch a plan did not say whether a lent book may be removed. In nine of ten trials
  the agent named the gap and built its own answer, and one reply from the person corrected it. That is the case behind
  the provisional decision. The eval runs this unit's spec waits for are entries `e965717d`, item 1, and `98515d27`. A
  result that changes the provisional rule changes the model, which its decision record holds.
- **What use will show.** How often a person reverses provisional decisions is a warning only: those are the choices the
  three tests already let through, and a person who approves quickly reverses little.
- **When.** This unit is planned after the first public release, and moves ahead of it only if the pace allows. Until it
  lands, design units keep today's deferred review, granted by hand, with no record that survives a handoff, and one
  failing item with no fix in scope still ends a whole deferred range. That hand grant already covers most task
  approvals: in a two-day sample, 8 of 104 replies on design units approved a task or a phase.

## Tasks inside a span

Part 2's task mechanics, decided in `autonomy-levels`' draft-design and moved here as decided; this unit's planning
reopens none of them without new evidence. The rule they serve, that every autonomy span closes with an approval gate
and that, under a grant, the commits inside it precede the gate, is the model's (`spec-autonomy-levels.md`, D1.6).

- **A task closes when its commit lands,** at every level. Closed means built, committed and passing its checks;
  approval belongs to the span, not the task. A task that changed no tracked file closes when its checks pass, as
  `--state-only` does today. At `task` the order stays approval, commit, close. From `phase` up a task closes as its
  commit lands, so a wide level never shows a whole plan unfinished and a resumed session is not sent back to the span's
  first task. Today `process-task-loop.md` keeps a deferred range's tasks open until the range is approved. A closed
  task then no longer says its work was approved, so the grant carries the open span's start (`spec-autonomy-levels.md`,
  D2.2), and status and a resumed session show the range awaiting approval from it. That replaces the "awaiting review"
  line the interim fix for today's deferred ranges keeps in a unit's notes. Left to this unit's spec: a commit amended
  after its task closed. The next default close attributes it to that task (`planTaskCaptures`), but after the unit's
  last task closes no close follows and the listing of unclosed task commits is empty (`computeUnclosedTaskCommits`).
- **Bundling.** One commit per task stays the default. A signal — the next task touches files just modified, the two are
  sibling subtasks, or the task list marks the pair — prompts the agent to consider deferring the commit to the next
  task; no signal, no evaluation. At `task` the choice rides the task stop's prompt; from `phase` up it is the agent's
  call, logged in the autonomy log — unpushed commits are reversible in one turn. Never bundle across a push or a span
  boundary.
- **Temporary levels.** "Just do 4.1–4.3" is a temporary span: commits release at each task inside it (replacing today's
  deferred review, which leaves the range uncommitted), and the standing level resumes after it. A temporary level ends
  at a named task range or at the person's word, as for a stated absence; either end is a span-end stop whose report
  leads with what needs deciding.
- **Park, don't halt.** Above `task`, a break-out or a gate stop holds the line of work that depends on it, and the ask
  is raised at once; tasks in the span that do not depend on it continue, and the run halts when none is left. The agent
  classifies the dependence and logs it. A task that shares a file with a held task's uncommitted edits, or whose checks
  would run over them, counts as dependent and waits. A break-out about the plan or the unit's scope, a suspended grant
  and a recovery stop halt the whole run. Today a gate failure with no fix in scope ends a whole deferred range
  (`process-task-loop.md`). Left to this unit's spec: how a held task's uncommitted edits stay out of later tasks'
  commits, how the tasks that depend on it are ordered, and how a close names its tasks and its commits while a task is
  held, since the default close takes the cursor's task and every uncaptured commit (`prepareTaskTargets`,
  `planTaskCaptures`).

One repair has had no independent read: under park, don't halt, the default close would take a held task or its commits,
so how a close names its tasks and commits while a task is held is left to this unit's spec, a finding graded major
(inbound entry `e965717d`).

---
