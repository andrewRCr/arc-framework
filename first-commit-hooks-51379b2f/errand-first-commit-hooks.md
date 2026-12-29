## Description

### `[ ]` **Test that a fresh install's first commit passes its installed hooks**

- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `00394c9b`

- _Hold rationale:_ deferred at the 2026-12-02 drain, outside `adopter-install-authority`'s boundary ("The shell link
  validator does not run in tests; projects keep it as their hook.").

- _Observation:_ the test suite commits its fixtures with `core.hooksPath=/dev/null`, so nothing exercises a fresh
  install's first commit through its installed hooks. A runtime check found that commit failing its own link check (the
  capture now held by `adopter-install-authority`).

- _Approach:_ a test that runs `arc init` in a new repository and commits it through the installed hooks.

- _Captured during:_ split from "Let a fresh install's first commit pass its own pre-commit link check" at the
  2026-12-02 drain.
