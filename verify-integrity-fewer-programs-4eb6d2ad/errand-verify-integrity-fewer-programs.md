## Description

### `[ ]` **Make the installation check fast on Windows**

- _Created:_ `2026-12-26`
- _Id:_ `e4ed941c`

- _Kind:_ Improve
- _Area:_ Checks and hooks

- _Observation:_ `verify-integrity.sh` starts over 1,000 programs in one run on this repository, mostly `grep`, `head`,
  `awk` and `cut`. That takes under a second on Linux, but starting programs is slow on Windows. In
  `verify-integrity.test.ts`, 11 cases pass their 10-second limit in each of `main`'s last three nightlies (51553991889,
  51761829993, 51927156129). With a longer limit, all 11 passed on a Windows desktop, 10 of them taking 44 to 81 seconds
  and the one that runs the script twice taking 93.

- _Approach:_ read each file once in the shell or in one `awk` pass, as `arc-lib.sh` now does for settings, and keep the
  output the same. Measure on Windows before and after. Leave the test limits alone: `test-suite-contention-hardening`
  owns those.

- _Captured during:_ the change that made hooks read `arc-config.yml` once.
