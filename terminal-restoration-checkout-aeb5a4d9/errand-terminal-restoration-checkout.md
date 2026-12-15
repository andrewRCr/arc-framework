## Description

### `[ ]` **Have errand close and leave name the checkout a session continues from**
- _Created:_ `2026-12-08`
- _Id:_ `529e337f`

- _Observation:_ When a spawned Errand has no parent checkout, or its recorded parent has been removed, `arc errand
  close` and `arc errand leave` return only the removed Errand checkout and the recorded parent, and their prompt text
  names no checkout. A session, including one resuming after compaction, has to work out for itself where to run
  `arc status --recover` next; for a removed parent, only the recovery audit's locus note names the base.

- _Approach:_ have the terminal result name the restoration checkout: the parent when it is still a live work-unit
  checkout, otherwise the primary or base checkout, matching the locus guidance's "return to base" note.

- _Files:_ `packages/arc-framework/src/lib/errand/leave.ts`, whose "restored session home" message prints the
  recorded parent without checking that it still exists, and `arc errand close`'s `nextOffer.parentCheckoutPath`,
  which `run-errand` tells the session to enter for the next Errand. With a removed parent, both the status probe and
  the queued open fail there.

- _Captured during:_ the review of the `recover-audit-page` Errand (fix checks on its recovery page, 2026-12-08). The
  page now only directs the fresh status probe, leaving the destination to these commands.
