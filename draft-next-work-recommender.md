# Draft: Next-Work Recommender

- **Cohort:** [none]
- **Origin:** [internal] — the recommender half of `goal-aware-direction`'s first design (a capture from 2026-06,
  groomed 2026-07-02 and 2026-10-11), extracted from it on 2026-12-28.
- **Purpose:** Give ARC a goal-aware next-work recommender, which answers what to do next and why, not just what is
  unblocked: one to three candidates with their reasons, read from the project's direction, the dependency graph and the
  work in motion.
- **State:** Draft. Readiness: **rough** (§ What this unit takes on).

---

## What this unit takes on

The sections after this one hold the recommender as `goal-aware-direction` designed it before that unit was narrowed to
the direction documents. They were written before the storage cutover landed and before `work-item-relations` had a
design, and nothing in them has been re-derived since: this unit's design starts there. Where they say "goal source",
"target", `VECTOR.PROJECT` or `VECTOR.USER`, read `goal-aware-direction`'s `DIRECTION.PROJECT` and `DIRECTION.USER`:
entries in order, each with the reason for its place and the units that deliver it.

`goal-aware-direction` suggests no next work. Everything that does is this unit's:

- the recommender itself, with the critical path, cohort-completion pull and unblock leverage it reads, its capacity
  mode, the Errand-queue arm, the on-demand command and picks at session start;
- the two questions it has to answer: what should start beside what is in motion, and whether anything could be moving
  that is not;
- a stance on what to favor, a limit on how many units run at once, and lanes for Errands, as inputs to its capacity
  mode. No ARC record holds any of the three, and `goal-aware-direction`'s documents do not take them. The stance in the
  hand-kept plan those documents replace is to finish verified open work before starting new heavy work;
- offering paused work that can resume, and pauses open to takers;
- a value counterpart to `Class`: `Class` prices what work costs, and nothing records what it buys. A coarse leverage
  value recorded beside `Class` at classification, such as core, multiplier or comfort, lets heavy work of low leverage
  be questioned when it is picked;
- inputs from the lifecycle view: `readLifecycleView` returns each unit's owner, cohort, dependencies, priority, `Class`
  and pause, and the `--json` facts of `arc status --project` carry none of them. § The recommender, Inputs still names
  the readiness composition, and both columns of its table were written before the cutover;
- the point at which each dependency holds, which is activation, a named task or landing, read from
  `work-item-relations`' typed edges once they exist and never from a person's order;
- a recheck of what rested on privacy: § The recommender, Where it surfaces calls the personal document unpublished and
  narrates, on that footing, where a person's order and the project's differ. The personal document makes no promise of
  privacy (`goal-aware-direction`'s draft, § The personal document).

---

## Problem / Motivation

ARC records a `Priority` and `Depends On` edges for each unit, and nothing else that orders work. `arc status --project`
says which units are ready, meaning their dependencies are met, and gives no reason to prefer one. The right next pick
is often a lower-priority unit, for reasons ARC never captured: `single-owner-wu-model`, a P2, was once the right pick
only because it closed the `concurrent-work-conventions` cohort and the near-term goal was finishing parallelism.
`goal-aware-direction` gives that reasoning a place to be written. Nothing reads it yet to suggest what to start.

The same gap opens when the work in motion is occupied or blocked. On 2026-10-11 `seam-record-kinds` was the only
work unit in motion, with `storage-ref-backend` and `storage-projection` blocked on it, and `arc status --project`
reported 111 planned or provisional work units as `ready` — their dependencies met, nothing more: 2 P1, 5 P2, 70 P3,
and 34 with no priority shown. The facts that would narrow that set — a program's "never alongside" exclusions,
each draft's maturity, overlap with in-flight work, the kind of capacity on offer — are prose or judgment, so
finding a good use of spare capacity is an unguided hunt.

## The recommender

Fuses the goal source × personal view (authored intents ⊕ the Errand queue ⊕ in-flight work) × dependency graph ×
`State` × `Priority` into **1–3 reasoned candidates — reasons, not scores**: "X next: on the critical path to
`parallelism-operational`, closes the `agile-parallelism` cohort, unblocks 3." Never a fully ordered backlog
(that re-imports the false precision the prioritization-framework critique warns against), never gates, never
reorders any surface by itself.

### Over work items

It ranks **work items** — the storage contract's term for a work unit or an Errand. Work units come from the
project's readiness composition and Errands from the person's queue, and the same reasons apply to both: on the path
to a target, feeds the occupied path, touches files an in-flight work unit is about to rewrite, unblocks a held item.

### The goal source

The recommender reads goals through one source boundary: a goal is a label plus the work units and cohorts that
realize it.

- **Standalone:** `VECTOR.PROJECT`'s targets.
- **Composed with a tracker:** a project whose tracker already holds its goals (initiatives, milestones) reads them
  from there, and ARC keeps no second mutable copy. How a tracker's facts map to a goal belongs to
  `external-pm-composition` (`strategy-pm-composition-evolution.md`: one mutable fact, one authority; standalone and
  composed use both first-class). This work unit keeps the seam, not the mapping.
- **None:** graph-only reasons — priority, dependencies, cohort-completion pull, unblock leverage, exclusions — and
  no claim of direction.

### Capacity mode

Invoked on demand when the work on the path is occupied or blocked. It takes the kind of capacity on offer —
planning attention, a parallel execution session, or Errand time — and returns one to three candidates across three
lanes, in this order:

1. **Feed the bottleneck:** work that prepares the occupied path's next inputs — a census, re-verifying a later
   member's consumer map against current code, research. Prefer prep that reduces uncertainty without committing
   decisions that depend on an upstream's unfinished shape (Lean's last responsible moment): planning against
   another work unit's draft rather than its finished implementation tends to be redone.
