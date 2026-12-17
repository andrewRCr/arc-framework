# Task List: test-suite-contention-hardening

- **Design:** `spec-test-suite-contention-hardening.md`

---

## **Phase 1:** The nightly's Linux leg and task locations

_Purpose:_ Give the derivation Linux durations and give each report row the call that registered it, before any limit
changes, so the branch-head dispatches can measure on separate evenings while the conversion runs.

_Mode:_ `layer` — closes on the nightly workflow and its shard action carrying the Linux leg and task locations.

_Exit criterion:_ The workflow contract tests pin the Linux leg, its job-level `continue-on-error`, its report names and
`--includeTaskLocation` on every shard and timing job, and the two documents state the leg.

### `[ ]` **1.1 Add the Linux leg to the nightly's shard matrix — § 5**

<!-- subtasks: 2-3 -->

### `[ ]` **1.2 Record task locations in every nightly shard and timing job — § 5**

<!-- subtasks: 1 -->

### `[ ]` **1.3 State the Linux leg in the technical overview and the project's test rules — § 5**

<!-- subtasks: 1 -->

## **Phase 2:** The class function, the table and the lint rule

_Purpose:_ Settle the substrate every declaration will name: the class function and its interim table, every project's
defaults through it, and the lint rule, with no effective limit changed.

_Mode:_ `layer` — closes on the class function, the interim table, the project defaults and the lint rule settled.

_Exit criterion:_ The class function's and the lint rule's unit tests pass, `vitest.config.ts` declares every project's
case and hook limits through the class function under its unit test, and the interim table reproduces every value in
use today.

### `[ ]` **2.1 Write the class function, `TimeLimit`, the unscaled constructor and the interim table — § 1, § 2**

<!-- subtasks: many -->

### `[ ]` **2.2 Declare every project's limits through the class function — § 1.4, § 2**

<!-- subtasks: 2-3 -->

### `[ ]` **2.3 Write the lint rule and register it — § 4**

<!-- subtasks: many -->

## **Phase 3:** Converting every declared limit

_Purpose:_ Route every declared limit under `__tests__/` through the class function, batch by batch, each batch keeping
today's effective values and joining the lint rule's scope as it lands.

_Mode:_ `replication` — closes when the inventory is exhausted and the rule and the type check hold all of it.

_Exit criterion:_ The lint rule runs at `error` over `__tests__/**` and the lint run is clean; every helper's limit
parameter is `TimeLimit` and `typecheck:test` passes; a Linux collection of every case's limit at the phase's base and
at its head compares equal.

### `[ ]` **3.1 Convert the helpers' limits — § 1.6, § 3**

<!-- subtasks: many -->

### `[ ]` **3.2 Mark every limit a test checks — § 1.9, § 3**

<!-- subtasks: 2-3 -->

### `[ ]` **3.3 Convert the unit tests — § 3**

<!-- subtasks: 2-3 -->

### `[ ]` **3.4 Convert the E2E tests — § 3**

<!-- subtasks: 2-3 -->

### `[ ]` **3.5 Convert the store suites — § 3**

<!-- subtasks: many -->

### `[ ]` **3.6 Convert the review, candidate and lifecycle suites — § 3**

<!-- subtasks: many -->

### `[ ]` **3.7 Convert the remaining integration tests — § 3**

<!-- subtasks: many -->

### `[ ]` **3.8 Type every helper's limit parameter as `TimeLimit` and apply the rule to all tests — § 4**

<!-- subtasks: 2-3 -->

### `[ ]` **3.9 Show every effective limit unchanged** — validate exit criterion at segment scope

<!-- subtasks: 1 -->

## **Phase 4:** Reading the runs and the lifted-limit run

_Purpose:_ Collect the Linux durations, take in the known-failures change, read runs and classify their timeouts in one
reader, and measure the cases that never pass at today's limits.

_Mode:_ `slice` through Phase 5 — closes on derived limits at every declaration, exercised by a whole-suite dispatch.

### `[ ]` **4.1 Complete the branch-head dispatches — § 5**

<!-- subtasks: 1 -->

### `[ ]` **4.2 Take in the known-failures change — § 12, § 13**

<!-- subtasks: 2-3 -->

### `[ ]` **4.3 Read runs, samples and timeouts in the derivation script — § 6, § 8.1**

<!-- subtasks: many -->

### `[ ]` **4.4 Plan the lifted-limit run — § 7**

<!-- subtasks: 2-3 -->

### `[ ]` **4.5 Run the lifted-limit run and reconcile it with its plan — § 7**

<!-- subtasks: many -->

### `[ ]` **4.6 Route each unresolved case and suite hook as a suspected hang — § 10**

<!-- subtasks: 1 -->

## **Phase 5:** The derivation script and the first derivation

_Purpose:_ Fit, raise and map in the derivation script, then run the first derivation as one reviewed diff that replaces
the interim table.

