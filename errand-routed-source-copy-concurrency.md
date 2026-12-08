## Description

### `[ ]` **Copy a routed check's captured source four files at a time**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `a94e6a91`

- _Observation:_ Freezing a routed check's source copies one file at a time: the loop in
  `lib/checks/runner/source-presentation.ts` awaits each `freezeSourceFile` before starting the next. ARC's October
  test-cost baseline measured bounded copying, four files at a time, at about 1.5 s per capture against 3.0–3.2 s.
  arc-offload's pool-lever survey (2026-11-21) puts about 5 s of a 47 s routed desktop `typecheck` inside ARC before
  arc-offload's record opens.

- _Approach:_ Copy with a concurrency bound of four, keeping each file's identity check before and after its copy and
  the frozen-file verification as they are, so a failed or changed file still fails the capture. Placed after the
  flip's window (PM, 2026-11-21), since every routed check's evidence rests on this capture.

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).
