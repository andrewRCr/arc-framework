## Description

### `[ ]` **Count the inbox age test's days from the local date, as the product does**

- _Hold:_ `true`
- _Created:_ `2026-12-21`
- _Id:_ `c3c971fb`

- _Hold rationale:_ retained at the 2026-12-21 drain: waits for a queue; `project-manager.ARC` ranks the held pool.

- _Observation:_ `store-ref-inbox-cli.test.ts`'s `ageDays` helper takes today's date from `new Date().toISOString()`
  (UTC), while `inboundPendingFigures` (`src/lib/inbox/pending.ts`) counts from `localCalendarDate(now)`. West of UTC,
  the two dates differ by a day through the evening (from 6 pm in US Central standard time), so "lists a work unit's
  inbound entries with their pending count and oldest age" fails there with `expected [ 355, 355 ] to include 354`.
  Hosted CI runs in UTC and never shows it. The local merge gate no longer runs the store suites, but the defect stays
  for anyone running the file directly.
- _Approach:_ compute `ageDays` from `localCalendarDate(new Date())`. Prove it by running the file under a time zone
  whose date differs from UTC's at that moment. One test file; no product change.
- _Captured during:_ `ci-cross-platform-hardening`'s verification.

- _Folded in:_ `ca6058c8`, the same defect seen earlier: an arc-offload run at 11:30 pm CT on 2026-12-17 returned 350
  against an expected 351. Its alternative fix is to pin the clock in the test.
