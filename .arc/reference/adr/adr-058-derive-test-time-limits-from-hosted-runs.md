# ADR-058: Derive Test Time Limits from Hosted Runs

## Status

Accepted (2026-12-31)

## Context

A test time limit gives a hung case, hook or child process a deadline inside the job's own deadline. A healthy case
needs enough room to finish on a slow runner. Repeatedly raising individual limits after a red run leaves the next
slow runner to find the next case. In one [nightly comparison][nightly-comparison], passing cases took a median 2.6
times as long on hosted Windows as on macOS. Shard load correlates with only part of the observed variation across
nights. That evidence favors accounting for platform speed over serializing suites or rescheduling their work.

Bazel offers [timeout classes][bazel-timeouts] and warnings when a test could use a smaller one. Web-platform-tests
lets the runner [multiply a timeout][wpt-timeouts] for its environment. Playwright lets an author mark a test as slow
and [triple its timeout][playwright-slow]. ARC derives a case's first class from hosted passing durations where it has
them and requires measured evidence to move the case to a higher class.

### Alternatives considered

- **Per-file factors or per-case derived limits.** Both can detect hangs sooner. A single factor per platform and a
  small set of shared classes keep the table smaller and the declarations steadier.
- **Use macOS as the reference or take Linux durations from regular CI.** A macOS reference leaves Linux limits
  unmeasured. The nightly's Linux leg supplies the same suite coverage as the other platforms.
- **Fit limits at test time.** Recent run history would change the verdict for the same checkout. Checked-in limits
  make every runner use the same table.
- **Count a timeout as a duration or require a whole night to pass.** A hang counted as a sample can drive repeated
  raises. Requiring a green night discards passing cases whenever a different case fails.
- **Lower limits automatically.** A smaller limit can catch a hang sooner. Reviewing decreases makes the new bounds
  visible and lets the reviewer check their combined effect.
- **Use one bottom-class default for every project.** Faster hang detection would cost hundreds of explicit limits
  in integration and end-to-end cases that can share a project default.
- **Give helpers the remaining time on the case's timer.** The case's timer cannot account for later work by a
  timed-out test body or settle its sibling processes. Each helper has its own limit.
- **Wrap Vitest's calls or use type-aware lint.** Native Vitest calls keep the class visible at the declaration.
  The tests use syntactic lint, and the TypeScript check already checks helper argument types.

## Decision

Use test time limits as hang detectors. Give each limit a named class and apply one measured factor per platform.
Keep the classes and factors in the checked-in [time-limit table][time-limit-table].

### Classes and factors

A class names a Linux value in milliseconds. Classes form a ladder with a fixed ratio between steps. Calculate each
step from the bottom class before rounding up. Linux is the reference at factor 1, measured in the nightly's Linux
leg. For Windows and macOS, take the nearest-rank percentile of per-case ratios of the slowest passing duration on that
platform to the slowest passing duration on Linux. Count only cases that pass on both platforms and whose Linux
duration exceeds the Linux floor. Round the stored factor up to two decimal places. A platform without its own
factor uses Linux's. `timeLimit` multiplies the named class by the stored factor and rounds up to a whole millisecond.

The fit chooses the smallest class that covers the case's slowest passing duration times the configured margin on
every platform with a sample. A declaration that registers several cases uses the highest class any of them needs.
The project's default is the floor for cases that inherit it. A case that needs more declares its own class. The
ceiling is a configured share of the nightly job's time limit and applies to the effective limit on every platform.
When no class within the ceiling fits, the declaration takes the highest class the ceiling allows and the script
lists it as too slow to fit.

Helper limits use named classes with the same platform factor. Projects share one generous hook class for their
hook defaults. Helper classes and the hook class are reviewed inputs to re-derivation. A deadline that is itself
the behavior a test checks keeps its literal value through `unscaledTimeLimit`, even in a measurement run with
raised limits. The test documents that exception in the lint disable comment. ESLint checks declarations for class
use, and the test type check requires the branded `TimeLimit` type at helper boundaries. Review still catches
limits these checks cannot see, such as a new inline watchdog timer.

### Raises, reviewed decreases, and replay

A developer runs the derivation script separately from the tests. It sizes limits from each case's passing durations
in the nightly reports, even when other cases in the same run fail. One passing sample can require a higher class or
move the measured percentile up. The script raises classes and factors as the fit warrants and leaves decreases to
review. A review that moves a case to a higher class carries measured durations as evidence. A red run alone supplies
no evidence for a raise.

The script lists declarations, project defaults and factors that could come down when all affected samples still fit
with the margin. Timeouts and unclassified failures keep the affected cases off that list. A candidate decrease also
has to preserve any recorded floors and any required ordering between limits. A developer makes decreases from the
list in a reviewed change and checks their combined effect. The script also lists report rows it cannot map to a
declaration and changes it cannot make consistent.

The table names the Linux floor, percentile, class ratio, margin, number of nights read, near-limit share, ceiling
share, re-derivation cadence and success-run length. Changes to those settings go through review. The table records
the runs and report digests, the source revision, the reviewed inputs and a digest of the output. Replay runs in a
clean checkout of the recorded revision and uses the recorded reports to reproduce the table, declaration changes and
lists while the reports are retained.

### Timeouts and near-limit cases

Timeouts never enter the fit. The script lists Windows and macOS stops at a helper's or hook's own limit for review.
On those platforms, a case stop is a suspected hang when the slowest passing sample there fits, with the margin,
inside the limit that actually stopped it, or when there is no pass there to compare. An already recorded matching
failure needs no new flag. When a passing duration needs more room, the passing sample supplies the evidence. A
case still stopped under a lifted limit is also investigated as a suspected hang. Linux timeouts keep cases off the
come-down list.

Each nightly publishes the cases whose passing duration exceeds the configured share of their effective limit, by
platform, in its summary and in a machine-readable report. That list prompts a re-derivation.

## Consequences

### Positive

- Shared classes give healthy cases headroom on each platform and keep the values a test uses visible in source.
- Passing durations support reviewed changes, and retained reports let a reader replay the script's decisions.

### Negative

- Generous limits can leave a hung case running longer. Faster tests keep their old limits until a reviewed decrease.
- A shared declaration gives every case the time needed by its slowest member. Cases that outgrow the ceiling need
  to be split or sped up.

---

[bazel-timeouts]: https://bazel.build/reference/test-encyclopedia
[nightly-comparison]: https://github.com/andrewRCr/arc-framework/actions/runs/48270535003
[playwright-slow]: https://playwright.dev/docs/api/class-test#test-slow
[time-limit-table]: ../../../packages/arc-framework/__tests__/helpers/time-limits.json
[wpt-timeouts]: https://web-platform-tests.org/writing-tests/testharness-api#harness-timeout
