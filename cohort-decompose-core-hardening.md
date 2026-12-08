# Cohort: `decompose-core-hardening`

> _Identity and coordination record for this cohort. Membership is **derived** from each member's `Cohort`
> field — recorded here only as shared coordination, never as a roster or status table._

**Parent:** `decompose-transform-integrity`

**Purpose:** Close the post-ship safety, operability, performance, and authoring gaps exposed when the v3
decomposition transform met real work-unit cuts. Keep content-safety work and cost work independently deliverable,
with each member's shipped contribution or recorded retirement defining the properties this cohort must demonstrate.

---

## Coordination

Every member consumes the shipped `decompose-transform-integrity` core. No member may weaken its pinned-ref,
conservation, authored cut-map, topology, atomic-transition, or rollback contracts to obtain a cheaper or more
convenient path.

### Sequencing

```text
decompose-transform-integrity (shipped core)
└── decompose-conservation-coverage ──── conservation boundary + cut-map expressiveness + refusal remedies
```

The independent safety and cost scopes carry no dependency edges. The set was consolidated at the
2026-08-11 residuals consolidation, after `decompose-transition-record` shipped and removed the finalization
pipeline the former hold was waiting on (see § Retired and merged members). Safety and operability arms land
before performance work when they touch the same core surface; further dependency edges belong in member metas if
implementation grounding reveals a hard order.

### Shared contracts

- The shipped core remains authoritative for inventory, allocation, authored cut-map validation, topology,
  conservation, rollback, exact transform-delta, and pinned-ref semantics.
- Conservation coverage owns the definition of what content retirement must prove preserved. Diagnostics and
  authoring consume that boundary without redefining it.
- Scaling work may batch, cache, or bound concurrency only behind byte-identical and order-identical outcomes.
- Refusal improvements preserve fail-closed behavior while making locus, differing evidence, and the correct next
  action explicit.

### Soft coordination

Use real-domain executions as the evidence floor: these gaps survived synthetic fixtures and surfaced on the
first actual cuts. Rehearsals may operate on copies when a destructive transition would otherwise be required.

### Cross-cohort

- `decompose-transition-record` replaced the sealed receipt with a lean record of authored transition intent and
  retired the apparatus built around the heavier shape. The record is history rather than authorization; members
  consume surviving cut-map, topology, and Git-derived proof contracts instead of receipt, preparation, or
  finalization evidence.
- `decomposition-doctrine` owns when and at what maturity a cut is valid, including dependency-contract
  revalidation and scale-overrun prevention. This subcohort owns the transform after that decision.
- `delivery-intent-integrity` owns the general requirement that a delivered operation be exercised against a
  real domain instance; these members supply decomposition's field evidence.
- `roadmap-tooling` owns branch-carried projection and render-stamp architecture. Finalization diagnostics should
  consume its decisions rather than creating a decomposition-only projection rule.
- `cutover-flip` supplied the representative rehearsal evidence, Stage 2's cut on run 14's copy, and
  `cutover-decompose-removal` owns the closeout against the unchanged criteria below. Retiring the cost member does not
  close this subcohort or its parent.

### Closeout criteria

The subcohort closes when every member has either shipped or been retired against a recorded disposition, and a
representative real cut demonstrates the properties its shipped members own — preserved complete artifact-group
content, bounded preflight and execute cost, actionable refusals, and an expressive authored cut map —
without post-transition repair. A retired member's property is recorded as out of scope with the retirement
rather than demonstrated.

## Members

### `decompose-conservation-coverage`

_Exposes:_ a retirement-aligned conservation boundary for every origin artifact whose content would be removed,
authored destination placement and validated external dependency edges in the cut map, and actionable
refusals — differing evidence, precomposed remedies, and scoped repository gating.

_Consumes:_ core inventory, allocation, retirement-delta, topology, scaffold, and authored cut-map contracts, plus
projection decisions owned by `roadmap-tooling`.

Conservation proof is the only remaining net under a content-preserving split now that transaction verification no
longer duplicates git's own record; size the member against that role rather than the drafted scope. The
refusal-baseline arm proceeds independently; the explicit-disposal-record alternative would carry an authored
disposition in the transition record, which is unsealed, so coordinate with that landed schema before adopting it.

## Retired and merged members

Recorded dispositions per the closeout criteria, applied at the 2026-08-11 residuals consolidation:

- **`decompose-finalization-diagnostics`** — absorbed into `decompose-conservation-coverage`. Its hidden-locus
  gap retired with `--finalize` (the surviving modes leave no second locus to mis-name); the surviving
  mismatch-evidence, refusal-remedy (92 typed codes), and scoped-gating scope moved to the spine, resolving the
  refusal-text duplication with the former authoring member.
- **`decompose-authoring-expressiveness`** — absorbed into `decompose-conservation-coverage`. The locator and
  external-edge gaps survive and moved to the spine; the meta-edit half retired with the sealed projection that
  defined it.
- **`decompose-finalization-scaling`** and **`decompose-preflight-scaling`** — merged into `decompose-scaling`.
  One measurement harness and one Git-subprocess-fan-out concern across two halves of the same command; the
  execute half's recorded numbers are stale against the lean record and re-measure before any design.

**2026-10-16 retirement disposition:** `decompose-scaling` is abandoned before starting. Its Git-subprocess,
concurrency, and hydration costs belong to machinery deleted at the storage cutover; bounding that machinery's cost
is out of scope under this retirement. Store record-read performance belongs to `seam-decomposition`, whose contract
requires flat cost. Per-lookup locator parsing/canonicalization and per-boundary prefix re-encoding costs remain
unobserved at current scale; this retirement neither optimizes them nor claims they are bounded.

## Closeout

- **Closed:** 2026-12-08
- **Final member:** `decompose-conservation-coverage`
- **Member archives:** `66_decompose-conservation-coverage`; the absorbed, merged and retired members have none, their
  dispositions recorded in § Retired and merged members
- **Outcome:** Every member shipped or was retired against a recorded disposition: `decompose-conservation-coverage`
  shipped (#712), the diagnostics and authoring members were absorbed into it and the two scaling stubs merged into
  `decompose-scaling` (2026-08-11), and `decompose-scaling` was abandoned before starting (2026-10-16). The
  representative real cut ran on the flipped repository copy in the cutover's second rehearsal stage, replayed on run
  14's copy: it retired `operational-state-docs` into three members of a new cohort, and its terminal batch applied
  after the distribution's approval with no repair. On the store implementation each property shows as follows.
  Preserved content: the finish resolves every allocated unit's destination locator over the stored records before it
  writes and refuses otherwise, and the cut's finish applied. Actionable refusals: the first preflight refused
  `inbound-held`, naming the stub's 14 inbound entries and directing that they be folded into the draft or routed; once
  they were folded in, the preflight passed. Expressive cut map: the authored map allocated the origin's 23 source units
  across three new members, each member's draft then pruned to its own units, and distributed the origin's two
  dependencies as mapped. Bounded preflight and execute cost is out of scope with `decompose-scaling`'s retirement; for
  the record, the execute half took 8.4 s on run 11's copy.
- **Follow-up:** F16, F17 and F23 from the cutover's formal review, routed to capture `384df645`, which the 2026-12-02
  inbox drain made the provisional work unit `decompose-reporting`; its draft carries all three.

---
