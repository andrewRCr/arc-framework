# Inbound

## Inbound

### `[ ]` **Admit scale and residual risk as doctrine inputs, never cutting mechanisms**

- _Hold:_ `true`
- _Created:_ `2026-09-07`
- _Hold rationale:_ owner adoption at housekeep drain — `decomposition-doctrine` is in flight; its owning session
  must integrate this consolidated doctrine concern against the live design.

- _WU_Target:_ `decomposition-doctrine`

- _Shapes:_ § "Boundary-read axes — structured, deliberately unsettled", which already holds the axis model (three
  sizes, residual risk, verifiable surface area, the overrun guard). It lacks what follows: two field overruns and the
  interim override's retirement condition. Trimmed to that residual at the 2026-11-10 housekeep drain.
- _Id:_ `f9b79fae`

- _Field evidence (2026-09-12):_ `evidence-applicability` planned three delivery members, but Member 2 already
  measured 11,381 changed lines at its member-close criteria span and reached 13,381 changed lines across 137 files
  at exact prepublication materialization against a configured 5,000-line attention threshold. The 46-line final
  review fix was immaterial to the overrun. No member-close or terminal-verification checkpoint surfaced the scale;
  discovery came only after whole-WU verification, three complete member Tier 2 runs, and a whole-target Frontline
  invocation. This is direct evidence for the draft's overrun-guard question, not a new cutting rule.

