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

### `[ ]` **Keep a case cut at its time limit from changing later cases**

- _Shapes:_ `§ 9 and § Stated limits; Task 5.6, where 1ee102bb decides on a general stop`
- _Created:_ `2026-12-22`
- _Id:_ `9c741a69`

- _Decision:_ this unit takes isolating a cut case, since it owns every time limit. `ci-cross-platform-hardening` states
  the boundary in its spec's amendment A4 and deferred eight review findings here. This replaces the line in `1ee102bb`
  that makes a general stop a separate Errand. The unit is activated, so taking it in needs an amendment or new tasks.
- _Observation:_ a case Vitest cuts at its time limit keeps running. What it changes afterwards (process state, a
  variable its file's cases share, a fixture or its cleanup) can reach a later case. That case most often fails as its
  own failure, and it can also run against the wrong state.
- _Sites:_ each read at source at `30af9daa08`, all under `packages/arc-framework/__tests__/`.
    - `integration/integration-landing-link-native.test.ts:80-104` assigns `process.env.PATH` after an awaited
      `writeFakeProgram`. `integration/review-status-errand-fallback.test.ts:139-193` restores, in its `finally`, the
      `PATH` and working directory captured when the case started.
    - `helpers/process-path.ts:9-22` and `helpers/handler.ts`: the `PATH` and handler queues drop a waiting call whose
      case has ended only when the caller passes that case's signal. Only `helpers/candidate-lineage-suite.ts` does;
      about 180 calls in about 40 files don't. Defaulting the queues to the running case's signal would also cancel
      shared template builds, so this needs design.
    - `helpers/delivery-position-suite.ts:391-395`: `initializedTemplate` keys on the store read before
      `createTempRepo`, but its init reads the live override after awaits.
    - `helpers/candidate-lineage-suite.ts:404-420`: the template init, through `handler.ts:94-114`, restores the saved
      store override in its `finally`. That can switch the next case's store once its own case was cut and cleaned up.
    - `e2e/wu-reconcile.e2e.test.ts:515-538`: `storeFixture` assigns and rereads the describe block's `repo` across
      awaits.
    - `integration/init.test.ts:61-95` and `e2e/delivery-plan.e2e.test.ts:47-60`, and the `wu-reconcile` and `errand`
      hooks: setup hooks set shared variables before awaits and read them after.
    - `helpers/candidate-lineage-suite.ts:975-990`: `mockPrivateOrigin` calls `vi.stubEnv` after an awaited
      `writeFakeProgram`.
    - `integration/start-dispatch.test.ts:205-209` and `413-429`: cases read the suite variable `h` across awaits.
- _Loss until then:_ a red failure on the wrong case, or one night's run of a later case against the wrong state. How
  often is unknown; `1ee102bb`'s count at Task 5.6 measures it. The one case that could pass wrongly, a read-denial
  helper skipping another case on Windows, is fixed in `ci-cross-platform-hardening` itself.
- _Captured during:_ `ci-cross-platform-hardening`'s second code-review pass; its eight deferred findings as one entry.
