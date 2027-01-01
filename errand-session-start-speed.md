## Description

### `[ ]` **Bring session start back under its two-second bar on hosted Linux**

- _Created:_ `2026-12-31`
- _Kind:_ `Improve`
- _Area:_ `Session start and status`
- _Id:_ `5960f267`

Session start on a store with 150 live units now takes about two seconds on hosted Linux, which is ADR-049's limit for
it.

- _Observation:_ scaled by each runner's Node speed, the median of `arc agenda session-init --json` on the small store
  went from about 1,815 ms (2026-12-23 to 12-26) to about 2,000 ms (12-29 to 12-31), over 31 hosted runs. All nine
  timed commands rose, by about 0.6% to 1.5% a day, while the counted work in `latency-bounds.ts` stayed the same.
- _Part of the cause, measured:_ starting ARC costs more. Two builds timed in alternation in one small project,
  `244501b4e6` (2026-12-22) and `a0045fc2d2` (2026-12-31), took 162 and 176 ms for `arc --version`, and 476 and 500 ms
  for session start. Every command loads the whole of `dist/cli.js`, which grew from 11.0 to 12.4 MB. It also loads 72
  files of the `yaml` package, which came in on 2026-12-29 and is used only to edit a hook manager's file.
- _What that leaves open:_ the hosted rise is larger than start-up explains. Time the two builds in alternation on one
  hosted runner, with the timing suite's fixture, before choosing a fix for the rest.
- _Approach:_ load `yaml` only where a hook file is edited. Weigh `splitting: true` in `tsup.config.ts`, so a command
  loads only its own part: in a trial it took `arc --version` from 147 to 120 ms and session start from 438 to 413 ms,
  with the same output from the four commands tried. Read why it is off first, and check that the published package
  and the stale-build check still work with many files. Add a check that start-up loads no more than it does now, so
  it can't grow unnoticed.
- _Captured during:_ `test-suite-contention-hardening`'s verification, from a Linux timing miss.
