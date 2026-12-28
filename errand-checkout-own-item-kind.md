## Description

### `[ ]` **Match a checkout's own work item by kind as well as name**

- _Created:_ `2026-12-28`
- _Id:_ `13050c73`

- _Kind:_ Fix
- _Area:_ Storage and sync

- _Observation:_ a checkout marker with no UID matches its own work item by slug alone (`isClaimedProjectionOwner`,
  `lib/store/projection/desired-paths.ts`), and an Errand's marker never carries a UID
  (`lib/store/checkout-layout.ts`). When a design unit with an Errand's slug goes active on another machine before
  either has synced, a refresh in the Errand's checkout lays that unit's files in `.arc/active/current/` beside the
  Errand's description and reports nothing. `readIndexedClaimants` (`refresh-owners.ts`) misses the Errand, because the
  index holds its description and it looks only for a meta or an Errand record. A rebuild then reports
  `ambiguous-claim` and keeps the mixed folder until one item is renamed. No file is overwritten or lost. The reverse
  also happens: a design unit's marker with no UID takes a same-slug Errand as its own when the unit's record can't be
  read. One machine refuses the second name, so this needs two that have not synced.

- _Approach:_ compare the marker's `claimKind` with the primary's kind wherever a checkout decides which item is its
  own (about six calls in `desired-paths.ts`, `refresh-owners.ts` and `refresh-plan.ts`). The index's `projectedUnder`
  records no kind, so check whether its two uses need one. Test both forms: an Errand's checkout with a same-slug
  active design unit, and a design unit's marker without a UID with an unreadable meta. Reproduced at `85ef6345c1` and
  `b4eac55cfe`, with the same result.

- _Captured during:_ the second full review of #1648, its finding F2.
