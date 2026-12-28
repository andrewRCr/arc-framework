# Inbound

## Inbound

### `[ ]` **Decide whether ARC needs a durable work-unit identifier distinct from its slug**
- _Created:_ `2026-08-03`
- _Id:_ `ba65ec12`

- _Routed from:_ two `USER-INBOX § Work Unit` captures, housekeep drain (2026-08-03); captured during
  `delivery-plan-record` planning.
- _Concern:_ the slug is ARC's current work-unit subject key, but the shipped rename transition rewrites it. That
  works for mutable references and fails for append-only evidence or digests computed over the old slug. Locus,
  worktree markers, Errand records, storage records, delivery, and external tracker bindings already consume the
  identity from different angles.
- _Fold-in:_ make the authority map's WU-identity decision cover rename-surviving consumers: either define a durable
  ARC identifier and its mapping/rebind semantics, or require each irreversible consumer to decouple locally
  through recorded rename transitions. Treat any implementation as a downstream cut after this WU settles the
  identity boundary.

### `[ ]` **Build the external-PM model on the storage contract's work-item base**
- _WU_Target:_ `external-pm-composition`
- _Created:_ `2026-10-03`
- _Id:_ `85a9f3bc`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-03).


- _Observation:_ `spec-storage-contract.md` gives work units and Errands one base — identity as a slug plus a UID,
  owner, type, lifecycle location, origin, and links (branch, change request, landing commit, task captures) — that
  everything spanning types reads exclusively, and leaves how an external tracker's items compose with work items to
  this design.

- _Approach:_ decide the model on top: further types, how an external tracker's item maps (perhaps a type carrying
  only the base plus its binding), and the base's field vocabulary and the type field's name before public release.
  This also answers the inbound item asking for a durable work-unit identifier: a random UID beside the slug.

- _Captured during:_ `storage-contract` create-spec, 2026-09-30.

### `[ ]` **Put direction goals in the external-PM authority map**
- _Shapes:_ `§ Evaluation Design, 1. ARC fact-and-operation authority map.`
- _Created:_ `2026-10-11`
- _Id:_ `25c02900`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: external-pm-composition`), housekeep drain (2026-10-11).


- _Observation:_ `goal-aware-direction` (regroomed 2026-10-11) reads goals through one source boundary — a goal is a
  label plus the work units and cohorts that realize it. Standalone, the goals are `VECTOR.PROJECT`'s targets; a
  project whose tracker already holds its goals (initiatives, milestones) reads them from there, with no second
  mutable copy; with neither, the recommender gives graph-only reasons. That work unit keeps the seam and leaves the
  mapping here (its draft's § The recommender, The goal source).

- _Approach:_ add direction goals — outcome, horizon, accountable owner, realizing work — to the authority map
  beside milestones, and decide how a tracker's goal items map onto the goal source.

- _Captured during:_ `goal-aware-direction` grooming, 2026-10-11.

### `[ ]` **Re-evaluate the association-only PM option after extension retirement**
- _Shapes:_ `§ Keep association-only integration; the "Notified" capability level.`
- _Created:_ `2026-10-15`
- _Id:_ `1b946647`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: external-pm-composition`), housekeep drain (2026-10-15).


- _Observation:_ The option “retain Origin plus project-authored extension prose” loses its extension substrate. The
  retirement also removes external setup’s notify step and all three PM-facing hooks.

- _Approach:_ Evaluate association-only support using Origin alone until typed notification is implemented. Consume
  the amended provisional PM strategy: retain provider-neutral lifecycle intent without claiming a currently supported
  notification or synchronization mechanism.

- _Captured during:_ `retire-extension-points` draft close, 2026-10-13.

### `[ ]` **Count inbox triage and unassigned work among the facts whose authority composition settles**
- _Shapes:_ `§ Evaluation Design › 1. ARC fact-and-operation authority map.`
- _Created:_ `2026-11-10`
- _Id:_ `63d80830`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).


- _Observation:_ the evaluation's map of facts and authorities should include ARC's inboxes: who owns unassigned work,
  and its triage, assignment, de-duplication and notification. GitHub Issues with Projects, Linear and Jira already do
  these at scale; rebuilding them in ARC's project inbox would make the second PM authority the strategy warns against.
  What trackers do not do stays agent-native core: capture discipline, routing to a design unit's draft, Errand
  execution, per-session context.

- _Approach:_ a split to test: the personal inbox stays ARC's, as the agents' capture buffer; the project inbox is the
  standalone home for unassigned work; in a composed project, unassigned work goes to the tracker. Settle the seam with
  `shared-inbox-model`, whose promote-by-default destination it is (the companion capture).

- _Captured during:_ `project-manager.ARC` with the Owner, 2026-11-10, after the inbox-size review (Owner-approved).

### `[ ]` **Settle whether an external tracker entry can stand in for an ARC spec**
- _Shapes:_ `1. ARC fact-and-operation authority map`
- _Created:_ `2026-12-03`
- _Id:_ `e5e535b5`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ `strategy-work-organization.md` § Spec-Flow Invariants, item 3, lists "an external tracker entry" as a
  spec form task generation can read. ARC refuses spec finalization without a stored `work-item/spec` record
  (`repointThroughStore` and `readStoredSpec` in `lib/work-unit/verbs/repoint-design.ts`), and the shipped
  `create-spec.md` requires that finalization before task generation, so a team following the external alternative
  reaches generate-tasks with no acceptable spec. The same strategy assigns a tracker link to `Origin`.

- _Approach:_ Either state that the spec lives in ARC with the ticket linked through `Origin`, or design how a tracker
  entry binds as the spec under external PM composition.


- _Captured during:_ `cutover-documentation`'s verification review (finding F17, deferred by the Owner, 1:44 pm CT
  2026-12-01); the passage predates the store and is outside that unit's scope.

### `[ ]` **Put direction goals in the external-PM authority map**

- _Shapes:_ `§ Evaluation Design, 1. ARC fact-and-operation authority map.`
- _Created:_ `2026-12-28`
- _Id:_ `6f2232d4`

- _Observation:_ `goal-aware-direction` keeps a project's direction in `DIRECTION.PROJECT`: outcomes in order, each with
  an optional date and done test, and the work toward each in order, every entry with the reason for its place and the
  design units or cohorts that deliver it. It has no bands and no owner on an entry. A project whose tracker already
  holds its goals (initiatives, milestones) should read them from there, with no second mutable copy. That unit builds
  no such reading and leaves the mapping here.

- _Approach:_ add direction goals to the authority map beside milestones, as an outcome with its order, date, done test
  and delivering work, and decide how a tracker's goal items map onto them. This unit decides the mapping and builds no
  adapter, so name the later unit that would build the reading.

- _Captured during:_ `goal-aware-direction` draft-design, the readiness pass.
