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

### `[ ]` **Find a runner-speed yardstick for macOS command medians, now that `090d802c` covers Linux and Windows**

- _Shapes:_ `` `c1895987`, whose landing condition changes ``
- _Created:_ `2026-12-18`
- _Id:_ `417e84c3`

- _Observation:_ `090d802c` (timing bounds against the runner's speed) left this unit for an Errand of its own, for Linux
  and Windows only (Owner, 8:10 pm CT 2026-12-18). On macOS no measurement the timing job records follows the commands:
  over 11 hosted attempts of `store-cross-call-sharing`, a command reached 1.69 times its own median unadjusted, and
  1.40 at best after dividing by one of them (the archive fixture's build time). So that Errand's landing does not let
  macOS command medians fail again, and `c1895987` is not one of its obligations.
- _Approach:_ read `c1895987`'s condition as waiting on a yardstick that works on macOS. Try the one that Errand builds
  first, over several hosted attempts; if none works, decide at design whether macOS medians stay reported for good.
- _Captured during:_ `project-manager.ARC`, placing `090d802c` (2026-12-18).

### `[ ]` **Record a new heavy test file's duration before the weekly run**

- _Shapes:_ `Test-cost budgets and shard balance`
- _Created:_ `2026-12-23`
- _Id:_ `cd470441`

- _Observation:_ Only the weekly run or a full CI dispatch on `main` records E2E and integration durations: a push to
  `main` skips both tiers and refreshes the store's alone. A heavy file added just after the weekly run is counted at the
  tier's estimate for up to a week. Two E2E files of 490 s and 319 s did this from 2026-12-21, and with their late start
  took a pull request's median wait from 13.9 to 21.4 minutes. Starting unrecorded files first is a separate Errand and
  removes most of the wait; the shard that draws such a file still carries its whole time.
- _Approach:_ weigh a scheduled or triggered refresh when a pull request that adds an E2E or integration file merges,
  against taking the duration from that pull request's own run. A budget report could also name files with no recording.
  `store-cli-counts.e2e.test.ts`, at about 8 minutes, is close to the shortest any shard can be, so splitting it belongs
  with this.
- _Captured during:_ `test-selection-by-reach`'s measurement of what test selection saves.

### `[ ]` **Split the store CLI count suite, which alone sets the end-to-end tier's length**

- _Shapes:_ `Test-cost budgets and shard balance`
- _Created:_ `2026-12-23`
- _Id:_ `4fb15a05`

- _Observation:_ `store-cli-counts.e2e.test.ts` takes 512 to 544 s when it runs alone and took 940 s beside other
  files, in the first pull request run to use its recorded duration (51447594820). That shard ran 16.2 minutes and the
  other three 7 to 8, so better balance can't shorten the tier: one file is the floor, and it is slower when it
  shares a runner. The run took 18.8 minutes, against a median of 21.4 before the recording and about 14 before the
  file existed. Of the 940 s, the one `long-idle` case took 375 (162 to 175 alone), the nine `caught-up` cases about
  150, and nearly all the rest went to building and copying the two-size fixtures.
- _Approach:_ put the `long-idle` case in a file of its own, each file building its own fixtures, so the two run in
  different shards; or give the suite a shard to itself, as the burst suite has, where it runs at its faster speed.
  Compare both on hosted runs. The count rows don't change. `test-suite-contention-hardening` and `shared-inbox-model`
  both change this file, so do it once they have landed.
- _Captured during:_ the check of whether a fresh duration recording evens out the end-to-end shards.
