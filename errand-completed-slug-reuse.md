## Description

### `[ ]` **Let `arc errand open` reuse a slug that only completed records hold**
- _Created:_ `2026-11-27`
- _Id:_ `5eafdcfe`

- _Observation:_ one completed predecessor opens; two completed Errands return "The lookup matches more than one
  record generation", and a completed work unit returns "is a work unit. Choose an Errand slug." The storage contract
  makes a name reusable once its record completes (D2).

- _Approach:_ distinguish a live holder from completed history in open's slug selection (`descriptionFor`,
  `lib/inbox/errand-adoption.ts`; `readBasis`, `lib/errand/store-runtime.ts`).

- _Scope:_ after the window, next after "Refuse archive's prepared batch when a second live UID has taken the slug…"
  (Owner, 10:54 am CT 2026-11-27).

- _Captured during:_ `cutover-flip`'s verification, Task 7.1 (Owner, 10:54 am CT 2026-11-27, "Yes, agreed": capture,
  no change before the window; finding D5); placed by `project-manager.ARC`.