2. **Independent work with float** that passes program exclusions and the overlap read (`assess-parallel-fit`).
3. **Queued Errands.**

"Start nothing new" is a legitimate answer. The grounding is the Theory of Constraints: spare capacity serves the
constraint before it starts unrelated work in progress.

### The Errand-queue arm

Housekeep may offer a reordering of the person's Errand queue with a reason for each move; on approval it is written
through `arc errand queue set` (`spec-storage-contract.md` D11, from the flip). The recommender itself still writes
nothing: the queue changes only through its own verb, on the person's approval, as the contract has a session and its
person agree on the queue and set it whole. Today's equivalent is reordering execute-bound marks by hand
(`arc user inbox-mark-execute-bound`; `listExecuteBoundInboxEntries` reads them in file order). Too thin to stand as
its own work unit, it is the recommender's reasons applied to the queue at one fire-point.

### Inputs

The recommender reads typed data only, never scraped Markdown: through `resolveProjectReadinessComposition`
(`lib/status/project-view.ts`) — the composition `seam-status-roadmap` reroutes through the store — or through the
store's typed listings. Each ranking input, where it is read today, and where it comes from after the
cutover:

| Input                                  | Today                                                                                                             | After the cutover          |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Priority, cohort, `Depends On`         | on `ProjectReadinessRecord`; absent from the `ProjectReadinessFact` rows that `arc status --project --json` emits | typed listings             |
| `Class`                                | absent: the readiness composition does not read it                                                                | typed listings             |
| Parked                                 | `scheduling: "parked"` on `ProjectReadinessRecord`                                                                | typed listings             |
| Draft maturity                         | draft prose (a `Readiness:` line)                                                                                 | open: a field, or judgment |
| Program exclusions ("never alongside") | cohort prose                                                                                                      | open: data, or judgment    |
| Value / leverage                       | absent (§ What this unit takes on)                                                                                | a field beside `Class`     |
| Errand order                           | execute-bound marks in file order (`listExecuteBoundInboxEntries`)                                                | the Errand queue (D11)     |
| Goals                                  | absent                                                                                                            | the goal source            |
| In-flight work and overlap             | the worktree roster (`lib/git/worktree-roster.ts`); `assess-parallel-fit`                                         | unchanged                  |

Reasons are composed by the CLI, as `projectHorizonAdvisory` (`lib/status/project-horizon.ts`) composes each row's
`horizonAdvisory`; the agent adds judgment only over facts still in prose (`strategy-procedure-evolution.md`
Principles 1 and 6).

