## Inbound

### `[ ]` **Keep unit cases from timing out on a loaded local runner**
- _Shapes:_ `the Purpose: local admission weighs what each check uses`
- _Created:_ `2026-12-09`
- _Id:_ `39a3b9bb`

- _Observation:_ the local half of `test-suite-contention-hardening`'s folded `c51313bb`. In full `test:unit` runs on
  local runners, cases exceed Vitest's 5 s default inside reused workers (`isolate: false`). On intel-mbp, the
  repository inventory suite's 30 s setup hook timed out where the scan takes 6.8 s standalone. On m4-mini, five cases
  timed out while three plans shared the runner. `test-suite-contention-hardening` derives limits from hosted nightly
  runs with Linux at a factor of 1, so a loaded local machine is outside what those limits cover (Owner, 8:19 am CT
  2026-12-09). Until this unit lands, local unit runs on an overloaded runner keep timing out at Linux values.
- _Approach:_ decide whether admission keeps several plans and allocation-heavy unit runs from sharing one runner,
  or whether allocation-heavy suites need worker recycling.
- _Captured during:_ `test-suite-contention-hardening` draft-design, 2026-12-09.
