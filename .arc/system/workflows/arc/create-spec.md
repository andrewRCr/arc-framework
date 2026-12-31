---
purpose: >-
  Crystallize the design into a spec at the resolved form — the second authoring stage — selecting and emitting
  the matching template.
audience: collaborative (human and agent)
arc:
  methods:
    - route-discovered-work
    - resolve-planning-depth
    - classify-design-unit
    - assess-boundary-fit
    - assess-draft-readiness
    - assess-design-proportionality
    - spec-review
    - planning-review
    - source-grounding
---

# Workflow: Create Spec

For every write — authoring, revision, gate iteration, and folds — a claim that states what shipped code does names
the code that does it, in backticked symbol form, per [source-grounding][source-grounding].

The second authoring stage — peer to [draft-design](draft-design.md) and [generate-tasks](generate-tasks.md).
It crystallizes the design into a **spec** at the form the work demands: a one-paragraph `brief`, a
decision-recording `outline`, or a full `detailed` spec (subtyped PRD or RFC). It reads the **derivation** axis
— how much design must be authored before a competent engineer can start — resolves the form, selects the
matching template, and emits a finalized spec the task list is built from and validated against.

**Stage boundary.** The open-ended shaping of the design — surfacing alternatives, settling direction — is
[draft-design](draft-design.md)'s. By the time create-spec runs, that design is settled (in a `draft-*`, or
determinate enough to need none); this stage **crystallizes** it. Discovery here is spec-completeness, not
design exploration: if it surfaces unsettled _design_ (a real open decision, not merely unwritten detail), that
is a derivation signal — step back to draft-design rather than re-opening shaping here.

**Not the PROJECT-PRD.** This workflow produces design-unit specs, not the project-wide constitutional PROJECT-PRD
— for that, use [02_define-project.md](initial-setup/02_define-project.md).

**Mark the stage** on entry for a started design unit in `Planning` without a draft. Verify with `arc locus` that
this checkout holds the selected unit, then run `arc set-stage create-spec` to correct a stale `draft-design`
pointer for handoff.

---

## Resolve depth & Class

Make **one derivation-axis read**, then run [`resolve-planning-depth`][resolve-planning-depth] and
[`classify-design-unit`][classify-design-unit] off it: one read drives both, yielding this stage's **level** (`low`
/ `medium` / `high`) — which it maps to the spec **form** (`low` → `brief`, `medium` → `outline`, `high` →
`detailed`) — and confirming-or-ratcheting **`Class`** against that same read. The methods own how the read maps
to a level, and the mid-stage re-entry valve.

Off the same read, run [`assess-boundary-fit`][assess-boundary-fit] — the boundary confirm paired with
`classify-design-unit`. Dispatch its one selected outcome before crystallizing the spec:

| Outcome                                           | Owner                   | Action                                                                                                                                                        |
| ------------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stays one design unit`                           | Current authoring stage | Record outcome and evidence basis in existing spec decision prose; continue whole and stay silent while evidence is materially unchanged.                     |
| `cut-map`                                         | `decompose-design-unit` | Route the complete cut-map before crystallizing a monolith; that workflow alone owns the transform.                                                           |
| `stays one design unit + delivery-plan candidate` | Current authoring stage | Record outcome and evidence basis in existing spec decision prose; make discovery and spec emission slice-aware without publishing or binding delivery state. |

The selected result is sticky planning judgment. At later fire-points, compare the evidence semantically and
re-raise only for a material new-evidence delta, never for mere invocation, elapsed time, or restatement. No CLI
parser, fingerprint, schema, or new decision record is introduced.

The richest evidence is the **`draft-*`** when one exists (from draft-design): read it as the primary input, and
let its produced shape indicate the form — a rich, fully-shaped draft feeds `detailed`; a thin draft or a
determinacy-confirm feeds `brief` / `outline`. With no draft, read the standing `Class` plus the problem
directly, narrowing to a **brief-vs-outline** disambiguation.

Settle the design unit's inbound entries through [§ Inbound entry check](#inbound-entry-check) before the draft feeds
the spec. Then assess formalization-readiness via the [assess-draft-readiness][assess-draft-readiness] method; on
**not-ready**, surface the returned gaps and resolve them inline (or return to drafting) before investing in spec
writing.

The resolved form is this stage's default — re-selectable, never below the derivation floor; it selects the
discovery pass below and the template at Write and save. The `**Class:**` decision is live from this read but
its write defers to Finalize.

### Inbound entry check

Run `arc inbox personal --target {name} --json` for the captures that still name this design unit, and
`arc inbox <list> --json` for its inbound list, where `<list>` is `{name}`, or the design unit's UID when `{name}` is
`personal` or `project`; `--target` always takes `{name}`. A `refused` listing stops here until its remedy is applied.
If the inbound list's pending count is nonzero or the personal listing is `named`, run
[route-discovered-work][route-discovered-work] at this owner's-pass entry-check fire-point:

```yaml
route-discovered-work:
  entry: each inbound entry, and each listed capture
  door: owner's planning pass
  host: this design unit