_Exit criterion:_ The first derivation's reviewed diff sets every class, factor, named setting, the hook class, the
helper classes, the project defaults and every declaration's class, leaving no interim class or `nestedRunLimit`; a
whole-suite dispatch at its head ends no case at a time limit on Windows or macOS beyond the listed suspected hangs.

### `[ ]` **5.1 Fit classes and factors and raise them — § 1.1, § 1.7, § 8.2**

<!-- subtasks: many -->

### `[ ]` **5.2 Map each row to its declaration — § 8.5**

<!-- subtasks: many -->

### `[ ]` **5.3 Record the derivation in the table and replay it — § 2, § 8.6**

<!-- subtasks: 2-3 -->

### `[ ]` **5.4 Apply the first derivation's rules — § 1.5, § 8.3**

<!-- subtasks: 2-3 -->

### `[ ]` **5.5 Derive the table and every declaration's class at the branch head — § 8.3, § 12**

<!-- subtasks: many -->

### `[ ]` **5.6 Run the derived limits on a whole-suite dispatch** — validate exit criterion at segment scope

<!-- subtasks: 1 -->

## **Phase 6:** The near-limit list, the script's lists and the ADR

_Purpose:_ Have each nightly publish its near-limit cases and the script print what could come down, what looks hung
and what it could not settle, and record the limit model.

_Mode:_ `slice` — closes on a nightly that publishes its near-limit cases and a script run that prints every list.

_Exit criterion:_ A `full-portability.yml` dispatch at the head writes its near-limit list as a file and in its summary,
its Linux reports present without setting the conclusion and no unlisted time limit on Windows or macOS; the script,
run over it, prints each of its lists.

### `[ ]` **6.1 Record every project's limit on each case — § 9**

<!-- subtasks: 2-3 -->

### `[ ]` **6.2 List the near-limit cases in the nightly — § 9**

<!-- subtasks: 2-3 -->

### `[ ]` **6.3 Print the derivation script's lists — § 8.4, § 8.7**

<!-- subtasks: 2-3 -->

### `[ ]` **6.4 Write the limit-model ADR — § 14**

<!-- subtasks: 1 -->

### `[ ]` **6.5 Capture the success-run verification Errand — § Success Criteria**

<!-- subtasks: 1 -->

### `[ ]` **6.6 Read a dispatch's near-limit list and the script's lists** — validate exit criterion at segment scope

<!-- subtasks: 1 -->

## **Phase 7:** The store-suite profile

_Purpose:_ Locate the store suites' cost family by family, so each fix found leaves as its own Errand.

_Mode:_ `replication` — closes when every top family is profiled.

_Exit criterion:_ The top store-suite families by summed Windows time each have their setup timed apart from the
behavior under test and their Git process starts counted, and each fix found is captured as an Errand.

### `[ ]` **7.1 Rank the store-suite families by summed Windows time — § 11**

<!-- subtasks: 1 -->

### `[ ]` **7.2 Profile the top families and capture each fix — § 11**

<!-- subtasks: many -->

### `[ ]` **7.3 Read every top family's profile** — validate exit criterion at segment scope

<!-- subtasks: 1 -->

## **Phase 8:** Verification

### `[ ]` **8.1 Complete verification** — load and follow `verify-design-unit.md`

---

## Success Criteria

- `[ ]` The landing dispatch, a `full-portability.yml` dispatch at the verified head at attempt 1, is green under the
  known-failures check; the Windows and macOS timing jobs pass; the Linux leg's reports are present without setting the
  conclusion; and no Windows or macOS case ends at a time limit unless the list at that head holds a valid entry whose
  `text` its error's message, or one along its cause chain, contains.

- `[ ]` Every declared limit under `__tests__/` and in `vitest.config.ts` names a class, apart from a limit a test
  checks, which carries the lint rule's disable comment and its reason; the rule's tests pass and the lint run is clean;
  `typecheck:test` holds every helper's limit parameter to `TimeLimit`; the project-defaults unit test and the metadata
  test pass.

- `[ ]` The table holds the derived classes, factors, hook class, named settings, wrapper list, floors, reviewed inputs
  with the revisions that set them and the derivation record, and no interim class or `nestedRunLimit` remains.

- `[ ]` Given the prior table and the reviewed inputs, source revision and runs the table records, the derivation script
  reproduces the checked-in table and the class named at each declaration, apart from session edits that their
  reviewed diffs name.

- `[ ]` The landing dispatch lists its near-limit cases as a file and in its summary.

- `[ ]` The workflow contract tests pin the Linux leg, its `continue-on-error`, `--includeTaskLocation` and the
  near-limit step.

- `[ ]` The lifted run's plan, run IDs and each case's outcome are recorded in
  `notes-test-suite-contention-hardening.md`, and every unresolved case and suite hook is routed as a suspected hang.

- `[ ]` The top store-suite families are profiled, and each fix found is captured as an Errand.

- `[ ]` The technical overview's Runners line, the project's test rules, the ESLint rules README and the limit-model ADR
  state the change.

- `[ ]` All quality gates pass (tests, linting, type checking)

- `[ ]` Ready for integration
