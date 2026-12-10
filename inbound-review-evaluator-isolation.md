# Inbound

## Inbound

### `[ ]` **Correct limit L6: a receipt can be met before this design lands, and its writer can be abandoned**
- _Created:_ `2026-12-10`
- _Id:_ `5700445b`

- _Observation:_ L6 puts the case where an older build meets a newer receipt "only between this design's landing and
  each checkout's base merge". In this repository a branch runs its own build, so this unit's branch, or one cut from
  it, writes the new receipt during its own review, before landing. Another checkout's `arc review local prepare` reads
  that outcome while the review is pinned (`createNativeLocalSourceSweepRecords`) and stops. If that branch is abandoned
  with the pin in place, no base merge ever brings the reader, and the outcome cannot be removed (`checkReviewOutcome`).
- _Approach:_ Correct L6's frequency and route. Then choose: land the reader ahead of the first receipt that carries the
  member, or say how a checkout gets out when the writer is abandoned, such as ending the pinned review. The
  `state-storage` register's row on record formats across CLI builds gives the general rule; its recovery sentence
  covers a new kind, and this is a new shape of an existing one.
- _Captured during:_ `frontline-lane-removal`'s fifth design review (the Owner, 2026-12-10, 12:15 pm CT)

