## Description

### `[ ]` **Keep bash's own job-control message out of what the anchored test helpers read as JSON**

- _Created:_ `2026-12-29`
- _Id:_ `af566dea`

- _Kind:_ `Fix`
- _Area:_ `Tests and CI`

Tests that read a command's JSON fail now and then on macOS because bash printed a line of its own first, so
developers chase a failure ARC didn't cause and `main`'s nightly turns red.

- _Observation:_ On macOS, the interactive bash that `runArcAnchored` starts sometimes prints
  `bash: child setpgid (<pid> to <pid>): Operation not permitted` before the command's output. The helper's output
  carries that line, so a test that parses it fails with `Unexpected token 'b', "bash: chil"... is not valid JSON`.
  Seen twice: `store-errand-close.e2e` in `main`'s nightly run 52265229629 (12-28), and `landing-grid-errand.e2e` in the
  named-file run 52671140158 (12-29), whose branch changes neither the test nor the helper. The same file passed on
  macOS in run 52662586846.

- _Approach:_ Drop exactly that line in `normalizeAnchoredOutput` (`packages/arc-framework/__tests__/e2e/helpers.ts`), or
  keep the shell's own messages apart from the command's output in `runInAnchorShell`. Prove it with a shell that prints
  the line, since the race itself can't be made to order.

- _Captured during:_ `host-policy-evidence`, the platform run at the close of Phase 5
