# Inbound

## Inbound

### `[ ]` **Take a cut's provider-keyed edge handling as the input to cohort endpoints**
- _Shapes:_ `Open question 1, cohort endpoints, D2 task annotations, and provider-keyed edge redistribution`
- _Created:_ `2026-10-19`
- _Id:_ `acab85e1`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-19).

- _Observation:_ `seam-decomposition` builds nothing for relations and adopts four rules that keep relations' change
  local (`draft-seam-decomposition.md` § Forward compatibility with `work-item-relations`). Edges move as entries keyed
  by provider: a dependent's edge on the origin gets the replacement targets as providers, each a copy of the entry, or
  is dropped, and a member's seeded edge copies the origin's, so a gate and a reason ride along when the entry widens.
  The terminal batch compares edges by provider, so a gate or reason set during authoring is grooming. Cohort documents
  are written only through the cohort kind's writers, the at-cap fan-out block included. Redistribution never names a
  cohort, even when the origin's name passes to its new cohort — the "shorthand for an edge on each member" answer to
  question 1, as decomposition practices it today; if cohort endpoints are admitted, a `replace` disposition gains a
  cohort target in the lineage kind, which is relations' change. One seam is relations' to settle: a copied `task` edge
  whose task annotation (its D2) stays in the origin's task list.

- _Captured during:_ `seam-decomposition` draft-design close, 2026-10-16.

### `[ ]` **Decide whether typed relations bind their endpoint by UID**
- _Shapes:_ `the record format and gate model (§ Decisions, § Open questions).`
- _Created:_ `2026-10-24`
- _Id:_ `3f85c47b`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-24).


- _Observation:_ `lifecycle-slug-selection` leaves UID-bearing dependency edges to this work unit: its draft's rejected
  re-key alternative cites storage contract D2 ("machine records reference each other by UID") as owned here, and its
  Non-Goals exclude "UID-bearing dependency edges or typed relations (`work-item-relations`)". This draft never mentions
  UIDs, identity, or how an edge's endpoint binds to a record. A `Depends On` edge that stores a slug is looked up again
  at every reconcile against whoever holds the slug then, so under slug reuse and clashes made on two machines its
  meaning shifts as holders complete, close, or rename. `lifecycle-slug-selection` works around this by classifying
  against the standing holder and confirming discharge by reference, and accepts the narrow windows left.

- _Approach:_ decide whether a typed edge binds its endpoint by UID, resolved once when the edge is written, and how
  that meets rename, slug reuse, decomposition's lineage settling (`decomposeSlugSettlementWrites`), and status's
  dependency view. Binding by UID would retire the windows `lifecycle-slug-selection` accepts.

- _Captured during:_ `lifecycle-slug-selection` create-spec, re-entered discovery over its dependency reconcile,
  2026-10-23.

### `[ ]` **Let a work unit start and activate past an unlanded dependency on a recorded Owner override**

- _Shapes:_ `` Open question 4, where an Owner's override of a `start` or `task` stop is recorded (D1–D3 already design the gated edges). ``
- _Created:_ `2026-11-10`
- _Id:_ `ec328caf`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).

- _Observation:_ the storage chain keeps starting dependents before their dependency lands, a part at a time:
  `storage-ref-hardening` planned ahead of `store-operation-git-access`, `cohort-identity-verbs`' Phase 1 runs during
  the hardening's verification (Owner, 2026-10-31), and `projection-write-back` builds all but Tasks 1.6 and 2.3 before
  the hardening ships (Owner, 2026-11-03). ARC reads a `Depends On` edge as whole-unit: `assess-start-readiness` Tier 1
  says an unmet dependency blocks the green launch path, and the Owner expects `arc activate` to refuse on one. The PM
  session found only satisfied-edge discharge in `lib/work-unit/verbs/activate-deactivate.ts`; write-back's activation
  will show which holds. Each early start is negotiated by message, and nothing durable records which parts may run
  before the dependency lands.

- _Approach:_ make an unmet edge advisory with an Owner override. The gate reports the unlanded dependency and its
  state, and proceeds on an override recorded on the meta (who, when, and which tasks or phases may run first), with
  the rest keyed to the dependency's landing. Keep the edge itself, so the dependent's base-merge obligation stays
  visible. `lib/work-unit/lifecycle-deps.ts`' header already reserves a starts-at-integration policy for
  `lifecycle-transition-core`; a partial-start override sits beside it. After the deadline unless activation refuses
  write-back now.

