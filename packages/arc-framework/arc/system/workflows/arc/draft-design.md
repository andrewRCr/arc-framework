---
purpose: >-
  Shape the design draft — the first authoring stage — resolving planning depth and the design unit's Class before
  spec creation.
audience: collaborative (human and agent)
arc:
  methods:
    - route-discovered-work
    - resolve-planning-depth
    - classify-design-unit
    - assess-boundary-fit
    - assess-draft-readiness
    - planning-review
    - assess-design-proportionality
    - source-grounding
---

# Workflow: Draft Design

For every write — authoring, revision, gate iteration, and folds — a claim that states what shipped code does names
the code that does it, in backticked symbol form, per [source-grounding][source-grounding].

The first authoring stage — peer to [create-spec](create-spec.md) and [generate-tasks](generate-tasks.md).
It shapes the design before a spec crystallizes it: surface the problem, work the alternatives, and settle the
direction, producing a `draft-*` of the right richness — or, when the design is already determinate, no draft at
all. The `arc-plan` skill dispatches into this workflow.

This stage reads the **derivation** axis: how much design must be authored before a competent engineer can
start.

---

## Planning entry

**Session-init grooming resume:** `subjectKind: "groom"`, `subjectKey`, and `generation` identify the selected
existing grooming set. Continue in its current checkout at **Resolve depth & Class**, without treating the set key
as a backlog stub.

**Session-init planning entry:** `stub` identifies the selected backlog stub.

A draft belongs to a design unit and can only be saved as part of that unit's records. For a named idea, follow the
state after the arrow in `arc status <slug>`:

- **`provisional`, `planned` or `planning`** → continue to **Resolve depth & Class**.
- **`shipped` or `nonexistent`** → the idea has no design unit yet. If a shipped unit had the name, tell the developer.
  Then choose a route below.
- **Any other state** → its design is settled, so don't draft it here. Tell the developer that changing it belongs to a
  session in that unit's own checkout, and that a separate idea needs another name.

For an idea with no design unit yet, choose a route based on whether the idea warrants a design unit and **confirm with
the developer** before acting:

- **start now** — warrants a design unit → `arc start <name> --new`, then draft in its checkout.
- **stub** — defer → `arc stub <name>` with `--commitment provisional|planned` and `--priority`. For a planned
  stub, resolve Class with [`classify-design-unit`][classify-design-unit] first and pass `--class <Class>`. Choose
  `provisional` when Class is unresolved.
- **errand** — atomic, outside any design unit → run it through the errand path, not a draft.

**Stage pointer** — no entry write: the init scaffold seeds `Current Workflow = draft-design`, the stage this
workflow opens.

## Resolve depth & Class

Make **one derivation-axis read** — the problem framing / origin plus a quick compose-vs-invent scan — then run
[`resolve-planning-depth`][resolve-planning-depth] and [`classify-design-unit`][classify-design-unit] off it: one
read drives both, yielding this stage's **level** (`low` / `medium` / `high`) and confirming-or-ratcheting
**`Class`**, born here at its first touchpoint. The methods own how the read maps to a level, and the mid-stage
re-entry valve.

Off the same read, run [`assess-boundary-fit`][assess-boundary-fit] — the cheap boundary confirm paired with
`classify-design-unit`'s lower-bound read. Dispatch its one selected outcome:

| Outcome                                           | Owner                   | Action                                                                                                                                         |
| ------------------------------------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `stays one design unit`                           | Current authoring stage | Record outcome and evidence basis in existing draft decision prose; continue whole and stay silent while evidence is materially unchanged.     |
| `cut-map`                                         | `decompose-design-unit` | Route the complete cut-map to that workflow; it alone owns the transform.                                                                      |
| `stays one design unit + delivery-plan candidate` | Current authoring stage | Record outcome and evidence basis in existing draft decision prose; author the draft slice-aware without publishing or binding delivery state. |