```

Show each outcome and its `_Shapes:_`, any Owner-decided pair, and the coupled target's horizon advisory at the Owner's
pass. On confirmation, first move each listed capture that folds here into the inbound list with `arc route`, at its
listed version, so that nobody starts it as an Errand meanwhile. If a move is refused, copy nothing from that entry and
list it again, or take the binding's step for queued entries when the code is `entry-queued`. Then list each moved entry
again, since a move gives it a new version, and take back to the pass any that no longer says what was decided. Every
other entry keeps the version it was decided at. Execute through the binding and leave the dispositions table in the
draft, or, when the design unit has no draft, record each rejection or dismissal and its reason in the `notes-{name}.md`
companion, creating it on first need; no entry stays held at this pass. Run `arc check increment` and `arc save` before
removing any source whose disposition edited a record here. If `arc save` refuses, apply its reported remedy and
continue once the disposition and its edits are saved. After a successful save, inspect `arc status --json`. Require a
ready projection with no `files` or `copies` entries for the records those dispositions edited and no unresolved ARC
conflict blocks in them. Report outstanding conditions, finish pending edits, and apply any reported remedies. Recover
the intended edits from each aside copy before removing it. Resolve conflict blocks in place and remove their markers
and any resolve-by-hand line. Then repeat the check, save, and status check. Only then remove each source the pass
settled here, whether folded, rejected, or dismissed, with `arc entry remove <id> --from <personal | list>`, taking the
ID and `--expected-version` from its listed row and `--as` and `--reason` from its outcome. An entry that moved
elsewhere has already left its list. An entry approved as an Errand for later goes where the binding's capture vehicles
say, and an inbound entry whose home is undecided again moves by its ID to the personal inbox. A capture of that second
kind stays there and drops this unit's name, with
`arc entry edit <id> --in personal --expected-version <version> --clear WU_Target`. A refused removal or edit means the
entry changed or left: refresh the listing and settle what it says now. Re-run both listings, and continue only once the
personal listing reports `clear` and the inbound list's pending count is zero.

## Conduct discovery (spec-crystallization, depth-relative)

Discovery here confirms the design is **complete and concrete enough to write — and to validate against — at
this form**, then closes the remaining gaps. With a settled draft this is targeted gap-filling, not open
exploration; without one it covers the same ground from the problem directly. The pass is discover-then-write:
work the block for the resolved form, then write and lightly iterate (Write and save, below). If discovery
surfaces heavier derivation than the form assumed, fire the re-entry valve per
[resolve-planning-depth][resolve-planning-depth] § Mid-stage re-entry. For a form-only signal below `high`,
re-resolve the form higher. At `high`, offer a return to discovery over the named section at the resolved form,
the `Novel` ratchet when invention is required, or boundary assessment for separable concerns. An accepted return
ends the loop as `re-entered`; re-run spec-review over that section, then offer a fresh loop with a fresh cap and
the ended loop's findings as context. An unshaped design direction still routes to `draft-design`.

### Proportionality guard (all forms)

As discovery crystallizes the settled design, run [`assess-design-proportionality`][assess-design-proportionality] with
the chartered problem, the current spec candidate, and key existing substrate pointers when useful. Apply it at every
form. On `proportionate`, continue silently. On `revise`, correct a wrong named mechanism, shape, or interface in the
spec candidate when the design is already settled; when the finding exposes an unshaped or under-derived direction, fire
[`resolve-planning-depth`][resolve-planning-depth]'s mid-stage re-entry valve and return to `draft-design`.

### Scope-boundary carry-forward (all forms)

The spec's boundary inherits the draft's and sharpens it; never silently drop a commitment the draft recorded.
Where no `draft-*` exists, the inheritance arrives as the determinacy-confirm carried from `draft-design`
rather than a draft section — carry it forward the same way.

### Details left for the spec (all forms)

When the draft has a `## For the spec` section, settle each item in the spec or drop it, and name the dropped ones at
Gate 1. The draft's review didn't check these items, so ground each one before using it. Take an item back to
[draft-design](draft-design.md) when settling it would change a decision in the draft.

