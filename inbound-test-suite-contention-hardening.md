# Inbound

## Inbound

### `[ ]` **Name the per-file queue in the hang hand-off, and expect the nightly to count timeouts after this unit lands**
- _Shapes:_ `§ Hosted time limits, the lifted-limit run and the hang hand-off`
- _Created:_ `2026-12-10`
- _Id:_ `50c6764f`

- _Observation:_ this draft sends a hang to `ci-cross-platform-hardening`'s inbound list while that unit is open, and to a
  personal capture once its verification Errand has closed. Between the two, after that unit lands and while its
  per-file Errands run, a hang goes to that Errand queue, and the draft does not say so. The hand-off conditions it marks
  as not yet confirmed were approved by the Owner in `ci-cross-platform-hardening`'s session (8:11 am CT 2026-12-09, as
  the two rules agreed between the units; the timer list and the late personal capture with its first review pass, 8:36 am
  CT). Also new: that unit adds a tracked list of known Windows and macOS failures and a check that reads each nightly
  against it (Owner, 8:03 am CT 2026-12-10). The check reports timeouts without turning red until this unit's derived
  limits have landed. Its verification Errand then makes them count, so a timeout is red unless its case is listed as a
  hang; if this unit lands later than that Errand, a personal capture holds the change.
- _Approach:_ correct the hang paragraph with the middle destination, drop "not yet confirmed", and read the success
  signal against a nightly that will count timeouts. A listed case that times out in the run meant to prove its fix is
  rerun with its limit raised tenfold on a throwaway branch, so it reaches this unit only with its platform fix proven.
- _Captured during:_ `ci-cross-platform-hardening` draft-design, the design review's fresh loop, 2026-12-10 (Owner-approved,
  8:38 am CT).

