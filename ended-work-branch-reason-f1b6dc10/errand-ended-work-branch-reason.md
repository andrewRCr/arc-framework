## Description

### `[ ]` **Classify a branch a completed work unit links as that work unit's, not as `no-record-or-meta` residue**

- _Created:_ `2026-12-22`
- _Id:_ `4efc9426`

- _Kind:_ Fix
- _Area:_ Session start and status
- _In the personal inbox since:_ `2026-12-02`

- _Observation:_ the store's in-flight derivation counts a branch as linked only when an active work item links it
  (`addResidue`, `lib/git/in-flight-store.ts`, over `listLifecycleIndex` with `locations: ["active"]`). A Shipped work
  unit's retained, still-linked branch is therefore reported as Errand residue with reason `no-record-or-meta`, in
  `errandState` and again in `materializableWorkUnits`' warnings, though a completed record links it. The warning
  text, "has no active work item or claim", is accurate; the reason code is not. The golden
  `fixtures/session-envelope/session-init-current-husk.json` locks it from `aaf9d6b113`.

- _Approach:_ give a branch a completed or archived work unit links its own reason, or hand it to the orphan sweep's
  shipped-branch offer, rather than `no-record-or-meta`; update that golden with the fix.

- _Captured during:_ `cutover-flip`, Task 3.4.a.2's trace of the session envelope goldens on the store.