### `brief` — intent + scope + one signal

The design is determinate. Confirm three things are concrete: the intent, the scope boundary, and the one
falsifiable signal that says it worked. Sharpen any that reads fuzzy. A `draft-*` (if any) plus a targeted
question or two suffices — no broad pass.

### `outline` — settle the recorded substance

Confirm the substance the form records is spec-grade: each **decision** is genuinely settled (with its leaning
rationale), not deferred or hand-waved; the **scope boundary** (no-gos) is explicit; the **consequences /
risks** are named; the **success criteria** are concrete and checkable. Fill gaps with targeted questions
against the draft rather than re-deriving the decision set.

### `detailed` — full completeness pass

Work the form to completeness across its substrate and validation surface:

- **Subtype.** Resolve PRD vs RFC by **which kind of derivation dominates** the design unit: product /
  requirements derivation → **PRD** (the open question is _what should this do_); technical-design derivation →
  **RFC** (the open question is _what's the right technical design and its tradeoffs_ — refactor, migration,
  internal architecture, performance rework). One spec per design unit by derivation-kind; the secondary dimension
  rides as a subsection (a PRD's technical constraints; an RFC's note on user-facing impact). If the work seems
  to want **both** a full PRD and a full RFC, treat that as a **decomposition signal** — the design unit holds two
  concerns and wants splitting (one spec per resulting unit by derivation-kind), not two specs authored here.
- **Substrate completeness.** The enumerable unit set the task list is built from and validated against —
  numbered **Requirements** (PRD) or the structured **Proposed Design** (RFC) — is complete and unambiguous.
- **Success criteria.** Concrete, falsifiable, validated at completion — the form-invariant validation anchor.
- **Scope precision.** In- and out-of-scope boundaries are crisp; no soft edges left to creep under pressure.
- **Cross-cutting surface.** The non-functional concerns the form calls for — security, performance, testing,
  migration / rollout (RFC); constraints, dependencies, integration points (PRD).
- **Open questions — open for the right reason.** Genuine implementation detail may be left open. What may
  **not** be left open is _settle-able design_ — a decision that could and should be made pre-implementation.
  Deferring one is a masked design decision: a derivation signal — route it to the design (draft / spec), never
  park it as an open question or push it into the task list. See [DEV-RULES.ARC][dev-rules-arc] § Design before
  implementation.

An ADR is a **non-moving artifact** under `reference/adr/`. Write it with the implementation and deliver it in
the change that completes the design unit. See the [ADR lifecycle][adr-methodology].

## PROJECT-PRD alignment check

Always-on floor — fires at every form, its cost naturally proportional to the spec's surface (a `brief` clears
it near-instantly). Evaluate the spec's scope (crystallized in discovery) against PROJECT-PRD's Principles and
Out of Scope — the principle catalog is the project's vision contract.

**Halt-and-ask conditions:**

- The spec's scope conflicts with a named PROJECT-PRD principle
- The spec introduces scope that PROJECT-PRD lists as Out of Scope

On either, halt and surface the specific conflict — user direction needed before save.

**On pass — cite the principle by name** · `[invariant]`. Not "checked, passes" — "checked against the
_Configurability_ principle — passes".

## TECHNICAL-OVERVIEW alignment check (conditional)

Always-on floor, conditional on surface: fires only when the spec touches technical surfaces — tech stack,
architecture, runtime, dependencies, or infrastructure. Independent of the PROJECT-PRD check: PROJECT-PRD covers
problem / scope / principles; TECHNICAL-OVERVIEW covers technical surfaces. A single spec may trigger both, one,
or neither.

**Halt-and-ask condition:** The spec introduces tech (component, framework, dependency, infrastructure choice)
genuinely new to the project. Absence from TECHNICAL-OVERVIEW is the trigger to look, not the finding — the
common hit is a stale document describing tech the project already carries. Confirm presence against the
project's technical surface (manifests, lockfiles, config, existing code); on confirmation, note the document's
staleness and continue. Fail closed: anything not confirmable as already present halts and surfaces the drift —
user direction needed before save.

