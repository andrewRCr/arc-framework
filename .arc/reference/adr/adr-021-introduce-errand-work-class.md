# ADR-021: Introduce the Errand Work Class and Make the Work-Unit Wrapper Optional

## Status

Accepted (2026-06-19) (Errand lifecycle and tracking, the May 27 footer, May 31 queue, description, origin, and
state clauses, and June 19 identity ref superseded by ADR-042; the 1:1 work-unit branch requirement and the
concurrency oracle's ref/PR and init-push clauses superseded by ADR-035).

The operational conventions (the concurrency gate, the lighter merge gate, the cheap-branch mechanism, the
tier-model reconciliation) were validated by their shipped cohort work units — Worktree Foundation, Concurrent
Work Doctrine, Agile WU Lifecycle — satisfying the promotion condition. The errand model is subsequently refined
by [ADR-027][adr-027] and [ADR-037][adr-037] (amendments below), which leave ADR-021's work-class taxonomy intact.

## Context

[ADR-019][adr-019] reformed the work-unit (WU) lifecycle to a single-branch-per-WU model and separated
two long-tangled concepts: **work unit** (the wrapper noun — a bounded unit of work with a branch, a
meta file, and one PR) and **atomic** (a work _character_ — single-bounded, indivisible). It did not,
however, question the assumption underneath both: that _every_ bounded unit of work is a WU. Under that
assumption a branch + PR implies a meta file and a full lifecycle.

Worktree Foundation makes WU isolation and shifting cheap, which sharpens a tension the single-branch
model left unresolved. Two kinds of work fit the WU wrapper badly:

- **Trivially small work** — a typo fix, a dependency-version bump, a one-line correction. Forcing a
  meta file, a name, a lifecycle, and an archive entry onto a three-line edit is disproportionate
  ceremony, and pollutes the WU namespace with throwaway entries.
- **Cross-cutting planning maintenance** — a dependency note on another WU's backlog stub, a cohort
  cross-reference, a doc fix. Folding it into an in-flight WU's branch pollutes that WU's PR diff and
  plants a latent cross-branch conflict if the touched artifact later forks — the opposite of the
  isolation Worktree Foundation exists to provide.

Neither is a deliverable: no design, no tasks, no resumable lifecycle. Yet under strict 1:1 each must
masquerade as a WU. The mismatch is structural, not cosmetic.

ARC already carries the seams for WU-less work. ADR-019's `commit-footer` defines a `standalone` anchor
with off-WU vocabulary (`maintenance | planning | documentation | refactor`) for "no active WU," and
session-init has a no-active-WU orphan path. The low-level accommodation exists; what is missing is the
_named work class_, the _threshold_ that separates it from a WU, and the conventions that keep it
isolated and cheap.

External practice corroborates the shape. Trunk-based and GitHub-flow shops lean on heuristics rather
than a named category for "work too small to track"; "atomic commit" is the idiomatic term for the
smallest single-purpose change, and Gerrit treats "Change" as a first-class review noun. Empirical
review-effectiveness peaks around 200–400 lines / 30–60 minutes and falls off sharply beyond, which
gives a size sanity-check (not a primary criterion).

### Alternatives considered

- **Force every change into an atomic-tier WU.** Preserves strict 1:1. Rejected — disproportionate
  ceremony, WU-namespace pollution, and it re-couples the atomic _character_ to the WU _wrapper_, the
  exact tangle ADR-019 separated.
- **Fold cross-cutting edits into the in-flight WU's branch.** Rejected — diff pollution plus latent
  cross-branch conflict; defeats Worktree Foundation's isolation.
- **Defer all such edits to capture surfaces (USER-INBOX) and drain later.** Rejected for
  stub-ready / actionable work — double-work plus inbox bloat. Capture surfaces remain correct for
  _not-yet-actionable_ pointers only.
- **Introduce an Errand work class (chosen).** A wrapper-optional class for work fully consumed in a
  single review increment.

## Decision

We will define **Errand** as a first-class work class alongside Work Unit, and make the WU wrapper
optional for work that does not need it.

**The Errand class.** An Errand is a single review increment, fully consumed when its commit lands: no
meta file, no `State` / lifecycle, no name-as-WU. It is tracked by git history (Conventional Commits +
context footer), not by the planning layer (ROADMAP / backlog / `active/`). Its commit carries the
existing `standalone (...)` footer — the Errand _is_ the work that anchor was reserved for. An Errand
routes _around_ WU machinery rather than through it; the `standalone` footer and the session-init orphan
path are the seams that already make this possible.

**Naming.** "Errand" over the alternatives. _Change_ (Gerrit's review noun) is precedented and neutral
but generic — every WU also produces changes — so it carries no lightweight signal. _Patch_ is
fix-shaped and misfits the class's maintenance-leaning center (cohort cross-references, dependency
notes, doc fixes). _Increment_ is the most precise (an Errand is exactly one review increment) but
clunky as a count-noun. _Atomic_ — ARC's own term — was the strongest challenger, rejected on
principle rather than surface collision: "atomic" is a cross-scale _character_ (atomic commits, tasks,
WUs), and ADR-019 deliberately separated character from wrapper, so naming the class "Atomic" would
re-tangle them — and it does not nominalize ("an atomic" is awkward). It stays the character; an Errand
_is_ atomic-character work that skips the wrapper. _Errand_ names the small, complete, standalone,
untracked side-task: its defining trait is being a bounded task you just complete — not triviality (a consequential
one-commit change is still an Errand) — and it carries the chore-like, not-the-main-concern signal the class wants. The
name lives at the taxonomy layer only; commits use the `standalone (...)` footer regardless, so "Errand" never enters
commit syntax.

**Open question — renaming the "Work Unit" wrapper itself (deferred).** Codifying the Errand sibling
surfaced whether "Work Unit" / `WU` is the right name for the heavy class. Considered and **not adopted**:
_program_ (maximal collision in a software-methodology tool — every adopter writes programs) and _labor_
(connotation baggage, and less precise than "work unit"). "Work unit" stays — neutral, accurate, a
recognized term; its only wart is the `WU` abbreviation, addressed far more cheaply by a
spell-it-out-on-user-surfaces style rule than by a constitutional rename. A class rename would be an
ADR-led dedicated sweep (workflows, strategies, templates, CLI, `meta-*` naming) — out of scope for the
cohort. Revisit only if a clearly superior, collision-free term emerges; none has.

**The 1:1 relaxation.** A branch + PR no longer implies a WU. Under full / host-protected `main` an
Errand may take an ephemeral `chore`-type branch + PR; under partial protection it is a direct commit.
Either way it has no meta file and never enters lifecycle, orientation, handoff, or archival. ADR-019's
"one WU = one branch" is unchanged — every WU still has exactly one branch; ADR-021 adds that not every
branch is a WU.

**The threshold.** A Work Unit is warranted when _any_ of these hold:

1. the work spans **more than one review increment** (multiple logical commits / internal sequencing);
2. it carries **design that must be authored and referenced** (a Spec);
3. it must be **tracked or resumed** as future or owned work (a roadmap slot, dependencies, an owner, a
   cross-session lifecycle).

None of these → it is an Errand. As an empirical _symptom_ check (not the primary criterion), a candidate
Errand that cannot be reviewed in one window (~400 lines / ~60 minutes) is almost certainly
multi-increment and is therefore a WU. The trunk-based one-day rule is explicitly _not_ the line: it
governs integration cadence at the review-increment grain, not tracking-worthiness — ARC WUs are
design-bearing and legitimately span sessions.

**Create vs. maintain.** Creating a new tracked unit of future work — a backlog stub — is a (small) WU
even when it is one commit, because its output is a tracked deliverable with a meta file. _Maintaining_
an existing artifact — a dependency note, a cohort cross-reference, a doc fix — is an Errand. The
create/maintain distinction scopes the 1:1 relaxation to precisely where it is justified.

**Atomic-as-character, extended.** ADR-019 separated "atomic" (character) from "work unit" (wrapper) but
still required a wrapper for all work. ADR-021 makes the wrapper _optional_ for atomic-character work:
such work now **defaults to an Errand**, and is promoted to a WU only when the threshold trips. "Atomic"
remains strictly a character adjective ("an atomic change," "an atomic task") and is not a work class.
The fate of the _atomic-tier_ name within the tier model (atomic / quick / standard) belongs to Agile WU
Lifecycle, which owns the tier model; ADR-021 only shifts the _default realization_ of atomic-character
work from "atomic-tier WU" to "Errand."

**Operational conventions (named here, ratified at the cohort PRDs).** The plumbing that makes the
Errand class safe and cheap is owned by the agile-parallelism cohort and detailed in
`cohort-agile-parallelism.md`:

- **Worktree Foundation** — the cheap ephemeral-branch mechanism for Errands, and the concurrency
  oracle's hook (in-flight detection from remote refs + open PRs, path/content-based, all-owner). The
  in-flight blind spot is closed by `init-work-unit`'s existing branch-push step.
- **Errand Enablement** — the `errand-launch` entry primitive, the Errand decision matrix (create/maintain ×
  self-contained/cross-cutting × in-flight routing), and the advisory foreign-artifact gate: the floor that
  makes the class usable, sequenced after Worktree Foundation.
- **Concurrent Work Conventions** — the isolation doctrine (do actionable work once, in its real place;
  capture surfaces only for not-yet-actionable pointers), the concurrency gate (edit a foreign artifact
  only when its WU is not in flight; own work uses the user-scoped check, foreign in-flight work is
  coordinated), and the path-graded lighter merge gate (planning / grooming auto-merges, constitutional
  docs stay reviewed; implemented via a conditional "merge-ok" status job, not naive CI path-filtering).
- **Agile WU Lifecycle** — reconciling the tier model to the Errand/WU split and atomic-as-character.

The concurrency oracle is derived shared state (per [ADR-020][adr-020]'s derived-vs-mutated split):
regenerated from refs / PRs on demand, conflict-free.

## Consequences

### Positive

- Ceremony is proportionate: a typo is an Errand, not a work unit. The WU namespace stays free of
  throwaway entries.
- WU PR diffs stay clean — cross-cutting work no longer pollutes a member branch or plants cross-branch
  conflicts. The isolation Worktree Foundation provides extends to planning artifacts.
- The "do it once, in the right place" discipline becomes affordable: an Errand is cheap enough that
  deferring actionable work to a capture surface (and re-doing it later) stops being the path of least
  resistance.
- Vocabulary coheres: "atomic" is unambiguously a character; "Errand" names the small, complete,
  standalone, untracked side-task as its own class — the lightweight, chore-like signal that "work
  unit" lacks and that the generic "change" (which every WU also produces) blurs.
- ARC's existing `standalone` footer and orphan-session seams gain a name and a purpose rather than
  sitting as latent affordances.

### Negative

- Relaxes a constitutional invariant ADR-019 implicitly relied on (branch + PR ⟹ WU). Anything that
  enumerated WUs by branch must move to path / content-based detection.
- Adds a second work class every actor must learn to distinguish; mitigated by the create/maintain split
  and the threshold's three-part test.
- The concurrency oracle and lighter-gate are new build, deferred to the cohort WUs. Host-side merge
  configuration is host-specific — ARC owns the classification and a recommended recipe, not enforcement.

### Risks

- _Threshold mis-application_ (work that should be a WU done as an Errand). Mitigation: the empirical size
  symptom-check and the create/maintain split.
- _Lighter-gate misclassification_ letting a substantive change through a light lane. Mitigation:
  path-graded gating keeps constitutional surfaces reviewed; the conditional "merge-ok" job avoids the
  path-filtering-versus-branch-protection footgun.
- _Premature ratification._ Status stays Proposed until the cohort PRDs validate the operational pieces;
  the taxonomy can be exercised before the plumbing exists, but the conventions are not binding until
  then.

## Amending This Document

<!-- Reserved for post-implementation learnings per the three-tier amendment model
     (strategy-adr-methodology.md). Append dated annotations as `**Amendment (YYYY-MM-DD):** …`. -->

**Amendment (2026-05-27):** Worktree Foundation ratifies the **cheap ephemeral-branch mechanism** named under
§ Operational conventions. The Errand cheap-branch path — short-lived `chore`-prefix branch under full
protection / direct commit under partial, tracked by the `standalone (...)` context footer — is now
documented in `strategy-work-organization.md` § Errand Work Class. Status remains **Proposed** pending
Concurrent Work Conventions and Agile WU Lifecycle.

**Amendment (2026-05-31):** Work-Routing Discipline re-pivots the Errand _realization_ (the taxonomy and
threshold above are unchanged). Two faults surfaced while codifying the work-routing doctrine:

1. **The errand queue is a capture surface holding execution-bound items** — the dual of the core invariant
   that doctrine establishes ("no item with a known home rests in a capture surface"). Errand Enablement's
   interim `ERRANDS.md` queue let a committed errand _rest_ rather than execute, blurring capture (inbox) and
   execution (errand) and requiring a bolted-on staleness sweep to keep it from rotting.
2. **The queue's model was `branch.protection: full`-shaped** — the `chore/<slug>` queue key presumes the
   ephemeral-branch path, but under partial protection an errand is a direct base commit with no branch.

The corrected model: **an Errand is execution-only.** Capture is inbox-only; an Errand _is_ its execution — a
`chore/<slug>` branch (full) or a direct base commit (partial), tracked by git history + the `standalone (...)`
footer, with **no queue, no `errand-*` file, and no State field.** Errand state is _derived_ — active = a
`chore/` branch with no PR; awaiting-merge = an open PR; done = merged — and cross-session/cross-machine
continuity rides the notes-synced originating inbox entry (the goal, retained until completion) plus the pushed
branch (the progress). The **`errand-launch` entry primitive** named under § Operational conventions is
delivered as a single **`run-errand`** lifecycle (Launch → Execute → Integrate) dispatched by `arc-session`,
honoring the review-increment invariant rather than the task loop; a committed-but-not-yet-executed errand-class
concern is an urgency-flagged `USER-INBOX § Atomic` capture (entered via the new `arc-inbox` skill), and the
capture-flavored `arc-errand` skill + `ERRANDS.md` queue substrate retire. Full requirements and rationale:
`spec-work-routing-discipline.md` § Errand-model re-pivot. Status remains **Proposed** pending Concurrent Work
Conventions and Agile WU Lifecycle.

**Amendment (2026-06-19):** [ADR-027][adr-027] refines this class's model (the taxonomy above is unchanged). It
re-bases the errand-vs-WU wrapper floor from increment-count onto **spec-worthiness** — the two intrinsic `Class`
axes (derivation, scale), where an Errand is below both floors (self-evident and single-session; typically one
review increment, with a bounded in-session extended band) and a WU clears either — models the
Errand as one character with a `branch.protection`-scaled mechanism, and gives the full-protection Errand a
**record-owned identity** (an orphan state-ref at `refs/arc/user/{identity}/errands`; the branch a projection,
retiring the `errandSlugOf` branch-parse). ADR-021 is **not superseded** — its work-class taxonomy stands; ADR-027
corrects the threshold basis and identity model it left in place. Full design: `spec-errand-lattice.md`.

**Amendment (2026-10-09):** [ADR-037][adr-037] refines this decision. ADR-037 retires the create rule and threshold
criterion 3; the work classes stand.
Neither record is superseded.

**Amendment (2026-12-01):** [ADR-042][adr-042] statements 1–4 and 6 govern Errand tracking and completion. Under
full protection, `transitionStoreErrand` in `lib/errand/store-runtime.ts` writes a project-scoped work item with
a UID, owner, state, and placement. `createStoreSessionProbes` in `handlers/status/store-session.ts` supplies the
stored Errand and checkout-marker evidence to session initialization. The work-unit wrapper remains optional.
`arc errand close` archives the record as the completion record, with a landing commit when a pull request
landed. `resolveCloseChangeRequest` in `lib/errand/close-runtime.ts` checks merge or unchanged-base evidence.
Under partial protection, the base commit records completion when the Errand made one.
`settlePartialErrandAtRuntime` in `lib/errand/partial-settle-runtime.ts` verifies the checkout against the remote
base for close and supports closing an Errand that made no commit, which leaves no completion record.

Under [ADR-035][adr-035] items 6 and 10 as amended, planning can be branchless. `runStoreActivate` in
`lib/work-unit/verbs/activate-deactivate-store.ts` creates the work branch from detached planning. A branch
can still belong to an Errand or exist independently of a work unit. `deriveStoreInFlight` in
`lib/git/in-flight-store.ts` lists active work from the store, including planning work before it has a branch.
Checkout and Git evidence locate the work and report residue. `runStoreErrandOverlap` in
`lib/errand/store-overlap.ts` uses the store-derived inventory for the foreign-artifact advisory.

The planning and grooming state writes go through the store and therefore have no planning-only pull request
to auto-merge. For example, `routeEntry` in `lib/inbox/route.ts` writes routing changes directly in a store batch.
Code and constitutional-document changes still follow their applicable review path.

Capture a concern with `arc route --to personal --section Errand`, supplying the entry on stdin. `arc errand open`
launches through `runErrandOpenHandler` in `handlers/errand.ts`. To start from a capture, pass `--from-inbox` with the
qualified inbox entry ID. Both protection modes support an ordered personal queue of inbox and entry ID references
through `arc errand queue set` (`setErrandQueue` in `lib/inbox/queue.ts`). Queuing claims nothing, and in either mode a
reference re-ranked after the start reads the queue stays queued. On full-protection start from an inbox,
`prepareErrandAdoption` in `lib/inbox/errand-adoption.ts` prepares the move into `errand-<slug>.md` and drops the
starter's queue reference when present, in the same batch as opening. An entry edited after the start reads it keeps
its changed version, and abandon names the repair for the resulting ID collision. Abandon returns held entries through
`prepareErrandReturn` in `lib/inbox/errand-return.ts`.

Under partial protection the origin stays in the inbox on start or abandon. `completePartialQueueDrop` in
`handlers/errand-entry-storage.ts` drops the starter's queue reference after opening. Close removes the version
observed at start, retaining an edited entry through `removePartialOrigin` in `lib/inbox/partial-origin.ts`.

**Amendment (2026-12-03):** ARC no longer ships the recommended recipe the Negative consequences name. Under
[ADR-035][adr-035] planning state is untracked, so a planning auto-merge lane has no planning-only change set to
classify. The recipe served only that lane: its `CODEOWNERS` skeleton, its `ci-ok` gate guidance, and its setup workflow
are removed, together with `arc review planning-lane`, which the recipe's CI classification called, and the lane
attestation workflow. Host-side merge configuration remains host-specific, and `arc merge lock` still provides the
draft-state hold.

**Amendment (2026-12-10):** The wrapper is renamed. The Decision deferred a rename of "Work Unit" until a clearly
superior term without collisions emerged; **design unit** is that term. It names what separates the two classes after
[ADR-027][adr-027] and [ADR-037][adr-037]: a design worth writing down, or a plan a correct execution must follow.
Either class is a **work item**, the family name [ADR-042][adr-042] already uses in the store. "Errand" stays, defined
as a standalone task: one self-evident concern that needs no written design. The classes and the boundary between them
do not change, and in this record "Work Unit" and `WU` mean the design unit.

Four other ways to name the pair were weighed:

- **"Atomic" as the lighter noun.** It names indivisibility, not the absence of design, so it would mislead in both
  mixed cases: a small change with real tradeoffs is a design unit, and a large determinate sweep is an extended errand.
  The rejection above stands, and "atomic" stays the name of the character.
- **"Task" as the lighter noun.** It collides where routing decides, since a concern either joins the task list as a new
  task or leaves it. It is also the ordinary word for anything an agent is asked to do, and the task interlock, the task
  commit and the task cursor already use it. It serves in the definition instead.
- **"Work unit" widened to the family, with a type field.** Nearly every existing use, about 1,200 in shipped text and
  4,200 in source, means the heavier class, and no search could tell a migrated use from an old one. Most prose is about
  one class, so each needs a noun of its own.
- **A more neutral word for "errand".** Each candidate collides or misleads. "Chore" is a commit and branch type for
  maintenance, while errands also land features; "change" is a change request; "patch" and "fix" suggest repairs;
  "increment" is a review increment; "standalone task" shortens to "task"; "action item" collides with the next-action
  field and GitHub Actions. The lighter register is deliberate: it signals weight against "design unit".

The rename reaches the CLI's help, output and command names, the workflow, method and template files, and shipped prose.
`DU`, like `WU`, is shorthand for internal use only. Three other extents were rejected:

- **Prose only.** `arc --help` would still print "work unit" beside documents that say "design unit".
- **A top-level `arc reconcile` in place of `arc wu reconcile`.** Beside `arc delivery reconcile`, it would not say what
  it reconciles, so the command is `arc design-unit reconcile`.
- **Stored and machine-read names now.** Open records would need a rewrite that no command performs, and a checkout on
  an older build would file captures where the renamed parsers could not list them. Those names, and the code
  identifiers behind them, keep their spelling until they are renamed together.

---

[adr-019]: adr-019-work-unit-lifecycle-reform.md
[adr-020]: adr-020-adopt-principle-anchored-scalable-core.md
[adr-027]: adr-027-refine-errand-model.md
[adr-035]: adr-035-keep-operational-state-in-repository-refs.md
[adr-037]: adr-037-decide-errand-boundary-by-record-test.md
[adr-042]: adr-042-store-the-errand-as-a-work-item.md