The selected result is sticky planning judgment. At later fire-points, compare the evidence semantically and
re-raise only for a material new-evidence delta, never for mere invocation, elapsed time, or restatement. No CLI
parser, fingerprint, schema, or new decision record is introduced.

The resolved level selects this stage's path below — the stage default, re-selectable, never below the
derivation floor.

## Assess design proportionality

Run [`assess-design-proportionality`][assess-design-proportionality] whenever a candidate direction introduces a
material mechanism, before elaborating it. Pass the current problem framing and candidate direction, plus key
existing substrate pointers when useful. On `revise`, correct the candidate within this drafting loop; on
`proportionate`, continue silently.

Re-run the method over the settled candidate at loop exit before the readiness and interlock boundary. A `revise`
result remains in the drafting loop. Record non-obvious justification in the draft's existing decision structure,
not as a proof-of-check marker.

## Draft in the resolved level

Each level maps to a path — the drafting procedure at that depth. Run the one the entry read selected; if a path
surfaces heavier derivation than the read assumed, step up.

Whatever the path produces, the scope boundary it records is what the spec inherits — author it as a handoff
surface, not a private note.

On a draft-producing path, run `arc view meta --for {name} --path` for the selected design unit and write
`draft-{name}.md` beside that meta file, including when drafting for a backlog stub.

### What a draft holds

Keep a detail only if a decision in the draft would change were the detail different; when unsure, keep it. A decision
is a choice someone would approve or could object to: what the work does or promises, who may do what, what is in scope,
which approach it takes, what cost or limit it accepts, how success is judged, or which unit owns something. How the
code carries a choice out is the spec's, and a detail worth keeping for its author goes under a `## For the spec`
heading after the design's own sections, one line each.

State each rule once and point to it from elsewhere. Answer a review finding the same way: change the decision, or
correct the fact it rests on, and add nothing about how the code will do it.

### `low` — quick determinacy-confirm (no draft artifact)

The design is determinate; there is nothing to derive. Confirm that directly: state the intent, the scope
boundary, and the one falsifiable signal that says it worked. No `draft-*` is produced — carry the confirmation
to create-spec. If the confirm surfaces unexpected open design, step up.

### `medium` — bounded draft

A bounded set of open decisions to settle — a design composed from existing patterns, not one that must be
invented. Read an existing `draft-*` first if present, then gather context only for the specific gaps and
assumptions in question — targeted, not broad. Author `draft-{name}.md` from [template-draft.md][template-draft]
and work it to settled: problem / motivation, the alternatives and the leaning decision, unknowns and
assumptions, scope. A round or two of refinement is fine — what marks this level is a _bounded_ design space,
not a pass count. Step up when the space proves open-ended: exploration or invention rather than composition.

### `high` — iterative shaping (evolving draft)

An open-ended or substantial design must be authored. Shape it as an evolving `draft-*`, looping until it
reaches **formalization-ready** — at the depth this design demands (the readiness states below).

**Novel overlay** (`Class == Novel`, advisory). When the invent-vs-compose read lands `novel`, open the `high`
path with a **free-form, self-sequencing orient-then-research sub-phase** — never a preemptive research dump.
**Orient first:** establish what is known and unknown and where the compose-vs-invent boundary actually falls;
the research to do emerges from that orientation, not from a fixed checklist. Its output populates the rich
`draft-*`'s discovery / research / alternatives sections (optional scaffolding) — no separate artifact. A
recommendation, not a gate: accept, decline, or right-size it; the iterative shaping loop below then runs as
usual.

1. **Start.** If a `draft-*` already exists (a prior idea or session), read it as the continuity artifact — do
   not rediscover from scratch. Otherwise start from the problem framing.
2. **Gather context** as the design needs it; note relevance and skip what doesn't apply: project direction (where this
   fits in the project's order, which opens `arc status --project`, and among the units below it); related prior work
   (active and archived design units touching this area — decisions made, what was deferred); captured ideas (backlog or
   inbox entries, other drafts), where an entry the draft takes in moves to the design unit's list first, by
   [route-discovered-work][route-discovered-work]'s folding order; design context (ADRs and project strategies that
   constrain the approach); codebase state (modules and patterns the work would touch).
