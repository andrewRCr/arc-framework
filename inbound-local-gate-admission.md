## Inbound

### `[ ]` **Keep unit cases from timing out on a loaded local runner**
- _Shapes:_ `the Purpose: local admission weighs what each check uses`
- _Created:_ `2026-12-09`
- _Id:_ `39a3b9bb`

- _Observation:_ the local half of `test-suite-contention-hardening`'s folded `c51313bb`. In full `test:unit` runs on
  local runners, cases exceed Vitest's 5 s default inside reused workers (`isolate: false`). On intel-mbp, the
  repository inventory suite's 30 s setup hook timed out where the scan takes 6.8 s standalone. On m4-mini, five cases
  timed out while three plans shared the runner. `test-suite-contention-hardening` derives limits from hosted nightly
  runs, with each platform's own factor, so a loaded local machine is outside what those limits cover (Owner, 8:19 am
  CT 2026-12-09). Until this unit lands, local unit runs on an overloaded runner keep timing out at their platform's
  hosted values.
- _Approach:_ decide whether admission keeps several plans and allocation-heavy unit runs from sharing one runner,
  or whether allocation-heavy suites need worker recycling.
- _Captured during:_ `test-suite-contention-hardening` draft-design, 2026-12-09.

### `[ ]` **Keep end-to-end subprocess limits from failing on a machine loaded by concurrent runs**
- _Shapes:_ `the Purpose: local admission weighs what each check uses`
- _Created:_ `2026-12-09`
- _Id:_ `65e1a9fe`

- _Observation:_ the local half of `test-suite-contention-hardening`'s folded `be0aa18d`. On the Mac mini guest, two of
  36 E2E jobs failed their subprocess limit when three anchors ran concurrently (a 1.90x slowdown), while 13 solo,
  8 two-slot and 16 four-slot jobs passed. The CLI was correct every time, only slow. That cap held the Mac mini at two
  runner slots instead of three. The self-hosted runner, loaded, also timed out an `errand.e2e.test.ts` case at
  Vitest's per-test limit (PR #588). Hosted limits come from `test-suite-contention-hardening`'s derivation, with each
  platform's own factor, so a loaded local machine is outside what they cover (Owner, 8:19 am CT 2026-12-09). Until
  this unit lands, an overloaded local machine keeps failing these limits.
- _Approach:_ admission that keeps concurrent heavy runs on one machine below the slowdown at which limits fail.
- _Captured during:_ `test-suite-contention-hardening` draft-design, 2026-12-09.

