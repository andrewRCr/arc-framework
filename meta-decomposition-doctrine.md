# Metadata: decomposition-doctrine

| **State**  | **Owner** | **Branch**                    | **Class** | **Priority** |
| ---------- | --------- | ----------------------------- | --------- | ------------ |
| `Planning` | `andrew`  | `plan/decomposition-doctrine` | `Heavy`   | `P1`         |

- **Cohort:** [none]
- **Depends On:** `decompose-extraction`, `decompose-conservation-coverage`

- **Origin:** [internal]
- **Design:** `draft-decomposition-doctrine.md`
- **Task List:** [none]
- **Review Rubric:** [none]

- **Current Workflow:** `draft-design`
- **Blockers:** [none]

- **Next Action:** Paused pending `Depends On` discharge (`arc wu reconcile` flags it). On resume, settle
  § Boundary-read axes and the bound formulation in `draft-decomposition-doctrine.md`, then re-run
  `assess-draft-readiness`; the draft is `maturing`, not formalization-ready.

- **Commit at Handoff:** `062af9b41`
- **Session Type:** `Planning`

- **PR URL:** [none]
- **Completed:** [none]

## Pause

- **Paused By:** `andrew`
- **Since:** `2026-12-01T21:29:19.938Z`
- **Reason:** Held by the Owner until the storage work completes (2026-10-09)
- **Waits On:** the storage-cutover follow-ons landing, then regrounding against the landed store and locus

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

The work unit is deliberately paused; no work remains before the `Depends On` edges discharge
(`decompose-extraction`, `decompose-conservation-coverage` — `arc wu reconcile` flags the discharge at
session-init). On resume:

1. Settle § Boundary-read axes and the bound formulation in `draft-decomposition-doctrine.md` — the axis model is
   structured but deliberately unsettled; the residual owners' planning and execution are expected to emit further
   doctrine evidence, which is why settlement waits.
2. Run the deferred adversarial pass (see Additional Context), then `assess-draft-readiness`; on ready,
   `arc set-stage create-spec --advance`.

### Additional Context

- **The adversarial-review offer at this capture was declined deliberately, not skipped.** The capture leaves the
  draft's center (axes, bound) open by design, so a pass now would attack unsettled material. Run it at the
  resume session once the axes settle, before formalization — `Class: Heavy` allows up to two passes.
- **RELEASE-GATES' Stream 2 doctrine row predates this re-ground** — its "first merge base, re-derive readiness,
  drain captures" script is fully executed as of `062af9b41`; re-derive from the live meta and draft, not that
  row, when refreshing the steering map.

---