3. **Facilitate.** Surface ambiguity, assumptions, alternatives, risks, and scope boundaries — and follow the
   ambiguity rather than force a sequence: when something is underspecified or contradictory, work it through
   before moving on. Prompt material, not a questionnaire: problem and motivation; success and boundaries;
   alternatives and why; assumptions and unknowns; risks and dependencies; the minimum viable version. The
   developer formulates _with_ the agent; **the agent does not produce a finished design for sign-off** ·
   `[invariant]`.
4. **Re-synthesize** into the draft each pass, and record continuity so the next session resumes without
   re-deriving: the draft's **readiness state** (below), what is **Resolved**, the **Open** items (masked design
   decisions, unvalidated assumptions, soft scope boundaries), and the **Next** move. This matters most for
   multi-session work — common at `Class: Novel`.
5. **Amend** the draft as each open decision settles, and loop until formalization-ready.

**Readiness states — one bar, depth-relative distance.** The draft moves through a progression toward the
formalization-ready gate:

- **fresh** — no `draft-*` yet; the idea is still being shaped.
- **rough** — a `draft-*` exists but carries significant gaps or unresolved direction.
- **maturing** — scope is known; the open items are detail-design, not fundamentals.
- **formalization-ready** — exploration is stable and every settle-able decision is settled; a suitable input
  for create-spec.

At loop-exit, assess the draft's formalization-readiness with the [assess-draft-readiness][assess-draft-readiness]
method. On **ready**, the draft crosses into create-spec; on **not-ready**, re-synthesize against the returned gaps and
keep iterating. For a gap of entries in the design unit's inbound list (a nonzero pending count from `arc inbox <slug>`,
with the design unit's UID in place of the slug when it is `personal` or `project`), run
[route-discovered-work][route-discovered-work] at this owner's-pass fire-point:

```yaml
route-discovered-work:
  entry: each inbound entry
  door: owner's planning pass
  host: the design unit whose inbound list holds the entries
```

