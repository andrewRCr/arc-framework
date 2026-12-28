# Inbound

## Inbound

### `[ ]` **Add a value/leverage counterpart to `Class`**
- _Created:_ `2026-07-18`
- _Id:_ `ee8b8df8`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: goal-aware-direction`), housekeep drain (2026-07-18);
  captured during the architecture-direction discussion (2026-07-16). Split at drain: the appetite/continuation
  tripwire and grooming-mechanics pieces routed to `draft-planning-iteration-mechanics.md`.
- _Concern:_ `Class` prices cost (Light/Heavy/Novel) and scales ceremony to it, but nothing records what the effort
  buys — the pipeline faithfully executes low-leverage Heavy work with full discipline. Case study:
  `husk-lifecycle-drivers` — edge-case completion of an already-shipped DX convenience, several review cycles,
  correctly priced Heavy, never value-questioned. Industry prioritization frames (Shape Up appetite, WSJF, RICE)
  are all value-over-effort; ARC has only the denominator.
- _Fold-in:_ a coarse leverage enum (e.g. `Core / Multiplier / Comfort`) recorded beside `Class` at
  classification — the signal is the pair (`Heavy × Comfort` must justify itself at pick time). The value axis is
  this WU's domain; coordinate the enum's read surface with the recommender posture.

### `[ ]` **`VECTOR.PROJECT` / `VECTOR.USER` join the managed-record members (goal-aware-direction)**
- _Created:_ `2026-07-02`
- _Id:_ `3c382f8a`

- _Redistributed:_ moved from `operational-state-docs` under `storage-contract` C2, the record-aware seam (2026-09-30);
  both become store surfaces (its storage-coupling register row).
- _Routed from:_ `goal-aware-direction` grooming (2026-07-02).
- _Concern:_ `goal-aware-direction` mints a scope-paired direction surface — `VECTOR.PROJECT` (authored targets
  at Now/Next/Later horizons, per-target `Owner`, maintainer-gated) and `VECTOR.USER` (private, notes-synced
  sequencing intents). Both adopt the slug-keyed managed-entry grammar from day one (the render-before-renderer
  pattern) and are markdown-canonical interim; the structured schemas, round-trip harness membership, and any
  deterministic verbs' record backing land here.
- _Substrate asks:_ (1) schema membership — including a band/horizon axis whose **required-field set varies by
  band** (Now requires realized-by + done-signal; Later only slug + outcome); (2) the corpus conformance gate
  validates vector slug refs (realized-by WUs/cohorts, intent refs to `INBOX.USER` entries) like `Depends On`
  edges — dangling refs fail loud; (3) seam — the slug-keyed inbox removal primitive (one authoritative
  remover + idempotent backstops) may also flag matching `VECTOR.USER` intent refs at errand completion, with
  the housekeep sweep as backstop.

### `[ ]` **Fit the vector design to what the RELEASE-GATES trial could not hold**

- _Shapes:_ `` § The surfaces (`VECTOR.PROJECT`'s target fields, `VECTOR.USER`'s intents) and § Retires the steering map (its mapping table). ``
- _Created:_ `2026-10-11`
- _Id:_ `72817e5e`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: goal-aware-direction`), housekeep drain (2026-10-11).