The companion downstream condition ("TECHNICAL-OVERVIEW edited since the spec was approved") fires at
[`activate-design-unit.md`][activate-design-unit] and [`integrate-design-unit.md`][integrate-design-unit], not here — at
create-spec time the spec hasn't been approved yet.

**On pass — cite the section by name** · `[invariant]`. Not "checked, passes" — "checked against § 2 Architecture
Components — passes".

## Rerun on amendment

When an amendment changes the spec's scope or technical choices, in this workflow or a later stage, rerun both alignment
checks above over the amended spec before saving it.

## Write and save the spec

Select the template for the resolved form (and subtype) from the spec template family, and generate the spec
from it:

- `brief` → [template-spec-brief.md][template-spec-brief]
- `outline` → [template-spec-outline.md][template-spec-outline]
- `detailed` · PRD → [template-spec-detailed-prd.md][template-spec-detailed-prd]
- `detailed` · RFC → [template-spec-detailed-rfc.md][template-spec-detailed-rfc]

**Strip template scaffolding on emit.** The detailed templates carry authoring scaffolding that does not belong
in a finalized spec — remove it as you write:

- the top paired-mode scaffolding comment block,
- the `` · `omit-when-paired` `` / `` · `optional | omit-when-paired` `` heading flags (keep the heading text
  itself), and
- the inline non-rendering scaffolding comments under flagged sections.

When two `detailed` specs are authored as a **paired** PRD + RFC, additionally drop the flagged sections
entirely: the PRD's Technical Considerations and the RFC's context spine (Introduction / Goals / Non-Goals) —
the PRD owns the shared spine, the RFC references it. A standalone `detailed` spec keeps every section; only the
markers are stripped.

**Retain the boundary carrier on emit.** Each form's boundary surface carries this contract line inside a
section body you otherwise replace wholesale — keep it, along with the `brief` form's clause-scoping sentence
where that form applies:

```text
_Editable in place until activation, then frozen; changes after that append: `Amended YYYY-MM-DD — <delta> — <prompt>`_
```

**Naming:** The `{name}` descriptor in the spec filename becomes the design unit's identifier across all artifacts
— task list (`tasks-{name}.md`), notes (`notes-{name}.md`), completion record, and branch name. Choose a
concise, descriptive slug (e.g., `api-modernization`, `cli-implementation`). Avoid abbreviations that only make
sense in context or overly long compound names.

**Save location** — run `arc view meta --for {name} --path` for the selected design unit and write `spec-{name}.md`
beside that meta file.

## Finalize — review, save, retire the draft, persist `Class`

