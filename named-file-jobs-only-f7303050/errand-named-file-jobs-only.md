## Description

### `[ ]` **Run only the Windows and macOS jobs for a named-file portability dispatch**

- _Created:_ `2026-12-22`
- _Id:_ `8a7234fc`

- _Kind:_ Improve
- _Area:_ Tests and CI
- _In the personal inbox since:_ `2026-12-21`

- _Observation:_ Each `gh workflow run ci.yml -f portability_files=...` dispatch also runs about 25 Linux jobs (lint,
  typecheck, tiers), which the named-file evidence does not use. With several proving dispatches in flight the hosted
  queue saturates, and on a work branch carrying a Proposed ADR every dispatch's `Lint & Typecheck` fails on
  `lint:adr:status`, so each run concludes `failure` whatever its portability result.
- _Approach:_ Skip the Linux jobs when `portability_files` is set, as `portability_timing_only` already narrows the run.
- _Captured during:_ `ci-cross-platform-hardening` Phase 5 deferred-review batch (friction, captured unattended).
