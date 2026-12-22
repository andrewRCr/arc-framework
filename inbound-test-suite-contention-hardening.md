# Inbound

## Inbound

### `[ ]` **Decide what a test cut at its limit does to the tests after it, and to their samples**

- _Shapes:_ `§ 6 (Samples, Timeouts), § 10 and § Stated limits; Tasks 4.3 and 5.6`
- _Created:_ `2026-12-21`
- _Id:_ `1ee102bb`

- _Observation:_ Vitest stops waiting for a test at its time limit but cannot stop its body, which runs on in the same
  worker beside the tests that follow. It fails them with errors that change from night to night: it shares the process's
  output, working directory, environment and the file's own variables, and keeps folders in use past cleanup.
  `ci-cross-platform-hardening`'s landing run `50431218301` (2026-12-18) cut 299 tests in 72 files, nearly all on
  Windows, and 97 tests that were not cut started straight after one. That unit fixes only the cases its landing runs
  turn red (10 errors in the first, 2 in the second). § Stated limits names a child process that outlives its case,
  not the body. Two effects reach this unit's own numbers: a passing sample taken beside an abandoned body reads slow
  and can raise a class, and a case cut for that reason can be flagged as a suspected hang.
- _Approach:_ at 4.3, decide whether to drop or mark a sample whose case follows a cut one in its file, and whether such
  a case may be flagged as a hang. At 5.6, once the derived limits leave few cut tests, count the errors in tests that
  follow one: if any remain, a general stop is a separate Errand, for `project-manager.ARC` to place; if none, state the
  running body as a limit beside the child process. A setup-file prototype refuses a process start from a cut body and
  works on a small Linux test, but a test cut while building a template its file shares then breaks every later test in
  the file, and it is untested on Windows.
- _Evidence:_ `~/dev/agents/arc-framework/runs/shared/cut-test-prototype-2026-12-21/`;
  `notes-ci-cross-platform-hardening.md` § Landing findings.
- _Captured during:_ `ci-cross-platform-hardening` Task 5.7, routed by `project-manager.ARC` (Owner, 7:20 am CT
  2026-12-21).

