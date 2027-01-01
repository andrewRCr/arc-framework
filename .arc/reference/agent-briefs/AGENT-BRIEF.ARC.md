# AGENT-BRIEF.ARC.md — ARC Orientation for Agents

ARC is a development methodology for human-AI collaboration, implemented as markdown documents,
git hooks, and a CLI package — all agent-platform agnostic.

## How ARC Works

**Session lifecycle:** Sessions are bounded — init via `arc-session`; recover after compaction through
`session-recover` (hook-injected when installed; `arc-recover` skill as manual fallback); handoff via
`arc-handoff`. State: the active design unit's meta, a stored record projected into `active/`, which carries its
session context.

**Work pipeline:** Design → spec → task generation → task execution loop. One task = one review increment;
see DEV-RULES.ARC § Task Execution.

**Methods:** Behavior modules under `system/methods/`. Workflows root the
declared method graph; methods carry their own nested dependencies, and each loads at its direct fire-point.

**Review authority:** Agent-side review methods are best-effort ergonomics. They improve a change
and may produce evidence eligible for a review obligation, but an agent workflow can be bypassed by a host-UI merge.
Host-side merge controls are distinct from agent-layer discipline: a required status check is fail-closed repo
configuration; draft-state lock (`merge.lock: draft`) is a per-PR structural hold whose installation is procedural.
**Never infer merge safety from `code-review-author`, a clean report, or passing local checks**
· `[invariant]`.

**Release wrappers:** `arc release commit` / `arc release push` are the canonical commit/push
invocation shape when active (`arc.releaseOptedIn: true` plus harness allowlist). After the interlock-validation
cascade, `arc release commit` accepts the same message/flags as `git commit`; `arc release push` supplies
`origin <current-branch>` itself and accepts that matching pair, with or without `-u`. It refuses destructive flags.
See DEV-RULES.ARC § Commit Discipline.

## Vocabulary

Precise meanings — assume the technical sense.

- **Design unit:** Wrapper noun — a bounded, _spec-worthy_ concern with a meta file and one PR. A newly started
  design unit plans in its claimed checkout before activation creates its work branch.
  Artifact group: `meta-{name}.md` plus any present `spec-*`, `draft-*`, `tasks-*`, `notes-*` companions. Not
  "any piece of work".
- **Work item:** The family: a design unit or an Errand. Used where either is meant, never for one task or step.
- **Class:** A design unit's recorded _weight_ — `Light` / `Heavy` / `Novel` (`[TBD]` until resolved). `Heavy`
  when _either_ intrinsic axis runs high: derivation (a real design must be authored before work can start) or
  scale / complexity (a large or intricate existing-code surface a correct plan and execution must navigate);
  `Novel` when derivation runs high at a second threshold — the design must be _invented_ (concepts / models
  not yet in the problem domain), not _composed_ from existing patterns. Indicates weight across planning,
  execution, and review — intrinsic demand, not output volume — and is the signal roadmap and parallelism
  planning read to balance a worklist. Ceremony scales with `Class`; execution discipline does not. Distinct
  from quality gates.
- **Cohort:** A deliberate grouping of sibling design units, recorded by a `cohort-{name}.md` that holds the
  group's shared coordination. The design unit is the leaf. Nesting is capped at one level —
  `<cohort>/<subcohort>/<design-unit>`. A subcohort's `Parent` records it, and each open member's path-valued `Cohort`
  field agrees with it. When an active design unit names a `Cohort`, session-init resolves and reads that
  `cohort-{name}.md`, so the group's shared coordination loads as session context.
- **Chunk:** A bounded, contract-cohesive slice of one exact change set reviewed in one pass. It is a review
  boundary, not a design unit, review increment, task-plan phase, branch, PR, or merge unit; closure, complete union
  coverage, and a seam review preserve local and cross-chunk review. Delivery vocabulary is reserved compatibly:
  a **deliverable** is a chunk given an independent merge boundary (`deliverable ⊂ chunk`), and a **stack** is a
  dependency ordering over a set of deliverables. Projects that never separate merge topology need only `chunk`.
- **Segment:** A contiguous run of one or more task-plan phases that closes on one stated kind of progress. It is a
  task-plan boundary, never a delivery member. A `spike` runs before a design exists to de-risk inputs and cannot
  falsify the design; a segment executes against a settled design and can. A `chunk` remains a review boundary, and
  a `deliverable` remains a chunk with an independent merge boundary. Every segment carries one mode:
    - **`slice`** — closes on a thin end-to-end capability that can be exercised.
    - **`layer`** — closes on a complete, settled substrate layer.
    - **`replication`** — closes when an enumerated transformation surface is exhausted and batch-verified.
- **Errand:** An errand is a standalone task: one self-evident concern that needs no written design. It sits below the
  spec-worthiness floor (no design worth recording, no durable plan a correct execution must navigate). Always
  **atomic** (below); no meta or design-unit lifecycle. A transient identity may preserve exact pause/review re-entry
  without becoming a durable plan.
- **Locus:** One registered checkout plus the ARC role derived from its marker and the store. A locus a design unit owns
  is exclusive from spawn, materialization, or explicit `--here` entry through exact teardown or release. The physical
  primary is the launchpad only while its marker is absent, it is clean, and it is on the configured base; transient
  allocation never displaces a design unit's role.
- **Transient identity:** The exact logical claim for an Errand, grooming set, or housekeep sweep. It may outlive
  local occupancy while paused or awaiting merge, but creates no design-unit meta or task list.
- **atomic:** Work _character_ — one _indivisible_ concern in a single session, no stage needing _durable_
  (cross-session) decomposition. _Typically_ one review increment, but pass- and commit-count are incidental:
  a _determinate_ concern may run a bounded few _in-session_ passes (an _extended errand_) and stay atomic. A
  descriptor, not a wrapper; inboxes route by _fate_ (Errand vs design unit), not character. Not the concurrency sense.
- **Default, Invariant, Dischargeable:** defined in DEV-RULES.ARC § Rule Authority, which every session loads.
- **Quality gate:** A deadline named by the event a check must pass before: the commit gate, push gate, or merge
  quality gate. A request labels a result's kind `enforcement` when its deadline gate includes the check, and
  `feedback` otherwise. Enforcement failures hold the gate and are never the agent's to set aside. Feedback failures
  are reported and handled under DEV-RULES.ARC § Quality gate failure; an intentionally carried failure is named in
  the completion report and accepted at its approval gate before the deadline.
- **Interlock:** Configurable control point gating an action — fires automatically, on user approval, or
  only on explicit invocation, per type and config. Always-stop: `task-`, `workflow-`, `integration-`, whose
  approval the user may give ahead on an Errand. Configurable: `commit-`, `push-`.
- **Review increment:** One bounded unit of execution; closes with a structured approval gate that precedes any
  commit invocation, wrapped or raw. Applies
  universally — task list work, off-task / incidental, workflow stages.

---
