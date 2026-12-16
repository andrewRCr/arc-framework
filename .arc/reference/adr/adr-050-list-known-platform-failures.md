# ADR-050: List Known Platform Failures and Read Each Whole-Suite Run Against the List

## Status

Proposed

## Context

The `Full portability` workflow runs `main`'s whole test suite each night on hosted Windows (14 shards) and macOS
(9 shards). Since it started on 2026-12-04 it has failed every night, so its result says nothing: a new regression
lands inside a run that was already red, and every Windows and macOS run dispatched for a branch needs each failing
case compared by hand with `main`'s failures to tell the branch's from the ones already there.

The failures are many, and most are stable. On 2026-12-09 hosted Windows failed 1,277 cases: 213 on a time limit and
1,064 others in 196 files; macOS failed 16, ten of them on a time limit. Of the 1,057 distinct Windows failures that
were not time limits, 1,040 failed again the next night. Only 138 of the 213 Windows time limits recurred. A failure is
a time limit when the first error it recorded is the harness's own limit: Vitest's limit on a test or hook, or a test
helper's limit on a process it started. Most of the other failures share a few causes in test helpers and fixtures; the
rest need a fix in their own file, or expose a defect in the product. None of that is fixed in one change.

Vitest's JSON report keeps only a file's first error and no `describe` block's errors, so a file's second failure and a
failing `beforeAll` inside a `describe` are not in it.

Projects with long-lived platform failures record them in a reviewed expectations file the test run reads: Chromium's
and web-platform-tests' expectation files, LLVM's `XFAIL`, and the ESLint suppressions file this repository already
keeps for its size gate. No established Vitest tool does this. Such a file only bounds new failures if fixed cases
leave it: LLVM's `XFAIL` fails on an unexpected pass, and the ESLint suppressions file refuses a fixed violation until
the record is pruned. Without that, entries stay until someone notices, and the file only grows.

Alternatives considered:

- **Keep the nightly red and compare failures case by case.** Every reader pays for every run, and a new failure is one
  case among a thousand.
- **Mark each failing test with `test.fails`, or skip it.** About 200 files are edited, then edited again by their
  fixes, and a skipped test gives no signal at all.
- **Turn the run red the first time a listed case passes**, as LLVM's `XFAIL` does. Cases flip between nights, six on
  2026-12-10, so the nightly would be red most nights for cases that passed once.
- **Leave removal to whoever notices a listed case passing.** The list would only grow, and an entry whose case was
  fixed would quietly excuse the same failure if it came back.
- **Read the JSON report alone.** It would miss the errors it drops: a file's later errors and every `describe`
  block's hook errors.
- **Recognize a time limit by its message** (`/timed out/`). Four tests assert on those words, and the helpers'
  messages vary. A named error class, read along the `cause` chain, also survives the wrapping `.resolves` adds.

## Decision

We will list every known Windows and macOS failure in a reviewed file, each whole-suite run's result will say whether
its commit has a failure the list does not hold, and the nightly will turn red when a listed case has stopped failing.

1. **The list.** `packages/arc-framework/portability-known-failures.json` holds one entry per known failure on one
   platform: the platform, the test file, the task Vitest records the error on (a test, a `describe` block or a file),
   its name, its cause, and a piece of the error's message that stays the same from run to run and names what failed.
   A cause is `per-file`, a failure waiting on a fix in its own file, or a capture's ID, a defect in the product or the
   tooling listed until it is fixed; a change that builds a shared fix may name that fix as the cause of the entries it
   will clear, and none remains once it merges. Only such an entry may leave out the message piece. Every listed test
   has a name of its own in its file. A unit test keeps the file well formed and sorted, and refuses a `per-file` or
   capture entry without its piece of message. Linux has no list.
2. **The record.** Each shard's test runner writes, as its last act, a record of every error any level of the run
   threw: each test's, each `describe` block's, each file's, and the run's own. Nothing a test starts can write one.
3. **The check.** A job in the same run reads every attempt's records against the list at the run's head commit. The
   run is red when an error belongs to no entry and is not part of a time-limit case, when a listed test's error lacks
   its entry's text, when an error falls outside any file, when a record is missing or unreadable or a shard is
   missing, or when two collected tests share a listed name. Earlier attempts count, so an unlisted failure stays red
   after a passing rerun until it is read. A failure is a time limit when its first recorded error is Vitest's own
   limit or a `TestTimeLimitError`, which a test helper throws when its own limit ends a process. Time-limit cases,
   listed cases that passed, entries whose text no error contains, and entries whose test is gone are reported, and the
   run stays green for them.