- _Observation:_ `RELEASE-GATES.md` was restructured on 2026-10-11 as a trial of the leaned shape, keeping every
  item: § Targets (would-be `VECTOR.PROJECT`), § Intents (would-be `VECTOR.USER`), § Stance, and an appendix for what
  is not direction. What the shape could not hold:
    - **Targets nest.** `storage-program` is one of `gate-a-private-beta`'s must-haves, and the stream targets are
      its "Shipping enablement"; realized-by takes work-unit and cohort refs only, so a target cannot name a target.
    - **Bands inside a target.** Gate A's must-have / strong-prefer / nice-to-have have no field (the mapping
      table's open row, confirmed).
    - **Open decisions before a target** have no home (the other open row, confirmed); the trial lists them under
      the target.
    - **Holds are not parks.** The mapping table sends "Held and paused" to the readiness record's
      `scheduling: "parked"`, but the map's holds are Owner choices no `arc park` records —
      `delivery-rebuild-continuity` is held "in place: no park and no lifecycle action". Solo they read as personal
      intents (the trial's § Intents, Holds); on a team, a hold others must respect is a project fact.
    - **Resume instructions** — what to re-validate or re-derive when a hold releases — belong in each work unit's
      meta, not in direction; the trial kept them under Holds only to keep every item.
    - **Stream exits fit as done-signals** (review's and decomposition's authored exits), but each stream target
      wraps one cohort reaching a cut: weigh a cohort-level exit against a wrapping target.
    - **The stage diagram is derivable** from `Depends On` edges, so drawing it is the horizon render's job; the
      trial keeps it as a glance, marked derivable.
    - **"How this map decides" splits:** part is recommender stance (favor completing verified open work), part is
      project doctrine — hard dependency versus operating order, core versus deferred — whose home is the project's
      rules or PRD, not a vector.
    - **Partial refs.** Gate A names parts of work units — `wu-lifecycle-state-model`'s front half, the
      inventory-guard half of `self-hosting-manifest-freshness`, the high-traffic portion of
      `instruction-optimization`, the seed of `workflow-eval-harness` — and a tag-defined set (the follow-ons
      `storage-contract` tags as core). Slug-valued realized-by holds neither: accept a scoped ref, or require the
      cut first.
    - **Ordered, ruled realization.** Targets carry an order and rules over their realizing work — delivery's
      recovery runway and its rules that stand, the review protocol chain, the seam's design order with its
      spec-approval gating — while realized-by is an unordered set. The seam's order already lives in
      `cohort-storage-seam.md`, so the trial restates it.
    - **Placement buckets are not outcomes.** "Post-B by design" places work units past a target; Later holds
      outcomes, so a deferred-by-design set has no home (the trial keeps it as a Later section).
    - **Window-scoped rules.** Exclusions and admission rules that hold for a target's duration — never alongside
      the seam, the pull-forward filter, the storage boundaries on pulled-forward work — are neither stance nor
      `Depends On` edges, and have no field.
    - **Resolve-don't-store, confirmed:** the pre-trial map listed `quality-gate-hooks` and `inbound-routing-method`
      as Active; both had shipped.

- _Approach:_ at post-cutover design, settle each as a field or a deliberate non-goal, and re-run the mapping table
  against the trial layout rather than the pre-trial one.

- _Captured during:_ the RELEASE-GATES vector-shape trial, 2026-10-11.

### `[ ]` **Read an Owner's holds as pauses**

- _Shapes:_ `the inbound entry "Fit the vector design to what the RELEASE-GATES trial could not hold" (its "Holds are not parks" item), and § The recommender › Inputs, its Parked row.`
- _Created:_ `2026-10-13`
- _Id:_ `f121cc42`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: goal-aware-direction`), housekeep drain (2026-10-13).

- _Observation:_ from the flip a pause is a project-scope record on the work item holding its reason, what it waits on,
  resume notes, and whether its owner opens it to takers (`draft-seam-lifecycle.md` § Lifecycle, "Lifecycle moves from
  the flip"; Owner, 2026-10-12). An Owner's hold is a pause, and its resume instructions are the pause's resume notes,
  so `RELEASE-GATES` § Holds retires into records; the recommender can offer resumable pauses and those open to takers.

- _Captured during:_ `seam-lifecycle` draft-design close, 2026-10-12.

- _Drain note:_ a stub cannot be paused (`spec-seam-lifecycle.md` § 8.1), so a hold on a stub stays something other
  than a pause.

### `[ ]` **Give the vector shape a place for gate-qualified edges, apart from sequencing intents**
- _Shapes:_ `VECTOR.USER and recommender Inputs: typed gate-qualified edges versus personal sequencing intents`
- _Created:_ `2026-10-19`
- _Id:_ `67edc3df`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-19).

- _Observation:_ the steering map's 2026-10-15 refresh, run as the vector trial, added a Stage 2 "Orderings" block that
  mixes hard edges' gate points — when each dependency holds: activation, a named task, or landing — with the Owner's
  sequencing intents. The vector shape had no slot for the first, so the map restated it in prose, which is the drift
  the trial avoids elsewhere. The gate points are now `work-item-relations`' concern; the intents stay `VECTOR.USER`'s.
- _Approach:_ keep intents in `VECTOR.USER` and read gate points from typed edges once `work-item-relations` lands;
  until then, name the misfit at the steering map's next refresh.
- _Captured during:_ the 2026-10-15 housekeep session, the dependency-model discussion.

### `[ ]` **Take the recommender's inputs from lifecycle's typed view, not the project composition or `--json` facts**
- _Shapes:_ `Recommender Inputs: lifecycle typed view replaces retired readiness composition`
- _Created:_ `2026-10-19`
- _Id:_ `2c035270`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-19).

- _Observation:_ `resolveProjectReadinessComposition` (`lib/status/project-view.ts`) stays in-repo and leaves at the
  storage cutover; from the flip `arc status --project` acquires from lifecycle's typed view (`readLifecycleView`,
  `lib/store/lifecycle-index.ts`), which returns each meta's parsed owner, cohort, dependencies, priority, `Class`, and
  pause with its placement. The `arc status --project --json` facts (`ProjectReadinessFact`) carry no priority, cohort,
  `Depends On`, `Class`, or pause, so they cannot feed the recommender (`draft-seam-status-roadmap.md` § Coordination).

- _Captured during:_ `seam-status-roadmap` draft-design close, 2026-10-16.

### `[ ]` **Re-point two coordination notes from `naming-conventions` to their new owners**
- _Shapes:_ `` § Dependencies / Coordination's `naming-conventions` bullet, and the target Owner field note. ``
- _Created:_ `2026-12-01`
- _Id:_ `c2bc1569`

- _Observation:_ `naming-conventions`' draft-design pass (2026-12-01) moved two concerns this draft still assigns to it.
  The standardized short-name field, with its collision guard and resolver, now belongs to `roadmap-tooling` (its
  inbound entry `1fbdde6f`). The `Owner` → `DRI` evaluation now belongs to `prose-conventions` (its inbound entry
  `5ca48309`). `VECTOR.{PROJECT,USER}` joining the `TYPE.QUALIFIER` family and explorer sort as a naming criterion stay
  with `naming-conventions`.

- _Approach:_ update the `naming-conventions` bullet in § Dependencies / Coordination and the note on the target's
  `Owner` field (§ `VECTOR.PROJECT`) at this unit's next planning pass.

- _Captured during:_ `naming-conventions` draft-design, design review pass 1.

### `[ ]` **Design the goals half now, and move the recommender to a later unit**

- _Shapes:_ `§ Scope and decomposition seams, the predicted cut; § The recommender`
- _Created:_ `2026-12-28`
- _Id:_ `d65c1eb6`

- _Observation:_ the draft held both halves together until the store's records were typed. They are now. The goals half
  needs nothing that isn't shipped. The recommender's best input is the typed links `work-item-relations` adds, so it
  would be designed twice if it came first.

- _Approach:_ take the predicted cut. This unit keeps what a person or project writes about direction, how it is kept
  and edited, and at least one place where ARC shows it. The recommender, its capacity mode and its Errand-queue arm go
  to a new unit that follows `work-item-relations`, along with the inbound entries it owns. State what is lost until
  that unit lands: ARC shows the goals but suggests no next work from them.

- _Captured during:_ the 2026-12-28 ordering of planned work.

### `[ ]` **Drop the assumption that `VECTOR.USER` is unpublished**

- _Shapes:_ `§ VECTOR.USER; § The recommender, Where it surfaces (narrated divergence rests on privacy)`
- _Created:_ `2026-12-28`
- _Id:_ `c4477e1d`

- _Observation:_ the draft calls the personal document private and unpublished. Personal records are now part of the
  state `arc sync` publishes, and anyone who can read the repository can fetch them (`strategy-state-storage.md` §
  Where the Store Lives). Identity scope governs how ARC uses them, not who can read them.

- _Approach:_ decide what a personal goals document may promise its author, and say it where they write it. Recheck
  each choice that rested on privacy.

- _Captured during:_ the 2026-12-28 reading of this draft against the store.

### `[ ]` **Say how an entry and its history leave the goals document**

- _Shapes:_ `§ The surfaces, the target's fields; the inbound entry "Fit the vector design to what the RELEASE-GATES trial could not hold"`
- _Created:_ `2026-12-28`
- _Id:_ `510af344`

- _Observation:_ the trial map, kept in this draft's shape since 2026-10-11, went from 42 KB to 176 KB. Nearly all of
  the growth is dated decisions and reasons under each target, which the shape gave no other home and no point to
  leave. Daily reading moved to a separate one-screen list of what runs, what is next and what waits, in order, with a
  reason for each.

- _Approach:_ settle when an entry leaves and where its reasons go, and set a size at which the document stays readable
  at a glance. Weigh an ordered list with reasons against outcomes with horizons, since the list is what stayed in use.

- _Captured during:_ the 2026-12-28 review of the trial.

### `[ ]` **Keep waits out of the goals documents: order and reasons here, waits in `work-item-relations`**

- _Shapes:_ `§ VECTOR.USER, the authored intents; § The surfaces, the target's fields`
- _Created:_ `2026-12-28`
- _Id:_ `c46e42ae`

- _Observation:_ a goals document that lists work in order, with reasons, sits close to what `work-item-relations`
  records: which work waits for which, and at what point (spec approval, start, a later task, landing). Its D4 already
  sorts them: a real need is a dependency, a group's plan is a cohort ordering, a personal order is an intent, and a
  chosen order never becomes a dependency.

- _Approach:_ settle that boundary in this design and build none of the other side. An entry here may say what comes
  first and why. It never states a wait as its own fact; where the document shows one, it reads the recorded
  dependency. Settle with it where work that must not run side by side is recorded (its D5 leaves that open and names
  this unit).

- _Captured during:_ the 2026-12-28 ordering of planned work.
