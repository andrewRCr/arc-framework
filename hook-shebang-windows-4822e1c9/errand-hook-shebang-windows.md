## Description

### `[ ]` **Let ARC's pre-commit hook start under the pre-commit framework on Windows**

- _Created:_ `2026-12-22`
- _Id:_ `29085403`

- _Kind:_ Fix
- _Area:_ Checks and hooks
- _In the personal inbox since:_ `2026-12-02`

- _Observation:_ under the pre-commit framework on Windows, ARC's pre-commit hook fails before it runs: the framework
  resolves the script's `#!/bin/bash` literally and reports "Executable `/bin/bash` not found". The existing test
  "checks staged bytes inside its pre-commit set-aside window" (`hook-manager-partial-staging.e2e.test.ts`) fails
  this way on hosted Windows and on `main` on a local Windows runner; the lefthook, husky and `core.hooksPath` cases
  pass.

- _Approach:_ give the hook script a shebang the framework can resolve on Windows (for example `#!/usr/bin/env bash`),
  checking the other hook scripts and the hook-manager fixture; confirm on hosted Windows.
- _Also fails:_ the pre-push hook the same way. Eight cases record "Executable `/bin/bash` not found" at nightly run
  `48270535003` (2026-12-09): four in `hook-manager-commit.e2e.test.ts`, one each in `hook-manager-fixers.e2e.test.ts`
  and `hook-manager-partial-staging.e2e.test.ts`, and two in `hook-manager-push.e2e.test.ts` (the disabled push and the
  force-push advisory). `ci-cross-platform-hardening` excludes those eight by this capture until it is fixed.

- _Captured during:_ Windows portability runs for "Let the pre-commit gate check a partly staged file's staged
  content", 2026-11-19 (Owner-approved capture).
