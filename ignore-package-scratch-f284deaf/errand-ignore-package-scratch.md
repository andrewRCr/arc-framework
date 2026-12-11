## Description

### `[ ]` **Keep untracked scratch files out of the coupling-audit corpus in routed runs**
- _Created:_ `2026-12-09`
- _Id:_ `8e5ce019`

- _Observation:_ `audit-coupling-blast-radius.test.ts` ("keeps the checked-in tooling corpus runnable") fails in a
  routed integration run whenever the checkout holds an untracked file under `packages/arc-framework/`, such as a scratch
  `.mts` in `.scratch/`: `Unrecognized coupling-audit surface family: packages/arc-framework/.scratch/diag.mts`. The
  corpus reads `git ls-files --cached`, so a local run passes, but the routed run's captured root has staged the
  untracked file. Working memory `27687548` recommends exactly such a scratch `.mts`, so any session following it gets
  a false red integration tier.
- _Approach:_ Either keep the capture from staging untracked files the checkout does not track, or let the test (or the
  corpus) skip paths Git does not track in the source checkout; or ignore `packages/arc-framework/.scratch/`.
- _Captured during:_ `naming-conventions` task 1.7's integration run (2026-12-09); held `.scratch/` outside the checkout
  for the rerun, which passed.
