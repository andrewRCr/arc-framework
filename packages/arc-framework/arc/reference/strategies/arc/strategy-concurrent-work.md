# Strategy: Concurrent Work

Operational doctrine for running more than one work item at a time. Covers when and why to parallelize, the
branch, rebase, and append-only discipline that keeps concurrent branches integrable and cross-machine-safe,
merge ordering between in-flight work items, worktree operations, managing work through awaiting-review latency,
and the conventions for shared state under concurrency.

These are **judgment-driven conventions, not enforced rules** — guidance for choosing and running concurrent
work well, applied with a light hand. They hold whenever more than one work item is in flight, independent of
team mode and of the protection mode in use: a solo developer running two work items and a team running several
exercise the same mechanics.

**Sibling to [Team Coordination][team-coordination], not a subset of it.** The two cover orthogonal axes — team
coordination governs cross-identity collaboration (multiple people sharing the work); concurrent-work conventions
govern the mechanics of running work items concurrently. Those mechanics apply to each work item whether the others
in flight are yours or a teammate's. Both coexist and neither requires the other; the relationship is stated
precisely in the dedicated section below.

**Prerequisite:** [Work Organization Strategy][work-org] — branching model, work categories, protection modes,
and the `Integrating` state. This strategy layers concurrency conventions on that foundation.

---

## Contents

