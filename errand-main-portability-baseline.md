## Description

### `[ ]` **Run the whole suite on the Windows/macOS pair on `main` after each merge, and record which commits pass**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `22eac32c`

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).

- _Observation:_ the hosted Windows/macOS pair runs a fixed list (`PORTABILITY_SUITES`) on dispatch and weekly, and
  pull requests never run it. A list each change must remember to extend leaves anything off it with no Windows or
  macOS run before it reaches `main`.

- _Decided (Owner, 2026-11-16):_ run the whole suite on the pair on `main` after each merge, or nightly if that costs
  too much; fix failures forward and record which commits pass, rather than growing a list each pull request carries.
  Linux tiers stay before the merge, since every session here runs `main`'s CLI on Linux and a Windows- or macOS-only
  break stops no session. The list then stays as the dispatched pair's quick selection, or retires.

- _Owner:_ `primary.ARC`, which owns hosted-Windows CI.

- _Captured during:_ split from "Run every retirement, teardown and park suite on hosted Windows", whose list half the
  Errand `windows-removal-suite-selection` carries (Owner-approved capture, 2026-11-16).
