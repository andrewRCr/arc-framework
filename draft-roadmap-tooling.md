# Draft: ROADMAP Tooling

- **State:** Draft — rescoped at the 2026-07-06 decomposition to the **render-standard + rename slice**; the
  FP-critical state-integrity slice split out to `project-state-integrity`, on which this WU now depends. Iterate
  before PRD/spec promotion.
- **Re-scoped:** at the `state-storage` re-cut (2026-09-28). ROADMAP becomes a derived projection that is never
  stored, so the staging, conflict, and regeneration entries moved to `storage-seam`, whose status-and-roadmap
  partition builds that projection. The render standard, the CLI surface, the rename, and `STATUS.USER` stay here.
- **Origin:** [internal] — homes the CLI helpers Work Organization Reform codified-but-deferred (the
  rendered-view algorithm + hand-maintenance discipline shipped in WOR; the tooling that automates them did not).
- **Purpose:** Build the derived-view render **tooling** on top of `project-state-integrity`'s regenerate-wins
  projection engine — the render standard (columns / tiers / overflow / naming), the `ROADMAP → STATUS.PROJECT`
  rename cascade, the `arc cohort list` / `arc graduate` helpers + lifecycle-aware link reanchoring, and the
  `STATUS.USER` on-disk writer completion. The projection **engine** and its correctness (regenerate-wins,
  oracle/roster determinism, dangling-edge validation) belong to `project-state-integrity`; this WU applies the
  render standard on top.

---

## Problem / Motivation

WOR established the meta files as the single source of truth and codified a deterministic render for
`backlog/ROADMAP.md` (`strategy-work-organization.md § ROADMAP`), with ceremony workflows carrying
regenerate-ROADMAP steps. The automation was explicitly deferred: WOR ships the algorithm + interim
hand-maintenance discipline, not the tool. WOR's Phase 7.R then reshaped the doc into a **fully-derived
readiness view** (In Flight / Ready / Blocked, rendered by WU-name from `State` / `Owner` / `Depends On`; no
hand-maintained content) and hand-rendered the first baseline.

