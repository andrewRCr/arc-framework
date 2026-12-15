# Draft: chunk-report-reuse

- **Origin:** [internal]: minted at the 2026-12-15 inbox drain from `9ce486c9`.
- **Purpose:** Reuse a chunked review's accepted reports across a moved head, once measurement shows heads moving under
  running chunked reviews often enough to warrant it.

- **State:** fresh. The captured concern below is its whole content; nothing is derived yet.
- **Class:** `[TBD]`.

---

## Concerns

### Reuse a chunked review's accepted reports across a moved head

Captured as `9ce486c9`.

- _Shapes:_ `chunk-scope-binding's driver: what a series keeps when its target goes stale`

- _Observation:_ `chunk-scope-binding`'s chunk series belongs to one prepared review at one head. A head that moves
  mid-series makes the review a stale target, and the whole series is redone: every chunk, seam and aggregate run.
  `storage-ref-backend`'s fourth complete pass ran 61 fresh contexts. The draft states this as a limit and designs no
  reuse, since how often a head moves under a running chunked review is not measured.
- _Approach:_ reopen when redos recur. Measure: stored ended outcomes whose outcome is `stale-target` and whose local
  binding's scope mode is `chunked` (`retireStalePendingAdmission` records one when the next prepare retires the stale
  review). `project-manager.ARC` reads that count at each drain once `chunk-scope-binding` lands, and brings this
  capture to the Owner when it is more than occasional. A design would reuse accepted reports for chunks whose files
  did not change, under `adversarial-review.md` § Bounded orchestration and reuse, and redo the seams and aggregate
  that read a changed chunk.
- _Captured during:_ `chunk-scope-binding`'s draft design, 2026-12-09, on `project-manager.ARC`'s route-out check.
