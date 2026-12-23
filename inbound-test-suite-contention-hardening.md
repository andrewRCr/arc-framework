# Inbound

## Inbound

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

### `[ ]` **Settle five faults in the limit model's text before the derivation script is built**

- _Shapes:_ `§ 1.1, § 1.6, § 6, § 8.1, § 8.3 and § 10; Tasks 4.3.c, 5.1, 5.4 and 6.3`
- _Created:_ `2026-12-23`
- _Id:_ `6d42736d`

- _Observation:_ A later check of this spec, made against its reviewed commit and the source, confirmed twelve faults
  that no review of it had recorded. The build or an amendment has since closed or overtaken most of them. Five still
  stand in today's text, each in work not yet built:
    - **A case can end before the helper it waits on** (§ 1.1, § 1.6). A case's class comes from its passing times and a
      helper's from its old value, and only a named pair of helper timers keeps its order. A case awaiting
      `runVitestControllerFixture` can fit a class below that helper's, so Vitest stops the case first, the helper's own
      error never shows, and § 6 flags a suspected hang where it should list the helper's limit.
    - **A case that sometimes times out can start with a lower limit than today's** (§ 8.3). A declaration with samples
      takes the smallest class that covers its passing runs. Only a failure in a report without the shard record, or a
      case the lifted run left unresolved, holds it at today's value.
    - **Folding in the Windows ×3 can lower a helper's limit there** (§ 1.6, § 8.3). A helper class takes today's base
      value rounded up, then the derived factor. With a 30 s base and a factor of 2, a 90 s Windows limit becomes 60 s.
    - **Default polling deadlines are in no rule** (§ 3, § 6). `vi.waitFor` and `expect.poll` give up after 1 s when no
      timeout is given, about 20 calls today. That ends as an ordinary failure, so it is neither inventoried nor
      classified as a time limit.
    - **Looking for suspects also edits the checkout** (§ 8.1, § 10). The script writes raises into the working tree on
      every run, and the inbox drain runs it only to read its lists.
- _Approach:_ settle each at the door of the task that builds it, through the amendment gate where the design changes.
  Suggested, smallest first: hold any case with a timeout among the runs read at today's effective limit or above in the
  first derivation; take each helper's first class from today's effective limit on each platform, the ×3 included; give
  the script a run that prints its lists and writes nothing, and have the drain use it; list the cases whose class falls
  below a helper they call, for a session to read; and either give the default polls a class or state them as a limit,
  with their count.
- _Captured during:_ the workflow evaluation's check of findings that matched no known fault in this plan.
