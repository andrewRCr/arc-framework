# Metadata: Cutover Decompose Removal

| **State**     | **Owner** | **Branch**                        | **Class** | **Priority** |
| ------------- | --------- | --------------------------------- | --------- | ------------ |
| `Integrating` | `andrew`  | `chore/cutover-decompose-removal` | `Heavy`   | `P1`         |

- **Cohort:** `state-storage/storage-cutover`
- **Depends On:** [none]

- **Origin:** [internal] — the `storage-cutover` cut (2026-11-03)
- **Design:** `spec-cutover-decompose-removal.md`
- **Task List:** `tasks-cutover-decompose-removal.md`
- **Review Rubric:** [none]

- **Current Workflow:** `integrate-work-unit`
- **Blockers:** [none]

- **Next Action:** Resume publication at the idempotent push, then resolve or open the change request.

- **State at Handoff:** `662c51d8eb29390e253b69377054317849efe535`
- **Commit at Handoff:** `57499d2bea4bc50dddf09a2ddddc376b5983824a`

- **PR URL:** [none]
- **Completed:** [none]

## Release Notes Entry

Decomposition runs only on the store: the implementation that planned cuts over Git trees and landed them through
candidate branches is removed.

### Changed

- `arc teardown` removes a `chore/decompose-*` branch like any other work branch, and in-flight reports list its
  entries, residue, and warnings as for any other branch.

### Removed

- The repository-backed decomposition implementation. `arc decompose` keeps preflight, additive creation, retirement,
  extraction, revision, discard, and its preview and apply checks.
- The `decompose-cut-map` schema from `arc schema`; no command accepts that map.

## Completion Notes

**Delivered.** The repository-backed decomposition machine is gone: `handleDecompose`'s repository arm with its dispatch
refusal and the two remedies only it named, the repository command, planning, and operation layers, teardown's
candidate-branch path, in-flight derivation's candidate filter, and the exports spec Decision 4 lists. Every validated
`arc decompose` invocation inside an ARC project reaches the store implementation, whose capabilities are unchanged, and
`arc schema` no longer lists the old cut map. The version-3 plan and schema modules are cut down to the path-state and
machine types in-repo graduation reads. Both decomposition cohorts, `decompose-core-hardening` and its parent
`decompose-transform-integrity`, closed against their unchanged criteria with this unit as closeout owner. About 36,600
lines left across 115 files, 33,574 of them in 69 files deleted whole, mostly suites whose only subject was deleted
code.

**Deviations.** Success criterion 1: the two type-only modules keep three schema exports graduation does not import
(`V3PathStateSchema`, `V3PlanObservedPathStateSchema`, `V3DecomposeCutMapSchema`), each serving its module only to infer
a type, since lint refuses such a value once private; `V3DecomposeCutMap` lost its export in review (`0ef7d43346`).

**Evidence.** Verification passed at `0ef7d43346`: the forced merge gate (20 checks, both type checks and the 435 of 451
store suites the change reaches among them) and hosted CI run 48144714572 on its first attempt. Over a disposable
ref-store fixture, the built CLI ran a retirement and an extraction with no candidate branch or base advancement.
Windows and macOS runs covered each phase's changed tests; six Windows cases from the first phase passed alone on both
platforms (48120295046). Review: the author check's one finding was fixed in `cf16b7adfe`; the independent criteria
verification pass (headless Codex) found one minor, fixed as narrowed, and two not supported; a hosted Codex complete
pass on PR #1478 at `1a3741cbd3` was clean. The subcohort's preserved-content criterion rests on coverage, one
allocation per source unit with drops shown at preview and each destination locator resolved at finish, since
`decompose-conservation-coverage` excluded a post-authoring byte proof.

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

[none]

### Blockers

- Activation waits for `cutover-tracked-state-removal` to land: it was integrating at this handoff, its publication
  still pending. The task list builds on it (notes § Build order).

### Additional Context

- The task-list review is finished: passes 1 to 3 are recorded under `task-generation`, the third run over the cap and
  ended `owner-accepted` with no further pass approved (notes § Task-list review).

---
