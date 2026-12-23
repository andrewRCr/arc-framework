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

### `[ ]` **Keep the lineage template build from restoring the store override after a cut**

- _Shapes:_ `§ 15 (the shared-templates mechanism) and Task 5.R.c`
- _Created:_ `2026-12-23`
- _Id:_ `b378eaaf`

- _Observation:_ `candidate-lineage-suite.ts`'s `initializedTemplate`, as `ci-cross-platform-hardening` leaves it, names
  its store through a handler turn's environment, and its comment reads as if that settles it. It doesn't:
  `captureHandler` writes that key for the whole process during the turn and puts back its start-of-turn value at the
  end. So a template build that outlives a case cut at its limit can switch the next case's store and, in one order,
  every later case's. That unit's third review pass reproduced three orders with the real helpers under a stubbed
  Vitest. Task 5.R.c already names this build and says it neither reads nor restores the override, so this is evidence
  for that task, not new scope.
- _Approach:_ at 5.R.a, list the site as still broken whatever its comment says. At 5.R.c, give the build's `arc init`
  its store as § 15 states, and use the three orders as cases of the controlled-overlap test. A fix inside
  `captureHandler` would reach every file that runs a handler.
- _Captured during:_ `ci-cross-platform-hardening`'s third code review pass, as a sibling of `9c741a69`.

### `[ ]` **Count the removal sweep's file-level failures with what cut tests leave behind**

- _Shapes:_ `§ 15 (the count) and Task 5.6`
- _Created:_ `2026-12-23`
- _Id:_ `e47cb7fa`

- _Observation:_ A test cut at its limit can still hold its temporary repository when its file ends. The removal sweep
  in `__tests__/helpers/temp-repo.ts` then fails at file level ("Failed to remove … after the file's tests"), where the
  known-failures check reads it as red. The same `EBUSY` in the cut test's own hook is excused as an error after a time
  limit. Seen twice on hosted Windows, each now with a list entry: `review-candidate-supersession.e2e` in run
  `51199414349`, and `integrate-base-movement.e2e` in run `51382071539`, where 13 of its 15 tests were cut and two
  repositories stayed busy. Section 15's count reads only the case that runs next after a cut, so it misses these.
- _Approach:_ at Task 5.6, count these file-level failures beside the errors that follow a cut. If none remain under the
  derived limits, close this; the two list entries then leave as their files pass. If any remain, name them in the
  task's result: whether the check should treat one as an error after a time limit is a separate Errand, since this unit
  leaves the check's verdict alone. That change could also hide a real leak in a file with a cut test, so it needs the
  count first.
- _Captured during:_ `ci-cross-platform-hardening`'s landing.