- _Captured during:_ `project-manager.ARC`, planning `projection-write-back`'s start before `storage-ref-hardening`
  lands, 2026-11-03 (Owner's suggestion).

### `[ ]` **Add a verb that moves a started work unit's dependency edge**
- _Shapes:_ `§ D1 — An edge holds one of the dependent's gates`
- _Created:_ `2026-12-15`
- _Id:_ `0a1c57e2`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ friction, factual. No `arc` verb changes `Depends On` on a work unit that has already started, so
  when planning re-orders a started unit behind another, the edge can only be changed by editing the meta by hand,
  which the meta-file timing rule reserves for ceremony steps.

- _Approach:_ a verb that sets or clears a dependency edge on a started unit, with the same checks the stub verbs run.

- _Captured during:_ `review-orchestration-right-sizing`'s draft-design, 2026-12-08 (its edge to
  `frontline-lane-removal`).

### `[ ]` **Count the waits on 2026-12-28 that no record showed**

- _Shapes:_ `§ Problem / Motivation, items 4 and 5; D1's task and start gates; D2`
- _Created:_ `2026-12-28`
- _Id:_ `6fde6a54`

- _Observation:_ on 2026-12-28 four design units had work waiting for `review-orchestration-right-sizing` to land. Only
  `host-policy-evidence` recorded it, in its `Depends On` and its pause. `autonomy-levels` waited before its task list,
  `shared-inbox-model` before Task 3.2, and `test-suite-contention-hardening` before Task 5.5, and each meta read
  `Depends On: [none]`. `arc status --project` showed none of the three waits, so finding what one landing held up took
  a read of each unit's notes.

- _Approach:_ use these as worked cases for the start and task gates. Two waited at one task while other tasks went on,
  so a dependency on the whole unit would have been wrong for them. Ask what would have made recording each wait the
  easy thing to do at the moment it was decided.

- _Captured during:_ the 2026-12-28 review of what could start while that landing was awaited.

### `[ ]` **Correct D4: the project direction document holds a chosen order**

- _Shapes:_ `D4, the line on personal sequencing and VECTOR.PROJECT; § Dependencies / Coordination, the goal-aware-direction bullet.`
- _Created:_ `2026-12-28`
- _Id:_ `43e7700f`

- _Observation:_ D4 says a personal order is an intent in `VECTOR.USER`, and that `VECTOR.PROJECT` holds outcomes, not
  sequences, and keeps no orderings. `goal-aware-direction`'s design changed. Its documents are `DIRECTION.PROJECT` and
  `DIRECTION.USER`, and each is an ordered list of what is wanted, an outcome or a piece of work, with the reason for
  its place. So the project's chosen order now lives in the project document. It still never becomes an edge, and an
  entry never states a wait: a wait shown beside an entry is read from the recorded dependency. The recommender, with
  its capacity mode, moved to `next-work-recommender`.

- _Approach:_ reword D4's line and the coordination bullet. A chosen order, the project's or a person's, is the order of
  entries in `goal-aware-direction`'s documents, and this unit records what waits on what and at which point. Name
  `next-work-recommender` as what reads typed edges for the critical path and the capacity mode.

- _Captured during:_ `goal-aware-direction` draft-design, the readiness pass.

### `[ ]` **Take the exclusion question whole: a small record of what a person decided**

- _Shapes:_ `D5, and Open question 2.`
- _Created:_ `2026-12-28`
- _Id:_ `06c70087`

- _Observation:_ D5 defers exclusions and calls the question shared with `goal-aware-direction`. That unit's design now
  holds no wait and adds no field for work that must not run side by side, so nobody owns the question, and nobody is
  named to watch for D5's trigger. The trigger, two owners' units contending for the same files, cannot occur in a
  project with one person, though the contention does. Holds on merging, and turns on one file, are kept by hand today.

- _Approach:_ take the question in scope here. What follows is a proposal from planning, not a decision. Record only
  what a person decided: not beside X until Y, with the reason and what ends it. Store no list of overlapping files,
  since ARC can work those out when asked (`arc errand check` compares paths, and `assess-parallel-fit` judges the
  result) and a stored copy would go stale. Drop D5's trigger.

- _Captured during:_ `goal-aware-direction` draft-design, the readiness pass.
