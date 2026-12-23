# Notes: ci-cross-platform-hardening

## Contents

- [Planning review](#planning-review)
    - [Design review](#design-review)
    - [Spec review](#spec-review)
    - [Task-list review](#task-list-review)
    - [Left to the spec and build](#left-to-the-spec-and-build)
    - [Measurement evidence](#measurement-evidence)
- [From the design](#from-the-design)
- [Task list](#task-list)
    - [Reading a hosted run](#reading-a-hosted-run)
    - [Building the first list](#building-the-first-list)
    - [Fix evidence](#fix-evidence)
    - [Landing run](#landing-run)
    - [Phase 3 audit](#phase-3-audit)
    - [Phase 5 audit](#phase-5-audit)
    - [Phase 5 findings](#phase-5-findings)
    - [Landing findings](#landing-findings)
- [Amendments](#amendments)
    - [A1](#a1)
    - [A2](#a2)

## Planning review

### Design review

Artifact `draft-ci-cross-platform-hardening.md`. Rubric: `assess-draft-readiness`, `assess-design-proportionality`,
`design-audit` and `source-grounding` at artifact scope, fold verification on. Passes ran on gpt-6.2-astra and fix
checks on gpt-6.2-sol, headless on a disposable clone, independent, with no session files loaded. Each pass's stored
record (`review/adversarial-pass`, activity `draft-readiness`) holds every finding's account, its rounds' complete sets,
and the hashes of its prompts, reports and reviewed versions. The prompts and reports are kept by hash under
`adversarial-review/` in this unit's scratch folder.

**First loop** (2026-12-09 to 2026-12-10), ended as re-entered:

| Look        | Critical and major causes | Settled (Owner, CT)                                                       |
| ----------- | ------------------------: | ------------------------------------------------------------------------- |
| Pass 1 of 2 |                         7 | 22 fixed, 8:36 am 12-09                                                   |
| Fix check 1 |                         5 | 12 fixed, one rejected, 7:23 am 12-10                                     |
| Fix check 2 |                         3 | 7 fixed, 7:43 am                                                          |
| Fix check 3 |                         1 | Return to shaping on how a failing case is settled, two rejected, 7:56 am |

The return was settled at 8:03 am CT as the known-failures list (D9).

**Fresh loop** (2026-12-10), ended as Owner-accepted:

| Look                 | Critical and major causes | Settled (Owner, CT)                                                   |
| -------------------- | ------------------------: | --------------------------------------------------------------------- |
| Pass 1 of 2          |                         8 | 16 fixed, 8:38 am                                                     |
| Its fix check        |                         5 | 7 fixed, three left to the build, one rejected, 10:36 am              |
| Pass 2 of 2          |                         4 | The check's rule rewritten; 11 fixed, two left to the build, 11:41 am |
| Its fix check        |                         5 | 4 fixed, two left to the build, one not supported, 11:57 am           |
| Pass 3, over the cap |                         5 | 5 fixed, two left to the build, 12:16 pm                              |
| Its fix check        |                         4 | 3 fixed, three accepted, and the review stopped, 12:54 pm             |

Critical and major findings in the full passes fell from 14 to 9 to 5. No full pass came back without one, so the stop
is the Owner's and not a converged result. What no independent look has read: the last three fixes (D1's cleanup
condition, the summary naming each test in a group, and D9's wording), which the author's closing reread covered.

### Spec review

Artifact `spec-ci-cross-platform-hardening.md`. Rubric: `spec-review` at the `detailed` form,
`assess-design-proportionality`, `design-audit` and `source-grounding` at artifact scope, fold verification on. Same
reviewers, runners and kept files as the design review; each pass's stored record (activity `spec-finalization`) holds
every finding's account and its rounds' complete sets.

| Look        | Critical and major causes | Settled (Owner, CT, 2026-12-11)                                         |
| ----------- | ------------------------: | ----------------------------------------------------------------------- |
| Pass 1 of 2 |                        11 | 21 fixed (the record cut back to one property), three rejected, 8:22 am |
| Fix check 1 |                         9 | 11 fixed, one rejected, 8:41 am                                         |
| Fix check 2 |                         4 | 7 fixed, three rejected, no round 3, 8:56 am                            |
| Pass 2 of 2 |                         7 | 11 fixed, one of them new design, 10:34 am                              |
| Fix check 1 |                         2 | 5 fixed, one cut back, 12:16 pm                                         |
| Fix check 2 |                         3 | 3 fixed, one as a wider stated limit, 12:28 pm                          |
| Fix check 3 |                         1 | 2 fixed, 12:46 pm                                                       |
| Fix check 4 |                         1 | § 9 cut back to its requirement; one rule per night, 12:55 pm           |
| Fix check 5 |                         2 | 2 fixed, one restoring a rule the cut-back dropped, 1:06 pm             |
| Fix check 6 |                         2 | both cut to fail-closed rules, no seventh round, 7:48 am on 12-14       |
| Pass 3      |                         4 | 7 fixed, one fix check, then the review stops, 9:23 am on 12-14         |
| Fix check 1 |                         2 | 6 fixed; the review stopped there, 9:35 am on 12-14                     |

Fix check 2 found three causes at their third look: a failure recorded with no error, matching a time limit to a hang's
entry, and when one of several entries leaves. The Owner chose to state what the record cannot tell apart as limits and
cut the retirement clause back to "report it, and read before removing", not to repair again.

Pass 2 found four material causes that would hide a failure rather than show it red, two of them in text earlier looks
had read. At 12:00 pm the Owner approved a third pass beyond the cap: the review stops after its fixes, unless it finds
a hidden defect that lets a whole class of failures pass, which goes back to the Owner first.

Its fix check drew a fifth look at matching a time limit to its entry; the Owner cut § 9 back to the requirement and
left the mechanism to the change that counts time limits. `naming-conventions` landed at 12:03 pm (`a66eed069b`), so its
passages left the spec, and later looks read that commit. Rounds 3–6 kept finding edges in two rules for work after
landing: how the verification Errand reads a rerun night, and matching a time limit to a hang. The Owner cut both to
fail-closed rules and sent the spec to pass 3 without a seventh round.

Pass 3 found four material causes, none a hidden defect that lets a whole class of failures pass. Its fix check found
two more in those fixes: a missing report can leave an earlier attempt's verdict standing, and a cleanup hook that
reaches its time limit cuts off the removal failure it would report. The review stopped after their fixes by the
Owner's 12:00 pm rule, an accepted risk, not convergence: the last six fixes had no fix check, and the post-settle
reread reads them.

### Task-list review

Artifact `tasks-ci-cross-platform-hardening.md`, with this file's § Task list and the spec as its upstream chain.
Rubric: `task-audit` at `full` depth and `source-grounding` at artifact scope, fold verification on. The passes ran on
gpt-6.3-astra and the fix checks on gpt-6.2-sol, headless Codex on disposable clones at `2e79aaaa37`; each pass's
stored record (activity `task-generation`) holds every finding's account and its rounds' complete sets.

| Look        | Critical and major causes | Settled (Owner, CT, 2026-12-15)                                           |
| ----------- | ------------------------: | ------------------------------------------------------------------------- |
| Pass 1 of 2 |                         8 | 21 fixed, one rejected, 8:12 am                                           |
| Fix check 1 |                         6 | 13 fixed, 9:26 am                                                         |
| Fix check 2 |                         5 | decisions A and B, 9 fixed, one rejected, 10:38 am                        |
| Fix check 3 |                         5 | 7 fixed (two at the cause), one rejected, the routing change P1, 12:08 pm |
| Fix check 4 |                         3 | decision C, 5 fixed, 12:32 pm                                             |
| Fix check 5 |                         4 | 6 fixed (two at the cause), 12:44 pm                                      |
| Fix check 6 |                         4 | 6 fixed, rounds stopped for pass 2, 1:00 pm                               |
| Pass 2 of 2 |                         7 | decision D, 8 fixed, 1:23 pm                                              |
| Fix check 1 |                         6 | 7 fixed; the review stopped at its cap, 1:37 pm                           |

Each round's findings came from the previous round's fixes, and four causes kept recurring: how a process helper hands
back its limit, how complete the check's tests are, how a hosted run is read, and who runs the per-file Errands. The
Owner settled them by decision rather than another repair:

- **A:** the landing run's check proves the list.
- **B:** spec § 4's helper rule is stated once, in Task 1.2.
- **C:** one rule for reading a hosted run (§ Reading a hosted run), which revises A on attempts.
- **D:** Success Criterion 1 is shown at the verified head and again at the head that merges.

The tests were also fixed at their cause: each asserts every error's outcome and every entry's status, and every
moved helper site is proven by the same cases. At 12:08 pm the Owner asked whether to return to shaping; no finding
had touched a spec decision, so the fixes were applied as cuts instead. Pass 2 found the ordering defect D settles and
three defect classes in text earlier looks had read.

The spec changed during task generation, each change followed by `spec-review` over its lines: § 1 (how Success
Criterion 1 is shown), § 2 (a removal's proof), § 3 (each task's parent in the record), § 4 (the helper rule's
wording, the controller fixture, the E2E helpers) and § 8 (who runs the per-file Errands, the Owner's 10:41 am
routing decision).

The review stopped at its cap after the fix check on pass 2's fixes (Owner, 1:37 pm). Every fold was a local
correction, so the design holds; it is not convergence. The last seven fixes had no fix check, and the post-settle
reread reads them. What stays unreviewed is more edges of the kinds the rounds kept finding: helper settlement, the
completeness of the check's tests, and races in reading a hosted run, which the build's test-first tasks and per-task
reviews meet. A sequencing defect like pass 2's would cost most, so run the full task audit (`arc-task-audit`) at the
start of Phase 3 and of Phase 5, against the code and ARC's verify and integrate workflows as they are then.

### Left to the spec and build

Real cases the review raised and the Owner left here, each with its likelihood and loss in the pass records:

- **How a time limit is recognized.** The rule is the first error recorded. An assertion that only mentions "timed out"
  is a failure, and four tests assert on those words. A helper such as `startRefWriter` can also drop an earlier error
  when its own limit fires.
- **The runner's own errors.** `closeVitestController` logs a close error and sets the exit code without keeping it, and
  `checkVitestUnitLaunchFloor` runs before the close. `afterClose` runs before the artifact lease is released. The draft
  requires a test for each kind of error.
- **A suite's or file's hook that hangs** has no test name. Two hooks in one file can report the same message.
- **A capped shard** names no case, so it is no evidence that a case hung.

Accepted as they are: a shard that crashes without a record and passes on a rerun, a timing job that passes on a rerun,
and a new test that both hosted platforms filter out.

### Measurement evidence

The full per-shard reports of runs `48028489830`, `48270535003` and `48514273673` are kept with the unit's run files,
since GitHub drops them after 90 days. D3's skip comparison reads `48270535003`. The per-case extracts beside them hold
only each test's first error.

## From the design

- **Cause labels.** The design and its review records name the shared causes S1–S10. In the spec: S1
  `posix-keyed-fake`, S2 `posix-root`, S3 `fake-program`, S3b its review "unexpected-failure" cases, S4
  `path-spelling`, S5 `repository-file-parent`, S6 `restricted-path`, S7 `unreadable-acl`, S8 `linked-git-file`, S9 the
  filesystem limits, S10 `real-program`.
- **Three nights** is the Owner's 2026-12-07 definition of a steady suite.
- **The rule file's sentence** (spec § 11) changes on this unit's branch, in its own pull request. No session owns
  the rule files since `naming-conventions`' sweep landed (#1511) and its owner line lapsed (project-manager.ARC,
  2026-12-16).
- **`store-ref-adoption-existing`'s** mid-test rename failure is not `linked-git-file`'s; it goes to `per-file`.
- **Folded at the design's inbound pass** (2026-12-09): `c42fc517` into `path-spelling`, `unreadable-acl`,
  `fake-program` and the product questions; `edec6112` into `path-spelling` (eight cases); `3ebac08b`, the cleanup half
  of `edd3e5b5`, into `linked-git-file`'s failed removals after a time limit.

## Task list

### Reading a hosted run

- **The rule.** A step that acts on a hosted run reads the run by its ID at its latest attempt, taking the records
  Task 2.2 reads: every attempt's, with each shard's last attempt for its coverage. The actions are committing a list
  change (the first list, or an entry's removal or move), marking Success Criterion 1 met at verification, and
  authorizing or calling the merge. Just before acting, read the run's latest attempt again; a new or unfinished attempt
  repeats the read.
- **Its limit.** A rerun started, or a nightly completed, after that last read goes unseen. The loss is an action on
  evidence nobody read; it takes someone starting a rerun by hand, or the once-a-day nightly finishing, between that
  read and the action, and none of the three measured nightlies was rerun. Binding the action to the runs it read closes
  a rerun, and a selection cutoff at the commit closes a new nightly; both are outside this unit. The rule costs one
  metadata read before each action.

### Building the first list

- **Inputs.** The three complete nightlies before the list's commit, read from their archives as § Reading a hosted run
  says. The kept `reports-*.tar.gz` of `48028489830`, `48270535003` and `48514273673` (the agents directory's
  `arc-framework/runs/ci-cross-platform-hardening/`) hold each run's first attempt, show the archive shape, and serve as
  input only while they are still the latest three and that attempt is still each one's latest. The `*.cases.json`
  extracts beside them hold only each test's first error, so read the archives.
- **Captures to list under their IDs, with `text`:** `29085403` ("Executable `/bin/bash` not found", eight cases, not
  `hook-manager-push.e2e`'s two repaired-push cases); `8840001d` (`Filename too long` where `arc review local prepare`
  creates a worktree: `review-candidate-supersession.e2e`, `candidate-lineage`); `27bebf53` (an aside copy's long
  path); `cc741dc1` (a deadline under load, if its cases fail). A product defect the build finds is captured first and
  then listed under the capture.
- **`per-file` by decision:** `store-ref-push-listing`'s two lock-refusal cases; `store-ref-adoption-existing`'s
  mid-test rename failure; the filesystem limits spec § 6 lists, including `check-matching`, `link-skills` and
  `vitest-controller-logic`, whose fixes § 6 describes for the queue; `provisioning-runtime`'s and
  `constitution.test.ts`'s product questions, read first by the Errand that takes their file.
- **Folded:** held Errand capture `ff895b95`. The nightly runs the other anchored E2E files on Windows, so their
  failures are on the list.

### Fix evidence

Each shared fix proves itself and settles its entries in the change that carries it:

1. Select the fix's cases by their `cause` slug and the trace rule.
2. Before the fix's commit, prove it from a throwaway proving branch holding the working tree with the fix. Committing
   and pushing that snapshot takes its own structured approval, asked with the fix and its local evidence; a changed
   fix, or step 4's raised-limit retry, is a fresh snapshot under its own approval. Dispatch a named-file run there
   (`gh workflow run ci.yml --ref <proving-branch> -f portability_files="<files>"`). Name the test files that hold the
   fix's cases and the tests that import a helper it changes; the focused runner refuses a path outside
   `__tests__/unit`, `__tests__/integration` and `__tests__/e2e`. A dispatch runs Windows and macOS; read the platform
   each entry names. `ci.yml` cancels an in-progress dispatch on the same ref, so give each proving run its own branch,
   and delete the branch afterward. The work-branch commit carries the proved fix, its diff against the proved tree
   checked, with its entry removals, and waits for the task's approval, which presents the proving run. The desktop
   Windows runner gives quicker feedback while a fix is built; the hosted run is the evidence.
3. Remove an entry only when the proving run, read as § Reading a hosted run says and at the proving snapshot's head,
   shows the case `passed` in the report (`portability-files-report.json`) of its shard's last attempt on the entry's
   platform, every `text` entry on it included; a `suite` or `file` entry leaves when its file passed with its tests
   run, read the same way. `npm run -s portability:verdict -- <run-id>` prints failing cases only, so a case with no row
   there is no evidence: it may have been skipped.
4. A listed case that times out in that run takes spec § 2's one more run. Read the time limit as spec § 7 reads one in
   a JSON report, where a test's Vitest limit prints as `Error: STACK_TRACE_ERROR`, and a `TestTimeLimitError` by its
   name, never by `portability:verdict`'s timeout marker. Read an ambiguous first error against its source; a case whose
   first error cannot be classified keeps its entry. The one more run is a named-file run read on that platform, from a
   throwaway branch raising every limit on the case tenfold, except a limit the test checks. A pass removes the entry,
   with both runs read the same way; reaching a raised limit is a hang, and the entry stays for the queue; any other
   result leaves the entry as it is. The raised limits never reach `main`.
5. A case still failing whose failure matches the fix's trace stays the fix's, and the fix is extended. One that no
   longer matches moves to `per-file`, or, when the product is at fault, to a capture, never fixed inside the fixture
   change.

**Phase 4's standing approval** (Owner, 2026-12-17, 12:16 pm CT). Phase 4 runs as one deferred-review batch, a commit
per task, after a merge of `main`. Its proving snapshots need no approval of their own: each fix's throwaway proving
branch is committed, pushed, dispatched and deleted without a stop, and the work branch is pushed at Phase 4's close
for its phase-close dispatch. Step 4's raised-limit retry still stops for approval, as do a product-at-fault capture,
a newly failing case that is not a mechanical fix, and a gate failure with no in-scope fix. It ends with Phase 4.

**Phase 5's standing approval** (Owner, 2026-12-18, 7:17 am CT). Task 4.R and Tasks 5.1 to 5.6 run as one
deferred-review batch after a merge of `main`, a commit per task and, in Tasks 5.2 and 5.6, per area batch. Proving
snapshots, step 4's raised-limit retries and a move under an existing capture run without a stop. A new product
capture, a newly failing case that is not a mechanical fix, and a gate failure with no in-scope fix still stop. The
batch ends after Task 5.6 with the work branch pushed, before Task 5.7.

**A hang at landing** (Owner, the same approval). A shared fix's case that reaches its raised limit in step 4's retry
moves to `per-file` at landing, its `text` taken from its last failure on an ordinary `main` nightly, so no entry
names a shared fix.

### Landing run

- **Which head (A2).** Task 5.7's run settles the list and closes Phase 5. Verification marks A2's criterion met on it
  when the head it verifies is that run's, or on a new run at the verified head. Spec § 1 sets what each later commit
  needs: nothing for the review copy (`.arc/specs/`) that verification adds and integration removes; a passing CI run
  and a named-file run, approved with the fix, for a small review fix; a passing CI run for a merge of `main` without
  conflicts; and another whole-suite run, read before the merge and started while no other `ci.yml` dispatch runs on the
  branch, for anything else. Read a whole-suite run as § Reading a hosted run says, for the merge's authorization and
  each merge call, and as Tasks 5.7.b and 5.8 read the landing run: its head against the pull request's, its check
  result, both timing jobs, and every prepared-copy hook.
- **Ordering.** The landing run is Phase 5's phase-close platform feedback: its check reads the whole suite, every
  Phase 5 file included, against the list at its head, so it stands in for `DEV-RULES.PROJECT` § Platform feedback at
  phase close's named-file dispatch, and the phase report says so. Start it after Phase 4's phase-close dispatch and
  the proving dispatches finish. Start verification's own `ci.yml` dispatch, with no diagnostic input, after the
  landing run completes; the later dispatch on a ref cancels the earlier.
- **What it shows.** It is a measurement run, not the CI run verification attests on. Hosted runners run elevated, so it
  confirms `unreadable-acl`'s denial there (spec § 10). A shard cut off at its 150-minute cap writes no record: the
  check is red for the missing shard, and the shard is no evidence that a case hung (spec § 9).
- **Its timing jobs** are `ci.yml`'s `Portability timing` pair, not `full-portability.yml`'s `Full portability timing`
  jobs.
- **A hook's time limit.** The record keeps an error's name and message, so a `beforeEach` that creates a prepared copy
  and an `afterEach` that removes it record the same "Hook timed out" on the same test. The check excuses a hook limit
  that is a task's first error, so Task 5.7.b reads every error such a file's tasks record; since A1 a limit after a
  listed ordinary error is red, as its own entry's `text` never covers it. It tells a test's hooks apart by the hook's
  line in the stack the shard's JSON report prints, reads a suite's or file's hook against its source, and holds the
  landing on one it cannot tell apart.
- **The verifier records** the run's ID, head and attempts, the check's totals, both timing jobs' results, and how
  each hook time limit in a file with a prepared copy in a hook was read.

### Phase 3 audit

The full task audit at Phase 3's start (2026-12-16) read the code at `f5157122bb`, with `main` at `acc3be3ae0`.

- **The shard action (Task 3.1.a).** Set `ARC_PORTABILITY_RECORD` to an absolute path under
  `${{ github.workspace }}/packages/arc-framework/`, as `ARC_TEST_DURATION_FILE` is, and list both files in the upload's
  `path`; `if-no-files-found: error` then fails only when neither file exists. Confirm that a composite action's step
  takes `continue-on-error`, or keep the step's status in the shell. The contract test pins the upload's one-file
  `path`.
- **The check job (Tasks 3.1.b and 3.1.c).** It can read its own run while that run is in progress. On 12-16, while
  attempt 2 of run `49667676003` still ran, the artifacts list showed `portability-files-report-macOS-1-2`, which that
  attempt had uploaded, and `gh run download --name` fetched it. `gatherPortability` waits only on the current attempt's
  shard jobs and skips the timing archives. Nothing in the review or integration path holds on a failed check outside
  `ci-ok`: the hosted review reads only its provider's check run, by name and app. The job needs a checkout at the
  run's head, Node and `npm ci` for `tsx`, and `GH_TOKEN` from the job's token. In `ci.yml`, a run whose `setup`
  failed skips the shards, and the check refuses it as not a whole-suite run: red, with that message.
- **The first list's inputs (Task 3.3).** The kept archives are no longer the latest three. On 12-16 the three latest
  complete nightlies were `49762407521` (`acc3be3ae0`), `49507402249` (`195b4a8c54`) and `49254464210` (`a7f9b839bd`),
  and one completes each morning, so Task 3.3.d's re-read will likely rebuild the selection. The record names a file
  by its package-relative POSIX path and a test by its titles joined with spaces, as the reports' `fullName` does, so
  names carry over from the reports unchanged. The two older heads precede the branch's merge base, and `main` was 14
  commits ahead, touching five unit test files, with a clean merge: merge `main` before Task 3.5 if the selection
  reaches a file `main` changed after the base. The list is read against the branch's records, so map each selected
  case to the branch's path (`git diff --name-status -M` from the merge base): the branch moved
  `unit/portability-build-selection.test.ts` to `integration/`, and a case from `unit/git/process-executor.test.ts`
  to `integration/git-ssh-prompt-precedence.test.ts`. An entry under a path the branch no longer has reads as gone
  while its failure shows red.
- **The ADR's number (Task 3.4.b).** `adr-050`, assigned by project-manager.ARC (2026-12-16) in creation order across
  the open units; the assignments are in the agents directory's `arc-framework/IN-FORCE.md`.
- **The branch run (Task 3.5).** It stands in for Phase 3's phase-close named-file dispatch, as the landing run does
  for Phase 5's, and the phase report says so. Start it once no other `ci.yml` dispatch runs on the branch, since a
  later dispatch cancels the earlier. The 12-16 nightly's longest shard took 74 minutes against the 150-minute cap.

### Phase 5 audit

The full task audit at Phase 5's start (2026-12-17) read the code at `4484bdae70`, with `main` 18 commits ahead at
`569691bd36` and touching no file the list names. An independent reviewer read the landing chain (Tasks 5.7 to 6.1)
against `ci.yml`, the check and the verify, prepare and integrate workflows; its findings were checked at source.

- **`real-program` (Task 5.1).** `one-shot-script-entrypoints` and `review-gate-packaging` launch `npm` through
  `execFileWithTimeLimit` under a deadline. They move to `execaWithTimeLimit`
  (`__tests__/helpers/execa-with-time-limit.ts`), not a bare `execa`, so each keeps its `TestTimeLimitError`; its
  rejection carries execa's `exitCode`. `validate-links.test.ts`'s drive-root cases skip Windows by design, and its
  32 listed cases run the script directly.
- **`path-spelling` (Task 5.2).** About 43 of its 94 entries print a native path where a POSIX one was expected. The
  rest are read against the fix's trace first, under § Fix evidence step 5:
    - `unit/delivery/lifecycle-contribution`'s three cases fail on "managed path: backslashes are not …", the product
      refusal capture `197a67e7` names, and move under it.
    - The relative skill link written as `..\..\.arc\…`, in `provisioning-runtime` and in
      `reconcile-work-unit-worktree`'s `copyDirectory` case, is spec § 6's product question: both go to `per-file`.
    - `store-ref-follow-copy-handoff`'s six time limits take step 4's retry. `integration-temp-root` (`undefined` on
      Windows), `access.test.ts` (`Error: Absent`), `cursor.test.ts` (a symlink escape) and `pre-push.e2e`'s
      file-level entry are not spelling on their face.
    - `store-ref-push-listing`'s lock-refusal case is already `per-file`.
    - Beyond the twelve files § 6 names, about 30 E2E and integration files read raw `git worktree list` output; the
      sweep decides which of their negatives are vacuous.

  It runs as Task 4.5 ran: a sweep, then batches by area, each proved on its own branch, with the store suites'
  dispatches split up front.
- **`unreadable-acl` (Task 5.5).** No other Windows skip exists only for unreadability: the ten files pairing one with
  `chmod` deny writes or set mode bits. A proving run shows each adopter's case `passed`, not skipped, on Windows.
- **`linked-git-file` (Task 5.6).** `delivery-position.e2e`'s "re-enters and acknowledges a settled review-fix
  verification after response loss" reaches its 30-second limit on hosted Windows, and its prepared copy's removal then
  fails with `EBUSY` in `delivery-position-suite`'s `afterEach`, in runs `50151245803`, `50178839031` and `50182554042`.
  In retry `50194973773`, with the call and hook limits raised tenfold, the same time limit was followed by no failed
  removal. It is a one-file reproduction for Task 5.6.b, and the landing holds on it until that fix lands. Beyond the
  six teardowns Task 5.6.c names, at least 19 integration files remove several roots in one `Promise.all` of
  `removeGitBackedDir`; an aggregating `removeGitBackedDirs`, with those teardowns moved onto it, covers them at one
  point. Vitest's `failTask` splits an `AggregateError` into separate task errors, as Task 5.6.c's test expects.
- **The landing run (Tasks 5.7 and 5.8).**
    - A dispatch measures the pushed branch: push the work branch at the head Task 5.7.a measures and again before each
      Task 5.7.c run, and compare each run's `headSha` with it.
    - Retiring the allowance reaches `SHARED_FIX_CAUSES` (`src/lib/portability-known-failures.ts`) and its readers: the
      summary's "shared fixes" grouping (`portability-check/summary.ts`), the rule's matching of a textless entry
      (`portability-check/rule.ts`), and the shared fixtures in the list's, the rule's and the summary's unit tests.
      With no shared cause left, every entry takes `text`; every capture entry already has one.
    - `ci.yml` cancels by workflow, event and ref, so the landing run, verification's ordinary dispatch, a
      requalification after a later code change and the pre-merge run each start only once the last has finished.
    - Whole-suite pair run `50097737815` took about 114 minutes from start to its last job.
    - `ci-ok` is `main`'s only required check, and it does not wait on the check job, so a red landing check holds the
      merge only through this unit's own hold.
    - The 150-minute cap is a job budget: a shard cut off before its record is written leaves the check red for the
      missing record.
    - `portability:verdict` refuses a whole-suite run, so the phase report cites the landing run's check summary and
      records.
- **The pre-merge run (A2).** Integration archives inline at its Step 8, before Step 10's checkpoint, and no verb reads
  this run. The obligation goes into integration's handoff: once the pushed head without the review copy is confirmed,
  give each commit since the verified head the cover spec § 1 sets. Where that is a whole-suite run, dispatch it at Step
  10 and read it before the merge's authorization is asked for and before each merge call. A red result goes through
  integration's tracked-correction route to a new head and a new authorization; the archived task list is not reopened.
- **Verification (Task 6.1).** Criterion 12 is read with spec § 2's rule that the whole first line is kept when no
  line names what failed; 127 `per-file` entries keep such a line, as `expected 1 to be +0 // Object.is equality`.
  29 of them show no content of their own, only bare values or elided objects. The Owner accepted these entries on
  2026-12-21, with Criterion 12 marked met under a deviation note giving both counts: the errors hold nothing better to
  match, so a tighter entry needs a better assertion in its test, which the per-file Errands supply.
  Spec § 4's duplicate-name rule is read against Task 2.3's outcome, which takes duplicates from each shard's last
  attempt.
- **`main`'s CLI measurement helper** (`helpers/store/measure-cli.ts`, merged in at `56578176d2`) killed the CLI at its
  limit and threw a plain error, which would leave Criterion 3 unmet at the merged head. `d4a52244f6` runs it through
  `execFileWithTimeLimit` and hands back `TestTimeLimitError`, with a test for each run phase.

### Phase 5 findings

- **On the hosted runner, a read denial holds for Node started from PowerShell, not from Git Bash (Task 5.5).** A
  probe in proving run `50346348063` denied a file with `icacls`: the entry was in place (`Everyone:(DENY)(RD)`), and
  `cmd`'s `type` and PowerShell's `Get-Content` were refused, but Node's `readFile`, `open` and `readdir` and Git Bash's
  `cat` read it. A second probe (`50358607833`) denied a file from a `pwsh` step: the step's token showed the backup
  and restore privileges present but disabled, and Node started there was refused (`EPERM`), while Node started through
  `bash -c` in the same step read the file. Both read through backup semantics, which pass the access list once the
  backup privilege is enabled, and Git Bash's runtime evidently enables it, for its children too. The whole-suite
  runs (`full-portability-shard`'s test step) and the named-file step run their tests under `shell: bash`; the
  targeted pair's sharded step runs under the default `pwsh`. The desktop's Windows enforces the denial, so
  `deny-read.test.ts` passes there and fails on the hosted named-file run (`50308002061`).
- **Why a prepared copy's removal fails after a time limit (Task 5.6.b).** The operation the limit abandoned keeps
  running and holds the copy. In integration tests an in-process command keeps `git cat-file --batch` readers, children
  of the worker, on the copy's store, and can leave the worker's working directory inside the copy, which Windows never
  releases. In E2E tests the CLI process and its Git children hold it. In `50308918557` copies became removable 3 to
  5 seconds after the attempts ran out, once the operation ended; one stayed busy for 40 seconds with no process
  naming it. A release step at the helper (move the working directory out, end the worker's own processes naming the
  root, try again) found and moved the working directory, but in `50346880006` and `50346892808` removals still failed
  after time limits: twice in `candidate-lineage`, four times in `errand.e2e` and three in `publication-spine.e2e`.

**Decisions at the batch's stop** (Owner, 2026-12-18, 12:27 pm CT).

- Task 5.5 takes its named skip, decided where the denial is placed: `denyRead` confirms the process is refused, and
  skips the running case with the reason when it is not. On the hosted runner every adopter's case takes it, so an
  `unreadable-acl` entry leaves on a hosted run that shows its case skipped for that reason and a run on the desktop's
  Windows that shows it `passed`, in place of § Fix evidence step 3's hosted pass. Running the hosted Windows tests
  under PowerShell is captured for later, not taken here.
- Task 5.6.b defers: a path still in use when its attempts run out goes to a sweep after the file's tests, which
  waits for the abandoned operation to end and fails, naming the path, when its time runs out. The fix stays at the
  helper, so nothing is amended.

### Landing findings

The first landing run (`50371818918`, 2026-12-18, head `d937880c7f`) was red: 16 errors no entry held, both timing jobs
passing. No prepared-copy removal failed, and no prepared-copy hook reached its limit; the one hook limit is
`markdown-file-lint`'s `beforeAll`, which makes no prepared copy.

- **A test cut at its time limit runs on in the same worker.** Vitest stops waiting for the body but cannot stop it, so
  it goes on disturbing what follows, in four ways. A late failure through the global `expect.soft` is recorded on
  whichever test is running; a test that uses its own context's `expect` keeps it. `runHandlerAt` captures the
  process's output, exit code, environment and working directory, so an abandoned call and the next test's mix. An
  environment setting tied to the body, such as `withInRepoStore` around a whole test, holds into the next test and
  then goes partway through it; `useInRepoStore` ties it to the test, which ends at the limit. And its processes keep
  its folders in use, which the removal sweep waits 60 seconds for before failing the file. Ten of the 16 errors came
  from the first, second and fourth, and the five kept nightlies show them in 12 Windows files; the third showed in
  `candidate-lineage` once the second was fixed. The error changes from night to night, so these are fixed, not listed.
- **`store-selection-tracked-state` reaches its limit on one command:** `git commit` of a fresh install through ARC's
  own pre-commit hook took 299 seconds on the desktop's Windows, where the hook starts several processes for every
  committed file. The test hands its `signal` to that commit and push through ARC's Git executor, which ends their
  process tree; on that machine the folder was then released at once.
- **`markdown-fix.e2e` reached its limit on a fixture fault:** its `node_modules` link is a junction on Windows, which
  `git add --all` follows, and adding all of it took 130 seconds. With the link excluded the test passes there in 16.
- **npm's cache on Windows:** under `npm run`, the exported `NPM_CONFIG_CACHE` wins over a lower-case
  `npm_config_cache`. The named-file step starts Node without `npm run`, so a proving run cannot show this; a
  whole-suite run or the desktop's `npm run test:file` does.

The second landing run (`50431218301`, 2026-12-18, head `24f00a3484`) was red on two errors, both on Windows and both
after a test cut at its limit. The first run's 16 are settled.

- **`teardown.e2e`'s "reports a dirty preflight refusal…"** could not create its branch: `demo.lock` existed in its own
  repository. The case before it was cut while building its fixture, ran on, and wrote that lock through the file's
  shared `tmpDir`, which by then named the next test's repository. With the two cases held in that order the same error
  comes 3 times in 3, and 0 in 3 when each test keeps its folders in variables of its own.
- **`candidate-lineage-settlement.e2e` failed to remove a prepared copy:** the removal sweep's 60 seconds ran out with
  the copy still in use. Its last two cases are cut at 30 seconds on every Windows run, and a cut case went on starting
  commands: 4 to 7 more in a local reproduction. The suite's helpers now read the case's own signal and start nothing
  once it is cut; the command already running ends within its own 30-second limit. Building the template the suite's
  cases share is exempt, since the case that builds it can be the one cut.
- **The Windows timing job missed one bound:** the separate layout's write took 1,723 ms against 1,500. The free rerun
  at the same head (`50442149047`) passed on both platforms with 765 ms; the first landing run measured 600.
- **Exposure:** 299 tests were cut in this run, in 72 files, and 97 tests that were not cut started straight after one.
  A setup-file prototype that refuses a cut test's later process starts removes the shared-variable and late-assertion
  routes, but a test cut while it builds a template its file shares then breaks every later test in the file. A general
  stop is `test-suite-contention-hardening`'s to weigh; the Owner had it routed there through the PM (2026-12-21), as
  its inbound entry `1ee102bb`.
- **Entries `main`'s fixes cleared:** `4cced640ee` dropped `config-validate.e2e`'s, cause `00635ed8`, after #1566
  (`8c3ab53733`) fixed it and run `50842079020` showed it pass, and `close-head-lock`'s three, which named tests `main`
  had renamed or removed (`f1a5f69efd`). `delivery-position.e2e`'s, cause `197a67e7`, stays: #1560 fixed its cause, but
  it reached its time limit in runs `50811642615` and `50818514287`, so no run has shown it pass.

The third landing run (`50818514287`, 2026-12-21, head `b1c5d5355a`, attempt 1) is green, in 1 hour 23 minutes: 550
errors recorded, 238 covered by an entry, 312 in 289 time-limit cases, none red. All 23 shards reported and both timing
jobs passed, with the Windows separate layout's write at 767 ms. No prepared-copy removal failed. The one hook limit is
`markdown-file-lint`'s `beforeAll` again, which makes no prepared copy. Every entry's cause is `per-file` or a capture.
Of the 281 entries, 20 passed, 17 matched nothing and three are gone, which the check reports without turning red.

The fourth landing run (`50882696153`, 2026-12-21, head `b8d13f1440`, attempt 1) was red on two Windows errors no entry
held: 535 errors recorded, 237 covered, 296 in 271 time-limit cases. All 23 shards reported, both timing jobs passed and
no prepared-copy removal failed; the one hook limit was `markdown-file-lint`'s `beforeAll` again.

- **Each red test ran straight after a test in its file cut at its limit**, which went on setting the process's `PATH`
  around its fake `gh` and putting it back. `pre-publication-correction-proof`'s "closes a published singleton…" lost
  its host: change-request resolution failed on `gh pr: spawn-failure`, reported as "could not resolve exact
  change-request authority". `review-status-base-movement`'s "retains source undefined with verification scope focused"
  read a status blocked for want of a change request. Holding the cut test until the next one starts gives both errors,
  and with `2ad6f0ee83` the next test passes: `runWithPath` (`helpers/process-path.ts`) starts each in-process `PATH`
  swap once the one before it has ended, as `runHandlerAt` does for commands, in the four files whose cut tests run
  before another and in the fan-out harness.
- **Exposure left:** about 230 cut tests a run start before another test, and about eight more files keep folders in
  variables their tests share. None of those failed in the four landing runs; the general stop stays with `1ee102bb`.

The fifth landing run (`50939212158`, 2026-12-21, head `d4a52244f6`, attempt 1) was red on two Windows errors no entry
held: 485 errors recorded, 237 covered, 246 in 225 time-limit cases. All 23 shards reported, the Windows and macOS
timing jobs passed and no prepared-copy removal failed; the one hook limit was `markdown-file-lint`'s `beforeAll` again.
`runWithPath` held: `review-status-base-movement`'s test passed straight after a cut test, where it had failed.

- **`errand.e2e`'s "closes a pushed partial Errand…"** was refused at `errand open`, as `teardown.e2e` was in the
  second run: the two tests before it were cut and went on through the file's shared `tmpDir`, which by then named its
  repository. Holding a cut test until the next one starts gives the same errors, and with `46ae76cbd7` the next test
  passes. That commit has each test copy what its hook made into variables of its own, in `errand.e2e` and, fixed by
  reading, in the four other files that reassign a shared folder in `beforeEach`: `errand-open-base-freshness.e2e`,
  `delivery-plan.e2e`, `wu-reconcile.e2e` and `init`, none of which has failed this way. `delivery-field-runs` assigns
  its folder once, in `beforeAll`, and needs none.
- **`store-ref-processes`' "(default) retains four writers' 25 writes across 1 surfaces"** finished with one write
  refused `lock-held`, class `recoverable`, "The lock remained held for 10000ms.", on the personal ref's lock. It did
  the same in the first landing run; in the others it reached its writers' 60-second limit, as all eight of its
  four-writer cases did on the desktop's Windows. `824baf76d4` lists it `per-file`, as § 6 sends the two
  `store-ref-push-listing` lock refusals; the per-file queue diagnoses it and captures a product cause if it finds one.
  Its three sibling cases can turn from a time limit to the same refusal.
- **The Linux timing job**, which `main`'s `f1eebfb23e` added, missed all 18 command bounds by 10 to 25% and the
  ten-file fan-out's by 3%; the Windows and macOS jobs passed with the same measurement helper. A2's criterion names
  only those two, and bounds measured against runner speed are `test-cost-budgets`' inbound `090d802c`.

**Landing on this run.** Each red landing run has turned up one or two new tests disturbed by a cut test before them,
so another whole-suite run mostly measures which tests were cut that night. The Owner chose at 9:08 pm CT, with
project-manager.ARC's conditions, to count this run with its two reds settled. That departs from spec § 1 twice: a red
run is counted, and the list's new entry takes a named-file run rather than the whole-suite run § 1 gives a change to
the list. What is lost is a green whole-suite run before the merge. `main`'s first whole-suite run after the merge gives
it back: the scheduled nightly, or a `full-portability.yml` run started by hand on `main` if the merge falls after
3:17 am CT. This unit's session reads that run. A red from a test disturbed by a cut one, or a per-file red, takes an
entry and goes to the per-file queue; a failure one of this unit's shared fixes caused, or was meant to clear, comes
back to this unit first. `main` was merged at `771c042c23` before that head's CI run and named-file run.

At `771c042c23`, CI `50964184188` passed. The named-file run of the six test files changed since the landing run
(`50967873407`) passed on macOS and had only time limits on Windows: 19 cases in its one shard, 15 of which also reached
their limits in the fifth landing run. The other four passed there, two within 12 seconds of their limits. Run alone on
the desktop's Windows, the three of those in files `46ae76cbd7` changed reach their limits both at `771c042c23` and at
`d4a52244f6`, before it. The whole-suite run at that head, for information, is `50972943733`.

That run (`50972943733`, 2026-12-21, attempt 1) was red on two Windows errors no entry held: 489 errors recorded, 239
covered, 248 in 225 time-limit cases. All 23 shards reported and all three timing jobs passed. No prepared-copy removal
failed and no prepared-copy hook reached its limit: `package-sync-check`'s `beforeEach`, which did, makes a plain
temporary repository, and the removals that failed are, as in the fifth run, `local-vitest-related`'s and
`local-vitest-entry`'s native builds and `markdown-file-lint`'s folder.

- **`store-ref-processes`' "(separate) retains four writers' 25 writes across 1 surfaces"** finished with the same
  refused write as its default-layout sibling; `34adce62b2` lists it with that one.
- **`publication-spine`'s "composes a non-null exact target" on the store** failed its first `attest` after the four
  tests before it in its block were cut. Each test there reassigns the block's shared `repository` in its own body
  rather than in a hook, so `46ae76cbd7`'s sweep, which took the files that reassign one in `beforeEach`, did not reach
  it. Holding the test before it until it starts fails it 2 times in 3 with the same error, and 0 in 3 when the held
  test keeps its repository in a variable of its own. `34adce62b2` lists it beside its earlier entry; the file stays in
  the exposure the general stop (`1ee102bb`) holds.

The whole-suite run at the head that opened the pull request (`51382071539`, 2026-12-23, head `9cc68b69f6`, attempt 1)
was red on two Windows errors no entry held: 349 errors recorded, 106 covered, 241 in 218 time-limit cases. All 23
shards reported and all three timing jobs passed. No prepared-copy removal failed and no hook that makes or removes one
reached its limit. Both reds are `integrate-base-movement.e2e`'s, at file level: 13 of its 15 tests were cut at their
30-second limits on Windows, and after the file's tests the removal sweep still found two of its temporary repositories
busy (`EBUSY`). On `main` the same leftover fails in the cut test's own hook and is excused as an error after a time
limit; the sweep reports it at file level, where it is red. It is read as a time limit's leftover, as
`review-candidate-supersession`'s in run `51199414349` was, and `f12aefbd5d` lists it `per-file`, its text stopping
before the random directory name. (That commit's message says six tests were cut; it was 13.)

**Landing on this run.** The Owner chose at 10:47 am CT, through project-manager.ARC, to count this run as the fifth
landing run was counted, and agreed this reading at 12:22 pm. That departs from spec § 1 in the same two ways: a red run
is counted, and the list's new entry is covered without a whole-suite run. Its cover, approved at 1:16 pm with
project-manager.ARC's refinements, is a replay of the check on run `51382071539`'s records with `f12aefbd5d`'s list in
place of the run's own: green, with no red item and the new entry matched, where the run's own list gives two. Beside
it, the named-file run of the file (`51407438376`, at `f12aefbd5d`) passed on macOS, which ran once, and failed on
Windows only at time limits: the same two "a shipped singleton whose publication an overlapping base merge left stale"
cases on both attempts. Those two have not passed on hosted Windows at the 30-second limit since the fake-program fix
gave the file's `gh` a Windows launcher; on `main` they fail earlier, since its `gh` cannot run there. They pass at
raised limits, in 50 to 131 seconds, so they are slow rather than hung, and time out each night until
test-suite-contention-hardening's derived limits land. What is lost is a green whole-suite run before the merge:
`main`'s first whole-suite run after the merge, which project-manager.ARC starts by hand, gives it back. The sweep's
file-level report after a file's cut tests is routed to test-suite-contention-hardening's inbound list as a count at its
Task 5.6.

## Amendments

### A1

At Task 3.4.b's stop (2026-12-16) the Owner asked whether the list hides red failures and undercuts the nightly. Four
weak points stood: a listed case that passes keeps its entry and the run stays green, against the repository's own
`eslint-suppressions.json`, which refuses a fixed violation until pruned, and LLVM's `XFAIL`; time limits are excused as
a class; green arrives over several hundred entries; and an entry without `text` excuses any error its test records.
Three options went to the Owner: keep D9, make the list ratchet, or drop the list and stay red. The Owner leaned to the
ratchet and asked for project-manager.ARC's read.

project-manager.ARC (2:37 pm CT) chose the ratchet, on the condition that a ratchet red names what to remove and calls
itself cleanup, so it does not become another red read past; asked for the excused counts by cause and the time-limit
count beside the previous night's in the first line; and raised `text` on `per-file` entries. One task before Phase 4
changes nothing in its ordering. The per-file queue's owner is the Codex runner's queue file, written at the re-measure,
and its deadline Gate B's end of February. The time-limit blind spot ends when `test-suite-contention-hardening`'s
limits land. The Owner approved all three at 2:43 pm CT and this row at 2:49 pm CT.

Measured against the three nightlies, 263 of the 295 `per-file` test entries share a part of 20 characters or more
across every error they recorded; 24 share only a generic prefix such as `AssertionError: expected` and 4 a short one;
the 4 renamed `view/artifact` rows were not matched by their new names. That count dropped every time-limit line
wherever it fell, counted the reporter's error-type prefix and some generic assertion text as shared, and is an estimate
only: the list takes its `text` under spec § 7's rule.

Settled within the amendment:

- Only a scheduled `full-portability.yml` run on `main` ratchets, reading its two scheduled predecessors, whatever their
  status, against its own list, for pass evidence only. A night counts only when its run has a single attempt and the
  case passed with no recorded error, so a rerun night breaks the run of passes.
- An earlier run that cannot be read, or a read that outruns its time budget, judges no case on its history and does not
  turn the run red: the ratchet is cleanup, and a failed read should not hold the nightly or lose its verdict.
- A test that fails with no recorded error can no longer be listed once shared-fix entries are gone, since only an entry
  without `text` covers an empty message. None appeared in the three nightlies.

The superseded text:

- § 2: "**`text`** is required for a capture's entry and for every `suite` or `file` entry."
- § 4, It reports: "a listed case that passed, or an entry with `text` that no error of its still-failing case
  contains".
- § 11: "After this unit it records whether the commit has a non-timeout failure the known-failures list does not hold,
  or a failing timing suite, or that the run could not reach a verdict."
- § Alternatives ¶7: "**Red when a listed case passes**, as LLVM's `XFAIL` does. Set aside: the cases that flip between
  nights would trip it most nights."

#### Build context

- `PortabilityPort.nightlies()` (`src/scripts/portability-verdict.ts`) lists only `main`'s completed
  `full-portability.yml` runs and its `Nightly` projection drops `event`, while the predecessors are scheduled runs of
  any status; `CheckPort` (`src/lib/portability-check/gather.ts`) picks `run`, whose `Run` already carries `event`, but
  not a listing of earlier runs. `gatherPortability` reads the list at a run's own head and throws when it is absent, as
  it is at every head before this unit lands, so the history read takes the predecessors' records alone and judges them
  against this run's list.
- The check job (`check-full-portability`) stops at 15 minutes and today downloads its own run's 23 shard archives. The
  port's commands (`execFileSync`) carry no timeout, so the history read's budget bounds each command and the whole read
  inside that limit, leaving this run's own read and summary their time.
- Task 3.5's branch run is a `ci.yml` run, so it shows the first line's counts without a previous-night comparison and
  never ratchets; the rule's tests prove the ratchet.
- Phase 5's moves to `per-file` (Tasks 5.3–5.6 and 5.7.b) each need `text`, which the list's unit test enforces.
- Left to the build by the review's cuts: no eligibility recheck at removal, since a removal a later rerun of an earlier
  nightly shows premature turns red the next night its case fails and is listed again; which cases whose old reports
  show only `Error: STACK_TRACE_ERROR` to read at landing, which Task 5.7.b's settling of every red error covers; and
  editing the draft entry line, which the list change's review checks.

#### Review

Rubric: `spec-review` (detailed, coherence and grounding), `assess-design-proportionality`, `design-audit`,
`source-grounding` at artifact scope and `task-audit`'s grounding floor over the footprint, with the planning-review
grading bar; fold verification on. Pass 1 ran on gpt-6.3-astra, fix checks on gpt-6.2-sol, headless on a disposable
clone with no session files loaded. Prompts and reports are kept by hash under `adversarial-review/` in this unit's
scratch folder.

| Look        | Critical and major causes | Settled (Owner, CT)              |
| ----------- | ------------------------: | -------------------------------- |
| Pass 1 of 2 |                        10 | 15 fixed, none rejected, 3:15 pm |
| Fix check 1 |                        10 | 10 fixed, 3:28 pm                |
| Fix check 2 |                         6 | 7 cut back to rules, 4:05 pm     |

Pass 1 (`14c99afe` prompt, `7da4ff3d` report; reviewed spec `c6ee7655`, tasks `7a9ed563`, notes `47e85371`; settled spec
`2e94d257`, tasks `8cb156a9`, notes `bf4c0a31`) found the red's duration overstated (rolling windows cannot hold it
until removal), no remover during the verification Errand or for mixed reds, predecessors' errors able to reach the
verdict, rerun nights undefined, completed-only predecessor selection and unchecked attempt changes, a `text` rule and
estimate that disagreed on which errors count and let generic or incidental fragments through, no single cause for a
case with two covered errors, an unbounded history read, an understated stated limit, and an empty first line with a
usable cause; plus four corrections (Criterion 8's wording, the build note on `event`, 204 files, fixtures).

Fix check 1 (`672c3ee0` report; settled spec `c5023f61`, tasks `04cdf896`, notes `762cf790`) found the removal
handoff still promising a red past the rolling window, green controls clashing with the ordinary red rule, rerun proof
open to shard moves, a predecessor changing during the other's read, the first line's history fallbacks, the limit's
loss, placeholder messages in the old reports, a generic outer line in the paste suggestion, partly covered counts,
and a mixed red without removal lines. Its fixes removed machinery: rerun nights no longer count, and one status read
at the end replaces per-read checks.

Fix check 2 (`0957896e` report) closed the single-attempt rule, the all-covered count, the mixed-red
rows and the final status read, and found the removal handoff, the acceptance wording, the first line's history
fallbacks, the stated limit and the `text` handling open a third look running. Per-site repairs had not closed them,
so the text was cut back to its rules instead, keeping the capability: removal relies on § 2's read-before-removing
rule, the limit drops its figures, landing's red-error rule covers the placeholder cases, and the entry line is a
draft the list change's review checks. The Owner declined a third fix check and the second pass (4:05 pm), so the
loop ended Owner-accepted with that recurrence named, after a post-settle reread.

### A2

At Task 6.1 (2026-12-21) spec § 1 ¶3 and Criterion 1 asked for another whole-suite pair run after every commit that
follows the landing run, the review copy's addition and removal and a clean merge of `main` included. Each takes about
an hour and a half on the hosted runners, more when macOS runners queue, and three of the four landing runs went red,
mostly on tests disturbed by a test cut at its limit before them. project-manager.ARC proposed that a small review fix
take a run of only the affected test files, and relayed the Owner's agreement (2:05 pm CT). The Owner approved this row
and its wording, the rule for a clean merge of `main` included, at 6:16 pm CT. `main`'s first nightly after the merge
still checks the whole suite as it landed.

The sweep folded § 1 ¶2, which named the pull request's head and both timing jobs, revised § Landing run's "Which head"
and § Phase 5 audit's "The pre-merge run", and gave Task 5.8 an `_Amended in:_` line pointing at 6.1, the covering
verifier. § 5's "two timing jobs" describes `full-portability.yml` from before `main`'s `f1eebfb23e` added a Linux one,
and is left as written: it changes nothing this unit builds. § 8 and the spec's other landing-run mentions are
unaffected.

The new criterion names the Windows and macOS timing jobs, since `main` now adds a Linux one. The superseded text:

> Verification marks this met on such a run at the head it verifies. Every later commit moves the head, including one
> that only adds or removes a copy of this specification and a merge of the base, so the head the pull request merges at
> takes another such run, read before the merge.
>
> 1. A `run_full_portability_pair` dispatch at the pull request's head is green under § 4, and both timing jobs pass on
>    it (§ 1). In that run, no entry names a shared fix, no failed removal of a prepared copy follows a time limit, and
>    no teardown hook that removes one reaches its time limit.

### A6

At pass 3 of the code review (2026-12-22) two causes had drawn findings in all three passes despite approved fixes. A
time limit could still stand in for an earlier failure where the helper reads that failure only after its limit, such as
an output overflow whose killed process is still exiting, and teardowns that remove only templates, shim directories or
remotes were read as bound by § 6's every-removal rule. The helpers cannot know a failure they have not read, and the
rule's purpose is that a prepared copy's failed removal never hides behind another root's, so the Owner approved cutting
both statements back to what the code does and stating the residuals (2026-12-23, 6:47 am CT). The Owner also approved
moving the callers that remove a nested run's directory after a time-limited launch to the deferring remover, so a
caller's own cleanup no longer replaces the limit.

The superseded text, from § 4:

> Every promise a helper returns settles on its first terminal reason: an exit or a failure the process showed before the
> limit, such as a malformed report, handed back as it would be without a limit, or else the limit.

From § 6's failed removals:

> A teardown that removes several roots waits for every removal and reports every failure, so a prepared copy's failed
> removal never hides behind another root's,