Derivations the recommender (and the goal-aware render) share: critical-path-to-target over `Depends On` (which needs
a goal), cohort-completion pull, unblock leverage (downstream fan-out). All pure computation — consumes the shipped
`arc status <slug>` state resolver, the roster, and the dependency graph; builds no new stored state.

### Where it surfaces

First as its own command, invoked on demand (a candidate `arc next --why`). Then session-init's discovery arm (the
"N unblocked P1s" gap), once `seam-locus` and the session-init agenda (`composable-workflows`) settle what
session-init reads and how its result reaches the agent; and as advisory input to `assess-parallel-fit` (which judges
parallel _fit_ today, not goal-progress). Scope divergence is narrated, privately, in the operator's own session —
"the project vector says X; your queue commits `foo` first" — and the resolution stays human. Nothing writes back but
the Errand-queue arm's approved queue write; project state is never shadowed. (The one modest novelty the research
flagged — narrated personal/project divergence — is contained here: `VECTOR.USER` is unpublished, so no
team-legible contradiction surface exists.)

### Naming

Nothing named for direction ships without goals. With no goal source the recommender is the readiness derivation plus
graph reasons, which is not direction, and its name must not claim more. This unit is named `next-work-recommender` for
that reason.

## Configurability

- **Judgment is customized by method override,** the mechanism every method already carries, not by settings: the
  recommender's prose judgment lands as a method.
- **Tracker composition is the one real variation,** and it is not a new setting: where goals come from follows the
  project's tracker binding (§ The recommender, The goal source).
- **User level:** `VECTOR.USER` is the personalization, held as data. A preference such as session-init offering
  picks unprompted waits on the session-init agenda.

## Research grounding

- **Reasons-not-scores is the mature school** (Kanban pull, Shape Up betting table, RICE/WSJF false-precision
  critique, explainable next-best-action trend). Sharpened: surface 1–3 candidates, never an ordered backlog.

## Priority interaction (watch item)

`Priority` stays authored local urgency; goal-distance is the global lens; the recommender composes both
narratively. Two ranking signals must not fight — if goal-distance in practice subsumes `Priority`, revisit
whether `Priority` weakens to a tiebreaker. Watch, don't pre-solve.

## Dependencies / Coordination

- **`goal-aware-direction`** (depends on) — supplies the project's direction: `DIRECTION.PROJECT`'s entries in order,
  each with its reason and the units that deliver it, and the Now, Next and Later labels ARC works out from them. This
  unit reads them and writes to neither document.
- **`work-item-relations`** (depends on) — supplies typed dependency edges with the point at which each holds. The
  question of work that must not run side by side is open there, and the capacity mode's exclusion read waits on its
  answer.
- **`seam-status-roadmap`** (shipped) — reroutes `resolveProjectReadinessComposition` through the store and has derived
  views read typed listings; the recommender reads its inputs the same way.
- **`external-pm-composition`** — owns how a tracker's goals map onto the goal source; this work unit keeps the seam
  (§ The recommender, The goal source).
- **`inbound-routing-method`** (shipped) — the horizon test lives there as an advisory, never a gate: when a coupled
  entry targets a provisional, P3, or parked work unit, routing tells the Owner the entry will wait there.
  `projectHorizonAdvisory` composes it on each `arc status --project --json` row from the target's lifecycle state,
  priority, and scheduling, and the routing method only shows it. Now/Next targets are its refined input.
- **`seam-locus` (shipped) and the session-init agenda (`composable-workflows`)** — settle what session-init reads and
  how its result reaches the agent; the discovery-arm surface waits on them.
- **Boundary — `cross-wu-coordination`:** distinct concern, kept distinct: design-time _relatedness_ (pull
  related work in, push refinements back) vs. this WU's pick-time _direction_. Both add reads at planning
  fire-points; neither absorbs the other.
- **Consumes (shipped):** `arc status <slug>` lifecycle-state resolver; the worktree roster; `Depends On` edges and
  their satisfaction as the readiness composition classifies them; `resolveProjectReadinessComposition`;
  `projectHorizonAdvisory`.

---