1. [Worktrees by default](#worktrees-by-default)
2. [When to parallelize, and when to serialize](#when-to-parallelize-and-when-to-serialize)
3. [Branch and rebase discipline](#branch-and-rebase-discipline)
4. [Append-only until integration](#append-only-until-integration)
5. [Merge ordering between concurrent design units](#merge-ordering-between-concurrent-design-units)
6. [Worktree operations](#worktree-operations)
7. [Async-merge: working through awaiting-review latency](#async-merge-working-through-awaiting-review-latency)
8. [The primary worktree rests on the base](#the-primary-worktree-rests-on-the-base)
9. [When to abandon parallelism](#when-to-abandon-parallelism)
10. [Anti-patterns](#anti-patterns)
11. [Relationship to team mode](#relationship-to-team-mode)
12. [The ROADMAP "Next" slice under concurrency](#the-roadmap-next-slice-under-concurrency)
13. [Shared files under concurrency](#shared-files-under-concurrency)
14. [Foreign-owned work and the all-owner gate](#foreign-owned-work-and-the-all-owner-gate)
15. [Parallelism incident playbook](#parallelism-incident-playbook)
16. [Philosophy checkpoints](#philosophy-checkpoints)

---

## Worktrees by default

Under full protection, ARC gives each design unit its own **Git worktree** by default. Planning can run in worktrees
with detached HEAD at the configured base. Activation establishes the work branch for a unit that needs one. Each
occupied checkout projects its current item and any selected in-flight views as ignored, untracked files from the local
store. For projection, saving, and synchronization, see [State Storage][state-storage].

- **Isolation is the primary justification.** A dedicated checkout gives the agent a stable working directory, index,
  and build artifacts while other sessions work in their own checkouts. Session context lives in the design unit's
  stored meta. The checkout that holds the design unit projects that meta, and saving or syncing state follows the
  store's rules.

- **Frictionless parallelism is the secondary benefit.** Worktrees also make moving between in-flight work items
  cheap: no stash dance, no rebuild from a fresh checkout, no losing your place. You move between directories
  rather than between branch states. For a person steering several work items this is convenience; for the
  isolation guarantee above it is structural.

- **A fresh worktree comes up working.** Worktree creation includes provisioning, not just `git worktree add`: the
  gitignored files a `.worktreeinclude` file lists are copied from the primary, a configured post-create step
  (`worktree.post_create`) installs project dependencies, and registered harness integration directories (agent
  skills, hooks, allowlists — gitignored, so git alone won't carry them) are provisioned from the primary. Once a
  project configures what its worktrees need (the next section), a spawned worktree runs its quality gates and boots
  an agent session without hand setup — "cheap to create" includes coming up working, not just existing.

### What each checkout needs its own of

An ARC-spawned worktree receives the files Git checks out, the eligible store projection, and the provisioning described
above. Work items running side by side each run their checks from their own checkout. Give each check or service its own
resources or share them deliberately. ARC provisions dependencies and ignored configuration as described below.

- **Dependencies** — installed by `worktree.post_create`, for example `npm ci` or creating a virtual environment.
- **Gitignored configuration and secrets** — `.env` files, local certificates, and other gitignored files a run reads,
  copied from the primary by gitignore-syntax patterns in `.worktreeinclude` at the repository root. A matched file is
  copied only when the new worktree's own ignore rules ignore it, so a copy never leaves that worktree dirty, and the
  copies land before `worktree.post_create` runs, so the script can read them.
- **Services and ports** — a service started from one checkout can answer another checkout's commands, and services on
  fixed ports collide. Give each checkout its own service names and ports, or share one stack deliberately.
- **Databases** — tests from two checkouts that use the same database name overwrite each other's data. Name test
  databases per checkout.
- **Toolchain versions** — a worktree runs whatever runtime the machine resolves. Record the versions checks depend on
  in files a version manager reads in every checkout, such as `.nvmrc`, `.python-version`, or `.tool-versions`.

### Discovery and cleanup discipline

Worktrees are cheap to create and therefore easy to accumulate. Two habits keep them from becoming clutter:

- **Sweep as you go.** A worktree exists to host an in-flight design unit. Once the unit ships — merged and
  archived — its worktree has no further purpose; remove it with `arc teardown <name>`, never `rm -rf`. Session
  initialization surfaces worktrees whose design units have already shipped as a between-sessions nudge; act on
  that surface rather than letting stale directories pile up.

- **Know which locus you are in.** With several worktrees live, "which worktree am I in, and which role owns it?"
  becomes a genuine question. `arc locus` and session initialization render the derived checkout role; the design-unit
  meta supplies its project state. Confirm both match the design unit you intend to touch before acting — especially
  after switching context.

### Risks to manage

Two failure modes follow directly from worktrees being cheap:

- **Worktree accumulation** — directories created freely and removed reluctantly, until the list grows past the
  point where anyone can tell which are live. The sweep discipline above, reinforced by the stale-worktree
  surface at session start, is the counter.

- **"Which worktree am I in" confusion** — acting in the wrong directory, such as committing one work item's
  change onto another's branch. Orient on the worktree and its `meta-{name}.md` at session start and before any
  cross-cutting action; never infer the current directory from memory across a context switch.

---

## When to parallelize, and when to serialize

The default is **focused, sequential work** — one primary line of work at a time. Concurrency is a deliberate
exception to that default, taken when the gain is real and the cost is bounded; it is not a baseline operating
mode you reach for by reflex.

Frame the decision around two factors: **domain overlap** and **attention**. Concurrency pays off when work items
are clean to run side by side, and costs more than it saves when they are not — and the two things that decide
which case you are in are whether the work items touch the same surfaces (overlap) and whether each can still get
genuine review focus (attention). Reading a specific candidate's overlap against your in-flight work, and turning
that read into a concrete go / sequence / coordinate posture, is the [`assess-parallel-fit`][assess-parallel-fit]
method's job — invoked wherever a new work item is weighed (activation, errand launch, pick-time). This strategy
frames _when and why_ to parallelize; the method carries _how_ to read a given candidate. Consult it rather than
re-deriving the call.

**Stabilize an owned contract before fanning out its consumers.** When one design unit owns an interface, schema, or
other contract that siblings consume, settle and land that contract first — or publish one explicitly agreed
version that every consumer targets — then parallelize the implementations behind it. A moving contract is a shared
surface, not a parallelism opportunity: serialize it or coordinate one owner rather than letting several design units
make competing contract decisions.

**A clean textual merge is not compatibility proof.** Git reports a textual conflict when it cannot reconcile the
same lines; a semantic conflict is the quieter case where branches merge cleanly but embody incompatible behavioral
assumptions. Strict type checking turns many interface-shape mismatches into loud integration failures, but it cannot
prove that the combined behavior is sound. Treat shared assumptions and integration coverage as part of the overlap
read even when the predicted file diff is disjoint.

### What concurrency is for: harvesting the interval

Concurrency in ARC is about a _developer's_ attention, not an agent's — an agent stays scoped to the one increment
in front of it, and that discipline is what makes the interval predictable in the first place. For well-scoped,
settled work, an agent's working interval typically doesn't need you: ARC pre-shapes and scopes each turn by
design, so the common case between interlocks is genuinely free developer time. Bounded concurrency spends that
interval on another in-flight work item, then comes back.

The free interval is a default the framework engineers toward, not a promise about every work item. You keep the
call on when one wants your eyes between turns — and staying with it isn't the framework failing to free the
interval, it is you spending attention where it is warranted, which is the whole point.

### Posture: principled at modest scale

ARC's posture on concurrency is **principled at modest scale.** Two to three work items in flight at once is a
reasonable ceiling for one person steering the work: enough to keep a second work item moving while the first
awaits review, few enough that each still gets genuine co-development attention at every review increment.

Heavier concurrency is **your call, not ARC's recommendation.** Nothing stops you from running more, but the trade
is real: every additional concurrent work item thins the co-development bandwidth the methodology depends on. Past
a modest count, the per-task review loop degrades toward rubber-stamping — the very failure mode the approach
exists to prevent. Scale concurrency to the attention you can actually give it, not to the number of worktrees you
can create.

**Metered external budgets are a second scaling axis.** Attention is the first bottleneck, but concurrency also
multiplies everything that bills per run or per review — CI minutes, hosted review quotas, API allowances. Each
in-flight line re-runs its gates at every push and meters its own review cycles, so several concurrent lines can
drain a monthly budget weeks early on per-unit costs that looked reasonable alone. When weighing another
concurrent line, count the metered surfaces it will exercise alongside the attention it will take; a budget
exhausted mid-flight serializes everything behind a top-up anyway.

---

## Branch and rebase discipline

A concurrent branch drifts from its base the moment a sibling merges. Two decisions follow — _how often_ to
reconcile that drift, and _how_ — and the second is what reconciles this section with the append-only invariant
below.

**How: the mechanism depends on whether the branch is shared.** Rebasing onto the base rewrites the branch's
commits; merging the base in preserves them. Before a branch is pushed — a brief private window — rebase onto the
base freely; there's no shared history to disturb. Once it's pushed and shared, keep it current by **merging the base
in**, never by rebasing onto it — a platform **"Update branch"** action is exactly that merge. So "periodic rebase" is a
private-window tool; on a shared branch the same job is a merge. There is no contradiction with append-only: append-only
is precisely what forbids the rewrite that rebasing a pushed branch would require, and it points you at the merge instead.

**How often: actual drift, not calendar age.** The default is to leave the branch alone and reconcile once at
integration — don't bring the base in unless you need to. Short-lived branches and frequent integration reduce
risk, but elapsed days are only a proxy: a quiet base creates little drift, while several contract or shared-surface
merges can make a same-day branch stale. Catch up when the base has changes the branch needs, when integration
evidence flags material drift, or when repeated reconciliation is already showing that the work was not genuinely
disjoint. Periodic catch-up on a shared branch costs extra merge commits, which the sanctioned cleanup at
integration can squash away.

When open-design Heavy work is what keeps a branch alive, first ask whether the design should decompose into a
stable contract plus dependent design units. Forcing every branch through arbitrary age-based refreshes treats the
symptom; stabilizing the dependency boundary is the stronger concurrency control.

For repeated reconciliation either way, enable **`git rerere`** (reuse recorded resolution) so a conflict resolved
once is replayed automatically the next time instead of re-litigated.

**The review consequence reinforces the mechanism rule.** A rebase changes commit identities under a reviewer
mid-review; a merge preserves them, so in-progress review stays stable. On a shared, under-review branch, that is
one more reason the mechanism is merge, not rebase.

---

## Append-only until integration

This is the one **hard invariant** in this strategy; everything else here is advisory. The behind-base detector is
the safety net that catches violations, but the convention itself is yours to hold:

> **A pushed design-unit branch is append-only from activation until integration.** While the branch is live and
> shared, only **add commits and fast-forward-push**. Never rebase, amend, or otherwise rewrite commits that have
> already been pushed.

The reason is **git-branch-safety for shared history**, not preference. Once a branch is pushed, another machine —
or another worktree, or a teammate — may have it checked out. Rewriting already-pushed history forces everyone
else into a non-fast-forward reconciliation, and can silently orphan commits that lived only on a machine still
holding the old history. Append-only keeps a pushed branch a safe, shared base. Concretely:

- **Don't bring the base in by default.** A live design-unit branch doesn't need to track `main` mid-flight; let it
  diverge and reconcile at integration.
- **If you genuinely need the base's changes mid-flight, _merge_ it in — never rebase onto it.** Merging `main`
  into the branch is ancestry-preserving and fast-forward-safe for everyone who holds it; rebasing onto `main`
  rewrites the pushed commits and breaks the invariant. First refresh the base with an explicit refspec:
  `git fetch --no-tags origin +refs/heads/main:refs/remotes/origin/main`, then run
  `git -c merge.directoryRenames=false merge refs/remotes/origin/main`, as `arc base merge` does. Substitute the
  configured base branch for `main` in both commands. This invocation disables directory-rename inference for the merge.
  Individual file renames follow the repository's Git settings. A merge that applies cleanly can still break the
  branch, where base code assumes the old shape of something the branch changed. Before building on the merge, run
  `arc check new-head --from <pre-merge head>`, the check integration runs after its own base merge, and fix what it
  finds.
- **Integration is the single sanctioned rewrite point.** Any history cleanup — squash, reorder, final rebase —
  happens at integration, after review, when the branch stops being a shared working base and becomes a merge
  candidate.
- **Resume across machines from synchronized state.** `arc sync` exchanges saved state with the designated publisher
  before its independent branch leg. A store with no publisher keeps its state on the machine that saved it, so the
  other machine cannot resume from it. A failed state leg still lets the branch leg run, so check the state
  publication result apart from the branch result before switching machines. Planning can resume from the stored
  design unit without a branch. Once work has a branch, publish the commits the other machine needs and use
  `arc materialize` when it needs a local checkout. For a shared branch already checked out, use `git pull --ff-only`
  or the fast-forward branch leg of `arc sync` when policy allows it. If fast-forwarding fails, stop and reconcile the
  branch history deliberately, never force.

Frame the branch as a **shared working history**, not as a machine's permanent state store: its job is to carry
the design unit's commits safely between machines and into review, not to be the durable home of your work. That
framing is what makes append-only obviously correct rather than an arbitrary restriction.

---

## Merge ordering between concurrent design units

Concurrent sessions do not coordinate around one another's landing windows. Each terminal boundary freshly observes
the protected base and applies the shared integration policy:

- **First-ready proceeds (the default).** Whichever design unit is ready first may merge first. A later disjoint landing
  invalidates nothing and proceeds without a reconcile commit or repeated review; overlapping or unknown movement
  reconciles or stops at that later design unit's terminal boundary.
- **Explicit serialization (when order matters).** When one design unit should land before another — a shared-surface
  dependency, or a change the other builds on — say so rather than racing. A **"merge after #X"** note or label on
  the PR records the constraint where reviewers and merge tooling can see it.
- **Merge queues are host-side options.** A team may enable a host queue for ordering and test-merge behavior. ARC
  builds no queue mechanism and adds no review pass merely because a request reaches the queue head.

**Errand branches use the same content rule.** Use the branch named by the Errand's record. A new ordinary Errand under
full protection uses `<type>/<slug>-<suffix>`, with `chore` as the default type and a suffix from its stored identity.
Disjoint movement invalidates nothing. Overlapping or unknown movement reconciles or stops at the Errand's own terminal
boundary, while any explicit "merge after #X" constraint still governs order.

---

## Worktree operations

Concurrency means several worktrees live at once. Typed locus and terminal operations keep their authority separate;
one worktree does not become a global merge coordinator and a base landing does not trigger a refresh sweep of other
live branches:

- **Remove a work item's worktree through its exit verb, never `rm -rf`.** Each worktree ARC spawns for a design unit
  or an Errand carries a `git worktree lock` whose reason names its exits — `arc teardown <name>` for a design unit,
  `arc errand close`, `abandon`, or `leave` for an Errand — and Git refuses a plain `git worktree remove` of it,
  printing that reason. The exit first persists what ARC holds in the checkout, then unlocks its own lock and removes
  it; forcing past the lock (`git worktree remove -f -f`) skips that persist. A move keeps the lock and needs the
  same double force (`git worktree move -f -f`). Use `git worktree remove` for an unoccupied worktree created outside
  ARC once its projection is safe to discard. Git removal clears the registration under `.git/worktrees`, which
  `rm -rf` would strand.
- **Clear a deleted folder's registration by its path.** When a folder was deleted out from under git, its
  registration stays, and `git worktree prune` passes over it while it is locked. Session initialization reports it
  with its remedy: `arc teardown <name>` where the design unit's teardown removes it, otherwise
  `git worktree unlock <path>` where it is locked, then `git worktree remove <path>`.
- **Mind cross-worktree state after a history rewrite.** A branch is checked out in only one worktree at a time,
  but a rebase or other rewrite in one worktree changes what another sees if it tracks the same branch line. After
  any rewrite (integration cleanup, a private-window rebase), re-fetch in the other worktrees before trusting
  their view.

### Composing with external worktree tools

When an external worktree-management tool spawns and tracks worktrees, **honor its conventions** — its branch
naming, its cleanup behavior, and where it places worktree directories. Don't relocate or rename a tool-managed
worktree out from under it; that strands the tool's bookkeeping the same way `rm -rf` strands git's.

ARC's structural discipline is orthogonal to who created the worktree. The lifecycle of each design unit's
`meta-{name}.md`, the design-unit state machine, and sweep-as-you-go cleanup apply to every worktree that hosts a design
unit, however it was spawned. Let the tool own placement and naming; ARC owns the design-unit state inside it.

---

## Async-merge: working through awaiting-review latency

Review can take days. You can advance other in-flight work while the pull request waits for review.

- **`Integrating` marks the wait before archival.** The design unit has left active development. Its branch, pull
  request, and checkout remain available for review and integration while you focus on other work.
- **Handing off across the wait is normal.** [Session Handoff][session-handoff] records the resume point in the stored
  meta for an `Integrating` design unit.
- **Archive timing follows `archive.cadence`.** With `with-integration` (the default), integration archives the design
  unit once its merge is confirmed and records it as `Shipped`. With `manual`, the archive runs separately after
  landing. Under both settings, terminal branch and worktree cleanup follow landing, archival, and delivery closeout.
- **Answer review feedback on the branch, append-only.** Changes a reviewer asks for land as new commits on the
  still-shared branch — append-only still holds, since the branch is still pushed — not as a rewrite. The single
  sanctioned history cleanup still waits for the actual merge.

---

## The primary worktree rests on the base

The **physical primary** — the checkout the repository was cloned into — is the launchpad only while its marker is
absent, it is clean, and it rests on the configured base ([Work Organization Strategy][work-org] § Main-on-Main
Pattern). In that free state it supplies the stable reference for spawned worktrees and the first allocation for
base ceremonies, grooming, inbox drains, and Errands.

- **Spawn design units by default under full protection.** Each design unit normally owns a dedicated worktree. `--here`
  lets a design unit occupy the physical primary. The unit's locus ends at exact teardown or when its checkout's
  occupancy is released. In-place teardown returns a clean primary on a work branch ARC created to the configured base;
  a dirty primary, or one on a branch adopted at activation, stays as it is for its owner to switch. The primary can
  serve as the launchpad once it meets the free-primary conditions above.
- **Transient work allocates; it never displaces.** An Errand, grooming pass, or housekeep drain uses the free
  primary when the allocation verb proves it safe. Under full protection, occupied-primary or requested-isolation
  cases spawn a transient worktree; under partial protection, an unavailable primary refuses. No operation switches
  a checkout held by a design unit onto a transient branch.
- **One transient session per checkout.** Derived roles and exact marker generations serialize occupancy; two
  sessions never share HEAD, index, or per-checkout state. A full-mode close returns the primary to base or tears
  down the spawned transient checkout before retiring the identity.
- **"Go to the free primary" includes the state proof.** Record absence alone is insufficient: dirty, off-base,
  malformed, duplicate, or live/unknown lock evidence makes the primary unavailable or unsafe. Re-probe and consume
  the CLI guidance rather than inferring availability from the branch name.

Under partial protection the same shape holds with less apparatus: the base is a legitimate working surface, so
an excursion often collapses to a direct base commit. The launchpad specialization is sharpest under full
protection, where the base is never edited in place.

---

## When to abandon parallelism

Parallelism is a bet that two lines of work integrate more cheaply run together than sequenced. When the bet stops
paying off, abandon it — sunk worktrees are not a reason to keep going. Signals that the cost has overtaken the
savings:

- **Conflict-resolution time exceeds roughly 30% of the parallelism savings.** Spending a third of the time you
  saved resolving conflicts between the branches means the concurrency is near break-even and trending negative.
- **Rebase/merge count from upstream churn exceeds roughly three.** A branch that has had to absorb its base more
  than a few times mid-flight is fighting a moving target — the churn signals the surfaces are more entangled than
  the disjoint-domain assumption held.
- **Semantic conflict or drift between the branches.** The work items have begun making incompatible assumptions
  that Git can merge textually; type checking may expose an interface mismatch, but behavioral incompatibility can
  remain until integration tests or review exercise the combined result.

**Recovery:** merge the further-along design unit, abandon the other's branch, and redo it as a single unified design
unit on top of the merged result. One coherent design unit is cheaper than two that keep colliding. The abandoned
work is not lost — its commits and reasoning stay in history and in its notes — it simply stops being a concurrent
branch and folds back into sequential work.

---

## Anti-patterns

Soft guidance, not enforced rules — judgment calls about holding concurrency well:

- **Single-threaded at any instant, time-sliced across interlocks.** Your active attention is on one work item at
  a time — you never review two finished increments or hold two design conversations at once. Concurrency
  interleaves it at _interlock granularity_: you service whichever session sits at its interlock — review, steer or
  approve, send it on — then turn to another while that agent works. The second work item isn't parked-and-ignored;
  it's worked in the gaps the first one leaves.
- **Harvest the interval only when the work item doesn't need you in it.** The time to switch is after an
  interlock, into the agent's working interval — but only for work that genuinely doesn't want your attention
  between turns. Two kinds do: open derivation (novel design, planning), where the problem stays in your head
  between turns; and settled-but-high-stakes work (a subtle algorithm, a wide blast radius, a security- or
  infrastructure-critical surface), where an unobserved misstep costs too much. For the derivation half this is
  the `assess-parallel-fit` method's design-load read — settled execution time-slices, open derivation doesn't;
  the stakes half is your call, case by case.
- **Avoid same-domain concurrents.** Two work items in the same area of the codebase don't just risk merge
  conflicts — they create attention-residue, where context from one bleeds into review of the other and dulls the
  judgment each needs. Prefer concurrents that are cleanly disjoint, so switching between them is a clean context
  swap rather than a blurred one.

### Calibrating against agentic worktree tools

A growing class of tools spins up many agent sessions across many worktrees at once, optimizing for _many
simultaneous lines, fast spawn, and lighter per-unit review_. That is the **opposite posture** to ARC's
fewer-deeper-reviewed default, and the two do not silently merge: one optimizes throughput across many shallow
lines, the other optimizes judgment on a few deep ones.

Neither is wrong, but they pull in different directions, so pick which frame dominates **consciously, per
session** — don't let a tool's defaults quietly set your concurrency level. ARC's structural discipline
(state for each design unit, the review increment, sweep-as-you-go) holds regardless of how a worktree was spawned; what
shifts under the high-concurrency frame is how much co-development attention each work item receives, and that is
exactly the trade to make deliberately.

---

## Relationship to team mode

Running several work items at once does **not** require team mode, and the two are easy to conflate. They are
**orthogonal axes**:

- **Team mode governs cross-identity coordination** — multiple people sharing the work, with the ownership and
  handoff conventions in [Team Coordination][team-coordination]. It answers "how do several people collaborate?"
- **Concurrent-work conventions govern how work items run concurrently** — the rebase, append-only, merge-ordering, and
  worktree discipline in this strategy. They answer "how do several work items stay integrable at once?"

They compose freely, and neither implies the other: a solo developer runs three concurrent work items with no team
mode at all, and a two-person team can work strictly one work item at a time. Enable team mode when _people_ need
to coordinate — not when you want to run more than one work item.

**Each design unit has a single owner**, regardless of team size. The unit of ownership is the design unit, so the
concurrent-work mechanics apply per design unit whether the other in-flight design units are yours or a teammate's.
That single-owner framing is what makes the overlap read tractable: an overlap is either with your own other design
unit (reorder it freely) or with someone else's (coordinate with them) — see
[`assess-parallel-fit`][assess-parallel-fit].

---

## The ROADMAP "Next" slice under concurrency

When you pick the next work to run alongside what's in flight, read the candidates for concurrency-safety — but
read them **by hand, on contact, and conservatively.** This is a convention, not a computed field.

The Direction block at the top of `arc status --project` shows the project's order. If any group ends with
`1 more entry` or `N more entries`, read `arc direction` before choosing. Take the candidates in order, and go on to
the next when overlap holds one back. See [Planning Module][planning-module] § Direction.

ROADMAP is the readiness and dependency view rendered from stored design-unit records by `arc status --project`. A
design unit's readiness tells you whether its prerequisites are satisfied. Assess overlap separately because a
candidate's predicted file scope can change. The behind-base check evaluates actual movement at integration. At pick
time, prefer disjoint domains and sequence the candidates when they may touch the same surface. The
[`assess-parallel-fit`][assess-parallel-fit] method carries the rubric for that read.

Neither view says what is safe to run together. If you want a list of that, keep it as a **separate artifact**, and
leave the order in the direction document.

---

## Shared files under concurrency

Checkouts can project the same stored records. When you run `arc save`, ARC compares each edit with its projected base
and the current record. The store applies the record's merge rules and checks the proposed write.

- **Derived readiness.** `arc status --project` renders ROADMAP from stored design-unit metadata and dependency
  evidence. Saved changes to those records feed the next render independently of code merges.
  [Work Organization Strategy][work-org] defines the readiness tiers and ordering.
- **Shared entry lists.** Inbox and working-memory entries merge by ID. Different entries can change independently, and
  an edit made concurrently with a removal survives that removal. Incompatible edits to the same entry surface a conflict
  with both versions. Pull before writing and coordinate edits to a contested entry through one allocated drain locus.
  Use the free primary when available or the full-protection spawned fallback described in § The primary worktree rests
  on the base.

**Cohort documents are shared store records.** Keep the **per-member partition** by writing your own section. The store
merges independent text edits and surfaces overlapping changes that need resolution. Coordinate edits to shared sections
before saving so the sessions agree on the result. [Work Organization Strategy][work-org] defines the cohort model.

---

## Foreign-owned work and the all-owner gate

**Coordinate with the owner when work overlaps another work item.** ARC checks write authority when it saves projected
edits. The owner edits a started design unit's active artifacts, with active meta and task-list edits confined to the
checkout that holds it. Other identities can edit a backlog stub's planning artifacts while it is in `Planning`.

Use `arc route` to hold a new concern in the receiving design unit's inbound list when its lifecycle admits entries. The
owner edits that list and controls removal or re-homing of entries from a started design unit. The
[route-discovered-work][route-work] method governs coordination and how a held concern becomes part of the work.

---

## Parallelism incident playbook

Symptom → diagnosis → recovery for the failure modes concurrent work actually produces. Every loud failure below
is a guardrail doing its job — the recovery is deliberate reconciliation, never force. Entries assume the
conventions above (append-only, primary-on-base, one session per checkout).

- **A fast-forward pull fails, or a push is refused as non-fast-forward.** The branch's history moved under you —
  a sibling machine holds different commits, or something rewrote pushed history. Stop; fetch and inspect. If the
  remote was legitimately rebased elsewhere and your local commits are contained in it, reset to the remote;
  otherwise reconcile by merge. Never force-push a shared branch to "win."

- **Session start or integration reports the branch behind the base.** Compare the actual base changes with the work in
  flight. Raw Git distance counts commits and does not establish content overlap. Catch up when the branch needs the base
  changes or integration calls for a reconcile. Merge the base into a pushed branch.

- **Two sessions disagree about readiness.** Check the stored meta, placement, and dependency evidence behind the row.
  Resolve any conflicts in those records, then rerun `arc status --project` to see how the settled records render.

- **The readiness view is missing a design unit or shows an old row.** The view reads the local store by default. Use
  `arc status --project --fetch` to pull state before rendering. If the expected edit is still absent, check the source
  checkout's save and state publication results.

- **Personal state reports a store conflict.** Inspect the alternatives in the projected file or with
  `arc status --conflicts`. Resolve the edit in the file or follow the reported conflict remedy. Run `arc save`,
  confirm ARC accepted the resolution, and exchange the saved state with `arc sync`.

- **A removed entry still appears after sync.** A concurrent edit can survive the removal. Inspect the entry as it
  stands and make any further edit or removal from that version. For conflicting edits to the same entry, reconcile
  the two versions ARC reports before saving a resolution.

- **An Errand slug matches multiple generations.** Independent creations can share a slug. Inspect the reported
  candidates and use the intended generation's UID for operations that accept it. Use the branch recorded for that
  generation when inspecting its code.

- **Another machine is missing saved state.** Check the state pull and publication results from `arc sync` separately
  from the branch result. On the source checkout, verify the edits are saved and follow the state leg's remedy for any
  blocked or failed publication. Refresh the receiving clone after publication succeeds.

- **Worktree removal is refused.** Git can refuse removal for uncommitted changes or a lock. ARC also checks branch
  preservation and whether projected edits can be persisted safely. Inspect the worktree, resolve any pending edits or
  conflicts, and follow the exit verb's remedy. If the lock names an exit, use that verb so ARC checks the projection.

- **Teardown leaves the session in a detached worktree husk.** The default self-teardown mode checks preservation and
  persists the projection before detaching and retiring the checkout. Finish the session there and use the reported
  teardown command from the primary to remove the stamped husk. Keep the husk reserved for terminal cleanup.

- **Concurrent archives have the same local sequence.** On a divergent archive pull, the store keeps the published
  sequences and places unpublished local archives after them. Let `arc sync` reconcile the store's archive placement.

- **Post-compaction recovery refuses its seed (state drift).** Another session sharing the checkout overwrote
  the per-checkout seed — the refusal is the guard working. Re-orient fresh instead of forcing the recovery, and
  keep one session per checkout (spawned worktrees make that the natural state).

- **Orientation says one thing; the world changed a moment later.** Any snapshot can go stale the moment a
  concurrent session acts — bounded and self-correcting. Re-probe rather than acting on a stale premise;
  destructive operations carry their own live guards regardless.

---

## Philosophy checkpoints

Concurrent work touches three of ARC's principles directly. The doctrine is designed to stay inside them, and
where it strains one, it says so plainly.

- **P2 — Human-agent co-development.** Parallelism is **between design units, not within them.** Running a second
  design unit does not relax the per-task review stop on either one; each still closes its review increments with a
  human in the loop. The co-development loop is preserved per design unit — concurrency adds lines, it does not
  remove gates.
- **P3 — Focused, sequential execution.** P3 already permits multiple work items active on different branches;
  what it reserves is the developer's _own attention_ — one primary line at a time. Concurrent-work doctrine lives
  precisely in the space P3 carves out: parallel branches are fine, attention stays single-threaded, and worktrees
  with clean review-increment swaps are how you keep both true at once.
- **P5 — Context preservation.** The stored design-unit meta carries the session context. Each checkout projects the
  meta for the design unit it holds, and state synchronization carries the saved context between machines.

**The honest stance.** ARC will not _block_ you from running two — or ten — simultaneous sessions; nothing in the
mechanism enforces the modest-concurrency posture. But heavy concurrency can violate P2 in practice by thinning
review attention below the threshold co-development needs. That risk is documented and left as your call — not
because ARC recommends it, but because the framework states the trade honestly rather than pretending a hard limit
it does not enforce.

---

## Related Documentation

- [Team Coordination][team-coordination] — cross-identity collaboration; the orthogonal sibling to this strategy
- [Work Organization Strategy][work-org] — branching model, work categories, protection modes, archival

---

[team-coordination]: strategy-team-coordination.md
[work-org]: strategy-work-organization.md
[assess-parallel-fit]: ../../../system/methods/assess-parallel-fit.md
[route-work]: ../../../system/methods/route-discovered-work.md
[session-handoff]: ../../../system/workflows/arc/session-lifecycle/session-handoff.md
[state-storage]: strategy-state-storage.md
[planning-module]: strategy-planning-module.md
