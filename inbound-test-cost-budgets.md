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

### `[ ]` **Carry the suspected hangs the timeout derivation flags to a session, beside stage-budget breaches**
- _Shapes:_ `` the Purpose's "reach a session that acts on a breach" (`54b6b816`), beside the near-limit list (`ab78103a`) ``
- _Created:_ `2026-12-16`
- _Id:_ `4a51788b`

- _Observation:_ `test-suite-contention-hardening`'s derivation flags a case as a suspected intermittent hang when it
  ended at its case limit while its passing runs sit well inside that limit; its lifted-limit run adds cases unresolved
  at the cap. Once `ci-cross-platform-hardening`'s verification Errand closes, each suspect becomes a personal § Errand
  capture with a known-failures list entry, ranked by `project-manager.ARC` (that unit's spec § 9). Until a product
  mechanism carries them, the session running the inbox drain (`primary.ARC` by default) runs the re-derivation script
  and reads the nightly check at each drain for new suspects (Owner, 4:33 pm CT 2026-12-15 and 9:12 am CT 2026-12-16).
  `54b6b816` carries stage-budget breaches and `ab78103a` the near-limit list of passing cases; a hang in a fast shard
  whose passing samples sit well inside their limit triggers neither, so neither replaces that reader.
- _Approach:_ carry the derivation's flagged suspects through the same surface as stage-budget breaches and the
  near-limit list, as a ready item naming the case, its run IDs and its passing durations against its limit. The drain
  reader's duty ends when this lands.
- _Captured during:_ `test-suite-contention-hardening` draft-design, draft review loop 4's first pass (its F11),
  2026-12-16.

### `[ ]` **When `090d802c`'s baseline bounds land, make macOS command medians fail again**
- _Shapes:_ `` `090d802c` (runner-speed baseline), as one obligation of its landing ``
- _Created:_ `2026-12-16`
- _Id:_ `c1895987`

- _Observation:_ `store-cross-call-sharing`'s amendment A4 (Owner, 2:19 pm CT 2026-12-16, "ok - yes, agreed") stops
  its store timing run failing on macOS command medians over their bounds: it reports each median beside its bound
  and logs any over it. Linux and Windows still fail, and the ten-file fan-out still fails on all three platforms.
  Cause: on hosted macOS, three attempts of run `49676086518` took the commands up to 1.8 times the medians their
  bounds were set from, while each bound is only a third over one run; two hosted probes ruled out the shared fixture
  copy. The setting is `storeLatencyBounds.reportedMedianPlatforms: ["darwin"]` in
  `packages/arc-framework/src/lib/store/projection/latency-bounds.ts`, read through `storeLatencyMedianBoundFails`
  (commit `f0dd3f849d` on `chore/store-cross-call-sharing`). That unit's latency ADR
  (`check-store-latency-and-work-counts`, ADR-049 once renumbered) states the exception "until its bounds account for
  how fast the runner is". Nothing else names who removes it.
- _Approach:_ in the change that lands `090d802c`'s baseline bounds, drop the setting, make macOS command medians fail
  again, and amend the latency ADR's text to match. Related risk for the same baseline: macOS's fan-out bound
  (2,850 ms) is also a third over one run; it held on all six hosted macOS attempts at 1,384 to 2,699 ms, which
  leaves little room on a slower runner.
- _Captured during:_ `project-manager.ARC`, at `process-task-loop.SCCS`'s request after amendment A4, 2026-12-16.