- _Field evidence (2026-10-29):_ `storage-ref-backend` stayed one work unit at a 5,114-line spec, a 2,633-line task list
  over about 20 phases, and +85.7k changed lines. Its spec § 1.1 records why: "One engine behind one contract stays one
  work unit: it lands single-branch with local review chunking and no delivery plan." The shipped `assess-boundary-fit`
  default licenses that ("tightly-coupled work designed as a whole stays one WU even when large — the per-task review
  grain carries the quality"), and with delivery paused until the cutover no cheap delivery cut was available.
  Verification and code review then took about a week from implementation complete to landing, over eight standard
  passes. Planned peers at the time: `seam-delivery-review` 2,640 spec / 1,578 task-list lines (+40k),
  `storage-projection` 2,374 / 2,525 over nine phases, `lifecycle-slug-selection` 1,566 / 1,127 (+12.8k).

- _Interim (2026-10-29):_ a project-only `extend` override in `.arc/system/methods/assess-boundary-fit.md` (#1184) makes
  size a trigger here: about 1,500 spec lines, 1,000 task-list lines or six phases, or 10,000 forecast changed lines
  returns the boundary decision to the Owner, and staying whole needs a recorded reason. Retire it when this work unit
  ships its scale-as-trigger doctrine, folding its marks in as evidence rather than cut authority.

- _Captured during:_ `evidence-applicability` private delivery review dogfooding, 2026-09-12.

### `[ ]` **Re-derive decomposition machinery readiness against the 2026-10-05 rehearsal**

- _Hold:_ `true`
- _Created:_ `2026-10-09`
- _Id:_ `96bafc9f`
- _Hold rationale:_ owner adoption at housekeep drain (2026-10-09) — `decomposition-doctrine` is in flight; its owning
  session absorbs this. Its `Depends On` edges have since landed, so the readiness question is live now.

- _WU_Target:_ `decomposition-doctrine`

- _Observation:_ the draft's machinery-readiness section was re-derived on 2026-08-21, before any retirement ran under
  today's base advancement (the last real retirement, `chunked-delivery`, was 2026-07-30, and `0e5dad8ee` replaced base
  mobility on 2026-08-06). An isolated rehearsal on 2026-10-05 found the retirement arm does not complete as written:
  base advancement refuses authored destinations, release staging fails on absent paths, and `arc teardown <origin>`
  cannot authorize a decomposed origin. Those defects are held unfixed because every decomposition until the storage
  cutover runs on Git machinery the cutover replaces with one store write, which `seam-decomposition` designs; meanwhile
  decompositions follow the workaround procedure in `RELEASE-GATES.md`.

- _Real cut, 2026-10-09:_ `storage-seam` decomposed into six members by that procedure (PR #859, merged at `3fe59a7b0`).
  Over 14 local branches, preflight took about 25 seconds and execute 5 minutes 50 seconds. Execute refused twice before
  succeeding, each time on a condition preflight had not reported: an unpushed `plan/` branch (`source-unpublished`),
  and an edit outside the origin (`retirement:source-private-modified`, about two minutes in); the procedure now settles
  both before execute. The hand work was running the hooks, retitling each member draft and meta, restoring each member
  meta's `Origin`, re-wrapping one re-pointed `Depends On`, re-applying the parent cohort's register edits and dropping
  the origin's member section there, and tearing down the origin, which `arc teardown` refuses. `--advance-base`
  reported `unchanged`, so no hand merge ran. This is the measured interim cost the approach below asks about.

- _Approach:_ re-derive readiness from that evidence, and state how doctrine that makes decomposition a frontline
  default treats the interim: the workaround cost until the flip, and the machinery changing at it.

- _Captured during:_ `storage-seam` draft-design, triaging the decomposition rehearsal, 2026-10-05.

### `[ ]` **Settle the member baseline as a store state version**

- _Hold:_ `true`
- _Created:_ `2026-10-16`
- _Hold rationale:_ `decomposition-doctrine` is in Planning, held until the storage work completes; its owning
  session integrates this at its next planning iteration.

- `WU_Target: decomposition-doctrine`

- _Shapes:_ § Member baseline, and the entry rules for draft and spec origins.
- _Id:_ `fb0c3418`

- _Observation:_ `seam-decomposition` records no per-member baseline (Owner, 2026-10-16). From the flip each of a
  cut's two batches lands at a state version (contract D2), which `read` and `list` read as of and `changes` diffs
  from, so a baseline is a state version. Whether a member's first session re-validates the contracts it consumes
  against it, and where it is kept if it must be, are the doctrine's; keeping it changes a record kind's schema, which
  the kind's owner makes. Pinning it in the lineage record was set aside: lineage covers retirement and not
  extraction, and nothing would read it yet. The entry rules — a draft origin gives member drafts, a finalized spec
  gives member specs — already match the planning profile the store version carries (`inferPlanningProfile`, read
  from the origin's `Design`).

- _Captured during:_ `seam-decomposition` draft-design close, 2026-10-16.

### `[ ]` **Re-derive machinery readiness against the store implementation once the old machine is deleted**
- _Shapes:_ `§ Machinery readiness — re-derived 2026-08-21`
- _Created:_ `2026-12-04`
- _Id:_ `ad6dd2fa`

- _Observation:_ `cutover-decompose-removal` deletes the repository-backed decomposition machine (candidate branches,
  base advancement, the transition record) and leaves `arc decompose` on the store implementation alone. It also
  closes `decompose-core-hardening` and `decompose-transform-integrity`, recording per-criterion evidence from the cut
  made on the flipped repository. The section's closed and half-closed items describe the deleted machine, so the
  re-derivation `96bafc9f` asks for should read the store implementation after that removal lands, with those two
  closeouts as its evidence. § Member baseline's premise that the transition record pins the result base is
  `fb0c3418`'s.

- _Captured during:_ `cutover-decompose-removal` task generation, 2026-12-04.

### `[ ]` **Require delivery evidence beyond review-surface separation**
- _Shapes:_ `Where stacked delivery ends and decomposition begins: what warrants a delivery-plan candidate`
- _Created:_ `2026-12-08`
- _Id:_ `5796e031`
- _Routed from:_ 92fd41c5-b9d9-48ae-95d1-395b6aeb93e2 § Inbound

- _Observation:_ `assess-boundary-fit` permits an independently reviewable surface to trigger a delivery-plan
  candidate, while integration doctrine defines delivery members as independently landable merge boundaries. In
  `plan-segmentation`, two coherent review surfaces became two members, improving reviewer attention but doubling
  per-member review and landing overhead even though one hosted change request could carry the combined diff.

- _Approach:_ make review-only separation prefer review chunks within one merge boundary. Require a delivery-plan
  candidate to establish a coherent intermediate landing plus a material merge-topology benefit such as dependency
  ordering, rollback value, distinct ownership, or a review-carrier limitation. Decide whether canonicalization
  should revalidate that stronger evidence when planning records only independent reviewability.

- _Files:_ `assess-boundary-fit.md`, `review-chunking.md`, `strategy-integration.md`, and delivery-plan authoring and
  canonicalization surfaces as the resulting policy requires.

- _Captured during:_ `plan-segmentation` pre-publication review, 2026-09-08.

### `[ ]` **Flag a planned unit likely to decompose before it is put in play**
- _Created:_ `2026-12-09`
- _Id:_ `edba3208`

- _Observation:_ On 2026-12-09 `test-suite-contention-hardening` proposed a four-unit split as its first planning move,
  and `review-orchestration-right-sizing` extracted a member after its spec review. Each arrived after the Owner had
  planned around one unit, so the plan absorbed new units mid-flight. TSCH was visible in advance: a 2 KB draft against
  58 KB of inbound entries (26, across five subsystems), one of which (`913378b3`) had already asked for a decomposition
  assessment. A read of every planned unit's inbound bytes against its draft bytes that morning found six more past 5x:
  `wu-lifecycle-state-model` 45x (25 entries), `delivery-correction-convergence` 12x,
  `verification-falsification-contract` 10x, `workflow-eval-harness` 9x, `review-request-contracts` 6x (27 entries) and
  `task-list-conventions` 6x. The ratio catches bucket units. It does not catch a unit like right-sizing that grows into
  one large coupled design; there the signal is a size forecast past the class bounds.
- _Approach:_ A signal ARC computes for planned units, at an inbox drain, in a backlog listing and before `arc start`:
  the inbound-to-draft ratio and entry count, how many subsystems the inbound entries span, and, once a forecast exists,
  the forecast against the class bounds. A flagged unit gets `assess-boundary-fit` before it starts, so the plan counts
  its members from the start. Until then, project-manager.ARC computes the ratio and the forecast by hand at each drain
  and before a planned unit starts (Owner, 2026-12-09, 7:20 am CT); that practice is removed when this lands.
- _Captured during:_ project-manager.ARC's check of TSCH's cut map, 2026-12-09.

### `[ ]` **Choose a split by what is too big, and price the added lifecycles**
- _Created:_ `2026-12-10`
- _Id:_ `1b4ebb8d`

- _Observation:_ the boundary method's default warns against over-splitting but gives no way to weigh a split's cost, and
  `review-model` § Successor passes offers splitting when reviews do not converge. Four units of one cohort used 61
  reviewer runs from 2026-12-01 to 12-09 with none building yet; one unit kept whole took 22 from design review to merge.
  The work differs, so this shows scale and proves nothing by itself.
- _Approach:_ separate three cases: too big to review (chunked review), too big to land (a stack from one unit) and too big
  to plan (split the unit). Planning attention, the person's and the agent's, is the main reason to split. Weigh added
  reviews, decisions and delay against better attention, parallel work and earlier value. Plan coupled parts together
  unless planning is what is too big; then settle the shared contract first. A split of a split shows the whole tree.
- _Captured during:_ project-manager.ARC, with the Owner, 2026-12-10

