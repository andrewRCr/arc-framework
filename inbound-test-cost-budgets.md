## Inbound

### `[ ]` **Carry the near-limit test list to a session that acts on it, beside stage-budget breaches**
- _Shapes:_ `` the Purpose's "reach a session that acts on a breach" (`54b6b816`) ``
- _Created:_ `2026-12-09`
- _Id:_ `ab78103a`

- _Observation:_ `test-suite-contention-hardening` makes each test limit a hang detector: one of a few named classes
  times a derived factor per platform. Its nightly step lists the cases whose passing time used more than a set share
  of their limit, both as a machine-readable file and in the run summary. Each listed case is to be sped up, split, or
  moved up a class with measured evidence in a reviewed change. That unit produces the list and does not route it
  (Owner, 7:53 am CT 2026-12-09). Until this unit carries it to sessions, the list sits in the nightly summary, where
  only someone looking finds it.
- _Approach:_ route the list through the same surface this unit designs for stage-budget breaches, as a ready item
  carrying its run IDs.
- _Captured during:_ `test-suite-contention-hardening` draft-design, 2026-12-09.

### `[ ]` **Measure timing bounds against a runner-speed baseline**
- _Created:_ `2026-12-15`
- _Id:_ `090d802c`

- _Observation:_ The store timing bounds are fixed medians, each a third over one hosted run's, and hosted runners vary
  more than that between runs. In `store-cross-call-sharing`'s Phase 6 dispatch (run `49581026776`), hosted Linux missed
  all 18 command bounds by 6 to 27% on one attempt and passed on the rerun, with Git and store work the build does not
  change 30 to 60% slower; the ten-file fan-out took 936, 1,422 and 1,853 ms across three runs. Linux's 200-unit
  session-start bound is the 2 s bar itself, so no fixed bound keeps that bar and passes every slow runner. A
  working-memory rule reruns a run whose only failures are time limits and timing-bound misses, and counts a passing
  rerun, until this lands.
- _Approach:_ Measure each timed case against a baseline taken in the same job on the same runner (the timing file
  already measures Git starts, fixture builds and store layout medians), or set each bound from the spread of several
  hosted runs. It is the fixed-budget-on-a-variable-runner problem this unit weighs for tier budgets.
- _Captured during:_ `store-cross-call-sharing`, Task 6.6's segment dispatch.