4. **The ratchet.** A scheduled nightly also reads the two scheduled nightlies before it, for whether each listed case
   passed and for the previous night's count of time limits; their errors never enter its result. When a listed case
   passed in it and in both of them, each a run of a single attempt, the nightly is red, as cleanup rather than a new
   failure, and its summary names each entry to remove. When either earlier nightly cannot be read, or one of the three
   was rerun, no case is judged on its history that night, and the summary says why. A case that fails again before its
   entry leaves keeps the entry and turns green again.
5. **What a nightly's result means.** A completed `Full portability` run's conclusion records whether its commit has a
   non-timeout failure the known-failures list does not hold, a listed failure that has passed three scheduled
   nightlies in a row, or a failing timing suite, or that the run could not reach a verdict. Green does not mean the
   suite passes. The check's summary opens with the verdict, whether a red is cleanup only, the failures the list
   excused by cause, and the time limits beside the previous night's count, and gives the totals of failures, time
   limits and entries on every run.
6. **How the list changes.** An entry joins, or changes its cause, only in a reviewed change that shows the failure, and
   a new entry has a capture or a queued fix behind it. An entry leaves only in a reviewed change that shows why: the
   case passed with its fix in its shard's last attempt at the fix's head, it passed on three consecutive nightlies
   without one, the case took a platform skip where the platform's filesystem cannot represent it, or its test was
   deleted. Whoever removes or moves an entry first reads the case's current failure. The entries a cleanup red names
   are removed by the fix in progress while the per-file fixes run, and afterwards by a queued item made for them.
7. **Where it applies.** The check reads whole-suite runs: every `Full portability` run, and a `ci.yml` run that adds
   the whole-suite pair for measurement, outside CI's required result. Only a scheduled nightly ratchets. A run of
   named files keeps its case-by-case comparison with `main`'s newest nightly.
8. **It stays.** The nightly and its check remain once `main` is green: a non-timeout failure in a case the list does
   not hold turns the nightly red the night it lands, unless it follows a time limit, when the summary shows it, and a
   listed case that has passed three scheduled nightlies in a row turns it red as cleanup.

## Consequences

### Positive

- A red nightly means something not yet recorded failed, or a listed case has stopped failing, and its first line says
  which, so a regression shows the night it lands instead of inside a standing red.
- Every known failure is a reviewed line naming its cause and the message it fails with, and every deferral is a diff
  line someone approved.
- The record holds the errors the JSON report drops, so a file's second failure and a `describe` block's hook failure
  are read.
- The list shrinks as fixes land and as cases stop failing, so a fixed case that breaks again turns the nightly red
  instead of hiding behind its old entry; cases that flip between nights do not turn the nightly red.

### Negative

- A green run does not mean the suite passes on Windows or macOS. The list held 1,124 entries across 204 files when it
  was first committed.
- A time limit never turns the run red. A new one, and an error a test records after one, show only in the summary,
  and a time limit can hide another failure in the same case.
- An entry's text excuses any error of its case that contains it, so a second failure inside a matching message, or a
  new failure that happens to share the text, is excused until the entry goes. Until the shared fixes land, an entry
  waiting on one has no text and excuses every error its test records.
- A cleanup red turns the nightly red with no new failure, and stays red each night until someone removes the entries
  it names.
- A rerun or unreadable nightly delays cleanup until three readable single-attempt nights in a row form again; a case
  that relapses within that window keeps its entry, as an intermittent case does, and its known error stays excused.
- A listed test renamed on another branch shows the next night as a gone entry and, while it fails, as a red failure
  under its new name, until that night's reader moves the entry.
- The list is kept by hand, one reviewed line per failure.

### Risks

- A change to the hosted runner images can add or clear many failures at once. The night after it is read as a new
  measurement.
- An earlier attempt whose shard left no archive at all is not required once the shard's last attempt has a record, so
  an intermittent unlisted failure it held waits until it recurs.
- A removal made on a nightly whose earlier nightly is rerun afterwards can be premature; the case then shows red as a
  new failure the next night it fails, and is listed again.

---
