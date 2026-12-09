## Description

### `[ ]` **Compute the portability verdict with a script instead of by hand at every phase close**
- _Created:_ `2026-12-07`
- _Id:_ `7a8c7956`

- _Observation:_ `DEV-RULES.PROJECT` § Platform feedback at phase close has every unit read a red `portability_files`
  dispatch against `main`'s nightly by hand: find the newest completed `Full portability` run whose head is an
  ancestor of the branch, download the failing platform's `full-portability-report-<platform>-*` artifacts, match
  each failing case by file and full test name, apply the four verdict conditions and the one-rerun rule for timeouts,
  and call each case pre-existing, the unit's, or unattributed. With about 1,550 Windows failures a night on `main`
  (CI run `47789551373`), every unrelated session repeats this until `main` is green; after that it stays the
  regression check.

- _Approach:_ a script under `scripts/`, run with the dispatch's run ID, that does the lookup, the download and the
  match, and applies the mechanical conditions: a cancelled or incomplete run, one outcome across attempts, the run's
  head equal to the merge base, the timing-suite exclusion, and a test file the branch added. It prints each failing
  case as the unit's, pre-existing (with `main`'s run ID) or unattributed (with the reason). The path condition (the
  diff from the run's head to the merge base changes nothing on the case's path) needs judgment: list the changed
  files beside each case it leaves open rather than deciding it. Then cut the DEV-RULES section down to the command and
  the judgment it leaves. Test it on fixture reports covering each outcome.

- _Findings (2026-12-08, from a start set aside for the fan-out pair):_ a `portability_files` dispatch uploads no
  per-case report. Its `portability-results-<os>-<shard>` artifact holds only Vitest's per-file `results.json` cache, so
  the branch's failing cases exist only in the job log. Add `--reporter=default --reporter=github-actions
  --reporter=json --outputFile=<file>` to `ci.yml`'s "Run named files only" step, as the timing job does (a CLI
  `--reporter` replaces the focused runner's defaults, and one controller runs every file, so one report holds them
  all). Upload it per OS and `run_attempt` under a name the nightly's `full-portability-report-*` pattern does not
  match, and refuse a dispatch made without it (merge `main`, dispatch again). Shape it like `check-adr-records.ts`:
  exported functions behind an injected `gh`/`git` port under `src/scripts/`, a root npm script, unit tests on fixture
  reports. Traps seen in nightly `48028489830` (Windows): four files failed with no failed case (hook timeout, `spawn
  EINVAL`, a blocked launch), 400 repeated `(file, fullName)` pairs (keep every occurrence), timeouts reported as
  `STACK_TRACE_ERROR` as well as "timed out", absolute runner paths (normalise to repository-relative), and stacks that
  always differ (compare the message before the stack). Verify by dispatching a few known-red Windows files from a
  branch whose merge base is a nightly's head.

- _Owner:_ approved 2:33 pm CT 2026-12-07 ("yes, agreed on both"); next on ARC's Errand queue after `aa1dd90d`.

- _Captured during:_ `project-manager.ARC`, 2026-12-07, from the Owner's ask to stop working around a red `main` in
  every unrelated session.
