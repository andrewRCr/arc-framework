## Description

### `[ ]` **Split `active/in-flight/` by kind and leave paused items out of the default view**
- _Created:_ `2026-12-01`
- _Id:_ `decaa049`

- _Observation:_ Storage-contract D13 (`spec-storage-contract.md`, "The `active/` layout, kept if it holds up in use")
  splits `active/` by locality: `current/` holds this checkout's work item, `in-flight/<slug>/` other checkouts'
  in-flight items of either kind, with membership set by a personal view (`mine` by default, `cohort`, `all`, plus pins)
  "so paths stay stable and only membership varies". In use (2026-12-01) the primary checkout's `in-flight/` held 26
  folders, open Errands interleaved with design units and paused units beside active ones, since view selection ignores
  pause (`lib/store/projection/view-selection.ts`, `matchesView`) and `arc pause` pauses in place. The Owner (3:22–3:32
  pm CT): "'errands' and 'in-flight' aren't two branches of the same thing, they're unrelated concepts. 'errands' and
  'design-units' would be that"; decided "A and B, but I think keep C for now".

- _Approach:_ one Errand, amending D13 forward with the Owner's decision:
  - **Kind under locality (A):** `active/in-flight/design-units/<slug>/` and `active/in-flight/errands/<slug>/`;
    `current/` unchanged. The schema needs an item kind on the `another` location, since an Errand's inbound file goes
    through `work-unit-inbound` with a design unit's placement today; extend `hasDistinctCompanionKey`'s flat-layout
    guard to the new folders. `create-spec.NC` sized the grouping at about 150–250 edited lines (300–500 changed) across
    `projectActive` (`lib/layout/projection.ts`), `activePlacements` (`identification.ts`), `activeContainer`
    (`file-identification.ts`), the `IN_FLIGHT` regex (`store/projection/refresh-owners.ts`), `errandPath`
    (`desired-paths.ts`), `errand-adoption.ts` and `schema.ts`, plus test fixtures and the prose naming `in-flight/`
    paths (README tree, `arc-config.yml` comment, `DEV-RULES.ARC`'s movable-record paths line, both copies, and
    `strategy-storage-evolution`).
  - **Paused out of the default view (B):** `mine` and `cohort` leave out a paused item unless it is pinned; `all` keeps
    it; status still lists it.
  - **Keep the `in-flight/` name (C declined for now).**
  - A dated amendment to the record that carries D13 now, naming the Owner's decision.

- _Sequencing:_ right after `naming-conventions`' sweep, whose layout identity re-lays every checkout on its own, so
  this lands as one more automatic re-lay with a "save before updating" step; the folder is `design-units/` in the
  post-rename vocabulary. The empty-folder fix (`ac713620`) is separate and can land earlier. Supersedes `fdee46c7`;
  drop that one at the next drain.

- _Captured during:_ the Owner's review of the live `active/` layout with `project-manager.ARC`, 2026-12-01 3:22–3:32 pm
  CT.
