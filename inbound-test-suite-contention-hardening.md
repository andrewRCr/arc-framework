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

### `[ ]` **Leave a limit a test checks unlifted in the lifted-limit run**
- _Shapes:_ `§ Hosted time limits, the lifted-limit run and the hang hand-off`
- _Created:_ `2026-12-14`
- _Id:_ `2697995b`

- _Observation:_ the lifted-limit run multiplies every limit, helper limits included. `anchored-sequence.e2e` asks
  `runArcAnchoredSequence` for a 2-second timeout, keeps its child alive for 12 seconds and requires the timed-out
  result within 9 seconds, so lifting that limit fails a healthy test, which the run would not read as a hang.
- _Approach:_ the lifted-limit run leaves alone a limit a test sets as the behavior it checks, as
  `anchored-sequence.e2e` does. `ci-cross-platform-hardening`'s spec carries the same exception for its own
  raised-limit run.
- _Captured during:_ `ci-cross-platform-hardening` create-spec, spec review pass 3 and its fix check (Owner-approved,
  9:23 and 9:35 am CT 2026-12-14).

### `[ ]` **Hold two store projection cases under Windows' 30 s limit**
- _Created:_ `2026-12-15`
- _Id:_ `ce3ed151`

- _Observation:_ Hosted Windows failed a different 30 s time limit on each attempt of run `49581026776`
  (`store-cross-call-sharing`'s Phase 6 dispatch, `Portability targeted (windows-latest, 6)`). New:
  `removal-archive-persist.test.ts`, "'release' lands an opened 'existing' archive file without a preceding save", at
  31.0 s on the first attempt, with an EBUSY removing its temporary copy after ten attempts; it took 7.1 s on the rerun
  and 9.4 to 10.8 s in `main`'s nightly `49507402249`. Further evidence for the recorded `save-relock.test.ts` case,
  "takes in saves between acceptance and replacement or retains an unsettled guard (ongoing=true)": 30.5 s on the
  rerun, 22.3 s on the first attempt, 18.3 s in that nightly. That unit changes neither file, and both passed in the
  nightly.
- _Captured during:_ `store-cross-call-sharing`, Task 6.6's segment dispatch.

