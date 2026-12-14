---
purpose: Activation-time in-flight scope check — an advisory, non-gating pass over in-flight work items
  before a new design unit is scaffolded.
audience: agent
arc:
  methods:
    - assess-parallel-fit
---

# Workflow: In-Flight Scope Check

A shared advisory step run **before a new design unit is scaffolded** — identically from spawn (which creates the
design unit's worktree) and cold-start (which scaffolds into the current one). It surfaces possible scope overlap
with work already in flight so the operator can choose to parallelize or sequence. It **never gates** — activation
proceeds regardless of the outcome.

**Data input.** The in-flight set is supplied by a data source the step treats as opaque; the step's shape is
independent of how that set is gathered. The source is the in-flight **oracle** (`arc active in-flight --json`), which
takes membership from the store's active design units and Errand claims and locates each through local branch refs. It
sees work in flight across worktrees _and_ machines, including remote-only work with no local branch or worktree.

## Step

1. **Gather.** Run `arc active in-flight --json`. It returns `entries` (in-flight design units and errands) plus a
   `reachable` flag. A design-unit entry carries `name`, `state`, `remoteOnly`, an optional `branch` (absent while
   the unit has no code branch), an optional `worktreePath` (absent when no worktree owns the branch), an optional
   `design` (the meta's scope pointer), and an optional `cohort`. An errand entry carries `slug`, `remoteOnly`, an
   optional `branch`, and an optional `worktreePath`. The design unit being activated is not yet in the set — its
   worktree is new, or, for cold-start, still bare.
2. **Degrade.** An empty `entries` means nothing else is in flight — skip silently and produce no output.
   The store-backed oracle reads local refs and stored records without fetching, so it may miss work that has yet to
   be pulled. The advisory still runs over what is known and never gates.
3. **Assess — apply [`assess-parallel-fit`][assess-parallel-fit].** Run **both reads** over the in-flight set: the
   new design unit's design is still ahead of it, so the design-load read applies alongside the overlap read. The
   method owns the judgment — the overlap rubric (disjoint / shared / foreign-owned), evidence-tiering, and the
   design-load read; this step supplies the data. Per-entry input: a design unit's stated scope is its `design`
   pointer (the meta `**Design:**` field the oracle carries — absent means unstated, which biases toward a flag),
   plus `cohort` for the cohort-sibling tier; an errand carries no meta and no stated scope.
4. **Surface.** Surface the method's posture as a concern the operator can act on — name the work item and any
   branch, where it is in flight (its `worktreePath`; "remotely on `origin/<branch>`" when `remoteOnly`; otherwise
   "local branch, no worktree"), the overlap, and any design-load note, then offer the choice. For example:
   `` `feat/x` is in flight in `../repo.x` and touches the same module — parallelize, or sequence after it integrates? ``
   Return the advisory to the caller, which owns progression and any required confirmation.

---

[assess-parallel-fit]: ../../../methods/assess-parallel-fit.md