Three standing costs remain until this WU lands (the state-layer correctness beneath them —
regenerate-wins projection, oracle determinism, dangling-edge validation — is `project-state-integrity`'s):

- **The renderer is assumed to exist.** `arc-plan-conductor`'s park/resume workflows treat "ROADMAP regen" as a
  one-line mechanism; the boundary workflows (`activate` / `integrate` / `archive` / `deactivate`) hand-maintain
  per the algorithm in the interim. Every ceremony pays a manual-render tax and risks drift.
- **Sibling helpers are deferred alongside it.** WOR's CLI-tooling capture lists `arc cohort list` and
  `arc graduate <type>` next to the renderer — all three read or mutate the same meta-file + backlog surface.
- **Planning-time edits have no regen trigger.** `§ ROADMAP` lists graduation (`provisional/` → `planned/`) and
  dependency-field edits as regen fire-points, but those happen during planning — outside the four boundary
  ceremonies that carry a regen step — so the ROADMAP silently lags after a promotion or a `**Depends On:**`
  change until the next ceremony re-render. The renderer makes regen cheap enough to run on demand, closing the
  gap.
- **Interim enforcement landed in WOR (Task 7.R.5); two upgrades remain here.** WOR added the standing regen rule
  (DEV-RULES.ARC § Commit Discipline) plus a field-specific pre-commit warning (CHECK 17, warn-only), and split
  `§ ROADMAP` fire-points into ceremony-wired vs. manual discipline. Deferred to this WU: (1) a **ceremony-aware
  dir-move check** (graduation / demotion / create-into-`planned/`) — belongs in the commit-msg hook, which has
  the commit message for the ceremony exemption pre-commit lacks; (2) **escalate CHECK 17 from warn to block**
  once `arc roadmap render` makes the fix a one-command stage-and-recommit.

## Scope

Candidate command set (final split confirmed at PRD time):

- **`arc roadmap render`** — the render **standard + CLI surface** over `project-state-integrity`'s regenerate-wins
  projection engine: emit `backlog/ROADMAP.md` per the codified algorithm (In Flight / Ready / Blocked,
  cohort-grouped within tier, WUs by canonical WU-name with owner + `◂ <dep-wu-name>` pointers, header marker),
  applying the render standard (uniform columns, empty-tier, nested-cohort + multi-dep overflow, per-element
  backticks, formatter-idempotence). Target: reproduce the WOR-era hand baseline (first run is a no-op diff). The
  projection **engine** (glob/roster walk + regenerate-wins resolution) and **dangling-edge validation** are
  `project-state-integrity`'s; this command applies the standard on top.
- **`arc cohort list`** (or equivalent) — enumerate cohort members from `**Cohort:**` fields.
- **`arc graduate <type>`** — branch-rename ergonomics for the `plan/<name>` → `<type>/<name>` graduation.

Companion doc deliverable (lands with the render standard): **significantly repurpose `strategy-work-organization.md
§ ROADMAP`.** Once the renderer carries the step-by-step, that section should be slimmed to the contract it
actually governs — the tier definitions, dependency-satisfaction-by-absence and its invariants, and the
regeneration fire-points — and point at `arc roadmap render` for the mechanics. The numbered render procedure
(glob-walk, parse order, markdown emit) sits in the strategy today only because hand-maintenance needs a precise
procedure with no tool to carry it; landing the renderer removes that reason. Keep the contract in the strategy;
move the mechanics to the renderer's spec/tests.

The `ROADMAP → STATUS.PROJECT` rename cascade (the `roadmap` name **retires**; direction moves to
`goal-aware-direction`'s authored `VECTOR.PROJECT`) and the `STATUS.USER` on-disk writer completion (the deferred
canonical-file write + reconcile) also land in this WU — see the Inbound Buffer.

Possible adjacent capture (decide at PRD): a Release Notes Entry validation check (e.g. `arc state set
integrating` validates archive-phase section presence on the meta file).

## Dependencies and Sequencing

- **`project-state-integrity`** (hard dependency, the one edge of the decomposition) — provides the trustworthy
  regenerate-wins projection engine + oracle/roster determinism + dangling-edge validation this WU's render
  standard and CLI surface build on. Render tooling atop a state layer that lies would inherit the lie.
- **CLI Substrate Adoption** — provides the zod meta-frontmatter schema this tooling would parse against;
  preferred to sequence after CSA so parsing is typed rather than hand-rolled. Not a hard gate (a hand-rolled
  parser is viable if landing the renderer earlier is favored).
- **arc-plan Conductor** — consumes `arc roadmap render` (assumes it exists). Sequence this WU before or
  alongside the conductor; otherwise the conductor falls back to the codified hand-regen discipline.
- **Concurrent Work Conventions** — owns parallel-safety + any ROADMAP visualization redesign (see Unknowns).
  Coordinated via a note in `draft-concurrent-work-conventions.md`.

## Unknowns and Assumptions

- **Semantics / rename.** Once preference and direction are out (WOR 7.R), the doc is a derived dependency/
  readiness view, not a priority timeline — "roadmap" may be the wrong name. Rename candidates (work-graph / WU
  board / pipeline) vs. keeping the familiar `ROADMAP.md`; the cascade cost (workflows, strategies, ADRs, CLI
  seed/manifest, file-classification governed files, session-init discovery) is real. WOR deliberately kept the
  filename and parked the rename here. If a directional now/next/later doc is later adopted (see the
  direction-layer note below), it may claim the freed `roadmap` name — making this view's rename a forcing move
  rather than optional.
- **Direction's home.** The directional / "what's important" half a roadmap traditionally carries is constitutional
  (PROJECT-PRD mission + principles) or simply out of in-git scope (session/PM). Confirm no orphaned need before
  any rename. If a real directional need surfaces, the clean resolution is a _separate_ now/next/later artifact
  (human-curated priority / time-horizon) that takes the `roadmap` name, freeing this derived dep-state view to
  rename (per the semantics note above) — keeping the two layers discrete rather than shoehorning priority back
  into the doc WOR 7.R just stripped it from. WOR 7.R research confirms now/next/later is the standard directional
  idiom, distinct from a dependency view; ARC has no directional layer today, so whether to add one is the open
  call. (Now settled — see the § Unknowns "Direction's home" resolution buffer item above.)
- **Parallel-safety — deterministic or not?** "Which Ready WUs are concurrency-safe with what's in flight" is
  high-value but likely not deterministic from ARC data (meta files don't declare file-scope/domain; predicted
  paths ≠ actual; cognitive-load is judgment). Industry leans on conventions + pick-time accounting (WIP limits,
  swimlane/value-stream partitioning, module ownership) over a computed answer. Probably an on-contact
  convention, not a rendered field — CWC's research call. Constraint: if a parallel view is ever hand-curated, it
  is a **sibling** artifact; the derived ROADMAP stays hand-maintenance-free.
- Whether `arc cohort list` and `arc graduate` belong in this WU or split — co-deferred but functionally
  distinct from the renderer.
- Whether to gate on CSA (typed parsing) or land the renderer earlier with hand-rolled meta parsing.
- Output-stability contract: the renderer should reproduce the WOR-era hand baseline exactly, so the cutover is
  a no-op diff. Confirm the hand baseline matches the algorithm closely enough that this holds.

### Cross-WU design input (Worktree Foundation planning, 2026-05-24)

The Worktree Foundation planning round, while designing the user-scoped in-flight view (`STATUS.USER`),
settled several points that bear on this WU's open questions. (That awareness layer — the oracle,
`STATUS.USER`, `Priority`, and materialize — has since split out to **In-Flight Awareness**; the
attributions below now name it.)