Run [planning-review's author checks][planning-author-checks] and [independent offer][planning-offer] at this
stage gate, then its [findings and pass record][planning-findings].

```yaml
planning-review:
  artifact: spec
  artifacts:       # spec-{name}.md + draft when present + neutral key-file pointers
  class:           # resolved Class
  form:            # resolved spec form
  prior-findings:  # recorded history; fresh-loop first pass takes ended-loop findings, not folds, as context
```

Run `arc check increment` over the specification and report its result at Gate 1, then run `arc save`. If `arc save`
refuses, apply its reported remedy and continue once the spec is saved. After a successful `arc save`, inspect
`arc status --json`. Require a ready projection with no `files` or `copies` entry for the spec and no unresolved ARC
conflict blocks in the spec.

Report outstanding conditions, finish pending edits, and apply any reported remedies. Recover the intended
edits from each aside copy before removing it. Resolve conflict blocks in place and remove their markers and any
resolve-by-hand line. Then repeat the check, save, and status check. Apply the same sequence to Gate 1 revisions.

> [!IMPORTANT]
> `workflow-interlock` — Gate 1 (review / iterate): Stop after the spec is saved and checked with `spec-review`.
> Surface the spec location and the spec-check findings for a full read and feedback. Iteration loops here against the saved
> spec — amend and re-surface until the spec is right. This approval means the spec is correct; it does **not**
> authorize the irreversible finalize actions below · `[invariant]`.

Once the spec is approved as correct, finalize the design unit. The remaining steps are irreversible, so they take
a second, separate approval:

> [!IMPORTANT]
> `workflow-interlock` — Gate 2 (proceed-to-finalize): Only after Gate 1 clears. The steps below are
> irreversible — draft retirement (`notes-*` migration + draft removal) and the meta update. State that finalize is
> about to run and await explicit approval before starting them.

1. **Audit the draft for reference content.** For a started design unit, run
   `arc repoint-design spec-finalized --audit-draft`. Audit the stored text in `draft.content` and retain its
   `draft.version` for repointing. A successful `{"draft":null}` records that no draft exists. Do not proceed
   on a refused read. For a pre-start stub, audit the draft that fed into the spec when one exists.
   Distinguish binding obligations, settled decisions, and their rationale from supplemental execution context.
   If binding content is missing, absorb it into the specification and return to [spec-review][spec-review] and
   the existing review and finalization approvals before migrating content or removing the draft. Route unsettled
   design through the existing design re-entry. Migrate supplemental context valuable during task generation or
   execution into `notes-{name}.md` alongside the spec. Keep binding design in the spec and limit the notes to a
   title and supplemental content. See [DEV-RULES.ARC][dev-rules-arc] § Documentation Boundaries.
2. **Retire supplemental files** that fed into the draft. Preserve files with independent archival value, such as
   research that belongs in `reference/supplemental/research/`.
3. **Check and save**: run [planning-review's post-settle reread][planning-reread] as the final review. When notes
   migration or later authored-text edits, including the reread, changed files after the first request, run
   `arc check increment` again. Then save the spec and any `notes-*` migration:

    ```bash
    arc save
    ```

   If `arc save` refuses, apply its reported remedy and continue once the edits
   are saved. After a successful save, inspect `arc status --json`. Before updating the meta, require a ready
   projection with no `files` or `copies` entries for the spec or migrated notes and no unresolved ARC conflict
   blocks in either file. Repair outstanding conditions as at Gate 1 and repeat the check, save, and status check.
4. **Update the meta.** For a pre-start stub, persist the resolved Class with `arc set-class <Class> {name}`.
   Its draft stays available until start. For a started design unit in `Planning`, verify that `arc locus` shows
   this checkout holds `{name}`. Persist Class with `arc finalize create-spec --class <Class>` and confirm success
   before running `arc repoint-design spec-finalized --audited-draft-version <version>` with the version from
   step 1. Pass `absent` in place of the version when the audit returned no draft. If repoint refuses because
   the draft state changed, repeat the audit and follow the same review and save steps before retrying with the
   new version or confirmed absence. The repoint sets `Design` to the spec, retires any draft, and advances to
   `generate-tasks` with the `[begin current workflow]` sentinel.

Leave any moved research uncommitted for the first commit in [activation][activate-design-unit].

---

## Next Step

Run [generate-tasks.md](generate-tasks.md) when ready — it consumes this spec as input.

---

[resolve-planning-depth]: ../../methods/resolve-planning-depth.md
[assess-design-proportionality]: ../../methods/assess-design-proportionality.md
[classify-design-unit]: ../../methods/classify-design-unit.md
[assess-boundary-fit]: ../../methods/assess-boundary-fit.md
[assess-draft-readiness]: ../../methods/assess-draft-readiness.md
[adr-methodology]: ../../../reference/strategies/arc/strategy-adr-methodology.md#proposed
[spec-review]: ../../methods/spec-review.md
[template-spec-brief]: ../../../reference/templates/arc/design-unit/spec/template-spec-brief.md
[template-spec-outline]: ../../../reference/templates/arc/design-unit/spec/template-spec-outline.md
[template-spec-detailed-prd]: ../../../reference/templates/arc/design-unit/spec/template-spec-detailed-prd.md
[template-spec-detailed-rfc]: ../../../reference/templates/arc/design-unit/spec/template-spec-detailed-rfc.md
[activate-design-unit]: design-unit-lifecycle/activate-design-unit.md
[integrate-design-unit]: design-unit-lifecycle/integrate-design-unit.md
[dev-rules-arc]: ../../../system/rules/DEV-RULES.ARC.md
[source-grounding]: ../../methods/source-grounding.md
[route-discovered-work]: ../../methods/route-discovered-work.md

[planning-author-checks]: ../../methods/planning-review.md#author-checks
[planning-offer]: ../../methods/planning-review.md#independent-offer
[planning-findings]: ../../methods/planning-review.md#findings-and-pass-record
[planning-reread]: ../../methods/planning-review.md#post-settle-reread
