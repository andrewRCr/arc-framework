# Strategy: Work Planning

**Purpose:** Codify the planning pipeline that takes work from initial idea through to structured
requirements. Covers the full lifecycle: idea → draft documents → specs → task lists, with
conventions for each stage.

**Layer:** Core with arc-in-git extensions. Drafts, specs, and task lists are stored design-unit records in all PM
modes. The design unit's stored state and placement govern its lifecycle and projection. The arc-in-git layer
supplies guidance for using the backlog as the project's planning pipeline.

**Scope:** Planning artifact conventions, discovery guidance, and stage transitions. For backlog structure and triage,
see [Planning Module][planning-module]. For active work categories and git workflow, see [Work Organization][work-org].
For task execution, see [Process Task Loop][process-loop].

---

## Contents

- [The Planning Pipeline](#the-planning-pipeline)
- [Planning Depth](#planning-depth)
- [Review at Planning Boundaries](#review-at-planning-boundaries)
- [Draft Documents](#draft-documents)
- [Spec Conventions](#spec-conventions)
- [Layered Specs](#layered-specs)
- [Anti-Patterns](#anti-patterns)

---

## The Planning Pipeline

Work moves through increasing fidelity stages. Each stage has a purpose and an appropriate level of
structure — earlier stages are deliberately lighter than later ones.

```text
Idea                  →  draft-*.md          →  spec-*.md          →  Task list (tasks-*.md)
(problem identified)     (exploration)          (requirements)        (execution)

Fidelity:  Low           Working draft          Structured            Detailed
Structure: Informal      Freeform               Template-based        Workflow-governed
Lifespan:  Transient     Ephemeral (deleted)    Semi-permanent        Active → archived
```

> **arc-in-git mode** uses stored backlog stubs for the pipeline preceding active work. Errand-shaped work needs no spec
> and waits in the project inbox, in every mode except `external`. See [Planning Module][planning-module] for the
> readiness and triage conventions.

**Key principle:** Each stage's documentation should match its fidelity level. Requiring spec-level
structure in a draft is premature formalization. Leaving a spec at draft fidelity is
under-specification.

**Design precedes implementation.** The spec doc (`spec-*`) defines intent; the task list
(`tasks-*`) decomposes execution; the code realizes intent. Design happens upfront in the spec, not
during implementation.

Not every piece of work needs every stage. Small, well-understood work can skip the draft stage and
go directly to a spec. The draft stage exists for work that benefits from exploration before
requirements crystallize.

---

## Planning Depth

The pipeline above is a fixed sequence of stages, but each stage **scales** to the work in front of it. How
much authoring a stage does is its **`planning depth`** — a `low` / `medium` / `high` resolution each stage
settles independently at entry. Depth is transient and per-stage: it is never recorded, and it may differ
across stages (a determinate design over a large surface wants a light spec but a deep task-generation pass; a
tricky algorithm over a small surface wants the reverse). The ordinal, the spec forms it selects, and the
`Class` constraints on those forms are defined in [Work Organization][work-org] § Planning depth and spec
forms; this section codifies **how each stage resolves its depth**.

### One mechanism, read per stage

Every authoring stage resolves depth the same way — one entry-assessment through the
[resolve-planning-depth][resolve-planning-depth] method: a read of the stage's keyed axis against the best
evidence available, with the upstream artifact (when present) the richest input. The stages share one shape and
differ only in **which axis** they read and **what evidence** is at hand:

| Stage            | Keyed axis | Evidence at entry                                                           |
| ---------------- | ---------- | --------------------------------------------------------------------------- |
| `draft-design`   | derivation | the problem framing / origin + a quick compose-vs-invent scan (no upstream) |
| `create-spec`    | derivation | the `draft-*` when present (its shape signals the form), else `Class` alone |
| `generate-tasks` | scale      | the implementation surface read directly — codebase-grounding breadth       |

Because depth is never recorded, there is no value to thread forward — each stage re-derives from evidence.
That same entry read doubles as the stage's [classify-design-unit][classify-design-unit] confirm-or-ratchet
touchpoint: one evidence read drives both the stage's depth and any `Class` update.

### Why the axes are asymmetric

The mechanism is uniform; the **input signal is not**. Drafting and spec creation resolve depth from
**derivation** — how much design must be worked out. Task generation resolves from **scale** — how large and
intricate the implementation surface is. The two axes are independent: a determinate design (low derivation)
can still span a large surface (high scale), and a small surface can still demand an invented design.

That independence has a load-bearing consequence — the **scale axis is feed-forward-immune**. The spec form
recovers the derivation lane for the stages downstream of it (an `outline` tells create-spec's reader that
derivation was moderate), but **no upstream artifact carries scale**: an `outline` spec may front either a light
or a heavy implementation. So task generation cannot inherit its depth from the spec — it reads the work surface
directly at entry, cross-checked against `Class`. The direct read is correct by construction, not a gap:
because depth is never recorded, every stage re-derives regardless.

### The spec stage's depth names a form

Only the spec stage's depth produces a durable artifact — the **spec form**. The derivation depth create-spec
resolves selects it: `low` → `brief`, `medium` → `outline`, `high` → `detailed`. The `detailed` form splits
once more, by the _kind_ of derivation that dominates — a **PRD** when the open question is product (_what
should this do_), an **RFC** when it is technical design (_what is the right design, and its tradeoffs_).
`brief` and `outline` are single, category-agnostic forms; only `detailed` splits. The form ↔ `Class`
constraints (`brief` ⇒ `light`; `detailed` ⇒ `heavy` / `novel`; `outline` straddles) are canonical in
[Work Organization][work-org] § Planning depth and spec forms.

### Depth floats; the floor holds

Depth is re-selectable at each stage transition — entry sets a default cascade derived from `Class`, and the
author may resolve a not-yet-started stage lighter or heavier within the band. Two guardrails keep that freedom
honest:

- **A pass may re-fire the read.** When work surfaces that the entry estimate was too low, the
  [resolve-planning-depth][resolve-planning-depth] method fires again mid-stage — capture the signal, ratchet,
  re-enter — rather than patch a too-light artifact onward. The re-entry is axis-keyed: a **scale** signal
  re-enters the same stage higher; a **derivation** signal routes to the stage that owns the design (a masked
  design decision goes back to the spec, not into a deeper task pass).
- **The floor never drops.** Down-switching is bounded by the work's demand floor, and a heavier artifact
  already produced is never torn down — the `Class` ratchet is one-way (see the
  [classify-design-unit][classify-design-unit] method). Per-stage depth floats within the band the floor sets.

---

## Review at Planning Boundaries

A design defect is cheapest to fix before code depends on it. Adversarial review at planning boundaries attacks the
artifact while its decisions can still change without implementation rework.

Use a reviewer from fresh context: a model checking its own output without external feedback rarely improves it,
and a model judging its own output tends to favor it. Fresh context keeps the author's assumptions and preferred
answers out of that review.

The primary verifies every finding against source, and the Owner holds the spend. Findings remain advisory until
verified and disposed; a pass cap bounds autonomy rather than deciding whether further review would be useful.
At the cap, a recommendation with its cost-and-signal rationale lets the Owner decide whether to spend another pass.

The author grounds the artifact first so the reviewer attacks a best-effort artifact rather than doing part of the
author's work. A defect that source grounding could have found but that surfaces only downstream is the earlier
stage's miss; re-entry remains available, but is never the plan.

Check folds as well: a fix writes new material after the reviewer has read the artifact. Confirm that it closes its
finding, holds at source, reaches every governed site, and introduces no new failure before another reviewer relies
on it. Keep the reviewed versions to compare what changed, and let the Owner choose each independent check.

[adversarial-review][adversarial-review] carries the review, continuation, and fold-verification mechanics;
[source-grounding][source-grounding] carries the behavior check and propagation sweep.

---

## Draft Documents

Draft documents (`draft-*.md`) are **freeform exploration artifacts** — working documents where ideas,
research, alternatives, and evolving understanding are captured. They are temporal scratchpads, not
permanent records.

### Purpose

- Explore a problem space before committing to requirements
- Capture research findings, resolved decisions, and approach
- Surface unknowns and alternatives before scope locks in
- Feed into one or more specs when understanding is sufficient

### Convention

**Naming:** `draft-{name}.md`, where `{name}` is the design unit's slug — category conveyed by directory placement.

**Location.** The draft is a design-unit record. A backlog stub projects its draft beside its meta under
`.arc/backlog/{provisional,planned}/`, following any cohort path. Starting the design unit claims it for a checkout
and projects its draft with the in-flight work. See [State Storage][state-storage] for layout.

**Lifecycle:**

- Create a draft when the work needs exploration before it can become a spec, and revise it as understanding deepens.
- When the spec captures the binding design, preserve supplemental execution context in the design unit's notes.
  The [create-spec workflow][create-spec] governs saving the spec and updating the design pointer. For a started
  Planning unit with a single spec, `arc repoint-design spec-finalized` points to the saved spec and removes the design
  unit's draft. A pre-start stub keeps its draft available until start.
- Multiple drafts can inform one spec, and one draft can inform several specs if discovery reveals natural scope
  boundaries. Each design unit has its own design record.

**What to capture (guidance, not requirements):**

The most valuable things to document during exploration, in rough priority order:

1. **Problem and motivation** — what are we solving and why now?
2. **Alternatives explored** — what else was considered and why was it rejected?
3. **Key unknowns** — what don't we know yet? What assumptions are we making?
4. **Scope estimate** — rough size (small/medium/large or T-shirt sizing)
5. **Dependencies** — what does this depend on or block?

None of these are mandatory sections. Drafts are freeform by design — some will be structured notes,
others will be stream-of-consciousness exploration, others will be mostly research synthesis. The
value is in the thinking, not the format.

**Optional template:** For those who want starting structure, see [template-draft.md][template-draft].
Using the template is optional — many drafts work better as unstructured working documents.

### Planning continuity

Planning is iterative and often spans multiple sessions. The default continuity mechanism is the
planning artifact itself — if a `draft-*` document already exists, resume from that artifact rather
than rediscovering the entire surrounding landscape by default.

On resume, treat the draft as the primary continuity anchor:

- read it first
- identify what appears resolved, stale, and still open
- perform only the additional discovery needed to test stale assumptions or fill concrete gaps

Broad rediscovery is appropriate for fresh planning efforts or when the user explicitly wants a new
landscape pass. When a draft already exists, artifact-first is the safer default for both time and
context budget.

### Supplemental Files

Drafts may be accompanied by supplemental files in the same directory:

- `notes-*.md` — additional analysis, detailed notes
- `research-*.md` — research synthesis (often moved to `reference/supplemental/research/` for archival)
- `design-*.md` — design exploration documents

Settle draft companions during spec finalization. Preserve material with independent reference value.

---

## Spec Conventions

Specs (`spec-*.md`) are the structured, semi-permanent requirements documents that bridge exploration
and execution. They define _what_ and _why_; task lists define _how_. The filename is uniform
(`spec-*`); the spec's **form** varies and is signalled by the H1 — `Spec ({form}): {name}` with the form
backticked, e.g. Spec (`outline`): Payment Retry. There is no single default form; create-spec resolves
it from the work's derivation depth (see [Planning Depth](#planning-depth)).

**The four forms** — one template each, separate rather than one template flexing by conditionals:

| Form             | Records                                                                              | Template                        |
| ---------------- | ------------------------------------------------------------------------------------ | ------------------------------- |
| `brief`          | ~1 paragraph: intent + scope boundary + one falsifiable success signal               | `template-spec-brief.md`        |
| `outline`        | ~1-2 pages: Problem, Decision(s), No-gos, Consequences, Success Criteria, Open items | `template-spec-outline.md`      |
| `detailed` (PRD) | full product spec: User Stories + prioritized Requirements                           | `template-spec-detailed-prd.md` |
| `detailed` (RFC) | full technical spec: Proposed Design + Alternatives + Cross-cutting                  | `template-spec-detailed-rfc.md` |

The `detailed` form carries its subtype in the H1, middot-joined and backticked, e.g.
Spec (`detailed` · `RFC`): Payment Retry. The kebab slug stays in the filename and every cross-reference;
the display name is plain prose, matching the `# Metadata:` / `# Task List:` H1s. For which depth selects
which form and the form ↔ `Class` constraints, see [Work Organization][work-org] § Planning depth and spec
forms.

**Location.** Save the canonical spec in the store beside the design unit's meta and companions. It projects in the
backlog for a pre-start stub and in the holding checkout's active projection for a started unit. Spawned planning
runs detached at base. In-place planning keeps the checkout's existing HEAD. [Activation][activate-design-unit]
records the move from Planning to Active and establishes the work branch, creating it at the base tip from a
detached or base checkout and selecting the work branch as described in [Work Organization][work-org].

**Key conventions:**

- **One spec per design unit** — the task list derives from that unit's spec. A request for both a PRD and an RFC
  signals decomposition unless the [layered exception](#layered-specs) applies.
- **Created during planning** — most specs are authored in a started checkout. A pre-start stub can also hold a spec.
- **Living document with controlled change** — updated as understanding evolves during
  implementation, but changes should be intentional (not scope creep)
- **Problem-first framing** — lead with why, not what. "Why now" matters as much as "what to build"
- **Validation hangs on Success Criteria** — concrete and falsifiable, present at every form (even the
  `brief` floor's single signal); the task list validates against the form's enumerable substrate. See
  [Work Organization][work-org] § Validation contract.

**Relationship to drafts.** The spec captures the binding conclusions of exploration. Save supplemental context
in the design unit's notes when it has execution value. Finalizing a single spec repoints a started unit's design and
removes its draft from the store. Activation also removes a draft that the design unit's Design field omits. One
draft can inform multiple specs when exploration reveals distinct deliverables, dependencies, or review boundaries.

---

## Layered Specs

The rule of **one spec per design unit** has a single sanctioned exception: a team with a genuine product /
engineering role split may author a complementary **PRD and RFC** for the same design unit — the product
requirements and the technical design as two documents with two distinct authors.

This is an opt-in, non-default pattern. A developer-agent pair normally holds both roles in one loop, so a
single spec keyed to the dominant derivation-kind is the default; reach for layering only when two distinct
authors genuinely own the two halves.

**Convention when layering:**

- **Two files, slug-paired:** `spec-{name}-prd.md` + `spec-{name}-rfc.md`. The meta `**Design:**` field
  references both (one bullet, comma-separated, each backticked — the same multi-value shape as
  `**Depends On:**`).
- **No overlap:** the PRD owns the shared context spine (Introduction / Goals / Non-Goals); the RFC goes
  **referential**, dropping that spine and pointing at the PRD. Each keeps its own Success Criteria and Open
  items — a design's checks and questions differ from the product's.
- **No machinery:** layering adds no config knob and no workflow fork. It is a naming convention plus the
  multi-value `Design` affordance — nothing more.

---

## Anti-Patterns

**Over-codifying exploration.** Draft documents should be freeform. Requiring templates, mandatory
sections, or approval gates on working documents constrains creative thinking and adds ceremony
without proportional value.

**Premature formalization.** Writing a spec before the problem is understood leads to requirements
that change constantly or miss the actual need. Invest in exploration first.

**Kitchen-sink specs.** Specs that try to be both requirements and implementation detail. Requirements
define _what_ and _why_; implementation details belong in task planning.

**Zombie drafts.** Resolve the draft's remaining value when finalizing the spec. Carry binding conclusions into
the spec and useful execution context into the notes. For a single spec, then use the design transition that removes
the superseded draft from the started design unit.

**Skipping discovery.** Jumping from "I have an idea" to "here are the requirements" without asking
the hard questions about scope, alternatives, and risks. The draft stage exists to surface them while
course-correction is still cheap.

---

## Related Documentation

- [Adversarial Review][adversarial-review] — Fresh-context review and fold verification
- [Source Grounding][source-grounding] — Behavior checks and propagation sweeps
- [Planning Module][planning-module] — Backlog structure, triage flow, atomic tasks
- [Work Organization][work-org] — Work categories, branching model, directory structure
- [Draft Design Workflow][draft-design] — Design-shaping stage upstream of the spec
- [Create Spec Workflow][create-spec] — Step-by-step spec creation process
- [Draft Template][template-draft] — Optional draft document structure
- [ADR Methodology][adr-methodology] — Comparable lifecycle for architectural decisions
- [Process Task Loop][process-loop] — Task execution workflow (downstream of the spec)

---

[planning-module]: strategy-planning-module.md
[work-org]: strategy-work-organization.md
[state-storage]: strategy-state-storage.md
[draft-design]: ../../../system/workflows/arc/draft-design.md
[create-spec]: ../../../system/workflows/arc/create-spec.md
[activate-design-unit]: ../../../system/workflows/arc/design-unit-lifecycle/activate-design-unit.md
[resolve-planning-depth]: ../../../system/methods/resolve-planning-depth.md
[classify-design-unit]: ../../../system/methods/classify-design-unit.md
[template-draft]: ../../templates/arc/design-unit/template-draft.md
[adr-methodology]: strategy-adr-methodology.md
[process-loop]: ../../../system/workflows/arc/process-task-loop.md
[adversarial-review]: ../../../system/methods/adversarial-review.md
[source-grounding]: ../../../system/methods/source-grounding.md
