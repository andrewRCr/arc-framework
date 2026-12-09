# Inbound

## Inbound

### `[ ]` **Re-derive the time limits of the review and candidate suites this unit rewrites**
- _Created:_ `2026-12-09`
- _Id:_ `83f64a26`

- _Observation:_ The Owner decided on 2026-12-09, 7:20 am CT, in `test-suite-contention-hardening`'s planning: that unit
  derives every case's time limit per platform from measured hosted durations, with a margin, as a hang detector, and
  that includes the review and candidate suites now (about 59 Windows timeouts a night), not after this unit's build as
  agreed before. This unit's build rewrites those suites (the Candidate record's removal), so the limits TSCH derives
  for them will not describe the rewritten cases.
- _Approach:_ When this unit's build rewrites or adds a review or candidate suite, re-derive that suite's limits with
  TSCH's derivation tool and rule, and leave no case near its limit (TSCH's rule flags one to split or speed up). If
  TSCH has not landed by then, the build states the limits it set and why. Nothing here is a design decision for this
  spec; it is a build obligation for the task list.
- _Captured during:_ project-manager.ARC's relay of TSCH's decisions, 2026-12-09.

