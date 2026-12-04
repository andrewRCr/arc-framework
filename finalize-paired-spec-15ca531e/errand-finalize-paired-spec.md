## Description

### `[ ]` **Give spec finalization a paired-spec arm**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `29b60419`

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).

- _Observation:_ `arc repoint-design spec-finalized` always adds `spec-<name>.md` to `Design` and refuses unless that
  record is stored (`repointedDesign` and `readStoredSpec`, `lib/work-unit/verbs/repoint-design.ts`). Every other layer
  takes a layered design as `spec-<name>-prd.md` plus `spec-<name>-rfc.md`: the meta's design reference rule
  (`checkMetaDesignEntry`, `lib/store/kinds/meta/reference-rules.ts`), the layout's companion keys, decomposition's
  planning profile, which refuses any other pair (`decomposePlanningProfile`, `lib/decompose/source-profile.ts`),
  integration Step 4, the PR-format method, and the RFC template. A started Planning unit that finalizes a paired spec
  through `create-spec` step 4 is therefore refused, and storing a `spec-<name>.md` to satisfy it would give `Design`
  three entries the reference rule and decomposition refuse. A pair finalized before start is unaffected, since
  `init-work-unit` keeps it.

- _Approach:_ Give the repoint a paired arm: when `Design` names the PRD and RFC pair, swap the draft for both, require
  both stored, and retire the draft in the same write; cover it with a paired create-spec finalization case.

- _Captured during:_ `cutover-documentation` verification; the work-planning strategy names the `-prd`/`-rfc` pair
  (amendment A9), and this is the code side of the same contract (Owner, 4:47 pm CT 2026-12-01).
