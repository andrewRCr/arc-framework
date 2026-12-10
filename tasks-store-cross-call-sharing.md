# Task List: store-cross-call-sharing

- **Design:** `spec-store-cross-call-sharing.md`

---

## **Phase 1:** The latency check, on today's code

_Purpose:_ Build the check and its fixtures before anything they measure, and run them on unchanged code, so that every
later phase is measured against a record of where each command stood.

_Mode:_ `slice` — closes on a check that measures every bound command and shows that each part it measures ran.

_Exit criterion:_ On the small fixture, each measured command's run on today's code passes its evidence checks, and each
seeded failure fails its run. The first run's record holds each case's starts, decodes and parses and whether they
repeat, the long-idle case's starts at both sizes, and hosted Linux's medians.

### `[ ]` **1.1 Publish the five diagnostics events — § 1.3**

<!-- subtasks: 2-3 -->

### `[ ]` **1.2 Build the two fixture stores and their checkouts — § 1.2**

<!-- subtasks: many -->

### `[ ]` **1.3 Drive the built CLI and compare its counts — § 1.1, § 1.3, § 1.4, § 1.5**

<!-- subtasks: 2-3 -->

### `[ ]` **1.4 Require evidence that each measured part ran — § 1.3**

<!-- subtasks: 2-3 -->

### `[ ]` **1.5 Time each command beside the fan-out — § 1.6**

<!-- subtasks: 2-3 -->

### `[ ]` **1.6 Run the timing files on hosted Linux — § 1.6**

<!-- subtasks: 2-3 -->

### `[ ]` **1.7 Record the first run — § 1.1, § 9** — validate exit criterion at segment scope

<!-- subtasks: 1 -->

## **Phase 2:** The read session

_Purpose:_ Give each bound command one snapshot of the store to read through. One command reads through it first, and
the session's end, version and refusals are settled on that path before the larger commands move to it.

_Mode:_ `slice` through Phase 3 — closes on bound commands that read one snapshot at a cost in Git starts that does not
follow the store's size.

### `[ ]` **2.1 Read `arc inbox` through one session — § 2.1, § 2.2, § 2.10**

<!-- subtasks: 2-3 -->

### `[ ]` **2.2 Answer every other read from the session — § 2.5**

<!-- subtasks: 2-3 -->

### `[ ]` **2.3 Retain the session's version once — § 2.4**

<!-- subtasks: 1 -->

### `[ ]` **2.4 End the session at a write or a pull — § 2.3**

<!-- subtasks: 2-3 -->

### `[ ]` **2.5 Stop the command when the store moved — § 2.3, § 2.6**

<!-- subtasks: 2-3 -->

### `[ ]` **2.6 Read `arc status`, `arc status --project` and `arc locus` through a session — § 2.1, § 2.2, § 2.10**

<!-- subtasks: 2-3 -->

### `[ ]` **2.7 Keep the session across delivery's landing fetch — § 2.3**

<!-- subtasks: 2-3 -->

### `[ ]` **2.8 Read session start, the agenda and handoff through one session — § 2.1, § 2.2, § 2.7, § 2.8, § 2.9**

<!-- subtasks: many -->

## **Phase 3:** Reads sized by need

_Purpose:_ Take repeated decoding, parsing, ranking and history walks out of the session's reads, which is what makes a
command's Git starts independent of the store's size.

_Exit criterion:_ On copies of one fixture, each bound command prints what the build before Phase 2 prints, checkout
paths and times aside, and one session decodes and parses nothing twice. Each command that does not pull starts the same
number of Git processes at both store sizes, the long-idle case included, and its median on hosted Linux at the small
size is within its bar.

### `[ ]` **3.1 Decode each key and parse each blob once a session — § 3.3**

<!-- subtasks: many -->

### `[ ]` **3.2 Decide placement before decoding — § 3.2**

<!-- subtasks: 2-3 -->

### `[ ]` **3.3 Resolve names from an index — § 3.1**

<!-- subtasks: 1 -->

### `[ ]` **3.4 Carry former names on listed transition records — § 4**

<!-- subtasks: 1 -->

### `[ ]` **3.5 Build the former-name maps from the registry — § 4**

<!-- subtasks: 2-3 -->

### `[ ]` **3.6 Compare the bound commands with the build before the session** — validate exit criterion at segment scope

<!-- subtasks: 1 -->

## **Phase 4:** Session start's report and its pull

_Purpose:_ Remove what session start still spends outside its store reads: a project-wide report in a unit's checkout, a
worktree scan an item, and a lock a ref in the pull.

_Mode:_ `slice` — closes on session start, its pull included, inside its bar.

_Exit criterion:_ In a unit's checkout, each session-start command starts the same number of Git processes at both store
sizes with its pull included, and its median on hosted Linux at the small size is within 2 s. The primary checkout
reports the stale personal references that the unit's checkout no longer does.

### `[ ]` **4.1 Report personal references in the primary checkout only — § 5**

<!-- subtasks: 2-3 -->

### `[ ]` **4.2 Supply one checkout observation to `holders`' callers — § 7**

<!-- subtasks: 1 -->

### `[ ]` **4.3 Skip incoming refs whose tips are equal — § 6**

<!-- subtasks: 2-3 -->

### `[ ]` **4.4 Measure session start whole** — validate exit criterion at segment scope

<!-- subtasks: 1 -->

## **Phase 5:** The ref-update session

_Purpose:_ Share one `update-ref --stdin` process across a store operation's ref transactions, apart from the latency
work, with which it shares no file.

_Mode:_ `layer` — closes on a retained process that keeps every transaction condition on Linux and Windows.

_Exit criterion:_ Consecutive transactions of one operation in one repository share a process under all seven
conditions on both platforms, and the two counted store files' Git starts each fall by at least 10%.

### `[ ]` **5.1 Run consecutive transactions through one process — § 8**

<!-- subtasks: 2-3 -->

### `[ ]` **5.2 Close the process with its operation scope — § 8**

<!-- subtasks: 2-3 -->

### `[ ]` **5.3 Count the saving and report it on Windows — § 8**

<!-- subtasks: 1 -->

## **Phase 6:** Bounds and decision records

_Purpose:_ Turn the measurements of the finished build into rows and bounds that fail a regression, and record the two
decisions behind them.

_Mode:_ `slice` — closes on a check that fails a regression.

_Exit criterion:_ The check passes in CI's `e2e` job at its set rows. A seeded extra Git start, decode or parse fails it,
as does a removed one, with a message naming the command, the store size, the count and its row. The timing files pass
their bounds on Linux, macOS and Windows.

### `[ ]` **6.1 Show that every count repeats — § 1.1**

<!-- subtasks: 1 -->

### `[ ]` **6.2 Set the count rows — § 1.1, § 1.5**

<!-- subtasks: 1 -->

### `[ ]` **6.3 Set the time bounds — § 1.1, § 1.6, § 1.7**

<!-- subtasks: 2-3 -->

### `[ ]` **6.4 Record the latency bar and its check — § 10**

<!-- subtasks: 1 -->

### `[ ]` **6.5 Record sharing within a command and a store call, superseding ADR-043 — § 10**

<!-- subtasks: 2-3 -->

### `[ ]` **6.6 Fail the check with seeded regressions** — validate exit criterion at segment scope

<!-- subtasks: 1 -->

## **Phase 7:** Verification

### `[ ]` **7.1 Complete verification** — load and follow `verify-work-unit.md`