At the Owner's pass, show each outcome and its `_Shapes:_`, any Owner-decided pair, and the coupled target's horizon
advisory. On confirmation, execute through the binding and leave the dispositions table. Its removals come last: before
removing any entry, run `arc check increment`, then save the pass's edits and confirm they are stored, by the `arc save`
and `arc status --json` steps under [Capture the draft](#capture-the-draft). That save approves nothing; the approval
there still governs the finished draft. Then remove each entry the pass settled here with
`arc entry remove <id> --from <list> --expected-version <version> --as <kind> --reason <text>` at the version it
reviewed, settle a changed one again, and re-assess readiness. This is the pass that makes the draft ready; it leaves
the pending count at zero. These readiness states describe a draft's maturity for cross-session continuity; a draft is
`formalization-ready` when the method returns `ready`.

**Coherence-consolidation (`high`-only, suggest-not-enforce).** A draft that iterates across many sessions
accretes superseded sketch beside current design — the design can be settled while the document is not yet a
single coherent input. Amend each pass (above), then reconcile the accreted layers with a holistic rewrite.
Three leans, never hard gates:

- **Consolidate before formalization-ready.** Reconcile the accreted layers into one coherent input before the
  draft crosses into create-spec.
- **Interim softcap.** When accretion makes the draft costly to _resume against_ mid-loop — each session
  re-parsing a pile of separate amendments to continue — suggest an integrating rewrite _before_ everything is
  settled, so derivation runs against a clean artifact rather than a growing pile.
- **No silent detail loss.** Every consolidation, interim or final, preserves each settled decision and surviving
  detail; self-check the rewrite against the pre-rewrite layers. Dropping superseded sketch is what a
  consolidation is _for_ — drop it deliberately and name what went, in the draft or to the developer. Substance
  disappearing unremarked is the failure, not removal itself.

A single-sitting draft is coherent by construction and clears all three criteria at once; they bite only when
accretion is real.

## Capture the draft

Run [planning-review's author checks][planning-author-checks] and [independent offer][planning-offer] at this
stage gate, then its [findings and pass record][planning-findings].

```yaml
planning-review:
  artifact: draft
  artifacts:       # draft-{name}.md or determinacy confirmation + upstream chain + neutral key-file pointers
  class:           # resolved Class
  prior-findings:  # recorded history; fresh-loop first pass takes ended-loop findings, not folds, as context
```

On a draft-producing path, run `arc check increment` before readiness approval and report its result.

> [!IMPORTANT]
> `workflow-interlock`: Stop when the draft (or determinacy confirmation) is ready. Surface it for review; await
> approval before persisting `Class` or advancing the stage. ARC may already have stored the draft; that approves
> nothing.

**Re-entry valve (the loop's floor-raising back-edge):** follow
[resolve-planning-depth's mid-stage route][resolve-planning-depth] when the design runs deeper than the resolved
level authored. Below `high`, re-enter this derivation headwater higher. At `high`, offer a return to the facilitated
shaping step over the named locus, from the problem and alternatives, the `Novel` ratchet when invention is required,
or boundary assessment when concerns can stand apart. Accepting a return ends the loop as `re-entered`; re-run
readiness after shaping, then offer a fresh loop with a fresh cap and the ended loop's findings as context.

On approval, run [planning-review's post-settle reread][planning-reread] as the final review. On a draft-producing
path, run `arc check increment` again if draft text changed after the first request, including review amendments
or this reread, then save:

```bash
arc save
```

If `arc save` refuses, apply its reported remedy and continue once the edits are saved. After a successful save, inspect
`arc status --json`. Before the `Class` write, require a ready projection with no `files` or `copies` entries for the
draft or any other record edited here and no unresolved ARC conflict blocks in those files. Report outstanding
conditions, finish pending edits, and apply any reported remedies. Recover the intended edits from each aside copy
before removing it. Resolve conflict blocks in place and remove their markers and any resolve-by-hand line. Then repeat
the check, save, and status check.

Persist the resolved `Class` with `arc set-class <Class> <slug>`. The `Class` decision is live from the entry read —
it drove this stage's depth immediately — but its write lands here, at the capture.

**Groom-and-stop.** End a pre-start stub session here after the named Class write and any draft save. Resume by
re-invoking `--plan <stub>`.

For a started design unit in `Planning`, verify that `arc locus` shows this checkout holds the selected unit. If this
path produced a draft, run `arc repoint-design draft-created` to point Design at it. When the design is ready for
create-spec, run `arc set-stage create-spec --advance` to advance with the `[begin current workflow]` sentinel.

---

## Next Step

Run [create-spec](create-spec.md) — it re-reads the derivation axis at its own entry, with the draft (or the
determinacy confirmation) as its richest evidence. The draft's _shape_ carries forward, not a depth value: the
planning-depth level is never recorded.

---

[resolve-planning-depth]: ../../methods/resolve-planning-depth.md
[assess-design-proportionality]: ../../methods/assess-design-proportionality.md
[classify-design-unit]: ../../methods/classify-design-unit.md
[assess-boundary-fit]: ../../methods/assess-boundary-fit.md
[assess-draft-readiness]: ../../methods/assess-draft-readiness.md
[template-draft]: ../../../reference/templates/arc/design-unit/template-draft.md
[source-grounding]: ../../methods/source-grounding.md
[route-discovered-work]: ../../methods/route-discovered-work.md

[planning-author-checks]: ../../methods/planning-review.md#author-checks
[planning-offer]: ../../methods/planning-review.md#independent-offer
[planning-findings]: ../../methods/planning-review.md#findings-and-pass-record
[planning-reread]: ../../methods/planning-review.md#post-settle-reread
