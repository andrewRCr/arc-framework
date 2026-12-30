# ADR-049: Check Store Latency and Work Counts

## Status

Accepted (2026-12-15)

## Context

ARC reads its operational store from Git. Starting Git processes and repeatedly decoding records or parsing blobs can
make a command slower as the store accumulates history. A wall-clock target at one store size can miss that growth.
Wall-clock measurements also vary by platform and runner load, while the same workload can yield repeatable counts.

Using a maximum count would let a run that silently skipped counted work pass as a faster one. Exact counts catch that
drop. Evidence from the command's output and diagnostics also shows that the measured work ran, even when all its
counts match. The companion decision, `adr-048-share-store-reads-and-ref-updates.md`, describes how eligible store
reads and ref updates share work.

## Decision

We will check store latency with exact work counts and per-platform wall-clock bounds.

### Latency bar

- **2 s on Linux** for `arc agenda session-init`, `arc status --session-init` and `arc status --session-handoff`.
- **1 s on Linux** for `arc status`, `arc status --project`, `arc locus` and `arc inbox` with any of its three
  selectors: `personal`, the current unit and `project`.
- **Ten-file projection fan-out after a write** has a bar of 750 ms on Linux, 2,800 ms on macOS and 6,000 ms on Windows.
  `projectionPerformanceBounds().tenFileFanOut` supplies those thresholds for the checkout's fan-out notice.

The command bar applies to one invocation on an otherwise idle Linux machine, from a checkout holding a current design
unit, with 20 registered checkouts and about 200 live records. It includes the local work of a state pull and a read
of the code remote, with real network time excluded. The fixtures use a local remote for both.

### Pull-request count check

The Linux end-to-end suite runs the built CLI at 200 and 2,000 units. Both fixtures keep the same 150 live units and
21 registered checkouts, one primary and twenty linked. The larger store grows only in ended units. Abandoned and
decomposed units grow from 50 to 350, and the larger store adds 1,500 completed units archived across eight quarters.
Each command runs in a caught-up checkout, with a separate `arc status --json` case that replays a window seeded with
250 store writes from a long-idle checkout at both sizes. The test requires evidence from projection start, the state
pull for the two session-start commands, and each command's output before it compares counts.

The [bounds table][latency-bounds] records exact counts of top-level Git starts, record decodes, metadata parses and
content parses for each command, case and size. The test counts Git's own trace events and the store's decode and parse
events. Every count must match its row, and Git starts for the same command and case must also be equal across the two
sizes. A count below its row fails just as a count above it does. When a change deliberately reduces counted work, lower
the affected row in the same reviewed change.

Each read session may decode a given key or parse the same blob for the same purpose only once. The check keys
metadata parses by blob and content parses by blob and record kind or check. Only a record kind named in the table as
not kept can repeat its record decode or content parse. An in-session content parse whose result is discarded also
fails unless its kind is listed. Work outside a read session still counts toward the totals.

These failures block pull requests covered by the end-to-end tier through the required `ci-ok` check. The bounds are
checked into source and have no waiver. Keeping changes to rows and to the list of kinds in the same review as the
code keeps the expected work visible. A per-run exemption would let a pull request pass without accounting for a
changed workload.

### Wall-clock check

The scheduled and dispatched portability jobs time the caught-up commands at both store sizes and the ten-file fan-out
on Linux, macOS and Windows. We will set each bound in the table from a hosted run's median on that platform plus a
third. A median over its bound fails the timing suite, so a slowdown can fail even when the counts match. On Linux a
200-unit bound never exceeds the command's bar. The measured Linux fan-out bound is 1,897 ms, above the bar's 750 ms.

On macOS the suite reports a command's median beside its bound and does not fail on it. Hosted macOS runs took the
commands up to 1.8 times the medians their bounds were set from, and the slow runs followed the runner rather than the
code, so a bound a third over one run's median failed slow runners. The fan-out's bound fails on all three platforms.

At 2,000 units the bounds follow the measured medians, with no cap at the bar. There, on hosted Linux, the two
session-start commands took 6.5 to 6.9 s, `arc status --session-handoff` 2.3 s, and `arc status`,
`arc status --project` and `arc locus` 1.9 to 2.5 s, while the `arc inbox` selectors stayed within 1 s.

#### Runner-speed calibration (2026-12-22)

The Linux and Windows timing runs measure a fixed Git and Node workload before and after the commands and the
ten-file fan-out. Each group divides the median of its six samples by its own hosted reference to get the runner
factor. The timing check divides each raw median by that factor. The workload runs outside ARC, so a slowdown in the
store cannot raise the yardstick. A native fixture build also tracked runner speed in the calibration, but a slowdown
in ARC's fixture build would raise that yardstick and mask part of the slowdown.

Each limit is the median of the adjusted hosted medians plus a third, rounded up. Linux's 200-unit limits stay
capped at 2 s for session-start and handoff commands and 1 s for the other reads. When a limit reaches its bar, it
fails only if both the raw and adjusted medians exceed it. A raw time inside the bar meets the user's wait target.
The adjusted time lets a slow runner meet the same bar. Limits below the bar and the fan-out limit compare the
adjusted median alone. Failures give the raw median, adjusted median, limit and runner factor. macOS compares the
raw medians as described above.

The Git and Node yardstick qualified on both platforms. Across runs `50962299089`, `50969166431`, `50976536229`,
`50984672100` and `50993703334`, Linux had a raw spread of 1.68 times from fastest to slowest, and its worst adjusted
median was 1.14 times its case median. Windows added run `51070180940`. Its six reports had a raw spread of 1.53 times,
and its worst adjusted median was 1.08 times its case median. The timing suite's ten-file limits are 1,966 ms on
Linux and 8,659 ms on Windows. The separate production notice thresholds still apply to unadjusted times.

### Session-start report

Session start in a linked checkout holding a unit reports on that unit. The primary checkout handles project-wide
hygiene and personal references. If the unit's branch is gone from the code remote, session start also checks the
checkout roster and uses a successful roster to report recovery and the person's integrating units.

## Consequences

### Positive

- Changes that add or skip counted work are visible in pull requests, and the larger fixture tests whether Git starts
  stay flat as ended units accumulate.

### Negative

- Legitimate changes to counted work require a bounds-table edit. The fixture pair holds live state fixed, so it can
  measure growth from ended units only. Decode and parse totals can grow as the store grows.
- At 2,000 units six commands exceed their bar on Linux. Their reads grow with ended units, and so does the state pull
  that session start runs before it reads, which compares every current folder with every incoming one. An index of
  records kept across commands would reach the reads but not the pull.
- Stale personal references can wait until the next session in the primary checkout.
- On macOS a command that gets slower shows only in the timing run's log, until its bounds account for how fast the
  runner is.

**Amendment (2026-12-29):** Commands no longer print the checkout's fan-out notice, or those for command start and full
materialization, since a person can do nothing with them. `arc status --json` still reports each recent median that
exceeds its threshold. The latency bar and the thresholds are unchanged.

---

[latency-bounds]: ../../../packages/arc-framework/src/lib/store/projection/latency-bounds.ts
