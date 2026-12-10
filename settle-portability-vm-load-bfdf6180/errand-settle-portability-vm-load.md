## Description

### `[ ]` **Wait for the hosted VM's load to settle before the portability timing job measures**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `5dfd0fd5`

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).

- _Observation:_ the timing job logs the VM's load just before it measures. On run 44014615219 the macOS VM's
  one-minute load average was 17.9 on 3 CPUs at that point, left over from the build step before it; the bounds still
  held, but a measurement that starts on a busy VM can miss a bound for reasons that have nothing to do with the code.

- _Approach:_ before the measure step, poll the load until it falls under a per-platform threshold or a time limit
  passes, then log the load the measurement actually started under and whether the wait timed out. Keep the existing
  load log.

- _Files:_ `.github/workflows/ci.yml` (the `portability-timing` job).

- _Captured during:_ `primary.ARC`'s Errand that gave the timing suites their own CI job, 2026-11-17 (approved
  capture).