- **Priority field — standardized by In-Flight Awareness (updated 2026-05-24).** The per-WU `**Priority:**`
  field (3 bounded levels, `P3` default; a _field_, never a hand-curated ordering _doc_ per ADR-020) is
  introduced by In-Flight Awareness, not here: it is an _input_ field that lands where first needed, and the
  multi-in-flight worklist is that place. In-Flight Awareness adds it to `template-meta.md` +
  `strategy-work-organization.md` and renders it in both `STATUS.*` views. **This WU's scope narrows to
  _automating_ the render** + the directional derivation (now/next/later) of an already-standardized field —
  it no longer introduces the field.
- **Answers "Direction's home."** With `State × Depends-On × Priority`, now/next/later is _derivable_ (Now =
  In Flight; Next = Ready, priority-ordered; Later = the rest) — a render mode, not a separately-curated doc.
  Narrative direction stays in PROJECT-PRD. So the open call leans **no separate directional doc**; the
  freed name goes to a derived view, not a hand-maintained timeline.
- **The rename leans toward `STATUS`.** Adding priority shifts the project view from a pure dependency graph
  toward a status/priority board — so a `STATUS`/dashboard-flavored name fits better than the earlier
  graph/pipeline candidates, and **`STATUS.PROJECT`** pairs with In-Flight Awareness's **`STATUS.USER`**
  under the `TYPE.QUALIFIER` convention (see the `doc-naming-convention` provisional stub). The rename +
  cascade stays this WU's to execute.

## Scope Estimate

Small–Medium. The render standard + CLI surface (`arc roadmap render` presentation, columns, tiers, overflow,
naming) + the rename cascade + `cohort` / `graduate` helpers + the STATUS.USER writer — bounded, no new
constitutional surface. Lighter if `cohort` / `graduate` split out. The heavy state-layer correctness moved to
`project-state-integrity`; sequencing behind it shapes timing more than size.

## Coordination — ADR-022

`ROADMAP` / `STATUS.PROJECT` is a _derived_ managed operational-state document (ADR-022): a rendered
projection over the meta records. `project-state-integrity` owns the regenerate-wins projection **engine** (the
first render-and-reconcile instance); this WU owns the render **standard** + CLI surface on top. Coordinate the
engine/standard boundary with `operational-state-docs`, which later absorbs both into the general
render-and-reconcile engine. See `adr-022-managed-operational-state-documents.md` § Coordination.

When the reconcile engine absorbs mutation of managed source-doc entries (e.g. removing the slug-matched
`USER-INBOX` line on errand completion), honor `async-merge-lifecycle`'s idempotent-removal contract — one
authoritative remover plus no-op-when-absent backstops, recorded in `draft-operational-state-docs.md`
§ Reconcile the interim title-keyed parser.
