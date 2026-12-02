## Description

### `[ ]` **Fix the 39 hosted-Windows test failures already present at `main` in 13 files off the portability list**
- _Created:_ `2026-12-01`
- _Id:_ `0d976dd5`

- _Observation:_ run `46738030263` dispatched these 14 files alone on hosted Windows at `main` (`83a001210c`), and 39
  cases in 13 of them failed while macOS passed. `join.test.ts` (17 `runJoin` and `runJoinReconfigure` cases) and
  `identity-setup-store.test.ts` throw "No ARC installation found" (`runJoin`, `src/commands/join.ts`);
  `review-gate-workflows.test.ts` matches `\n` against a `ci.yml` checked out with CRLF line endings (`.gitattributes`
  pins LF only for `.md` and `.sh`); `user-reference-scratch-cli.test.ts` fails on EPERM; and `init.test.ts`,
  `errand-preservation-store-cli`, `lifecycle-default-locus-ports`, `locus-release`, `store-holder-reuse`,
  `store-marker-creation`, `store-public-readers-cli`, `store-publication-reuse`, and `store-ref-rename-unbound-cli`
  fail assertions. Only `review-gate-workflows.test.ts` is on `PORTABILITY_SUITES`. Under a fuller selection, as in
  `cutover-documentation`'s run `46708435350`, some of these cases time out instead.

- _Approach:_ part of `22eac32c`'s fix-forward on the whole-suite pair: fix each file's Windows cause, then confirm with
  a `portability_files` dispatch of the same files at `main`.

- _Files:_ the case list and both logs are in the agents repository at
  `arc-framework/runs/cutover-documentation/verify/windows/`.

- _Owner:_ `primary.ARC`, which owns hosted-Windows CI (`22eac32c`).

- _Captured during:_ `cutover-documentation`'s verification (Owner, 2:26 pm CT 2026-12-01: test the failures at `main`
  first; routed by the PM).
