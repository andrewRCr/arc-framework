# Strategy: Work Organization

> **Decision guide and rationale:** [Work Organization](https://andrewrcr.github.io/arc-framework/reference/work-organization/)
> on the docs site covers categorization guidance, edge cases, discovered-work routing, branch
> protection trade-offs, and common pitfalls.

Operational specification for organizing development work in ARC-based projects. Defines work
categorization, git branch workflow, directory structure, and archive organization. Referenced by
workflows at specific trigger points — this is the agent's lookup reference, not narrative
documentation.

---

## Contents

- [Work Categories](#work-categories)
- [Decision Rules](#decision-rules)
- [Work Character](#work-character)
- [Class Model](#class-model)
- [Cohorts](#cohorts)
- [Task Lists and Branches](#task-lists-and-branches)
- [Design Unit State](#design-unit-state)
- [Spec-Flow Invariants](#spec-flow-invariants)
- [Branching](#branching)
- [Per-Worktree Isolation](#per-worktree-isolation)
- [Main-on-Main Pattern](#main-on-main-pattern)
- [Design Unit Artifact Headers](#design-unit-artifact-headers)
- [Archival](#archival)
- [ROADMAP](#roadmap)
- [Discovered Work During a Design Unit](#discovered-work-during-a-design-unit)
- [Branch Protection Modes](#branch-protection-modes)
- [Errand Work Class](#errand-work-class)
- [Directory Structure](#directory-structure)
- [Team Coordination](#team-coordination) _(→ dedicated strategy)_
- [Planning Module](#planning-module) _(→ dedicated strategy)_

---

## Work Categories

ARC identifies a design unit by its stored UID. Its project-wide slug is the name people use in commands and dependency
edges. The branch type prefix (`feat`, `fix`, `chore`, etc.) classifies the work branch established at activation.
See [State Storage][state-storage] for the record and checkout model and [§ Branching](#branching) for branch types.

---

## Decision Rules

Branch-type selection for a new design unit follows the [`branch-format`][branch-format-method]
method's type set. The method ships per-type semantic guidance (`feat` for new capability,
`fix` for correction, `chore` for routine maintenance, `refactor` for restructuring without
behavior change, `hotfix` for production-issue response) and supports overriding the set
itself.

For routing deferred or discovered work — inline fix vs. atomic task vs. new design unit — see
[DEV-RULES.ARC][dev-rules-arc] § Discovered Work Routing.

---

## Work Character

A work item's _character_ describes whether the work is **atomic** or **multi-step**. It applies from initial planning
through delivery, independent of the branch type chosen at activation. The same distinction sorts inbox items,
individual tasks, and whole work items.

- **atomic** — one **indivisible** self-evident concern, bounded to a single session: no internal stage that needs
  _durable_ decomposition. _Typically_ one review increment and a single commit — but both are incidental, not the
  character. Commit-count is incidental (one concern may land in several commits under the normal atomicity policy
  and stay atomic); review-pass-count is too — a _determinate_ concern may be staged into a bounded few **in-session**
  review passes (the _extended errand_) for reviewer ergonomics and stay atomic. A full-protection Errand keeps its
  description and operational state while the concern remains indivisible. At the **task scale**, atomic work surfacing
  during a design unit folds into the current commit or routes out (inline, Errand, or capture). At the **item scale**,
  deferred atomic work is a capture.
- **multi-step** — distinct stages needing **durable** decomposition: a task list, tracked across sessions and
  validated against a spec. It needs decomposition before execution and (when for-later) matures through the
  planning pipeline rather than executing as-is. The line from atomic is not pass-count but **durability** — needing
  a plan that outlives the session, not merely more than one review pass.

**Character is not the wrapper floor** — [classify-design-unit][classify-design-unit] boundary test 1 decides
Errand versus design unit by its record test. An Errand is always atomic: one indivisible concern, bounded to a
single session; a determinate sweep remains one concern however many files, commits, or in-session review passes
it takes. A design unit is usually multi-step, though a small concern that clears the record test can be atomic too.

**One indivisible concern, one session** describes atomic character, not a session-fit estimate for the wrapper.
Apply the four questions in [classify-design-unit][classify-design-unit] test 1; the Owner decides with the agent's
answers shown. A mis-call is cheap to correct through promotion from an Errand to a design unit when an answer flips.

**Route by fate, not by wrapper.** Capture surfaces sort on what the work _becomes_ — Errand vs design unit
(spec-worthy?), not which artifact happened to produce it. For work discovered during a design unit, see the routing
and deferral table in [DEV-RULES.ARC][dev-rules-arc] § Discovered Work Routing.

---

## Class Model

A design unit's **`Class`** is its recorded _weight_ — `Light`, `Heavy`, or `Novel` (`[TBD]` until resolved). Weight
is the work a unit demands across _planning, execution, and review_ — intrinsic demand, not output volume. `Class`
is the signal roadmap and parallelism planning read to balance a worklist; the
[classify-design-unit][classify-design-unit] method is the triage that sets it, and this section is the model and
reasoning behind that triage.

`Class` is the _weight_ question of a single work-sizing spectrum; the **boundary between Errands and design units**
([§ Work Character](#work-character)) is its companion _spec-worthiness_ question, and together they place any work
from a self-evident Errand (the floor) to a from-scratch `Novel` synthesis (the ceiling). The two stay distinct:
the wrapper line asks _is this spec-worthy?_ (below floor on both intrinsic axes → Errand, below the wrapper; clears
either floor → design unit), `Class` asks _how much weight_ within the unit. Atomic is **not** a `Class` value — `Class`
begins at the `Light` floor; an Errand carries none.

What scales with `Class` is **design-authoring ceremony** — how much spec and planning the work warrants. What
never scales is **execution discipline**: the review-increment gate and the quality gates hold identically at every
value. A `Heavy` design unit is not held to a higher engineering bar than a `Light` one; it simply has more design to
author before a competent engineer can execute it well.

### The two axes

`Heavy` iff _either_ of two intrinsic axes runs high. They **decorrelate** — each loads a different authoring stage
— so test them independently rather than collapsing them into one judgment:

- **Derivation** — how much design must be _authored_ versus _read off_ determinate inputs. This is the
  **records-vs-derives** line: when the spec merely _records_ a design that already follows from the issue and
  existing patterns, derivation is low; when settling the work _requires authoring_ a real design — concerns,
  alternatives, and tradeoffs that do not exist until someone works them out — derivation is high. Derivation loads
  the drafting and spec stages, and tracks how novel-vs-routine the execution is and how much validation review
  demands. **Floor:** only _spec-worthy_ design counts — what a competent engineer must settle before starting; a
  choice resolved _during_ implementation (naming, local structure) is not derivation, even though it involves
  deciding something. This design-vs-implementation line keeps the derivation trigger from swallowing every design unit.
- **Scale / complexity** — how large or intricate an existing-code surface a correct plan _and execution_ must
  navigate: the codebase-grounding demand. This is the **routine-vs-substantial** bar: most work carries some
  grounding, so the bar sits at _substantial_ — a large or intricate surface of symbols and call-sites a correct
  plan must verify, beyond the routine floor. Scale loads the task-generation stage.

`Light` iff **both** axes are low. The axes are co-equal: a determinate-but-large refactor is `Heavy` by grounding
demand alone, exactly as a small-but-novel design is `Heavy` by derivation alone.

**The top of the derivation axis is `Novel`.** Above the `Heavy` promotion, a second threshold on derivation alone
promotes `Heavy → Novel`: when settling the design requires _inventing_ concepts or models that do not yet exist in
the problem domain (synthesis, research, discovery) rather than _composing_ a real design from existing patterns.
The axes are asymmetric here, and the asymmetry falls out of their nature — **scale is endurance** (breadth that is
decomposable, parallelizable, and self-limiting, since runaway breadth trips decomposition into a cohort, so it caps at
`Heavy`); **derivation is depth** (serial, context-saturating, unbounded, so only it reaches the top). `Novel` is a
distinct _kind_, not just more weight; its recorded purpose is **primarily** parallelism / sequencing (you can hold
roughly one genuinely-novel stream — the strongest "don't double up" signal) and **secondarily** an advisory
distinct planning shape (a discovery / research phase + an ADR), suggested, never forced.

### The boundary tests

Apply in order. The first sorts work below the wrapper out of the model entirely; the next two each independently
promote a design unit to `Heavy`; the last promotes `Heavy → Novel` on the derivation axis alone:

1. **Errand vs. design unit (the wrapper floor).** Apply [classify-design-unit][classify-design-unit] boundary test 1,
   the canonical record test. An Errand stops outside the `Class` model; a design unit continues here.
2. **Derivation trigger (→ `Heavy`).** _Must a real design be authored — concerns, alternatives, tradeoffs that do
   not exist until someone works them out — before a competent engineer can start?_ **Yes** → `Heavy`. Count only
   _spec-worthy_ design (the floor above): a choice resolved during implementation is not derivation.
3. **Scale / complexity trigger (→ `Heavy`).** _Does producing a correct implementation plan require a substantial
   codebase-grounding pass, beyond the routine floor?_ **Yes** → `Heavy`. Guard the bar at _substantial_ — a soft
   bar makes everything `Heavy`.
4. **Invent-vs-compose trigger (`Heavy → Novel`).** _Does settling the design require inventing concepts / models
   that do not yet exist in the problem domain — versus composing a real design from existing patterns?_ **Invent**
   → `Novel`; **compose** → stays `Heavy`. Derivation only — scale never reaches `Novel`. A magnitude cut within
   "derivation fired," so it reads fuzzier than the fired-or-not lines; acceptable because the consequence is
   advisory.

### Worked examples

**The wrapper floor, split on the scale axis.** Each example is one concern that can land across _several commits_.
The record test determines its work class.

- **Self-evident sweep → Errand.** A mechanical terminology sweep can touch many files or span several commits.
  With no design to author and no substantial grounding pass to plan, the sweep stays below the floor on both axes.
- **Widely-used-symbol rename → `Heavy` design unit.** A rename whose correct plan must verify call-sites across a broad
  surface clears record question 1: its correct plan cannot name the call sites until the surface is mapped,
  so it is a design unit even though the design is determinate.

The two axes form a 2×2; each cell is recognizable in retrospect:

- **Low derivation, low scale → `Light`.** A moderate feature whose design reads off a clear issue and existing
  patterns, over a contained surface. The spec _records_ the design; the plan needs only a modest grounding pass.
- **Low derivation, high scale → `Heavy` (scale).** A large mechanical refactor — rename or move a widely-used
  symbol. The design is determinate (nothing to invent), but a correct plan must verify many call-sites across a
  broad surface, and that breadth carries into careful execution and heavier review.
- **High derivation, low scale → `Heavy` (derivation).** A tricky algorithm or novel mechanism whose design must be
  _worked out_ — alternatives and tradeoffs that do not exist until authored — even over a small surface.
- **High derivation, high scale → `Heavy` (both).** Novel design over a large, intricate surface; both triggers
  fire.

The derivation-high cells split again by invent-vs-compose:

- **Compose (high derivation) → `Heavy`.** A real design authored from existing ARC patterns and primitives — a
  routing scheme assembled over known surfaces; the alternatives are real, but the building blocks already exist.
- **Invent (high derivation) → `Novel`.** A design that must synthesize concepts the domain does not yet have — a
  new model, or a discovery / research pass before drafting is even possible. Scale rides along but does not lift
  work here: a `both`-high design unit and a `derivation`-only-high design unit both read `Novel` — depth dominates.

The records-vs-derives line and the substantial-grounding bar echo long-standing design-doc practice — deciding
when a piece of work warrants a written design before implementation — adapted here into two crisp tests that place
work without author guesswork.

### Estimating and the ratchet

Every design unit _has_ a `Class`; `[TBD]` is the pre-classification sentinel (distinct from `[none]`), meaning the
weight is merely not yet resolved. When resolving without complete information, set a **best estimate** against the
boundary tests — never a blanket `Heavy` stamp, which would fabricate the very signal `Class` exists to carry.

`Class` is **estimate-then-ratchet**, not strict one-way:

- The ratchet protects **realized** design-authoring: once a stage has _authored_ design at some depth, `Class`
  never drops below that floor.
- An **estimate** — a value set before that work exists — is freely revisable in _both_ directions until planning
  substantiates a floor. Correcting a too-high estimate _down_ is not a demotion: no work is discarded.

So estimating costs nothing — guessing `Heavy` and later correcting to `Light` loses nothing — which removes any
lowball incentive. At each lifecycle touchpoint this is a cheap **confirm-or-ratchet**, not a re-derivation.

**"Execution turned out light" ≠ "the design was determinate."** If a real design _was_ authored, realized authoring
floors `Class` even over a tiny surface; only an over-high _estimate_ corrects down. A derivation-heavy / scale-light
design unit feels front-loaded, but it was heavy _when both jobs read the value_ — at planning; `Class` is a
decision-time signal, not a retrospective effort tally.

### Readiness rule

For backlog work, entry into `planned` is the [readiness ladder](#readiness-ladder)'s forcing point for a resolved
`Class`. The weight signal must exist before the start decision. The [promote-design-unit][promote-design-unit] workflow
uses the [classify-design-unit][classify-design-unit] method to make the estimate.

### Planning depth and spec forms

`Class` is the design unit's _weight_; **`planning depth`** is the per-stage _resolution_ — how much authoring a given
stage does. Each authoring stage (drafting, spec, task generation) resolves its own depth on a `low` / `medium` /
`high` ordinal, independently, from the axis that loads it. Depth is **transient and per-stage**: it is never
recorded on the meta and may differ across stages (a design unit can want a deep spec but shallow task-gen, or the
reverse). Only the spec stage's depth names a durable artifact — its **spec form**. (How each stage turns its depth into
concrete ceremony is the authoring-pipeline's; this strategy defines the ordinal and the spec-form mapping.)

The spec stage's depth selects one of three **spec forms** on that same ordinal:

| Spec form  | Spec-stage depth | `Class`            | Splits by category                    |
| ---------- | ---------------- | ------------------ | ------------------------------------- |
| `brief`    | `low`            | `Light`            | no                                    |
| `outline`  | `medium`         | `Light` or `Heavy` | no                                    |
| `detailed` | `high`           | `Heavy` or `Novel` | yes — PRD (feature) / RFC (technical) |

The form ↔ `Class` relationships:

- **`brief` ⇒ `Light`.** A brief records a determinate design over a contained surface.
- **`detailed` ⇒ `Heavy` or `Novel`.** A detailed spec is authored only when the **derivation** axis is high — a
  real design must be worked out — which forces `Heavy`, or `Novel` when that design must be _invented_ rather than
  composed. The two share the `detailed` form; `Novel`'s distinct shape is the advisory discovery / research phase +
  ADR, not a fourth form. `detailed` is the one form that splits by work category: a **PRD** for a feature, an
  **RFC** for a technical change. The other two forms do not split.
- **`outline` straddles.** An outline serves a `Light` design unit at moderate scale _and_ a `Heavy` design unit whose
  weight comes from the **scale** axis — a determinate design over a large surface, where the spec records the design
  but the implementation plan still needs a substantial grounding pass. The `Class` field and the task-list scale
  disambiguate the two outline cases.
- The **`Heavy` / `brief` cell is empty.** Low scale reaches `Heavy` only through derivation, and derivation forces
  `detailed` — so heavy work is never brief.

These forms are **guidance, not a hook-enforced constraint**: nothing validates a design unit's `Class` against its spec
form. The mapping orients the author toward the right depth; the boundary tests and the ratchet keep the `Class`
honest.

### Validation contract

What a spec is validated _against_ hangs on two form-invariant anchors — not requirement-numbering, which was
only ever a PRD-idiom traceability convenience:

- **Implementation → Success Criteria.** Every form carries concrete, falsifiable Success Criteria (even the
  `brief` floor's single success signal), and the implementation is validated against them at completion. This
  anchor is invariant across every form.
- **Task list → the form's enumerable substrate.** The task list is validated for coverage against whatever the
  form enumerates — numbered **Requirements** (PRD), structured **Proposed Design** elements (RFC), the settled
  **Decision(s)** (`outline`), or the one falsifiable **signal** (`brief`). The substrate differs by form, but
  the mechanism — grounding-audit coverage of the design's enumerable unit set — is identical. The design _is_
  that unit set; it is simply not always called "requirements."

---

## Cohorts

A **cohort** is a deliberate grouping of sibling design units — the structure a concern takes when it outgrows a
single design unit. The concern becomes a cohort of self-contained, single-owner design units. Each member has its own
stored meta and applicable design and task records. Activation establishes the member's work branch. The unit remains
the **leaf deliverable**, and the cohort is the grouping above it. How many PRs the unit emits is a separate axis.

This taxonomy complements the [Class Model](#class-model): `Class` is the _weight_ of one design unit; a cohort is the
_shape_ a concern takes when it spans more than one. The planning-time judgment of whether a concern is one design unit
or a cohort — and where the cuts fall — is the `assess-boundary-fit` method's; this section defines what a cohort _is_
once that cut is made.

### One grouping kind; coordination by degree

There is **one grouping kind — the cohort** — and coordination is a property it carries _by degree_, not a
separate category. Every cohort **carries a `cohort-{name}.md`**, with no exceptions: a grouping that only
_organizes_ carries a Purpose-only doc; one that actively _coordinates_ carries a fuller body. The difference is
how much the doc says, not what kind of thing the grouping is.

"Theme" is informal prose for a top-level, mostly-organizing cohort. Both use a single-segment `Cohort` value and
carry a document with the same required Purpose.

### The `cohort-{name}.md` record

Every cohort has a structured document in the store. The projected `cohort-{name}.md` gives that record a checkout
file. The record's anatomy starts with the required fields below.

- **H1 + uniform preamble**, scaffolded from `template-cohort.md`.
- **`Parent`, in a subcohort only** — the parent cohort's name. It records the nesting, and every open member's
  `Cohort` path must agree with it (§ The nesting cap — one level).
- **Required Purpose floor** — the one-paragraph expansion of the slug (§ One grouping kind): the minimum that
  makes the file non-vacuous, and the grouping's reality check. It may sharpen into a thesis as the grouping
  tightens.
- **Optional coordination content, accreting above the floor** — shared contracts (cross-member design no single design
  unit owns) and closeout criteria. There is no `Coordinated` flag: coordination is the continuum of how much the doc
  says, not a mode it switches into.
- **Per-member sections keyed by slug** — a _partitioned coordination surface_, not a membership roster. Each
  member edits only its own section, so parallel writers line-merge cleanly.

**Membership stays derived.** Membership comes from each design unit's `Cohort` field — the meta record is the source of
truth — never a list the doc maintains. A per-member section is therefore a _subset_ of the membership: a design unit
gets one only when it has cross-cutting coordination to record, and a missing section means "nothing to coordinate." The
doc never carries a roster or status table — those render from metas. An orphan section (its unit renamed or
removed) is refused when the cohort record is edited, not left to manual upkeep.

**No coordinator or owner.** A cohort needs neither. Membership is derived, per-member coordination is partitioned
(each member edits only its own section), and cohort-level material is by definition ownerless — _the partition
is the coordination mechanism, in place of an owner._ `Owner` stays with each design unit; any team-scale arbitration
need routes to the team-coordination conventions, not a role minted at the cohort.

**Design vs. coordination — forced, not chosen.** The cohort doc carries **coordination only — never design that
drives a task list** — and the per-member partition _forces_ that boundary rather than merely asking for it. A
contract's authoritative definition drives its implementing member's task list, so it **must** live in that
member's spec; the cohort doc holds only a _pointer_ to it plus the list of consuming members. Coordination
itself splits two ways:

- **Cohort-level** — genuinely ownerless shared material: a thesis, closeout criteria, a convention every member
  honors.
- **Per-member** — a single member's own surface, framed as **exposes / consumes**: what it offers its siblings
  and what it depends on from them.

The partition is the forcing function: when a member's section starts filling with design that drives its _own_
tasks, that visible smell _is_ the signal the content belongs in its spec, with only a pointer left behind. The
boundary holds because crossing it looks wrong in the doc, not because a reviewer must police it.

**Cross-cohort coordination stays coordination, not membership.** When a member or cohort needs to coordinate
with work outside its own cohort, record the seam in the cohort doc's optional `### Cross-cohort` section and
express hard sequencing with ordinary `Depends On` edges between design units. The section names the outside home and
the coordinated concern; it does not make the outside design unit a member, and it never creates multi-cohort
membership. A design unit's `Cohort` value names the one grouping whose closeout criteria and per-member partition it
lives under. If the same unit genuinely belongs to two closeout definitions, the work is miscut: split the work, or
merge the groupings. Use `### Cross-cohort` for named coordination across boundaries, not shared residence.

**Relocatability and reference hygiene.** `cohort-{name}.md` is a movable `.arc/` artifact, exactly like a design unit's
`meta-* / draft-* / spec-* / tasks-*`. Its projection follows the cohort's placement, from the planned backlog to the
closeout beside the final member in the archive. The archived doc's `Parent` field preserves nesting context, and the
archive directory uses the cohort doc's own slug. It adopts the movable-artifact relocatability and reference-hygiene
invariant wholesale: inbound references to it are backticked-filename-only (no paths, no Markdown links), and it carries
no outbound relative-path links. Both hold _by construction_ — a cohort doc names sibling drafts and specs by filename,
and a subcohort's `Parent` names its parent cohort by name, never by path.

### The nesting cap — one level

Nesting is capped at one level: at most `<cohort>/<subcohort>/<design-unit>`, never three grouping segments. The cap is
a structural anti-sprawl bound, **not** a limit on coordination — both levels may coordinate, and each level above the
design unit is optional. The required one-paragraph Purpose doubles as a reality check: if you can't expand the slug
into a sentence distinguishing this cohort from "a pile of loosely-related design units," it shouldn't exist.

Nesting is recorded in two fields that must agree: each member's **path-valued `Cohort` field** (e.g.
`core-platform/auth`) and the inner cohort's `Parent`. The store refuses a change to a member's `Cohort` path or to a
cohort's `Parent` that leaves the two disagreeing for an open member; a save that changes neither does not check them.
Nesting is not a distinct artifact type: one `cohort-{name}.md` shape at every level, an inner cohort differing from a
top-level one only by its `Parent`, path depth, and how much its doc says. "Sub-cohort" is prose framing, never a
`subcohort-*` prefix. The planned backlog projection mirrors the stored cohort path in
`backlog/planned/<cohort>/<subcohort>/<slug>/`. Membership derives from each design unit's `Cohort` field.

### Decomposition — three arms by parent position

When a design unit decomposes it **becomes a cohort**, its `cohort-{name}.md` carrying forward the coordination content
from its origin draft. Which arm runs is selected by the parent's position relative to the nesting cap:

1. **Standalone design unit → top-level cohort.** A design unit in no cohort becomes a new top-level cohort carrying its
   name, members nested beneath. _Name preserved._
2. **Design unit in a cohort → sub-cohort.** A design unit already in a single-segment cohort becomes a sub-cohort under
   its existing parent, members nested one level deeper. _Name preserved._
3. **Design unit at the cap → lateral fan-out.** A design unit already at the cap (a two-segment parent) has no legal
   nested target — minting a cohort beneath it would be a forbidden third segment — so it decomposes _laterally_ into
   sibling design units under its existing parent. _The name is not preserved as a grouping node._

Arms 1–2 preserve the name, and the browsing and narrative references that ride it, at the right altitude. The
"name loss breaks references" worry dissolves across all three arms: dependency edges (`Depends On`) are always
between design units, never group-level, so a downstream design unit re-points to the specific delivering pieces
regardless of name; narrative references are what the preserved name saves in arms 1–2; and in arm 3 the same "these
came from one concern" fact is carried by a provenance record. `ROADMAP` and `STATUS.USER` reflect the stored result
when queried.

**At-cap fan-out — grouping as provenance.** Because no cohort node is minted at the cap, the "these came from
one concern" fact is preserved as **provenance — an immutable past-event record, not live grouping**:

- The origin concern name is recorded **once, write-once at fan-out**, as a cohort-level provenance note in the
  parent cohort doc, in greppable phrasing: _"Fanned out from `<origin>`: `<m1>`, `<m2>`, `<m3>`."_ It records a
  past event, so it never drifts and needs no guard.
- Slugs stay content-legible, never ordinal; inter-member order, when it exists, lives in `Depends On`.
- The parent cohort doc carries coordination for its new sibling members.
- **Reality check (judgment, not a gate):** before a lateral fan-out, ask whether hitting the cap signals the
  _parent_ cohort was mis-scoped — calling for a parent restructure — rather than a clean lateral split. A prompt
  only; the cap is never raised to rescue a member that legitimately outgrew itself.

### Active-state decomposition

Decomposition is normally a planning-time act, before code is written. Extraction is the supported source-preserving
arm for a started `Planning` or `Active` source. It is entered through its own command mode, and the core retirement
transform remains unchanged. Extraction preserves the origin in its current lifecycle state and keeps its committed
code in place while retained unbuilt scope stays with the origin and transferred unbuilt scope splits into new
members.

The surviving origin is the natural continuation, not a selected successor. Extraction writes no transition
record or receipt and stores no launch advice or publication packet. Finishing extraction writes new leaves as planned
design units in the store. Their stored metas make them startable through ordinary lifecycle resolution.

Splitting an origin's _already-committed_ code across several members — a **full split** — is not an ARC operation;
there is no `arc decompose` for it. It is the ordinary git task of dividing a branch's history across branches, and
it is an escape hatch, not a recommended move:

- **Cleanly-separated commits** — `git cherry-pick` each member's commits (by hash, or an `A^..B` range) onto its
  branch.
- **Interleaved commits** — separating a commit that mixes several members' work needs history surgery
  (`git rebase -i` to split or reorder). Reaching for it is a commit-atomicity smell; the fix is upstream — commit
  one concern at a time, and decompose at the planning maturity gate before the code exists, so the cut stays clean.

Git ships no "split this branch for me" command, by design — prevention beats the surgery.

### Errand-character decompositions

Not every decomposition authors design. Splitting a backlog stub in place, or routing pieces to existing homes (an
established sibling, a standing doc), is **pure relocation** — no new design written — and runs as a bounded few
in-session increments rather than a planning ceremony: [Errand](#errand-work-class) _character_ (not a `Class`).
Decompositions that author member design stay full lifecycle ceremonies, including when planning is branchless.

### Design unit sizing standard

Decomposition keys on **orthogonality, not size** — but size is the heads-up that prompts the question. This is
the sizing standard the `assess-boundary-fit` method consumes:

- **Count distinct deliverables and independently-reviewable surfaces** — the primary signal. Several unrelated
  review surfaces in one design unit is the decompose trigger.
- **LOC and file count are secondary heads-up signals**, not thresholds: roughly `>~few-hundred LOC`,
  `>~8–10 files`, or work that fails the "reviewable in one sitting" test says _look closer_ — review defect
  detection craters past a few hundred LOC per increment. Tightly-coupled work designed as a whole stays one design unit
  even when large; the per-task review grain carries quality.
- **Stack vs. cohort:** a **stack** orders deliverables by dependency; a **cohort** groups sibling design units. A
  cohort may order its members, and one design unit's delivery plan may order several deliverables — delivery topology
  does not decide the concern boundary.

---

## Task Lists and Branches

Task lists are the unit of work planning, and branches carry code for delivery. A task list belongs to one design unit
and can be authored during branchless Planning. Activation establishes the work branch that carries its implementation.
See [§ Single branch per design unit](#single-branch-per-design-unit) for how that branch relates to delivery.

When a concern outgrows one design unit, decompose it into a [cohort](#cohorts) of self-contained members with their own
task lists. Two delivery shapes follow from the cut:

- **Cohort (parallel):** independent members, each with its own task list and code delivery.
- **Stack (dependency-ordered):** sequentially dependent members delivered as ordered PRs, merged in order. See the
  [Concurrent Work Strategy][concurrent-work] for branch discipline.

**Branch scope.** One work item occupies a checkout at a time. Switching work items means changing the checkout or its
occupancy. The item's branch link, when it has one, identifies its work branch.

**Design-unit records.** The stored meta exists from creation and survives lifecycle changes. Each checkout projects
the unit's files according to the record's placement, the checkout's occupancy, and its view settings. The branch
carries code and any applicable spec export for review.

**Archive eligibility.** The closing content is composed before publication, or after the member reviews with a Delivery
Plan, and the integration workflow checks it with task completion. Archival takes a design unit in `Integrating` and
records it as `Shipped`, with timing set by [§ Archival](#archival). Branch cleanup follows delivery closeout and
archive completion.

---

## Design Unit State

The stored design-unit meta carries the lifecycle phase in its `**State:**` field. The store also records placement.
The four phase values below trace the design unit's progress.

### State Enum

| Value         | Set By                                                                 | Meaning                                                                    |
| ------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `Planning`    | [init-design-unit][init-design-unit]                                   | Spec and task list being authored; task execution not yet begun            |
| `Active`      | [activate-design-unit][activate-design-unit] Step 3                    | Implementation, verification or review underway; publication has not begun |
| `Integrating` | [verify-design-unit][verify-design-unit], when publication is approved | Publication/public integration underway until the archive transition       |
| `Shipped`     | [archive-design-unit][archive-design-unit]                             | Merged and archived in final form                                          |

A design unit with a private delivery plan is published from [prepare-design-unit][prepare-design-unit] instead.

Under either `archive.cadence`, the design unit stays `Integrating` through merge and becomes `Shipped` when archive runs
afterward: inside integration under the default `with-integration`, or on its own invocation under `manual`. A
`Depends On` edge to the unit stays open until then.

### Readiness ladder

A design unit's readiness ladder follows its stored location from `provisional` to `planned` to `active`. The backlog
rungs can carry the same `Planning` phase.

- **`provisional`** — pre-commitment thinking, projected under `backlog/provisional/`. `Class` may be `[TBD]`.
- **`planned`** — candidates for the ready list, projected under `backlog/planned/`. Entry here is the forcing point
  for a resolved `Class` (`Light` / `Heavy` / `Novel`). The [promote-design-unit][promote-design-unit] workflow uses
  [classify-design-unit][classify-design-unit] to make that estimate. Dependencies determine readiness.
- **`active`** — the design unit has started. [init-design-unit][init-design-unit] takes a planned stub to active
  placement, where the holding checkout projects its files.

Resolve `Class` before the design unit becomes a start candidate, so the weight signal is available before activation.

### The `(phase, location)` model

A design unit's lifecycle position is the pair **(phase, location)**. ARC reads both from the store.

- **Phase** — `Planning` / `Active` / `Integrating` / `Shipped`, from the meta's `**State:**` field.
- **Location** — `provisional` / `planned` / `active` / `completed`, from the work item's stored placement. The
  checkout uses placement to lay out the design unit's files.

The axes express different facts. `(Planning, active)` is a started design unit authoring its design, and
`(Shipped, completed)` is an archived design unit. The resolver also recognizes `(Active, planned)` as `parked`.
In the ref store, a pause instead records waiting context on the unit's meta while retaining its placement.

> The [Class Model](#class-model) uses two separate axes, derivation and scale, to describe a design unit's weight.

### Stub required fields

`arc stub` creates a design unit's stored meta at a backlog rung. Supply the commitment (`provisional` or `planned`)
and priority. A planned stub also needs a resolved `Class` at creation, as on the [readiness ladder](#readiness-ladder).
`Origin`, `Design`, and `Cohort` are optional. ARC generates the record and projects its file. The status view reads
the resulting state on request.

---

## Spec-Flow Invariants

Three structural invariants hold across the design-unit lifecycle regardless of mode or `Class`. Two axes
govern variation above them. The per-axis policy — how each authoring stage realizes the spec form
its depth selects — lives downstream of this strategy.

### Invariants

1. **The meta record anchors spec flow.** ARC stores it under the design unit's identity at creation. The projected
   `meta-{name}.md` exposes the phase, owner, dependencies, cohort, and applicable design pointer. The same record
   follows the design unit through placement changes into the archive when it ships.

2. **Task list structure is invariant across `Class`.** When a task list exists, its shape is fixed
   — phase headings, leaf task format, completion markers, Success Criteria section. When the task list carries a
   Delivery Plan, grouping criteria beneath delivery-member and seam headings is part of that fixed section shape,
   not a departure from it. `Class`-scaled ceremony varies the artifact's presence and rigor; the structural shape
   stays uniform.

3. **A parseable spec exists in some form before task-list generation.** Spec form varies by `Class` — `brief` /
   `outline` / `detailed` — but in every mode the spec is the design unit's own stored record. An external tracker item
   is linked from the meta's `Origin` and never stands in for the spec. Task generation always has something to read.

### Scaling axes

Variation above the invariants happens along two axes:

- **Mode** — `pm.mode` ∈ {`arc-in-git`, `external`, `none`}. Mode guides which planning and tracker workflows a
  project uses. Design-unit state and inbox records belong to the store. The spec-flow invariants hold in all modes.

- **`Class`** — `Light` / `Heavy` / `Novel`, the design unit's recorded weight (see § Class Model and the
  [classify-design-unit][classify-design-unit] method). `Class` scales the design-authoring ceremony a design unit
  carries — how much spec and planning the work demands — while the structural invariants apply
  uniformly at every resolved value.

### Deferred contract

This strategy codifies the invariants, the scaling axes, and — below — the `Class` model and the spec
forms it selects. What stays downstream is the per-_stage_ realization: how each authoring stage turns
the `planning depth` it resolves into concrete ceremony (whether `draft-*` is authored, the rigor of
each pass), and the per-mode artifact orchestration. The invariants establish what's stable; the
per-stage contract that builds on them lives with the authoring-pipeline surfaces.

### Escape-hatch guardrails

The scaling axes above raise a discipline question: how does the framework keep work from
escape-hatching to lighter ceremony than it warrants? Three mechanisms:

- **The ratchet protects realized work.** `Class` is estimate-then-ratchet: once a stage has
  _authored_ design at some depth, `Class` never drops below that floor (see the
  [classify-design-unit][classify-design-unit] method). An estimate is freely revisable until planning
  substantiates a floor, but realized design-authoring is never silently shed — a design unit cannot shrink
  away from `Heavy` once its weight is real.

- **The wrapper floor makes work earn its shape.** Dropping below a design unit into an Errand is the
  boundary test for Errands and design units, not a convenience — only genuinely single-concern work runs below the
  wrapper. Multi-concern work takes the design-unit shape rather than absorbing scope under a thinner one.

- **Discipline is `Class`-invariant.** Process-task-loop, quality gates, and commit discipline apply
  identically across all three values. `Class` scales design-authoring ceremony, never engineering rigor.

The invariants supply the structural floor; the guardrails above keep that floor intact at every
`Class`.

---

## Branching

ARC work branches use a type prefix ([Conventional Branch][cb-spec] style). Planning needs no branch. Activation
establishes the work branch in the checkout holding the design unit.

### Branch type prefixes

Branch type prefixes are codified in the [`branch-format`][branch-format-method] method. ARC's
default type list and the override mechanism live in that file; the strategy describes only the
mechanism (every design-unit branch carries a type prefix) and its composition with the
[`commit-format`][commit-format-method] method. Branch typing and commit typing are independent
axes: each method overrides independently, and commits within a design unit may use any type from the
project's commit-format type set regardless of the branch's prefix.

### Planning and activation

Discovery, drafting, spec authoring, and task generation can run in a checkout without a work branch. A spawned
`arc start` claims a new worktree detached at the configured base's tip. `arc start --here` claims the current
checkout and leaves its `HEAD` where it stands. The partial-protection workflow proceeds from the base checkout.
See [init-design-unit][init-design-unit] for execution modes.

At activation ARC creates the requested work branch at the base's tip when the checkout is detached or on base.
From any other branch, it takes over that branch. A branch already linked to the design unit keeps its name if its
type matches the requested type, as with a unit returned to Planning by `arc deactivate` or a promoted Errand.
Otherwise ARC uses the requested name, adopting the current branch as it stands if the names already match and
renaming it if they differ.

Activation refuses if another local branch holds the target name, if another work item links the branch to be taken
over, or if a detached checkout holds commits beyond the known base refs. The refusal explains how to preserve the
work. See [activate-design-unit][activate-design-unit] for the activation workflow.

### Single branch per design unit

The work branch is the design unit's primary branch for code delivery. Branch links associate code with the stored
design unit. Metas, drafts, specs, task lists, and companions live in the store and project into the holding checkout.
Other worktrees can see selected sibling views without merging those siblings' code branches.

A unit decomposed or abandoned before activation can end without a branch or PR.

---

## Per-Worktree Isolation

**`active/current/` holds only this checkout's work item.** A design unit's current projection includes its files and
copies of the live cohort documents it names, including the parent document for a nested cohort. Selected views
of other work items lie under `active/in-flight/design-units/<slug>/` or `active/in-flight/errands/<slug>/`.

With `layout.active: flat`, this checkout's own item and its cohort copies lie directly in `active/`. The in-flight
views and the cohort documents' own planned-backlog paths keep their places.

### Concurrency under worktrees

Each occupied worktree has its own current projection. The `arc.inflightView` setting selects sibling views by owner
(`mine`, the default), exact cohort (`cohort`), or all in-flight work (`all`). Individual pins also select items.
`mine` and `cohort` leave out paused items, which `all` and pins still select. Dependency and cohort fields in the
store express coordination across worktrees.

### Acceptance test

Spawn a worktree from base with the default nested layout. Assert that `active/current/` contains exactly that work
item's files plus a copy of each named cohort document, `active/in-flight/` contains exactly the views selected by
the configured setting and pins, and the top level of `active/` has no other entries.

---

## Main-on-Main Pattern

The **physical primary** — the checkout the repository was cloned into — rests on the configured base while its
marker is absent. In that state it is the free launchpad for planning entry, cleanup, grooming, housekeeping, and
Errand allocation (see [§ Errand Work Class](#errand-work-class)). A spawned worktree starts from the configured base,
or from the branch of the work item it materializes when one exists, and holds its own current projection
(see [§ Per-Worktree Isolation](#per-worktree-isolation)).

ARC defines no permanent administrative worktree. Allocation uses the free primary first and, under full
protection, may provision a transient worktree when the primary is occupied or isolation is requested. The pattern
composes with externally spawned worktrees: whatever checkout Git identifies as the physical primary is the
launchpad when its derived role is free.

Two disciplines keep the launchpad dependable. **Base with no marker is the resting state:** a transient role may
occupy the primary as a bounded excursion, and its close returns the checkout to base before removing its marker.
**Design-unit ownership is exclusive.** Full protection spawns design units by default. An explicit in-place start in
the physical primary gives the design unit that checkout's locus until exact teardown or release of the checkout's
occupancy. Teardown releases the checkout's claim and keeps its files. A clean checkout on a work branch ARC created
returns to the configured base, detached at its tip when another checkout holds base; a dirty checkout, or one on a
branch adopted at activation, stays as it is for its owner to switch. While the unit occupies the primary, allocation
refuses any other work there.

### Operational constraint

One worktree per IDE / language-server window. Coordination across worktrees at the editor and
language-server layer is largely outside ARC's control, so the working model is one active worktree per
window rather than machinery to share state across them.

---

## Design Unit Artifact Headers

A design unit's stored artifacts form a chain of authority from the originating request through design, task planning,
and delivery. Drafts, specs, and task lists carry a one-hop pointer to their immediate upstream. The meta carries the
full chain, including the PR URL once recorded.

### Chain of authority

`Origin → Spec → Task List → PR URL`. The draft and spec headers name the origin, and the task-list header names the
spec. The meta carries the full chain end-to-end.

### Per-file header fields

| File      | Header field(s)                                                              | Substantive opening                       |
| --------- | ---------------------------------------------------------------------------- | ----------------------------------------- |
| `meta-*`  | Full chain: `Origin`, `Design`, `Task List`, plus `PR URL` after integration | (none — meta is structural)               |
| `draft-*` | `**Origin:**` (default `[Internal]`)                                         | `**Purpose:**` follows as document thesis |
| `spec-*`  | `**Origin:**` (default `[Internal]`)                                         | `**Purpose:**` follows as document thesis |
| `tasks-*` | `**Design:**` (the upstream spec artifact)                                   | (no thesis — derived execution surface)   |
| `notes-*` | (none — companion to the entire design unit; no formal upstream)             | ([what a reader needs][notes-purpose])    |

### Bounded duplication and drift cost

The header fields that appear in more than one place have defined update points.

- `Origin` appears on `meta-*`, `draft-*`, and `spec-*`. The value is set when the design unit is created and
  effectively never changes.
- `Design` appears on `meta-*` and `tasks-*`. The task-list header names the spec it takes as its input.
  The meta's pointer follows the authoring events for the draft and finalized spec.

Drift risk across the redundant positions is therefore near-zero. `meta-*` retains authority
as the only artifact holding the full chain at any state of the design-unit lifecycle — reading
`meta-*` alone gives a complete trace from origin to delivered PR.

Drafts, specs, and task lists remain **self-describing in isolation**. Their headers carry the upstream reference,
`Origin` for drafts and specs and `Design` for tasks. Notes serve as a companion to the entire design unit.

### `Design` field generalizability

`**Design:**` names the design unit's own design records whatever form the spec takes, and the field name does not lock
to "PRD." The spec may be a `brief`, an `outline`, or a `detailed` PRD or RFC, and a layered design pairs a PRD with an
RFC; § `Design` field value semantics below gives the value at each stage, from the draft to the finished spec. An
external tracker item is not a spec; it belongs in `**Origin:**`.

### `Design` field value semantics

`**Design:**` points to the design unit's ARC-owned design artifacts. On draft creation the pointer gains
`draft-{name}.md`. Finalizing a single spec in a started design unit replaces that entry with `spec-{name}.md` and
removes the stored draft; a pre-start stub keeps its draft until start. A layered design's pointer names its
`spec-{name}-prd.md` and `spec-{name}-rfc.md` pair. A spec's weight is expressed in its H1 and template. Consumers
follow the pointer for every spec form.

**Orthogonal to `Origin`.** The two fields answer different questions: `Origin` is _what prompted
the work_, `Design` is _what defines it_. `**Design:**` names an ARC-owned artifact only; an
external tracker (issue, ticket, upstream discussion) belongs in `**Origin:**`, never in
`**Design:**`.

### Purpose statement lives on the spec

The design unit's purpose statement lives on the spec artifact. Readers of `tasks-*` reach it via the `**Design:**`
pointer, which keeps the purpose in one place as the design develops.

---

## Archival

`arc archive` records an `Integrating` design unit as `Shipped` and places its records in the store's dated archive.
The archive operation retains item history and attempts to publish the archived state. For a design unit whose record
shows no merge, the command asks for `--yes` first. The integration workflow handles code delivery and physical teardown
separately. See [archive-design-unit][archive-design-unit] for the operation and its recovery path.

### Sweep-as-you-go default

`archive.cadence` in `arc-config.yml` sets when the [integrate-design-unit][integrate-design-unit] workflow dispatches
the same store operation:

- **`with-integration`** (default) — archive inline once the merge is confirmed. A refused or failed merge leaves the unit
  `Integrating`, to retry, correct, or withdraw.
- **`manual`** — archive on explicit invocation after merge. The unit stays `Integrating` until that invocation
  records it as `Shipped`.

### Archive directory shape

```text
.arc/completed/<YYYY-qN>/
  <NN>_<slug>/
    meta-*.md, spec-*.md, tasks-*.md, notes-*.md, ...
  <NN>a_cohort-<cohort>/
    cohort-<cohort>.md
  errand-<slug>.md
```

The store assigns each design unit a quarter and a sequence at archival. Under either cadence, the next design-unit
sequence follows the highest numbered entry in that quarter, starting at `01` and using more digits as needed.
The projected folder uses that sequence and the stored slug, and contains the unit's archived files.

When a design unit closes its cohort, the cohort document projects as a lettered sidecar. It normally shares the final
member's number. The store uses the highest qualifying member number assigned in the same operation and quarter,
or the quarter's next number when no such assignment exists. A leaf cohort uses `a`, and a parent cohort uses `b`.
The payload is the cohort document, whose `Parent` field preserves nested-cohort context. An Errand's archived
description projects by slug directly under the quarter.

Archive projections are read-only. Use `arc edit` to open an authorized correction and `arc save` to record the
change and restore read-only access.

### `Class` and async-merge accommodations

The archive operation is uniform across `Class` values. During a review wait, the unit stays `Integrating` in its
checkout. With manual archival, the integration workflow keeps the checkout after delivery closeout until archive and
any cohort closeout are complete. Teardown follows those steps and the code landing.

---

## ROADMAP

ROADMAP is the project **readiness and dependency view** rendered by `arc status --project`. It shows work in flight,
available planned work, and blocked work with its prerequisites. Tier membership expresses readiness. Priority
orders attention within a tier, and `Owner` shows assignment.

Above the tiers, `arc status --project` opens with the **Direction block**: the project's order, from its direction
document, with the reason for each place and where the named design units stand. The tiers say what can start, and the
order says what the project wants first. See [Planning Module][planning-module] § Direction.

### Source of truth

The project view reads the stored design-unit metas and lifecycle placement. It takes each canonical name from the
record's current slug, the name used in `Depends On` edges, and resolves dependencies through the store's identity
and lineage evidence. The view reads `State`, `Owner`, `Depends On`, `Cohort`, and `Priority` from the stored meta.

**Priority anti-inflation.** A soft cap on concurrent `P1`s keeps "top focus" meaningful. Use `P2` for elevated
attention and `P3` for the baseline. The cap is a project discipline.

### Dependency satisfaction

A listed dependency is satisfied when its target is verified as shipped. An absent or unresolved target stays
unsatisfied and produces a diagnostic when evidence is missing. Stored lineage can resolve a retargeted edge.
Other dispositions can require reconciliation. Archiving a target changes the verdict on the next render while
the dependents' written edges remain available for reconciliation.

### Derived state

`arc status <slug>` resolves the stored `(phase, location)` pair to `nonexistent`, `provisional`, `planned`,
`planning`, `active`, `integrating`, `parked`, or `shipped`. The project view groups the records by placement,
phase, dependencies, and any saved pause. Provisional and shipped work normally contribute evidence without rows.

- **In Flight** — unpaused design units in active placement, including started `Planning` units.
- **Ready** — unpaused planned work in the `Planning` phase with satisfied dependencies.
- **Blocked** — unpaused planned work in the `Planning` phase whose dependencies keep it from readiness.
- **Paused** — design units carrying a saved pause, with the reason, what they wait on, whether they are open to takers,
  and any review or resume mark.
- **Parked** — unpaused records with the `(Active, planned)` pair. Use the store's pause and resume workflow for
  setting work aside and clearing the pause.

### Render algorithm

1. Read the store's lifecycle inventory and select the standing design-unit records, with diagnostics for unresolved
   records or names.
2. Derive readiness using stored dependency verdicts, including shipped targets and applicable lineage.
3. Group records into the tiers above. Band **Blocked** by the longest unresolved blocked-dependency chain, shallowest
   first, so the earlier bands show the prerequisites that stand closer to readiness.
4. Render each tier in table order. The project view points to the provisional backlog for pre-commitment thinking.

### Render standard

ROADMAP and [`STATUS.USER`](#statususer-view) share the table renderer and row order. Each view prints its rendered
output on demand.

- **Project In Flight** — State · Design unit · [Priority] · Owner · Depends on · Cohort
- **Project Ready, Blocked, and Parked** — Design unit · [Priority] · Owner · Depends on · Cohort
- **Project Paused** — the In Flight columns plus Reason · Waits on · Open to takers · Mark
- **`STATUS.USER` In Flight** — Design unit · State · Class · [Priority] · Depends on · Cohort
- **`STATUS.USER` Ready** — Design unit · Class · [Priority] · Cohort

**Sort key.** Rows order by `(priority, cohort, canonical name)` within each tier or depth band. Priority runs
`P1 → P2 → P3` and a missing value sorts as `P3`. The full cohort path sorts before the canonical name breaks ties.
Uncohorted work follows named cohorts, and the display shows the cohort's leaf segment.

**Column rules.** Priority appears when at least one row supplied to the renderer carries a value. The stored project
and user Ready rows supply `P3` as the default. Class always renders in the user tables, where an explicit `[TBD]`
is a value and an absent field uses an em dash. The renderer pads columns to shared widths. Both views derive their
output from the evidence read for that invocation.

### Regeneration fire-points

The view renders when requested. Start, activation, archive, abandonment, decomposition, pause, resume, and backlog
transitions change its stored inputs. Edits to rendered fields take effect when the store accepts them. The status
fetch option pulls remote store state before rendering. Address any diagnostic about incomplete evidence.

### `STATUS.USER` view

`arc status --user` renders **In Flight** and **Ready** for the current identity's work balance. Ready uses the shared
project readiness rules and selects work owned by the current identity or by no one. In Flight uses active design-unit
records and includes started Planning work and paused work. Solo mode includes the project's in-flight work. Team mode scopes
that slice to the current identity and unowned work. Its dependency column shows edges to units in that slice.
Local checkout and ref evidence describes where work can be found, including work whose record is available locally
while its checkout is elsewhere.

Each invocation renders both slices from available local store state by default. A fetch request pulls remote store
state before rendering, unless the request selects local operation. Inspect the reported warnings when the pull or
the in-flight evidence is incomplete. Both tables show `Class` and use the shared sort key in § Render standard.

---

## Discovered Work During a Design Unit

Unplanned work that surfaces during a design unit — inline fixes, atomic tasks, larger concerns outside the design unit
— routes per [DEV-RULES.ARC][dev-rules-arc] § Discovered Work Routing (inline / errand / capture). That section defines
the concern-identity anti-rider test. Defer a concern by capturing it in the personal inbox and saving the entry to the
store. Use [route-discovered-work][route-discovered-work] to route captured work to its authoritative home.

---

## Branch Protection Modes

ARC defines two branch protection modes configured in `.arc/system/arc-config.yml`
(`branch.protection` setting).

Protection mode governs how code reaches the base branch. Design-unit planning and lifecycle live in the store in
both modes. Protection also selects the Errand mechanism described in [§ Errand Work Class](#errand-work-class).

### Mode Summary

| Mode                              | Design-unit code   | Errand code               |
| --------------------------------- | ------------------ | ------------------------- |
| **Partially protected** (default) | Work branch        | Direct base commit        |
| **Fully protected**               | Work branch and PR | Short-lived branch and PR |

### Partially Protected (Default)

The design-unit workflow proceeds from the base checkout, and formal planning can happen there. Activation establishes
the work branch for design-unit delivery. Routine commits may go directly to the base branch as documented exceptions:

- Framework maintenance: documentation updates, linting fixes
- Maintenance commits outside the design unit (no associated task list or design-unit branch)

### Fully Protected

Code changes require branches and PR review. Design-unit planning and operational edits go to the store. See
[§ Planning and activation](#planning-and-activation) for branchless entry and work-branch selection.

---

## Errand Work Class

A work item is a design unit or an Errand. Both share commit and review machinery.
[classify-design-unit][classify-design-unit] boundary test 1 routes the concern.

- **Design unit** — a concern that clears the record test. It carries a stored meta and follows the lifecycle from
  Planning through Active and Integrating to Shipped. Activation establishes its work branch.
- **Errand** — a concern below the record-test floor. One indivisible concern is bounded to a single session,
  typically one review increment. A determinate sweep may take several commits or bounded in-session review passes.

In the store, a full-protection Errand and a design unit are two types in one work-item family. Each has a
project-scoped UID, a slug in the shared namespace, a lifecycle location, and, once assigned, an owner.

### Two layers — one character, a mode-scaled mechanism

- **Character layer (universal).** The record test applies in every protection mode.
- **Mechanism layer (mode-scaled).** Partial protection delivers the Errand as a direct base commit, which is its
  completion record when the Errand made one; an Errand closed without a commit leaves no completion record. It uses a
  local occupancy marker and has no stored work-item record, description, or lifecycle.
  Full protection gives the Errand a stored record and an `errand-<slug>.md` description. The record tracks the
  lifecycle and becomes the completion record on close. A PR remains the source of merge status.

Both modes share the Errand vocabulary, the [run-errand][run-errand] workflow, and review-increment discipline.

### Decision matrix

Incidental work you have **committed to do yourself, soon** routes through this matrix. Defer other work as an inbox
capture for later triage under [DEV-RULES.ARC][dev-rules-arc] § Discovered Work Routing. A coordination write-back
your **own design unit's spec already claims** belongs to that design unit. For incidental work,
[classify-design-unit][classify-design-unit] boundary test 1 decides whether the concern needs the design unit wrapper.
**Self-contained vs. cross-cutting** decides how an Errand routes.

| Once committed to act ↓             | **Self-contained** (own scope) | **Cross-cutting** (foreign-owned artifact)         |
| ----------------------------------- | ------------------------------ | -------------------------------------------------- |
| **Maintain** — an existing artifact | Errand · cheap-branch path     | Errand · advisory gate when the owner is in flight |

Making a new stub is [route-discovered-work][route-discovered-work]'s `new-stub` outcome for a concern the record
test calls a design unit, a transient act through `arc stub`. A stub change that
also touches a foreign artifact is two concerns: make the stub, and route the foreign edit
as its own maintain Errand.

The record test alone decides the wrapper. A roadmap slot is when, not what: Errand-shaped work for later waits in an
inbox. It is a personal `§ Errand` capture until triage places it or a person approves it, and then an entry in the
project inbox, or in the project's own tracker under `pm.mode: external`. An owner follows from the wrapper and never
decides it. A dependency is waiting, which record question 1 excludes. As a symptom check, re-examine a candidate too
large to review in one window against the four questions; size alone may describe an extended Errand and never decides
the line.

**Self-contained vs. cross-cutting — the Errand-routing axis.** A self-contained Errand takes the cheap-branch path
below. A cross-cutting Errand targets a foreign-owned artifact. An in-flight overlap triggers an advisory
coordination check. Coordinate with the owning work item or sequence the edit after its work. The advisory check
surfaces overlap. Store write rules govern who may save the target, including owner and checkout requirements on
active records.

**Coordination write-backs belong to their originating design unit.** A propagation qualifies when the design unit's
spec scopes it in, it mechanically carries that unit's decision into the downstream artifact, and it lands in
that artifact's authoritative record. Coordinate with its owner and save through the target record's edit surface.
An accepted store write settles the operational change. Code and documentation kept in Git follow the ordinary PR
path. Route unrelated fixes as Errands or captures and leave downstream design decisions with the design unit that owns
them. See [DEV-RULES.ARC][dev-rules-arc] § Discovered Work Routing and [Concurrent Work][concurrent-work].

### Cheap-branch path

Under partial protection an Errand commits directly to the base branch. Under full protection it uses a short-lived
branch and, for a code change, a PR. The full-protection branch type defaults to `chore`, with `fix`, `refactor`, and
`hotfix` available. The store holds the Errand's identity and active placement. The holding checkout projects
its description, which is the home of any entries held by the Errand.

In either mode, write the `Context: standalone (...)` footer. Its vocabulary is
`maintenance | planning | documentation | refactor`. See [`commit-footer`][commit-footer-method].

An exact paused WIP head or awaiting-merge change request can outlast local occupancy. The Errand stays active in
the store, and a later session re-enters the same generation. The saved tail supports operational re-entry for the
same atomic concern.

**Close.** Under full protection, close places the Errand at `completed` and archives its description with the record.
An awaiting-merge Errand takes the merged-PR proof path, even if its branch tip equals base. An open Errand closes on
unchanged-base proof when the Errand branch, local base, and remote base have the same tip, or otherwise on a verified
merged PR. A paused Errand resumes before it closes. The merged-PR path records the actual landing commit. An
unchanged-base close has no landing commit. Closing leaves the inbox untouched.

**Abandon.** Under full protection, abandon also completes the record's placement. It returns each description
entry to its original list when that list is the project inbox or the abandoner's own personal inbox. Other entries
go to the abandoner's personal inbox. An entry held by another open Errand stays there. A destination ID collision
refuses the return and reports how to repair it.

**Promote.** Under full protection, `arc errand promote` changes the item's type from Errand to design unit under one
UID in a single store write bound to the version it read. The work branch and checkout marker follow that write.
Retrying the same promotion finds the design-unit meta and reads the Errand record and exact cut commit from store
history to finish the branch and occupancy steps. It refuses when the target branch points elsewhere, the created
branch link is missing, or the caller lacks ownership. Partial protection supports ordinary design-unit entry when
the concern crosses the record-test floor.

### The cut→occupy invariant

`arc errand open` establishes the checkout role before work begins. Full-protection entry records the Errand's
identity and allocates the free primary or a spawned transient worktree. Partial-protection entry occupies only
the free primary and refuses when that checkout is unavailable. Allocation preserves any existing design-unit claim.

### Entry path

The [run-errand][run-errand] workflow uses the primary or spawned transient locus returned by the entry verb. A
full-protection Errand starts with a description for the concern or takes an entry from an inbox. Inbox entry moves into
the description in the same store batch as the new Errand and removal of the starter's matching queue reference. In the
same clone, a start refuses an entry that changed after it was read. If the entry was edited in another clone meanwhile,
the edited version stays in its inbox and the Errand holds the version the start read; the inbox marks that copy while
the Errand is open.

In partial protection the start makes the same checks before it takes the checkout, and the entry stays in its inbox
while the Errand runs. Once entry succeeds, ARC drops the starter's matching queue reference in its own write. If that
write is refused, the Errand stays open, the reference stays queued, and ARC reports the error. For entry by ID, close
removes the originating entry only at the version recorded at start. It leaves and reports an entry edited since start
and reports an entry that is already gone. Abandon leaves the entry in the inbox.

In either mode a person's Errand queue is an ordered list of inbox references and makes no claim on the entries. A start
takes its own reference off even when it was re-ranked meanwhile; one re-ranked in another clone stays queued.
`arc errand queue` lists the references in rank order. `arc errand queue set` replaces the whole queue. It refuses, and
changes nothing, when the queue is not as it was listed or when an entry that joins has changed, moved or started since
it was seen. Two clones that place one entry differently leave a conflict at their next sync. The listing shows it with
both versions, and a set settles it only by naming it.

### Batch execution — the sequential drain

A slate of Errands — the entries chosen at a housekeep drain, an approved cleanup sweep — executes **sequentially, under
one session**: the operator scopes and approves the slate up front, then a single agent works it entry by entry, each
Errand still closing its own review increment, in lockstep to completion. The session uses the main worktree when it is
available and an ephemeral worktree when the main worktree is occupied or isolation is preferred. Attention is the
bottleneck a batch actually contends with — the human is the serial approval gate — so parallel errand execution buys
little wall-clock while multiplying the tracking burden. Dispatching errand executions to concurrent sub-sessions is not
the default, and a session per errand is an anti-pattern (the concurrency posture: [Concurrent Work
Strategy][concurrent-work]). When a drain feels slow, tighten per-errand overhead rather than adding parallelism.

---

## Directory Structure

### Active Work

```text
.arc/active/
  current/
    meta-<slug>.md        # design-unit metadata and phase
    draft-<slug>.md       # planning synthesis when present
    spec-<slug>.md        # formalized design when present
    tasks-<slug>.md       # task list when generated
    notes-<slug>.md       # optional working context
  in-flight/
    design-units/<slug>/  # selected views of other design units
    errands/<slug>/       # selected views of other Errands
```

The default nested layout gives the claimed item the `current/` directory. See
[§ Per-Worktree Isolation](#per-worktree-isolation) for cohort copies, sibling views, and flat layout.
A full-protection Errand projects `errand-<slug>.md` as its description. A started design unit can project its draft
alongside the rest of its planning state. Artifact applicability follows [§ Spec-Flow Invariants](#spec-flow-invariants).
The meta also holds the completion content: the Release Notes Entry, the Completion Notes when the landing differs from
its plan (always with a private delivery plan), the PR URL, and the Completed date.

### Alignment

The stored work item supplies the slug for its projected files. A design unit's archive placement supplies the quarter
and sequence for `.arc/completed/<quarter>/<sequence>_<slug>/`; an archived Errand's description sits directly under
its quarter as `errand-<slug>.md`. A branch link identifies the code branch independently of those paths.

---

## Team Coordination

See [Team Coordination Strategy][team-coordination] — ownership, interlock-release coordination,
planning dependencies across design units, and external tracker integration.

---

## Planning Module

See [Planning Module Strategy][planning-module] for arc-in-git capture, backlog routing and promotion, and scaling
guidance.

---

[team-coordination]: strategy-team-coordination.md
[planning-module]: strategy-planning-module.md
[concurrent-work]: strategy-concurrent-work.md
[state-storage]: strategy-state-storage.md
[run-errand]: ../../../system/workflows/arc/supplemental/run-errand.md
[init-design-unit]: ../../../system/workflows/arc/design-unit-lifecycle/planning/init-design-unit.md
[promote-design-unit]: ../../../system/workflows/arc/design-unit-lifecycle/promote-design-unit.md
[classify-design-unit]: ../../../system/methods/classify-design-unit.md
[activate-design-unit]: ../../../system/workflows/arc/design-unit-lifecycle/activate-design-unit.md
[verify-design-unit]: ../../../system/workflows/arc/design-unit-lifecycle/verify-design-unit.md
[prepare-design-unit]: ../../../system/workflows/arc/design-unit-lifecycle/prepare-design-unit.md
[integrate-design-unit]: ../../../system/workflows/arc/design-unit-lifecycle/integrate-design-unit.md
[archive-design-unit]: ../../../system/workflows/arc/design-unit-lifecycle/archive-design-unit.md
[dev-rules-arc]: ../../../system/rules/DEV-RULES.ARC.md
[branch-format-method]: ../../../system/methods/branch-format.md
[commit-footer-method]: ../../../system/methods/commit-footer.md
[commit-format-method]: ../../../system/methods/commit-format.md
[cb-spec]: https://conventional-branch.github.io/
[route-discovered-work]: ../../../system/methods/route-discovered-work.md
[notes-purpose]: ../../../system/methods/planning-review.md#the-design-units-notes
